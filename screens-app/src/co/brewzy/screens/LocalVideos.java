package co.brewzy.screens;

import android.util.Log;
import android.webkit.JavascriptInterface;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;

/**
 * Plays the menu videos from the TV's own storage. A tiny web server on this TV only (127.0.0.1) hands the saved
 * copies to the TV page, which asks for them through window.BrewzyScreensApp.local(url) (Brewzy's tv.js). The page's
 * own video player then reads the file like any video, with seeking, so it plays as smoothly as from the internet
 * but never waits for the Wi-Fi.
 */
final class LocalVideos {
    private static final String TAG = "BrewzyScreens";
    private final VideoCache cache;
    private final String token;
    private volatile int port;

    LocalVideos(VideoCache cache) {
        this.cache = cache;
        byte[] b = new byte[12]; new SecureRandom().nextBytes(b);
        StringBuilder t = new StringBuilder(); for (byte x : b) t.append(String.format("%02x", x));
        token = t.toString();
        Thread th = new Thread(this::serve, "local-videos"); th.setDaemon(true); th.start();
    }

    /** for the page: the address of the saved copy, or "" while it is still being saved (then play from the internet) */
    @JavascriptInterface public String local(String url) {
        File f = cache.saved(url);
        return f != null && port > 0 ? "http://127.0.0.1:" + port + "/v/" + token + "/" + f.getName() : "";
    }

    private void serve() {
        try (ServerSocket ss = new ServerSocket(0, 16, InetAddress.getByName("127.0.0.1"))) {
            port = ss.getLocalPort();
            while (true) {
                final Socket s = ss.accept();
                new Thread(() -> answer(s), "local-video").start();
            }
        } catch (IOException e) {
            Log.w(TAG, "local video server stopped: " + e);
            port = 0;
        }
    }

    private void answer(Socket s) {
        try (Socket sock = s; InputStream in = sock.getInputStream(); OutputStream out = sock.getOutputStream()) {
            sock.setSoTimeout(30_000);
            String head = readHead(in);
            if (head == null) return;
            String[] lines = head.split("\r\n");
            String[] req = lines[0].split(" ");
            String range = null;
            for (int i = 1; i < lines.length; i++) {
                int c = lines[i].indexOf(':');
                if (c > 0 && lines[i].substring(0, c).trim().equalsIgnoreCase("range")) range = lines[i].substring(c + 1).trim();
            }
            String pre = "/v/" + token + "/";
            boolean head_ = req.length > 1 && req[0].equals("HEAD");
            if (req.length < 2 || !(req[0].equals("GET") || head_) || !req[1].startsWith(pre)) { reply(out, "404 Not Found", "", 0); return; }
            String name = req[1].substring(pre.length());
            if (!name.matches("[0-9a-f]{1,40}\\.mp4")) { reply(out, "404 Not Found", "", 0); return; }
            File f = new File(cache.dir(), name);
            if (!f.isFile()) { reply(out, "404 Not Found", "", 0); return; }
            long size = f.length(), from = 0, to = size - 1;
            boolean partial = false;
            if (range != null && range.startsWith("bytes=")) {
                try {
                    String[] p = range.substring(6).split(",")[0].trim().split("-", -1);
                    if (p[0].isEmpty()) from = Math.max(0, size - Long.parseLong(p[1]));
                    else { from = Long.parseLong(p[0]); if (p.length > 1 && !p[1].isEmpty()) to = Math.min(size - 1, Long.parseLong(p[1])); }
                    partial = true;
                } catch (Exception e) { from = 0; to = size - 1; }
            }
            if (from >= size || from > to) { reply(out, "416 Range Not Satisfiable", "Content-Range: bytes */" + size + "\r\n", 0); return; }
            long len = to - from + 1;
            reply(out, partial ? "206 Partial Content" : "200 OK",
                    "Content-Type: video/mp4\r\nAccept-Ranges: bytes\r\n" + (partial ? "Content-Range: bytes " + from + "-" + to + "/" + size + "\r\n" : ""), len);
            if (head_) return;
            try (RandomAccessFile raf = new RandomAccessFile(f, "r")) {
                raf.seek(from);
                byte[] buf = new byte[256 * 1024];
                while (len > 0) {
                    int n = raf.read(buf, 0, (int) Math.min(buf.length, len));
                    if (n <= 0) break;
                    out.write(buf, 0, n); len -= n;
                }
                out.flush();
            }
        } catch (IOException ignored) {
            // the player closed the connection (it does that when it seeks or has enough)
        }
    }

    private static void reply(OutputStream out, String status, String headers, long len) throws IOException {
        String h = "HTTP/1.1 " + status + "\r\n" + headers + "Content-Length: " + len + "\r\n"
                + "Access-Control-Allow-Origin: *\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n";
        out.write(h.getBytes(StandardCharsets.US_ASCII));
    }

    private static String readHead(InputStream in) throws IOException {
        StringBuilder b = new StringBuilder();
        int c, n = 0;
        while ((c = in.read()) != -1 && n++ < 16384) {
            b.append((char) c);
            if (b.length() >= 4 && b.substring(b.length() - 4).equals("\r\n\r\n")) return b.toString();
        }
        return null;
    }
}
