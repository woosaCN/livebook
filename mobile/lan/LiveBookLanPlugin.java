package app.livebook.lite;

import android.content.Context;
import android.net.*;
import android.os.Build;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.*;
import java.net.Proxy;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLException;
import org.json.*;

@CapacitorPlugin(name = "LiveBookLan", permissions = {
    @Permission(alias = "lan", strings = {"android.permission.ACCESS_LOCAL_NETWORK"})
})
public class LiveBookLanPlugin extends Plugin {
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private volatile LanTransfer active;
    private JSONObject catalog;
    private File root;

    // All file operations are serialized, including cleanup after process death.
    private void init() throws IOException, JSONException {
        if (catalog != null) return;
        root = new File(getContext().getFilesDir().getCanonicalFile(), "livebook-lan");
        if (!root.getAbsoluteFile().equals(root.getCanonicalFile())) throw new IOException();
        if (!root.isDirectory() && !root.mkdir()) throw new IOException();
        clear(new File(root, ".partial"));
        try (InputStream in = getContext().getAssets().open("public/lan-catalog.json");
             ByteArrayOutputStream buf = new ByteArrayOutputStream()) {
            byte[] data = new byte[8192];
            for (int n; (n = in.read(data)) != -1;) buf.write(data, 0, n);
            catalog = new JSONObject(new String(buf.toByteArray(), StandardCharsets.UTF_8));
        }
    }

    private static void clear(File file) throws IOException {
        if (!file.exists()) return;
        if (!file.getCanonicalFile().equals(file.getAbsoluteFile())) throw new IOException();
        File[] parts = file.listFiles();
        if (parts != null) for (File part : parts) clear(part);
        if (!file.delete()) throw new IOException();
    }

    private File directory(String id) throws JSONException {
        if (id == null || !id.matches("[a-zA-Z0-9_-]{1,96}")) throw new JSONException("Bad id");
        String sha = catalog.getJSONObject(id).getString("sha256");
        if (!sha.matches("[a-f0-9]{64}")) throw new JSONException("Bad digest");
        return new File(root, id + "-" + sha);
    }

    private void result(PluginCall call) throws JSONException {
        JSObject paths = new JSObject();
        for (Iterator<String> it = catalog.keys(); it.hasNext();) {
            String id = it.next();
            File dir = directory(id);
            if (dir.isDirectory()) paths.put(id, Uri.fromFile(dir).toString());
        }
        JSObject data = new JSObject();
        data.put("paths", paths);
        call.resolve(data);
    }

    @PluginMethod public void installed(PluginCall call) {
        worker.execute(() -> {
            try { init(); result(call); }
            catch (Exception e) { call.reject("暂时无法读取本机下载目录。"); }
        });
    }

    @PluginMethod public void remove(PluginCall call) {
        worker.execute(() -> {
            try {
                init();
                File dir = directory(call.getString("id"));
                File partial = new File(root, ".partial");
                clear(partial);
                if (dir.exists() && !dir.renameTo(partial)) throw new IOException();
                clear(partial);
                result(call);
            } catch (Exception e) { call.reject("移除失败，请重试。"); }
        });
    }

    @PluginMethod public void cancel(PluginCall call) {
        LanTransfer task = active;
        if (task != null) task.cancel();
        call.resolve();
    }

    @Override protected void handleOnDestroy() {
        LanTransfer task = active;
        if (task != null) task.cancel();
        worker.shutdown();
    }

    @PluginMethod public void download(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 37 && getPermissionState("lan") != PermissionState.GRANTED) {
            requestPermissionForAlias("lan", call, "permissionResult");
        } else begin(call);
    }

    @PermissionCallback private void permissionResult(PluginCall call) {
        if (getPermissionState("lan") != PermissionState.GRANTED) {
            call.reject("需要本地网络权限才能下载。");
        } else begin(call);
    }

    private synchronized void begin(PluginCall call) {
        if (active != null) { call.reject("请等待当前下载完成。"); return; }
        try {
            String host = call.getString("host");
            byte[] address = LanTransfer.address(host);
            LanTransfer task = new LanTransfer(call.getString("code"));
            active = task;
            worker.execute(() -> run(call, host, address, task));
        } catch (IllegalArgumentException e) { call.reject("请检查局域网地址和 16 位配对码。"); }
    }

    private Network wifi(byte[] target) throws LanTransfer.Failure {
        ConnectivityManager manager = (ConnectivityManager)getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
        Network network = manager.getActiveNetwork();
        NetworkCapabilities caps = network == null ? null : manager.getNetworkCapabilities(network);
        if (caps == null || !caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                || !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN))
            throw new LanTransfer.Failure("请关闭 VPN 并连接电脑所在的 Wi-Fi。");
        LinkProperties link = manager.getLinkProperties(network);
        if (link != null) for (LinkAddress local : link.getLinkAddresses()) {
            if (LanTransfer.sameSubnet(local.getAddress().getAddress(), local.getPrefixLength(), target))
                return network;
        }
        throw new LanTransfer.Failure("手机和电脑需在同一 Wi-Fi 网段，请核对电脑地址。");
    }

    private void run(PluginCall call, String host, byte[] address, LanTransfer task) {
        File partial = null;
        String error = null;
        try {
            init();
            String id = call.getString("id");
            File dest = directory(id);
            JSONObject item = catalog.getJSONObject(id);
            boolean pdf = "pdf".equals(item.getString("kind"));
            long size = item.getLong("bytes");
            if (dest.exists()) throw new LanTransfer.Failure("资源已经下载。");
            partial = new File(root, ".partial");
            clear(partial);
            if (root.getUsableSpace() < size * (pdf ? 1 : 2) + 8388608)
                throw new LanTransfer.Failure("设备可用空间不足，请先清理空间。");
            if (!partial.mkdir()) throw new IOException();
            File file = new File(partial, pdf ? "book.pdf" : "audio.zip");
            URL url = new URL("https://" + host + ":8765/resources/" + id);
            HttpsURLConnection conn = (HttpsURLConnection)wifi(address).openConnection(url, Proxy.NO_PROXY);
            task.receive(conn, file, size, item.getString("sha256"), bytes -> {
                JSObject event = new JSObject();
                event.put("id", id);
                event.put("bytes", bytes);
                notifyListeners("progress", event);
            });
            if (!pdf) {
                JSONArray tracks = item.getJSONArray("tracks");
                try (RandomAccessFile pack = new RandomAccessFile(file, "r")) {
                    for (int i = 0; i < tracks.length(); i++) {
                        JSONObject track = tracks.getJSONObject(i);
                        task.track(pack, partial, track.getString("path"), track.getLong("offset"), track.getLong("length"));
                    }
                }
                if (!file.delete()) throw new IOException();
            }
            task.check();
            if (!partial.renameTo(dest)) throw new IOException();
        } catch (LanTransfer.Failure e) { error = e.getMessage(); }
        catch (SecurityException e) { error = "请检查本地网络权限。"; }
        catch (SSLException e) { error = "无法验证电脑身份，请核对配对码和两台设备的时间。"; }
        catch (Exception e) { error = "下载未完成，请检查 Wi-Fi、电脑服务和剩余空间后重试。"; }
        finally {
            if (partial != null) try { clear(partial); } catch (IOException ignored) {}
            active = null;
        }
        if (error != null) call.reject(error);
        else try { result(call); } catch (JSONException e) { call.reject("请重启应用查看下载结果。"); }
    }
}
