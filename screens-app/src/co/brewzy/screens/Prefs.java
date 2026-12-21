package co.brewzy.screens;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;

final class Prefs {
    static final String DEFAULT_ADDRESS = "therefillcafe.com";

    private static SharedPreferences sp(Context c) {
        return c.getSharedPreferences("screens", Context.MODE_PRIVATE);
    }

    /** The full page the TV opens, or null before the café address is set. */
    static String url(Context c) { return sp(c).getString("url", null); }
    static void setUrl(Context c, String u) { sp(c).edit().putString("url", u).commit(); }

    static boolean autostart(Context c) { return sp(c).getBoolean("autostart", true); }
    static void setAutostart(Context c, boolean on) { sp(c).edit().putBoolean("autostart", on).commit(); }

    /** "therefillcafe.com" -> "https://therefillcafe.com/tv"; a typed path such as /tv/2 is kept. */
    static String normalize(String typed) {
        String s = typed == null ? "" : typed.trim();
        if (s.isEmpty()) return null;
        if (!s.matches("(?i)^https?://.*")) s = "https://" + s;
        Uri u = Uri.parse(s);
        if (u.getHost() == null || !(u.getHost().contains(".") || u.getHost().equals("localhost"))) return null;
        String path = u.getPath();
        if (path == null || path.isEmpty() || path.equals("/")) s = s.replaceAll("/+$", "") + "/tv";
        return s;
    }

    /** For the menu: "therefillcafe.com/tv". */
    static String pretty(String url) {
        return url == null ? "" : url.replaceFirst("(?i)^https?://", "");
    }

    private Prefs() { }
}
