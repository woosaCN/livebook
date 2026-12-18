package app.livebook.lite;

import java.io.*;
import java.net.URL;
import java.nio.file.*;
import java.security.MessageDigest;
import java.security.cert.Certificate;
import java.util.*;
import javax.net.ssl.HttpsURLConnection;

/** Offline JVM tests. Compile this file and LanTransfer.java together; no Android runtime or server. */
public final class LanTransferTest {
    private static final String DIGITS = "0000000000123456"; // synthetic pairing only
    private static final byte[] DATA = new byte[1024 * 1024 + 137];
    private static int checks;
    private static String digest;
    private interface Trial { void run() throws Exception; }

    private static void check(boolean ok, String reason) {
        if (!ok) throw new AssertionError(reason);
        checks++;
    }

    private static <T extends Exception> T reject(Class<T> type, Trial test) throws Exception {
        try {
            test.run();
        } catch (Exception e) {
            if (!type.isInstance(e)) throw e;
            checks++;
            return type.cast(e);
        }
        throw new AssertionError("Expected " + type.getSimpleName());
    }

    private static LanTransfer transfer() { return new LanTransfer(DIGITS); }
    private static byte[] ip(String text) { return LanTransfer.address(text); }
    private static boolean same(String local, int bits, String remote) {
        return LanTransfer.sameSubnet(ip(local), bits, ip(remote));
    }

    private static void addresses() throws Exception {
        for (String pin : new String[]{null, "", DIGITS.substring(1), DIGITS + "1", "x" + DIGITS.substring(1)})
            reject(IllegalArgumentException.class, () -> new LanTransfer(pin));
        for (String s : new String[]{"10.0.0.1", "172.16.0.2", "172.31.255.254", "192.168.0.2"})
            check(ip(s).length == 4, "private address");
        for (String s : new String[]{null, "", "localhost", "::1", "127.0.0.1", "0.0.0.0", "172.15.0.1",
                "172.32.0.1", "192.169.0.1", "192.0.2.42", "169.254.0.1", "224.0.0.1", "10.0.1",
                "10.0.0.256", "10.0.0.01", "10.0.0.-1", "10.0.0.2:443", "10.0.0.2/", "10.0.0.2\n"})
            reject(IllegalArgumentException.class, () -> ip(s));
        String local = "192.168.1.134";
        check(same(local, 25, "192.168.1.252"), "same /25");
        for (String host : new String[]{local, "192.168.1.128", "192.168.1.255", "192.168.1.126", "192.168.0.134"})
            check(!same(local, 25, host), "self, network, broadcast, or other subnet");
        check(same(local, 31, "192.168.1.135"), "point-to-point network");
        check(same("172.16.0.3", 12, "172.31.1.2"), "non-byte prefix");
        for (int bits : new int[]{-1, 0, 32, 33})
            check(!same(local, bits, "192.168.1.135"), "invalid prefix");
        check(!LanTransfer.sameSubnet(new byte[16], 24, ip(local)), "IPv6 interface");
    }

    private static void streams() throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        List<Long> updates = new ArrayList<>();
        transfer().verifiedCopy(new ByteArrayInputStream(DATA), out, DATA.length, digest, updates::add);
        check(Arrays.equals(out.toByteArray(), DATA), "full, unmodified contents");
        check(updates.size() >= 2 && updates.get(updates.size() - 1) == DATA.length, "final progress");
        for (int i = 1; i < updates.size(); i++) check(updates.get(i) > updates.get(i-1), "monotone progress");
        byte[] tampered = DATA.clone();
        tampered[tampered.length - 1] ^= 1;
        reject(LanTransfer.Failure.class, () -> transfer().verifiedCopy(new ByteArrayInputStream(tampered),
                OutputStream.nullOutputStream(), DATA.length, digest, n -> {}));
        reject(LanTransfer.Failure.class, () -> transfer().verifiedCopy(new ByteArrayInputStream(DATA),
                OutputStream.nullOutputStream(), DATA.length + 1L, digest, n -> {}));
        out.reset();
        reject(LanTransfer.Failure.class, () -> transfer().verifiedCopy(new ByteArrayInputStream(DATA),
                out, DATA.length - 1L, digest, n -> {}));
        check(out.size() <= DATA.length - 1, "excess not written");
        LanTransfer interrupted = transfer();
        out.reset();
        reject(InterruptedIOException.class, () -> interrupted.verifiedCopy(new ByteArrayInputStream(DATA),
                out, DATA.length, digest, n -> interrupted.cancel()));
        check(out.size() > 0 && out.size() < DATA.length, "cancel during write");
        LanTransfer atEnd = transfer();
        reject(InterruptedIOException.class, () -> atEnd.verifiedCopy(new ByteArrayInputStream(DATA),
                OutputStream.nullOutputStream(), DATA.length, digest, n -> { if (n == DATA.length) atEnd.cancel(); }));
    }

    // No URL is opened. All reads use in-memory data, and any attempt to connect fails the test.
    private static final class Fake extends HttpsURLConnection {
        final int status;
        final long length;
        boolean read, closed;
        Fake(int status, long length) throws Exception {
            super(new URL("https://192.0.2.1/"));
            this.status = status;
            this.length = length;
        }
        public void connect() { throw new AssertionError("no network"); }
        public void disconnect() { closed = true; }
        public boolean usingProxy() { return false; }
        public int getResponseCode() { return status; }
        public long getContentLengthLong() { return length; }
        public InputStream getInputStream() { read = true; return new ByteArrayInputStream(DATA); }
        public String getCipherSuite() { return "test"; }
        public Certificate[] getLocalCertificates() { return null; }
        public Certificate[] getServerCertificates() { return null; }
    }

    private static void responses(Path root) throws Exception {
        File file = root.resolve("download").toFile();
        for (int status : new int[]{301, 307, 403, 429, 500, 206, 200}) {
            Fake fake = new Fake(status, status == 200 ? -1 : DATA.length);
            LanTransfer.Failure e = reject(LanTransfer.Failure.class,
                    () -> transfer().receive(fake, file, DATA.length, digest, n -> {}));
            check(fake.closed && !fake.read && !file.exists(), "reject before opening output");
            if (status == 403) check(e.getMessage().contains("配对码"), "pairing feedback");
            if (status == 429) check(e.getMessage().contains("重试"), "rate limit feedback");
        }
        Fake ok = new Fake(200, DATA.length);
        transfer().receive(ok, file, DATA.length, digest, n -> {});
        check(ok.closed && ok.read && Arrays.equals(DATA, Files.readAllBytes(file.toPath())), "accepted 200");
        check(!ok.getInstanceFollowRedirects() && !ok.getUseCaches(), "no redirect or cache");
        check("identity".equals(ok.getRequestProperty("Accept-Encoding")), "identity encoding");
        check(DIGITS.substring(10).equals(ok.getRequestProperty("X-LiveBook-Code")), "only pairing suffix");
        Fake cancelled = new Fake(200, DATA.length);
        LanTransfer t = transfer();
        t.cancel();
        reject(InterruptedIOException.class, () -> t.receive(cancelled, file, DATA.length, digest, n -> {}));
        check(cancelled.closed && !cancelled.read, "cancel before opening body");
    }

    private static void tracks(Path root) throws Exception {
        Path pack = Files.write(root.resolve("pack"), DATA);
        Path base = Files.createDirectory(root.resolve("output"));
        File dir = base.toFile();
        String name = "voice/part-A_1/words_p15.wav";
        try (RandomAccessFile in = new RandomAccessFile(pack.toFile(), "r")) {
            LanTransfer t = transfer();
            t.track(in, dir, name, 74, 70001);
            reject(IOException.class, () -> t.track(in, dir, name, 0, 44));
            check(Arrays.equals(Files.readAllBytes(base.resolve(name)), Arrays.copyOfRange(DATA, 74, 70075)), "bounded slice and no overwrite");
            String last = "voice/part2/p1.wav";
            t.track(in, dir, last, DATA.length - 44L, 44);
            check(Arrays.equals(Files.readAllBytes(base.resolve(last)), Arrays.copyOfRange(DATA, DATA.length - 44, DATA.length)), "last slice");
            for (String bad : new String[]{"../p1.wav", "voice/../p1.wav", "voice/a/../../p1.wav", "/voice/a/p1.wav",
                    "voice/a\\b/p1.wav", "voice/a/p0.wav", "voice/a/p3.txt", "voice/a/p3.wav.bak"})
                reject(IOException.class, () -> t.track(in, dir, bad, 0, 44));
            for (long[] range : new long[][]{{-1,44},{0,-1},{0,43},{DATA.length-43,44},{Long.MAX_VALUE,44},{50,Long.MAX_VALUE}})
                reject(IOException.class, () -> t.track(in, dir, "voice/a/p4.wav", range[0], range[1]));
            check(!Files.exists(base.resolve("voice/a/p4.wav")), "invalid slice not written");
            LanTransfer cancelled = transfer();
            cancelled.cancel();
            reject(InterruptedIOException.class, () -> cancelled.track(in, dir, "voice/a/p7.wav", 3, 100));
            check(!Files.exists(base.resolve("voice/a/p7.wav")), "cancel before creating a partial track");
            Path outside = Files.createDirectory(root.resolve("outside"));
            Files.createSymbolicLink(base.resolve("voice/link"), outside);
            reject(IOException.class, () -> t.track(in, dir, "voice/link/p1.wav", 0, 44));
            check(!Files.exists(outside.resolve("p1.wav")), "no symlink escape");
            Path second = Files.createDirectory(root.resolve("second"));
            Files.createSymbolicLink(second.resolve("voice"), outside);
            reject(IOException.class, () -> t.track(in, second.toFile(), "voice/extra/p2.wav", 0, 44));
            check(!Files.exists(outside.resolve("extra")), "no intermediate directory outside destination");
        }
    }

    public static void main(String[] args) throws Exception {
        new Random(123).nextBytes(DATA);
        StringBuilder hex = new StringBuilder();
        for (byte b : MessageDigest.getInstance("SHA-256").digest(DATA))
            hex.append(String.format(Locale.ROOT, "%02x", b & 255));
        digest = hex.toString();
        Path root = Files.createTempDirectory("livebook-transfer-test-");
        try {
            addresses();
            streams();
            responses(root);
            tracks(root);
            System.out.println("LanTransferTest OK: " + checks + " checks");
        } finally {
            try (java.util.stream.Stream<Path> paths = Files.walk(root)) {
                for (Path f : (Iterable<Path>) paths.sorted(Comparator.reverseOrder())::iterator) Files.delete(f);
            }
        }
    }
}
