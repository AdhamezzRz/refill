package co.brewzy.screens;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.net.ConnectivityManager;
import android.net.Network;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.util.Log;

/**
 * Keeps the menu on the TV without anyone touching the remote:
 *  - when the TV wakes from standby (most TVs never really power off, so "boot" alone is not enough),
 *  - when the Wi-Fi comes back,
 *  - and a few minutes after someone leaves the menu for another app (the time is set in the app's menu).
 * It runs as a quiet foreground service so Android keeps it alive. On Android 10 and newer, opening an
 * app from the background needs the "Display over other apps" permission (see MainActivity).
 */
public class KeeperService extends Service {
    private static final String TAG = "BrewzyScreens";
    private static final String CHANNEL = "keeper";
    private static final long TICK_MS = 30_000;

    /** set by MainActivity: is the menu on screen right now, and when was it last left */
    static volatile boolean inFront;
    static volatile long leftAt;
    /** "Close Brewzy Screens" from the menu: leave it closed until the TV is next turned on */
    static volatile boolean closedByHand;

    private final Handler ui = new Handler(Looper.getMainLooper());
    private BroadcastReceiver wake;
    private ConnectivityManager.NetworkCallback net;
    private long wokeAt;

    static void start(Context c) {
        if (Prefs.url(c) == null) return;
        Intent i = new Intent(c, KeeperService.class);
        try {
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
        } catch (Exception e) { Log.w(TAG, "keeper not started: " + e); }
    }

    /** can this app put itself in front from the background? */
    static boolean mayOpen(Context c) {
        return Build.VERSION.SDK_INT < 29 || Settings.canDrawOverlays(c);
    }

    static void open(Context c, String why) {
        if (Prefs.url(c) == null || inFront) return;
        Log.i(TAG, "opening the menu: " + why);
        Intent open = new Intent(c, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
        try { c.startActivity(open); } catch (Exception e) { Log.w(TAG, "could not open: " + e); }
    }

    private final Runnable tick = new Runnable() {
        @Override public void run() {
            ui.removeCallbacks(this);
            int mins = Prefs.backAfter(KeeperService.this);
            if (!inFront && !closedByHand && mins > 0 && leftAt > 0 && SystemClock.elapsedRealtime() - leftAt >= mins * 60_000L) {
                leftAt = SystemClock.elapsedRealtime();   // try again only after another full wait
                open(KeeperService.this, "nobody used the menu for " + mins + " min");
            }
            ui.postDelayed(this, TICK_MS);
        }
    };

    /** after the TV wakes, its home screen comes up a moment later and can cover us: open, then check again */
    private void onWake(String why) {
        closedByHand = false;
        wokeAt = SystemClock.elapsedRealtime();
        if (!Prefs.autostart(this)) return;
        for (long d : new long[] { 2500, 9000, 20000 }) ui.postDelayed(() -> open(this, why), d);
    }

    @Override public void onCreate() {
        super.onCreate();
        goForeground();
        wake = new BroadcastReceiver() {
            @Override public void onReceive(Context c, Intent i) { onWake("the TV woke up (" + i.getAction() + ")"); }
        };
        IntentFilter f = new IntentFilter(Intent.ACTION_SCREEN_ON);
        f.addAction(Intent.ACTION_USER_PRESENT);
        f.addAction("android.intent.action.DREAMING_STOPPED");   // the screensaver ended
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(wake, f, Context.RECEIVER_EXPORTED); else registerReceiver(wake, f);
        if (Build.VERSION.SDK_INT >= 24) {
            net = new ConnectivityManager.NetworkCallback() {
                @Override public void onAvailable(Network n) {
                    // Wi-Fi back within a few minutes of the TV waking: the menu should be up
                    if (Prefs.autostart(KeeperService.this) && !closedByHand && SystemClock.elapsedRealtime() - wokeAt < 5 * 60_000L)
                        ui.postDelayed(() -> open(KeeperService.this, "the Wi-Fi connected"), 1500);
                }
            };
            try { ((ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE)).registerDefaultNetworkCallback(net); }
            catch (Exception e) { net = null; }
        }
        wokeAt = SystemClock.elapsedRealtime();
        ui.postDelayed(tick, TICK_MS);
    }

    @Override public int onStartCommand(Intent intent, int flags, int id) {
        goForeground();
        return START_STICKY;
    }

    @SuppressWarnings("deprecation")
    private void goForeground() {
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm.getNotificationChannel(CHANNEL) == null) {
                NotificationChannel ch = new NotificationChannel(CHANNEL, "Keeps the menu on screen", NotificationManager.IMPORTANCE_MIN);
                ch.setShowBadge(false);
                nm.createNotificationChannel(ch);
            }
            b = new Notification.Builder(this, CHANNEL);
        } else {
            b = new Notification.Builder(this).setPriority(Notification.PRIORITY_MIN);
        }
        Notification n = b.setSmallIcon(R.mipmap.ic_launcher).setContentTitle("Brewzy Screens")
                .setContentText("Keeps the menu on this TV").setOngoing(true).build();
        try { startForeground(1, n); } catch (Exception e) { Log.w(TAG, "foreground refused: " + e); }
    }

    @Override public void onDestroy() {
        ui.removeCallbacksAndMessages(null);
        try { unregisterReceiver(wake); } catch (Exception ignored) { }
        if (net != null) try { ((ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE)).unregisterNetworkCallback(net); } catch (Exception ignored) { }
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent i) { return null; }
}
