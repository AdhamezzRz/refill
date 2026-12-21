package co.brewzy.screens;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.text.InputType;
import android.util.Log;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.webkit.CookieManager;
import android.net.http.SslError;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.SslErrorHandler;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

/**
 * Brewzy Screens: shows a café's TV page (for example https://therefillcafe.com/tv) full screen,
 * keeps the TV awake, keeps the pairing between restarts and recovers by itself from a lost
 * connection. The page does the rest: the 4-digit code, the videos, the sync.
 *
 * Menu (to change the address, reload or close): the remote's Menu key, holding OK,
 * or Back twice.
 */
public class MainActivity extends Activity {
    private static final String TAG = "BrewzyScreens";
    private static final int RETRY_MS = 10_000;
    private static final int INK = 0xFF1D1410, PAPER = 0xFFFFF7EC, ZING = 0xFFFF5A1F, MUTED = 0xFFB9A89C;

    private final Handler ui = new Handler(Looper.getMainLooper());
    private FrameLayout root;
    private WebView web;
    private TextView status;
    private String url;
    private boolean failed;
    private long lastBack;
    private LocalVideos videos;
    private android.net.ConnectivityManager.NetworkCallback net;

    private final Runnable retry = new Runnable() {
        @Override public void run() { if (web != null && url != null) { failed = false; web.loadUrl(url); } }
    };
    private final Runnable restart = new Runnable() {
        @Override public void run() { showScreen(); }
    };
    private final Runnable hideStatus = new Runnable() {
        @Override public void run() { status.setVisibility(View.GONE); }
    };

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                | WindowManager.LayoutParams.FLAG_FULLSCREEN
                | WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        root.setKeepScreenOn(true);
        setContentView(root);

        status = new TextView(this);
        status.setTextColor(PAPER);
        status.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        status.setPadding(dp(18), dp(10), dp(18), dp(10));
        status.setBackground(pill(0xCC1D1410));
        status.setVisibility(View.GONE);

        videos = new LocalVideos(new VideoCache(this));
        url = Prefs.url(this);
        if (url == null) showSetup(); else { showScreen(); KeeperService.start(this); }

        if (Build.VERSION.SDK_INT >= 24) {   // the Wi-Fi came back: try again now instead of waiting for the next retry
            net = new android.net.ConnectivityManager.NetworkCallback() {
                @Override public void onAvailable(android.net.Network n) { ui.post(() -> { if (failed) { ui.removeCallbacks(retry); ui.postDelayed(retry, 1500); } }); }
            };
            try { ((android.net.ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE)).registerDefaultNetworkCallback(net); }
            catch (Exception e) { net = null; }
        }
    }

    /* ---------------- the screen ---------------- */

    private void showScreen() {
        root.removeAllViews();
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        web.setKeepScreenOn(true);
        // no extra layer: the video goes straight to the TV's video chip, which keeps it smooth
        web.setFocusable(true);
        web.setFocusableInTouchMode(true);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        // the saved videos come from this TV itself (http://127.0.0.1, see LocalVideos) while the page is https
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        if (videos != null) web.addJavascriptInterface(videos, "BrewzyScreensApp");
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setTextZoom(100);
        s.setSupportZoom(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setUserAgentString(s.getUserAgentString() + " BrewzyScreens/" + version());

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(web, true);

        web.setWebChromeClient(new WebChromeClient() {
            /** Without this Android draws a grey "play" picture before each video starts. */
            @Override public Bitmap getDefaultVideoPoster() {
                return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, String u) { return false; }

            @Override public void onPageFinished(WebView v, String u) {
                Log.i(TAG, "finished " + u + (failed ? " (after an error)" : ""));
                if (!failed) { ui.removeCallbacks(retry); hint(null, 0); }
                CookieManager.getInstance().flush();
            }

            @SuppressWarnings("deprecation")
            @Override public void onReceivedError(WebView v, int code, String desc, String failingUrl) {
                if (Build.VERSION.SDK_INT < 23) offline();
            }

            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) offline();
            }

            @Override public void onReceivedHttpError(WebView v, WebResourceRequest r, WebResourceResponse e) {
                if (r.isForMainFrame() && e.getStatusCode() >= 500) offline();   // the server is restarting
            }

            @Override public void onReceivedSslError(WebView v, SslErrorHandler h, SslError e) {
                // Never accept a bad certificate. The usual cause on a TV is a wrong date after a power cut.
                h.cancel();
                Log.i(TAG, "secure connection failed: " + e.getPrimaryError());
                offline(e.getPrimaryError() == SslError.SSL_DATE_INVALID || e.getPrimaryError() == SslError.SSL_EXPIRED
                        || e.getPrimaryError() == SslError.SSL_NOTYETVALID
                        ? "Can't open " + Prefs.pretty(url) + " securely. Check the TV's date and time. Trying again…"
                        : "Can't open " + Prefs.pretty(url) + " securely. Trying again…");
            }

            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                // The page's engine crashed (usually low memory). Start a fresh one instead of closing.
                root.removeView(v); v.destroy(); web = null;
                ui.postDelayed(restart, 1000);
                return true;
            }
        });

        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(-2, -2, Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
        lp.bottomMargin = dp(28);
        root.addView(status, lp);

        failed = false;
        Log.i(TAG, "open " + url);
        hint("Opening " + Prefs.pretty(url) + " …", 0);
        web.loadUrl(url);
        web.requestFocus();
        immersive();
    }

    private void offline() {
        offline("No connection to " + Prefs.pretty(url) + ". Trying again in a few seconds…");
    }

    private void offline(String why) {
        Log.i(TAG, "offline, retrying " + url);
        failed = true;
        if (web != null) web.loadUrl("about:blank");
        hint(why, 0);
        ui.removeCallbacks(retry);
        ui.postDelayed(retry, RETRY_MS);
    }

    /** A small note at the bottom of the screen; ms = 0 keeps it until replaced. */
    private void hint(String text, int ms) {
        ui.removeCallbacks(hideStatus);
        if (text == null) { status.setVisibility(View.GONE); return; }
        status.setText(text);
        status.setVisibility(View.VISIBLE);
        if (ms > 0) ui.postDelayed(hideStatus, ms);
    }

    /* ---------------- first run: which café ---------------- */

    private void showSetup() {
        ui.removeCallbacks(retry);
        ui.removeCallbacks(restart);
        if (web != null) { root.removeView(web); web.destroy(); web = null; }
        root.removeAllViews();

        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER_HORIZONTAL);
        box.setPadding(dp(40), dp(32), dp(40), dp(32));
        box.setBackground(card());

        TextView title = new TextView(this);
        title.setText("Brewzy Screens");
        title.setTextColor(INK);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 30);
        title.setGravity(Gravity.CENTER);
        box.addView(title, new LinearLayout.LayoutParams(-1, -2));

        TextView sub = new TextView(this);
        sub.setText("Your café's web address");
        sub.setTextColor(0xFF4A3A31);
        sub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        sub.setPadding(0, dp(6), 0, dp(14));
        sub.setGravity(Gravity.CENTER);
        box.addView(sub, new LinearLayout.LayoutParams(-1, -2));

        final EditText field = new EditText(this);
        String current = Prefs.url(this);
        field.setText(current != null ? Prefs.pretty(current) : "");
        field.setHint(Prefs.EXAMPLE_ADDRESS);
        field.setHintTextColor(MUTED);
        field.setSingleLine(true);
        field.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        field.setImeOptions(EditorInfo.IME_ACTION_GO);
        field.setTextColor(INK);
        field.setTextSize(TypedValue.COMPLEX_UNIT_SP, 22);
        field.setGravity(Gravity.CENTER);
        field.setSelection(field.getText().length());
        box.addView(field, new LinearLayout.LayoutParams(-1, -2));

        Button go = new Button(this);
        go.setText("Start");
        go.setTextColor(Color.WHITE);
        go.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        android.graphics.drawable.StateListDrawable bg = new android.graphics.drawable.StateListDrawable();
        GradientDrawable focused = pill(0xFFD9430C);
        focused.setStroke(dp(4), INK);
        bg.addState(new int[] { android.R.attr.state_focused }, focused);
        bg.addState(new int[] { android.R.attr.state_pressed }, focused);
        bg.addState(new int[] { }, pill(ZING));
        go.setBackground(bg);
        go.setPadding(dp(36), dp(10), dp(36), dp(10));
        LinearLayout.LayoutParams glp = new LinearLayout.LayoutParams(-2, -2);
        glp.topMargin = dp(18);
        box.addView(go, glp);

        TextView help = new TextView(this);
        help.setText("Next, this TV shows a 4-digit code: type it in your back office under Screens.\n"
                + "To change this later: Menu key, hold OK, or Back twice.");
        help.setTextColor(0xFF7B6A5F);
        help.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        help.setGravity(Gravity.CENTER);
        help.setPadding(0, dp(18), 0, 0);
        box.addView(help, new LinearLayout.LayoutParams(-1, -2));

        View.OnClickListener start = new View.OnClickListener() {
            @Override public void onClick(View v) {
                String u = Prefs.normalize(field.getText().toString());
                if (u == null) { Toast.makeText(MainActivity.this, "Type your café's web address first", Toast.LENGTH_LONG).show(); field.requestFocus(); return; }
                Prefs.setUrl(MainActivity.this, u);
                url = u;
                showScreen();
                KeeperService.start(MainActivity.this);
                if (!KeeperService.mayOpen(MainActivity.this) && !Prefs.askedOverlay(MainActivity.this)) {
                    Prefs.setAskedOverlay(MainActivity.this);
                    ui.postDelayed(() -> askOverlay(), 1200);
                }
            }
        };
        go.setOnClickListener(start);
        field.setOnEditorActionListener((v, id, ev) -> { start.onClick(v); return true; });

        root.setBackgroundColor(0xFF2A1D16);
        root.addView(box, new FrameLayout.LayoutParams(dp(520), -2, Gravity.CENTER));
        if (field.getText().length() == 0) field.requestFocus(); else go.requestFocus();
        immersive();
    }

    /* ---------------- the menu ---------------- */

    private void showMenu() {
        final boolean auto = Prefs.autostart(this);
        final boolean needsOverlay = !KeeperService.mayOpen(this);
        final int back = Prefs.backAfter(this);
        final java.util.List<String> items = new java.util.ArrayList<>();
        items.add("Reload the screen");
        items.add("Change the café address  (" + Prefs.pretty(url) + ")");
        items.add("Open when the TV turns on: " + (auto ? "ON" : "OFF"));
        items.add("Back to the menu by itself: " + (back > 0 ? "after " + back + " min" : "never"));
        if (needsOverlay) items.add("Let it open by itself (one Android setting)");
        items.add("Close Brewzy Screens");

        new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                .setTitle("Brewzy Screens " + version())
                .setItems(items.toArray(new String[0]), (d, which) -> {
                    String pick = items.get(which);
                    if (pick.startsWith("Reload")) { if (web != null) web.reload(); else showScreen(); }
                    else if (pick.startsWith("Change")) showSetup();
                    else if (pick.startsWith("Open when")) {
                        Prefs.setAutostart(this, !auto);
                        hint("Open when the TV turns on: " + (!auto ? "ON" : "OFF"), 3000);
                    }
                    else if (pick.startsWith("Back to")) {
                        int next = back == 10 ? 30 : back == 30 ? 2 : back == 2 ? 0 : 10;
                        Prefs.setBackAfter(this, next);
                        hint(next > 0 ? "If someone opens another app, the menu comes back after " + next + " min" : "The menu stays closed if someone leaves it", 4000);
                    }
                    else if (pick.startsWith("Let it")) openOverlaySettings();
                    else if (pick.startsWith("Close")) { KeeperService.closedByHand = true; finishAndRemoveTask(); }
                })
                .setOnDismissListener(d -> immersive())
                .show();
    }

    /** once, after setup: Android 10+ needs one setting before an app may open itself when the TV wakes */
    private void askOverlay() {
        if (isFinishing() || KeeperService.mayOpen(this)) return;
        new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                .setTitle("Open the menu by itself?")
                .setMessage("So this TV shows the menu as soon as it is turned on, without the remote, Android needs one setting: "
                        + "\"Display over other apps\" for Brewzy Screens.\n\nOn the next page, turn it on for Brewzy Screens, then press Back.")
                .setPositiveButton("Open the setting", (d, w) -> openOverlaySettings())
                .setNegativeButton("Later", null)
                .setOnDismissListener(d -> immersive())
                .show();
    }

    private void openOverlaySettings() {
        String[] tries = { Settings.ACTION_MANAGE_OVERLAY_PERMISSION + "|pkg", Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Settings.ACTION_APPLICATION_DETAILS_SETTINGS + "|pkg" };
        for (String t : tries) {
            String[] p = t.split("\\|");
            Intent i = new Intent(p[0]);
            if (p.length > 1) i.setData(Uri.parse("package:" + getPackageName()));
            if (i.resolveActivity(getPackageManager()) == null) continue;
            try { startActivity(i); return; } catch (Exception ignored) { }
        }
        Toast.makeText(this, "On this TV: Settings → Apps → Special app access → Display over other apps → Brewzy Screens → On", Toast.LENGTH_LONG).show();
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        int k = e.getKeyCode();
        boolean onScreen = web != null && url != null;
        if (k == KeyEvent.KEYCODE_MENU || k == KeyEvent.KEYCODE_SETTINGS) {
            if (e.getAction() == KeyEvent.ACTION_UP && onScreen) showMenu();
            return true;
        }
        if (k == KeyEvent.KEYCODE_BACK && onScreen) {   // the screen never closes by accident
            if (e.getAction() == KeyEvent.ACTION_UP) {
                long now = SystemClock.uptimeMillis();
                if (now - lastBack < 2500) { lastBack = 0; showMenu(); }
                else { lastBack = now; hint("Press Back again for the menu", 2500); }
            }
            return true;
        }
        if ((k == KeyEvent.KEYCODE_DPAD_CENTER || k == KeyEvent.KEYCODE_ENTER) && onScreen) {
            if (e.getAction() == KeyEvent.ACTION_DOWN && e.getRepeatCount() == 0) e.startTracking();
            if (e.getAction() == KeyEvent.ACTION_DOWN && e.getRepeatCount() > 0 && (e.getFlags() & KeyEvent.FLAG_LONG_PRESS) != 0) {
                showMenu();
                return true;
            }
        }
        if (k == KeyEvent.KEYCODE_BACK && url != null && web == null && e.getAction() == KeyEvent.ACTION_UP) {
            showScreen();   // Back on the address page returns to the screen
            return true;
        }
        return super.dispatchKeyEvent(e);
    }

    /* ---------------- life cycle ---------------- */

    @Override protected void onResume() {
        super.onResume();
        KeeperService.inFront = true;
        KeeperService.closedByHand = false;
        if (web != null) { web.onResume(); web.resumeTimers(); }
        immersive();
    }

    @Override protected void onPause() {
        CookieManager.getInstance().flush();
        super.onPause();
    }

    @Override protected void onStop() {
        KeeperService.inFront = false;
        KeeperService.leftAt = SystemClock.elapsedRealtime();
        super.onStop();
    }

    @Override public void onWindowFocusChanged(boolean has) {
        super.onWindowFocusChanged(has);
        if (has) immersive();
    }

    @Override protected void onDestroy() {
        ui.removeCallbacksAndMessages(null);
        if (net != null) try { ((android.net.ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE)).unregisterNetworkCallback(net); } catch (Exception ignored) { }
        if (web != null) { web.destroy(); web = null; }
        super.onDestroy();
    }

    /* ---------------- helpers ---------------- */

    @SuppressWarnings("deprecation")
    private void immersive() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }

    private String version() {
        try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; }
        catch (Exception e) { return "1"; }
    }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    private GradientDrawable pill(int color) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(color);
        g.setCornerRadius(dp(999));
        return g;
    }

    private GradientDrawable card() {
        GradientDrawable g = new GradientDrawable();
        g.setColor(PAPER);
        g.setCornerRadius(dp(20));
        g.setStroke(dp(2), INK);
        return g;
    }
}
