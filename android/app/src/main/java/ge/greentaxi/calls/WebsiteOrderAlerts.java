package ge.greentaxi.calls;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.os.Build;
import android.os.SystemClock;
import android.provider.Settings;

import org.json.JSONObject;

import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;

/** A separate queue for booking alerts so a slow poll cannot delay a call event. */
final class WebsiteOrderAlerts {
    private static final String LEGACY_CHANNEL = "greentaxi_website_bookings";
    private static final String CHANNEL = "greentaxi_website_bookings_system_tone";
    private static final String SILENT_GROUP = "greentaxi_website_bookings_quiet";
    static final String EVENT_PREFS = "website_order_alert_events";
    static final String EVENT_KEY = "last_observed_pending";
    private static final int NOTIFICATION_ID = 17;
    private static final int POLL_SECONDS = 15;
    private final Context context;
    private final AppSettings settings;
    private final BooleanSupplier networkAvailable;
    private final ScheduledExecutorService poller = Executors.newSingleThreadScheduledExecutor();
    private volatile boolean stopped;
    // Only the polling thread touches its backoff state.
    private long retryAt;
    private long backoffSeconds;
    private AppSettings.Binding failedBinding;

    WebsiteOrderAlerts(Context context, AppSettings settings, BooleanSupplier networkAvailable) {
        this.context = context.getApplicationContext();
        this.settings = settings;
        this.networkAvailable = networkAvailable;
    }

    static NotificationChannel bookingChannel(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        NotificationChannel existing = manager.getNotificationChannel(CHANNEL);
        if (existing != null) return existing;
        // Android makes a channel's sound immutable. Keep an explicitly blocked
        // legacy channel until the operator enables it again in system settings.
        NotificationChannel previous = manager.getNotificationChannel(LEGACY_CHANNEL);
        if (previous != null && previous.getImportance() == NotificationManager.IMPORTANCE_NONE) return previous;
        int importance = previous == null ? NotificationManager.IMPORTANCE_HIGH : previous.getImportance();
        NotificationChannel channel = new NotificationChannel(CHANNEL, "საიტის ახალი ჯავშნები", importance);
        AudioAttributes attributes = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
        channel.setSound(previous != null && previous.getSound() == null ? null : Settings.System.DEFAULT_NOTIFICATION_URI, attributes);
        if (previous != null) {
            channel.setVibrationPattern(previous.getVibrationPattern());
            channel.enableVibration(previous.shouldVibrate());
        }
        manager.createNotificationChannel(channel);
        return channel;
    }

    void start() { poller.scheduleWithFixedDelay(this::poll, 0, POLL_SECONDS, TimeUnit.SECONDS); }

    private void poll() {
        AppSettings.Binding binding = null;
        try {
            if (stopped || !settings.enabled() || settings.authPaused() || !networkAvailable.getAsBoolean()) return;
            if (failedBinding != null && settings.bindingCurrent(failedBinding) && SystemClock.elapsedRealtime() < retryAt) return;
            binding = settings.binding();
            long previous = settings.websiteCursor();
            String path = "/api/integrations/android/website-bookings/alerts";
            if (previous >= 0) path += "?afterId=" + previous;
            JSONObject result = WebsiteOrdersApi.get(binding, path);
            long cursor = result.getLong("cursor");
            if (cursor < 0 || !result.has("latestPendingId")) throw new IllegalStateException("website_alert_invalid_cursor");
            long pending = result.isNull("latestPendingId") ? 0 : result.getLong("latestPendingId");
            if (pending < 0 || pending > cursor) throw new IllegalStateException("website_alert_invalid_id");
            if (stopped || !settings.bindingCurrent(binding)) return;
            // Record even a silent poll, including cursor=0. A restart resumes
            // this pairing without replaying old, restored or cancelled orders.
            Runnable notify = previous >= 0 && pending > previous ? () -> onNewOrder(pending) : null;
            settings.acknowledgeWebsiteCursor(binding, previous, cursor, notify);
            failedBinding = null;
            backoffSeconds = 0;
        } catch (Exception unavailable) {
            // A booking feed or channel failure never pauses call uploads.
            failedBinding = binding;
            backoffSeconds = Math.min(300, Math.max(POLL_SECONDS, backoffSeconds * 2));
            if (unavailable instanceof WebsiteOrdersApi.HttpError) {
                WebsiteOrdersApi.HttpError error = (WebsiteOrdersApi.HttpError)unavailable;
                if (error.status == 401 || error.status == 403) backoffSeconds = 300;
                if (error.status == 429) backoffSeconds = Math.max(backoffSeconds, error.retrySeconds);
            }
            retryAt = SystemClock.elapsedRealtime() + TimeUnit.SECONDS.toMillis(backoffSeconds);
        }
    }

    private void onNewOrder(long pending) {
        if (stopped) return;
        // An open operator inbox refreshes even if Android alerts are muted.
        context.getSharedPreferences(EVENT_PREFS, Context.MODE_PRIVATE).edit().putLong(EVENT_KEY, pending).apply();
        if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) return;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (!manager.areNotificationsEnabled()) return;
        NotificationChannel channel = bookingChannel(context);
        if (channel.getImportance() == NotificationManager.IMPORTANCE_NONE) return;
        Intent open = new Intent(context, WebsiteBookingsActivity.class)
                .setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap = PendingIntent.getActivity(context, NOTIFICATION_ID, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder notification = new Notification.Builder(context, channel.getId())
                .setSmallIcon(R.drawable.ic_taxi).setContentTitle("Green Taxi · ახალი ჯავშანი")
                .setContentText("საიტიდან ახალი განაცხადია. შეეხეთ ჯავშნების სანახავად.")
                .setCategory(Notification.CATEGORY_EVENT).setAutoCancel(true)
                .setContentIntent(tap);
        if (!settings.websiteBookingSoundEnabled()) {
            // Android 8+ channels own the tone. Suppress it for this notification
            // using the platform's silent-child behavior; no summary is posted.
            notification.setGroup(SILENT_GROUP).setGroupAlertBehavior(Notification.GROUP_ALERT_SUMMARY);
        }
        manager.notify(NOTIFICATION_ID, notification.build());
    }

    void stop() {
        stopped = true;
        poller.shutdownNow();
    }
}
