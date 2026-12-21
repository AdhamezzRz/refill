package co.brewzy.screens;

import android.content.Context;
import android.os.StatFs;
import android.util.Log;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

/**
 * Keeps the menu videos on the TV itself. The first time a video plays it streams as usual while a copy downloads
 * in the background; from then on every loop plays from the TV's own storage, so a slow or busy Wi-Fi never makes
 * the video pause or stutter. Only the newest two videos are kept. LocalVideos hands the saved copies to the page.
 */
final class VideoCache {
    private static final String TAG = "BrewzyScreens";
    private static final int KEEP = 2;
    private final File dir;
    private final Set<String> loading = new HashSet<>();

    VideoCache(Context c) {
        dir = new File(c.getFilesDir(), "videos");
        dir.mkdirs();
        // a download cut short last time is picked up where it stopped (see fetch); one older than a day is dropped
        for (File f : list()) if (f.getName().endsWith(".part") && System.currentTimeMillis() - f.lastModified() > 86_400_000L) f.delete();
    }

    /** the saved copy of this video, or null; the first time, a copy starts downloading in the background */
    File saved(String url) {
        if (url == null || !url.matches("(?i)^https?://.+\\.mp4(\\?.*)?$")) return null;
        File f = fileFor(url);
        if (f.isFile()) { f.setLastModified(System.currentTimeMillis()); return f; }
        fetch(url, f);
        return null;
    }

    File dir() { return dir; }

    private File fileFor(String url) {
        try {
            byte[] d = MessageDigest.getInstance("SHA-1").digest(url.getBytes("UTF-8"));
            StringBuilder b = new StringBuilder();
            for (int i = 0; i < 10; i++) b.append(String.format("%02x", d[i]));
            return new File(dir, b + ".mp4");
        } catch (Exception e) {
            return new File(dir, Integer.toHexString(url.hashCode()) + ".mp4");
        }
    }

    private void fetch(final String url, final File f) {
        synchronized (loading) { if (!loading.add(url)) return; }
        new Thread(() -> {
            File part = new File(f.getPath() + ".part");
            // a dropped Wi-Fi connection only pauses the copy: it carries on from where it stopped, a few times over
            for (int attempt = 0; attempt < 12 && !f.isFile(); attempt++) {
                try {
                    long have = part.isFile() ? part.length() : 0;
                    HttpURLConnection c = open(url, 0, have);
                    boolean resumed = c.getResponseCode() == 206;
                    if (!resumed) have = 0;
                    long total = resumed ? total(c, have) : c.getContentLengthLong();
                    if (total > 0 && new StatFs(dir.getPath()).getAvailableBytes() < total * 2 + 200L * 1024 * 1024) {
                        Log.w(TAG, "not enough room on the TV to keep the video; it keeps streaming");
                        c.disconnect(); part.delete(); break;
                    }
                    try (InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(part, resumed)) {
                        byte[] buf = new byte[64 * 1024]; int n;
                        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                    } finally { c.disconnect(); }
                    if (total > 0 && part.length() != total) throw new IOException("have " + part.length() + " of " + total + " bytes");
                    if (!part.renameTo(f)) throw new IOException("could not keep the file");
                    Log.i(TAG, "video saved on the TV: " + f.getName() + " (" + (f.length() >> 20) + " MB)");
                    tidy(f);
                } catch (Exception e) {
                    Log.w(TAG, "video copy paused (" + e.getMessage() + "); carrying on in a moment");
                    try { Thread.sleep(5_000L * (attempt + 1)); } catch (InterruptedException x) { break; }
                }
            }
            synchronized (loading) { loading.remove(url); }
        }, "video-copy").start();
    }

    /** follows the redirect from GitHub's release link to its file host */
    private static HttpURLConnection open(String url, int hops, long from) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        if (from > 0) c.setRequestProperty("Range", "bytes=" + from + "-");
        c.setInstanceFollowRedirects(false);
        c.setConnectTimeout(20_000);
        c.setReadTimeout(60_000);
        c.setRequestProperty("User-Agent", "BrewzyScreens");
        int code = c.getResponseCode();
        if (code >= 300 && code < 400 && hops < 5) {
            String to = c.getHeaderField("Location");
            c.disconnect();
            return open(new URL(new URL(url), to).toString(), hops + 1, from);
        }
        if (code != 200 && code != 206) { c.disconnect(); throw new IOException("HTTP " + code); }
        return c;
    }

    /** the whole file's size from "Content-Range: bytes 100-999/1000" */
    private static long total(HttpURLConnection c, long have) {
        String r = c.getHeaderField("Content-Range");
        try { return Long.parseLong(r.substring(r.lastIndexOf('/') + 1).trim()); }
        catch (Exception e) { long n = c.getContentLengthLong(); return n > 0 ? have + n : -1; }
    }

    private void tidy(File keep) {
        File[] all = list();
        Arrays.sort(all, (a, b) -> Long.compare(b.lastModified(), a.lastModified()));
        int kept = 0;
        for (File f : all) {
            if (!f.getName().endsWith(".mp4")) continue;
            if (f.equals(keep) || kept < KEEP - 1) { if (!f.equals(keep)) kept++; continue; }
            f.delete();
        }
    }

    private File[] list() { File[] a = dir.listFiles(); return a == null ? new File[0] : a; }
}
