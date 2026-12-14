import java.awt.*;
import java.awt.geom.*;
import java.awt.image.BufferedImage;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.Locale;
import javax.imageio.ImageIO;

// Run with Java 11+ in source-file mode. Standard input is UTF-8 id<TAB>title.
public class Covers {
    static final Color PAPER = new Color(0xfff6df);
    static final String[] FONTS = {
        "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC",
        "Source Han Sans SC", "WenQuanYi Zen Hei", "SansSerif"
    };

    static Font chooseFont(String title) {
        for (String family : FONTS) {
            Font f = new Font(family, Font.BOLD, 48);
            if (f.canDisplayUpTo("活页课本" + title) == -1) return f;
        }
        throw new IllegalStateException("缺少中文字体，生成封面需要可显示教材标题的字体，如 Noto Sans CJK SC。");
    }

    static int[] palette(String subject) {
        switch (subject) {
            case "物理": return new int[]{0x174d78, 0x8dcbe4, 0xffb44f};
            case "化学": return new int[]{0x633f85, 0xcbb2ec, 0xffb585};
            case "地理": return new int[]{0x116356, 0x89d7bd, 0xffc973};
            case "数学": return new int[]{0x963b37, 0xf2aaa1, 0xffd373};
            default: return new int[]{0x974521, 0xffc990, 0xa5ddd6};
        }
    }

    static void label(Graphics2D g, Font font, String text, int x, int y, int width) {
        double w = font.getStringBounds(text, g.getFontRenderContext()).getWidth();
        if (w > width) font = font.deriveFont((float)(font.getSize2D() * width / w));
        g.setFont(font);
        g.drawString(text, x - g.getFontMetrics().stringWidth(text) / 2, y);
    }

    static void dot(Graphics2D g, int x, int y, int r, Color c) {
        g.setColor(c);
        g.fillOval(x - r, y - r, r * 2, r * 2);
    }

    static void illustration(Graphics2D g, String subject, Color light, Color accent) {
        g.translate(312, 574);
        g.setStroke(new BasicStroke(5));
        switch (subject) {
            case "地理":
                g.rotate(-0.34);
                g.setColor(light);
                for (int r : new int[]{61, 135}) g.drawOval(-r, -188, 2 * r, 376);
                g.setColor(PAPER);
                g.drawOval(-188, -188, 376, 376);
                for (int y : new int[]{-118, -64, 0, 64, 118}) {
                    int w = (int)Math.sqrt(188 * 188 - y * y);
                    g.drawOval(-w, y - 25, 2 * w, 50);
                }
                dot(g, 144, -137, 38, accent);
                break;
            case "物理":
                g.setColor(light);
                for (int i = 0; i < 3; i++) {
                    g.drawOval(-227, -74, 454, 148);
                    g.rotate(Math.PI / 3);
                }
                dot(g, 0, 0, 43, accent);
                for (int i = 0; i < 3; i++) {
                    dot(g, -227, 0, 15, PAPER);
                    g.rotate(2 * Math.PI / 3);
                }
                break;
            case "化学":
                g.setStroke(new BasicStroke(12));
                for (int[] p : new int[][]{{-146,99,43},{135,121,55},{37,-164,66},{-159,-109,28}}) {
                    g.setColor(light);
                    g.drawLine(0, 0, p[0], p[1]);
                    dot(g, p[0], p[1], p[2], PAPER);
                }
                dot(g, 0, 0, 86, accent);
                break;
            case "数学":
                for (int i = 0; i < 13; i++) {
                    int a = 162 - i * 10;
                    g.rotate(0.115);
                    g.setColor(i % 3 == 0 ? PAPER : light);
                    g.drawRect(-a, -a, 2 * a, 2 * a);
                }
                dot(g, 0, 0, 27, accent);
                break;
            default:
                for (int side : new int[]{-1, 1}) {
                    int x = side * 70, y = side * 52;
                    dot(g, x, y, 134, side > 0 ? accent : light);
                    g.fillPolygon(new int[]{x, x + side * 117, x + side * 87},
                                  new int[]{y + 86, y + 155, y + 50}, 3);
                }
                g.setColor(new Color(0x632b21));
                label(g, new Font("Serif", Font.BOLD, 118), "Aa", 70, 83, 210);
        }
    }

    static byte[] render(String title, int width) throws IOException {
        String[] parts = title.split("\\s+", 2);
        String subject = parts[0], volume = parts.length == 2 ? parts[1] : "";
        Font font = chooseFont(title);
        int[] colors = palette(subject);
        Color light = new Color(colors[1]), accent = new Color(colors[2]);
        BufferedImage image = new BufferedImage(width, width * 7 / 5, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = image.createGraphics();
        try {
            g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
            g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
            g.scale(width / 600.0, width / 600.0);
            g.setColor(new Color(colors[0]));
            g.fillRect(0, 0, 600, 840);
            g.setColor(new Color(0, 0, 0, 41));
            g.fillRect(0, 0, 26, 840);
            g.setColor(light);
            g.fillRect(29, 0, 2, 840);
            g.fillRect(67, 84, 490, 3);
            g.setColor(accent);
            g.fillRect(500, 0, 57, 66);
            g.setColor(PAPER);
            g.setFont(new Font("SansSerif", Font.BOLD, 26));
            g.drawString("LIVEBOOK", 68, 60);
            label(g, font.deriveFont(144f), subject, 312, 243, 482);
            if (font.getStringBounds(volume, g.getFontRenderContext()).getWidth() <= 482) {
                label(g, font, volume, 312, 321, 482);
            } else {
                int split = volume.offsetByCodePoints(0, (volume.codePointCount(0, volume.length()) + 1) / 2);
                label(g, font.deriveFont(35f), volume.substring(0, split), 312, 299, 482);
                label(g, font.deriveFont(35f), volume.substring(split), 312, 343, 482);
            }
            illustration(g, subject, light, accent);
        } finally {
            g.dispose();
        }
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        if (!ImageIO.write(image, "jpeg", out)) throw new IOException("JPEG encoder unavailable");
        return out.toByteArray();
    }

    static Path directory(Path dir) throws IOException {
        if (!Files.exists(dir, LinkOption.NOFOLLOW_LINKS)) Files.createDirectory(dir);
        if (!Files.isDirectory(dir, LinkOption.NOFOLLOW_LINKS))
            throw new IOException("Cover output must be a directory, not a link");
        return dir;
    }

    public static void main(String[] args) throws IOException {
        if (args.length != 1) throw new IllegalArgumentException("Usage: java mobile/Covers.java <output directory>");
        Path root = Paths.get(args[0]).toAbsolutePath().normalize();
        if (root.getParent() == null || !root.getParent().toRealPath().equals(root.getParent()))
            throw new IOException("Use a dedicated output directory without symbolic links");
        directory(root);
        ImageIO.setUseCache(false);
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
        String line;
        while ((line = in.readLine()) != null) {
            String[] row = line.split("\t", -1);
            if (row.length != 2 || !row[0].matches("[a-zA-Z0-9_-]+") || row[1].isBlank())
                throw new IllegalArgumentException("Expected a valid book id and a title separated by one tab");
            Path book = directory(root.resolve(row[0]));
            for (String size : new String[]{"lo", "mid", "hi"}) {
                Path jpg = directory(book.resolve(size)).resolve("000.jpg");
                if (Files.exists(jpg, LinkOption.NOFOLLOW_LINKS)) {
                    if (!Files.isRegularFile(jpg, LinkOption.NOFOLLOW_LINKS))
                        throw new IOException("Cover target is not a regular file");
                    continue;
                }
                int width = size.equals("lo") ? 225 : size.equals("mid") ? 375 : 750;
                Files.write(jpg, render(row[1].strip(), width), StandardOpenOption.CREATE_NEW);
            }
        }
    }
}
