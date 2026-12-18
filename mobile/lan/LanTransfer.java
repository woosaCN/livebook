package app.livebook.lite;

import java.io.*;
import java.nio.ByteBuffer;
import java.security.*;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.util.Locale;
import javax.net.ssl.*;

/** Pure Java transport checks. The destination and content digest come from the APK. */
final class LanTransfer {
    private final String pin;
    private final String code;
    private volatile boolean cancelled;
    private volatile HttpsURLConnection active;

    LanTransfer(String digits) {
        if (digits == null || !digits.matches("[0-9]{16}")) throw new IllegalArgumentException();
        pin = digits.substring(0, 10);
        code = digits.substring(10);
    }

    static byte[] address(String host) {
        if (host == null || !host.matches("(?:[0-9]{1,3}\\.){3}[0-9]{1,3}")) throw new IllegalArgumentException();
        String[] parts = host.split("\\.");
        byte[] ip = new byte[4];
        for (int i = 0; i < 4; i++) {
            int n = Integer.parseInt(parts[i]);
            if (n > 255 || !parts[i].equals(Integer.toString(n))) throw new IllegalArgumentException();
            ip[i] = (byte)n;
        }
        int a = ip[0] & 255, b = ip[1] & 255;
        if (a == 10 || a == 172 && b >= 16 && b <= 31 || a == 192 && b == 168) return ip;
        throw new IllegalArgumentException();
    }

    static boolean sameSubnet(byte[] local, int prefix, byte[] target) {
        if (local.length != 4 || prefix < 1 || prefix > 31) return false;
        int mask = -1 << (32 - prefix);
        int a = ByteBuffer.wrap(local).getInt(), b = ByteBuffer.wrap(target).getInt();
        if (a == b || (a & mask) != (b & mask)) return false;
        return prefix == 31 || ((b & ~mask) != 0 && (b & ~mask) != ~mask);
    }

    private SSLSocketFactory pairedFactory() throws GeneralSecurityException {
        SSLContext context = SSLContext.getInstance("TLS");
        X509TrustManager pair = new X509TrustManager() {
            public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
            public void checkClientTrusted(X509Certificate[] c, String type) throws CertificateException {
                throw new CertificateException();
            }
            public void checkServerTrusted(X509Certificate[] chain, String type) throws CertificateException {
                if (chain == null || chain.length != 1) throw new CertificateException();
                X509Certificate leaf = chain[0];
                try {
                    leaf.checkValidity();
                    leaf.verify(leaf.getPublicKey());
                    byte[] digest = MessageDigest.getInstance("SHA-256").digest(leaf.getEncoded());
                    String prefix = String.format(Locale.ROOT, "%010d", ByteBuffer.wrap(digest).getInt() & 0xffffffffL);
                    if (!pin.equals(prefix)) throw new CertificateException();
                } catch (GeneralSecurityException e) {
                    throw new CertificateException("Unpaired server");
                }
            }
        };
        context.init(null, new TrustManager[]{pair}, null);
        return context.getSocketFactory();
    }

    void cancel() {
        cancelled = true;
        HttpsURLConnection connection = active;
        if (connection != null) connection.disconnect();
    }

    void check() throws InterruptedIOException {
        if (cancelled) throw new InterruptedIOException();
    }

    interface Progress { void update(long bytes); }
    static final class Failure extends IOException {
        Failure(String reason) { super(reason); }
    }

    void receive(HttpsURLConnection connection, File file, long size, String sha256, Progress progress)
            throws IOException, GeneralSecurityException {
        active = connection;
        try {
            check();
            connection.setConnectTimeout(10000);
            connection.setReadTimeout(20000);
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setSSLSocketFactory(pairedFactory()); // Keep the platform's IP SAN verification.
            connection.setRequestProperty("X-LiveBook-Code", code);
            connection.setRequestProperty("Accept-Encoding", "identity");
            connection.setRequestProperty("Connection", "close");
            int status = connection.getResponseCode();
            if (status == 403) throw new Failure("配对码不正确，请查看电脑当前显示的配对码。");
            if (status == 429) throw new Failure("配对尝试过多，请等一分钟后重试。");
            if (status != 200 || connection.getContentLengthLong() != size)
                throw new Failure("电脑上的资源与此版本不匹配，请使用配套的教材服务。");
            try (InputStream in = connection.getInputStream(); OutputStream out = new FileOutputStream(file)) {
                verifiedCopy(in, out, size, sha256, progress);
            }
        } finally {
            active = null;
            connection.disconnect();
        }
    }

    void verifiedCopy(InputStream in, OutputStream out, long size, String expected, Progress progress)
            throws IOException, GeneralSecurityException {
        MessageDigest sha = MessageDigest.getInstance("SHA-256");
        byte[] buf = new byte[65536];
        long done = 0, last = 0;
        for (int n; (n = in.read(buf)) != -1;) {
            check();
            done += n;
            if (done > size) throw new Failure("资源大小异常。");
            sha.update(buf, 0, n);
            out.write(buf, 0, n);
            if (done - last >= 524288 || done == size) {
                progress.update(done);
                last = done;
            }
        }
        check();
        StringBuilder hex = new StringBuilder();
        for (byte b : sha.digest()) hex.append(String.format(Locale.ROOT, "%02x", b & 255));
        if (size != done || !expected.equals(hex.toString()))
            throw new Failure("资源校验失败，请检查电脑上的文件并重试。");
    }

    // Copy only signed-catalog slices. Ignore all names and attributes in the downloaded ZIP.
    void track(RandomAccessFile pack, File dir, String name, long offset, long length) throws IOException {
        if (!name.matches("voice/[a-zA-Z0-9_-]+/(words_)?p[1-9][0-9]*\\.wav")
                || offset < 0 || length < 44 || offset > pack.length() - length) throw new IOException();
        check();
        File dest = new File(dir, name);
        if (!dest.getCanonicalFile().equals(new File(dir.getCanonicalFile(), name))) throw new IOException();
        if (!dest.getParentFile().isDirectory() && !dest.getParentFile().mkdirs()) throw new IOException();
        if (!dest.createNewFile()) throw new IOException();
        try (OutputStream out = new FileOutputStream(dest)) {
            pack.seek(offset);
            byte[] buf = new byte[65536];
            while (length > 0) {
                check();
                int n = (int)Math.min(length, buf.length);
                pack.readFully(buf, 0, n);
                out.write(buf, 0, n);
                length -= n;
            }
        }
    }
}
