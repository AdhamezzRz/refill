package co.brewzy.screens;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Opens the screen when the TV or box powers on (unless turned off in the app's menu). */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        KeeperService.closedByHand = false;
        KeeperService.start(ctx);   // keeps the menu up when the TV wakes from standby, and after someone leaves it
        if (!Prefs.autostart(ctx)) return;
        if (Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction()) && Prefs.url(ctx) == null) return;
        Intent open = new Intent(ctx, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
        try { ctx.startActivity(open); } catch (Exception ignored) { }
    }
}
