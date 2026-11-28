package ge.greentaxi.calls;

import android.app.Activity;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.WindowInsets;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Switch;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Read-only, paged operator inbox. Device credentials stay inside the paired app. */
public final class WebsiteBookingsActivity extends Activity {
    private static final String ENDPOINT = "/api/integrations/android/website-bookings";
    private static final int GREEN = Color.rgb(10, 94, 57);
    private static final int INK = Color.rgb(25, 53, 39);
    private final ExecutorService reader = Executors.newSingleThreadExecutor();
    private final ArrayList<Long> cursors = new ArrayList<>();
    private AppSettings settings;
    private AppSettings.Binding shownBinding;
    private ScrollView scroll;
    private LinearLayout cards;
    private TextView status, monitoringHint;
    private Switch bookingSound;
    private Button refresh, previous, next, browser, soundSettings, newOrders;
    private Long nextCursor;
    private boolean visible, loading, newOrdersPending;
    private int generation;
    private SharedPreferences alertEvents;
    private final SharedPreferences.OnSharedPreferenceChangeListener orderListener = (source, key) -> {
        if (!visible || !WebsiteOrderAlerts.EVENT_KEY.equals(key)) return;
        newOrdersPending = true;
        updateForNewOrders();
    };

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        settings = new AppSettings(this);
        alertEvents = getSharedPreferences(WebsiteOrderAlerts.EVENT_PREFS, Context.MODE_PRIVATE);
        cursors.add(0L);
        scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setBackgroundColor(Color.rgb(242, 247, 244));
        LinearLayout body = column();
        int pad = dp(16);
        body.setPadding(pad, pad, pad, pad);
        if (Build.VERSION.SDK_INT >= 30) {
            scroll.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars());
                body.setPadding(pad + bars.left, pad + bars.top, pad + bars.right, pad + bars.bottom);
                return insets;
            });
        }
        scroll.addView(body);
        TextView heading = text("საიტის ჯავშნები", 26);
        heading.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        body.addView(heading);
        barButton(body, "უკან", this::finish);
        refresh = barButton(body, "განახლება", () -> load(currentCursor(), false));
        bookingSound = new Switch(this);
        bookingSound.setText("ახალი ჯავშნის ხმა");
        bookingSound.setTextSize(20);
        bookingSound.setTextColor(INK);
        bookingSound.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        bookingSound.setPadding(dp(14), dp(8), dp(14), dp(8));
        bookingSound.setMinHeight(dp(60));
        bookingSound.setSwitchPadding(dp(12));
        bookingSound.setChecked(settings.websiteBookingSoundEnabled());
        body.addView(bookingSound, -1, -2);
        monitoringHint = text("", 16);
        body.addView(monitoringHint);
        soundSettings = barButton(body, "შეტყობინებების პარამეტრები", this::openSoundSettings);
        bookingSound.setOnCheckedChangeListener((button, enabled) -> {
            settings.setWebsiteBookingSoundEnabled(enabled);
            updateSoundHint();
        });
        browser = barButton(body, "ადმინისტრაციის პანელში გახსნა", this::openAdmin);
        status = text("", 18);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        body.addView(status);
        newOrders = barButton(body, "ახალი ჯავშნებია — სიის განახლება", this::openFirstPage);
        newOrders.setVisibility(View.GONE);
        cards = column();
        body.addView(cards);
        previous = barButton(body, "წინა გვერდი", () -> load(cursors.get(cursors.size() - 2), true));
        next = barButton(body, "შემდეგი გვერდი", () -> { if (nextCursor != null) load(nextCursor, false); });
        setContentView(scroll);
    }

    @Override protected void onStart() {
        super.onStart();
        visible = true;
        alertEvents.registerOnSharedPreferenceChangeListener(orderListener);
        bookingSound.setChecked(settings.websiteBookingSoundEnabled());
        updateSoundHint();
        if (shownBinding != null && !settings.bindingCurrent(shownBinding)) clearPage();
        load(currentCursor(), false);
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        clearPage();
        scroll.scrollTo(0, 0);
        if (visible) load(0, false);
    }

    @Override protected void onStop() {
        visible = false;
        alertEvents.unregisterOnSharedPreferenceChangeListener(orderListener);
        generation++;
        super.onStop();
    }

    @Override protected void onDestroy() {
        reader.shutdownNow();
        super.onDestroy();
    }

    private long currentCursor() { return cursors.get(cursors.size() - 1); }

    private void updateSoundHint() {
        NotificationManager manager = getSystemService(NotificationManager.class);
        NotificationChannel channel = WebsiteOrderAlerts.bookingChannel(this);
        String hint = "";
        if (!manager.areNotificationsEnabled() || channel.getImportance() == NotificationManager.IMPORTANCE_NONE) {
            hint = "ახალი ჯავშნების სანახავად დაუშვით აპის შეტყობინებები.";
        } else if (bookingSound.isChecked()
                && (channel.getImportance() < NotificationManager.IMPORTANCE_DEFAULT || channel.getSound() == null)) {
            hint = "საიტის ჯავშნების ხმა გამორთულია. ჩართეთ ხმა შეტყობინებების პარამეტრებში.";
        }
        soundSettings.setVisibility(hint.isEmpty() ? View.GONE : View.VISIBLE);
        if (hint.isEmpty() && !settings.enabled()) hint = "ახალი ჯავშნების შეტყობინებებისთვის ჩართეთ მონიტორინგი.";
        monitoringHint.setText(hint);
        monitoringHint.setVisibility(hint.isEmpty() ? View.GONE : View.VISIBLE);
    }

    private void openSoundSettings() {
        NotificationManager manager = getSystemService(NotificationManager.class);
        Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
        if (manager.areNotificationsEnabled()) {
            intent.setAction(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS);
            intent.putExtra(Settings.EXTRA_CHANNEL_ID, WebsiteOrderAlerts.bookingChannel(this).getId());
        }
        intent.putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
        try { startActivity(intent); }
        catch (ActivityNotFoundException unavailable) { status.setText("გახსენით აპის შეტყობინებები Android-ის პარამეტრებში."); }
    }

    private void updateForNewOrders() {
        if (!newOrdersPending || loading) return;
        if (currentCursor() == 0) {
            newOrdersPending = false;
            load(0, false);
        } else {
            newOrders.setVisibility(View.VISIBLE);
        }
    }

    private void openFirstPage() {
        clearPage();
        scroll.scrollTo(0, 0);
        load(0, false);
    }

    private void clearPage() {
        cursors.clear();
        cursors.add(0L);
        nextCursor = null;
        cards.removeAllViews();
        shownBinding = null;
        newOrdersPending = false;
        newOrders.setVisibility(View.GONE);
    }

    private void load(long after, boolean goingBack) {
        int attempt = ++generation;
        AppSettings.Binding binding = settings.binding();
        boolean validServer = MainActivity.validServer(binding.server);
        browser.setEnabled(validServer);
        if (!validServer || !settings.hasToken()) {
            clearPage();
            finishLoad("ჯერ დააკავშირეთ ტელეფონი აპის მთავარ გვერდზე.");
            return;
        }
        if (after == 0) {
            newOrdersPending = false;
            newOrders.setVisibility(View.GONE);
        }
        loading = true;
        status.setText("ჯავშნები იტვირთება…");
        updateButtons();
        reader.execute(() -> {
            try {
                JSONObject result = WebsiteOrdersApi.get(binding, after == 0 ? ENDPOINT : ENDPOINT + "?afterId=" + after);
                JSONArray orders = result.getJSONArray("bookings");
                Long following = result.isNull("nextAfterId") ? null : result.getLong("nextAfterId");
                runOnUiThread(() -> {
                    if (!accept(attempt, binding)) return;
                    boolean changedPage = after != currentCursor();
                    if (goingBack) cursors.remove(cursors.size() - 1);
                    else if (after != currentCursor()) cursors.add(after);
                    nextCursor = following;
                    shownBinding = binding;
                    cards.removeAllViews();
                    for (int i = 0; i < orders.length(); i++) {
                        JSONObject order = orders.optJSONObject(i);
                        if (order != null) addOrder(order);
                    }
                    String notice = after == 0 ? "დასადასტურებელი ჯავშნები ჯერ არ არის." : "ამ გვერდზე ჯავშნები აღარ არის.";
                    if (orders.length() > 0) notice = "დასადასტურებელი ჯავშნები · გვერდი " + cursors.size();
                    finishLoad(notice);
                    if (changedPage) scroll.scrollTo(0, 0);
                    updateForNewOrders();
                });
            } catch (Exception failure) {
                boolean rejected = failure instanceof WebsiteOrdersApi.HttpError && ((WebsiteOrdersApi.HttpError) failure).status == 401;
                runOnUiThread(() -> {
                    if (!accept(attempt, binding)) return;
                    if (rejected) clearPage();
                    finishLoad(rejected ? "კოდი არასწორია ან გაუქმებულია. ხელახლა დააკავშირეთ ტელეფონი."
                            : "ჯავშნები ვერ განახლდა. შეამოწმეთ ინტერნეტი და სცადეთ ხელახლა.");
                    if (newOrdersPending) newOrders.setVisibility(View.VISIBLE);
                });
            }
        });
    }

    private boolean accept(int attempt, AppSettings.Binding binding) {
        if (!visible || attempt != generation) return false;
        if (settings.bindingCurrent(binding)) return true;
        clearPage();
        load(0, false);
        return false;
    }

    private void finishLoad(String message) {
        loading = false;
        status.setText(message);
        updateButtons();
    }

    private void updateButtons() {
        refresh.setEnabled(!loading);
        newOrders.setEnabled(!loading);
        previous.setVisibility(cursors.size() > 1 ? View.VISIBLE : View.GONE);
        previous.setEnabled(!loading);
        next.setVisibility(nextCursor == null ? View.GONE : View.VISIBLE);
        next.setEnabled(!loading);
    }

    private void addOrder(JSONObject order) {
        LinearLayout card = column();
        card.setPadding(dp(14), dp(12), dp(14), dp(12));
        GradientDrawable background = new GradientDrawable();
        background.setColor(Color.WHITE);
        background.setCornerRadius(dp(12));
        card.setBackground(background);
        LinearLayout.LayoutParams margins = new LinearLayout.LayoutParams(-1, -2);
        margins.topMargin = dp(10);
        cards.addView(card, margins);
        String date = order.optString("requestedDate");
        String[] parts = date.split("-");
        if (parts.length == 3) date = parts[2] + "." + parts[1] + "." + parts[0];
        TextView trip = text(order.optString("requestedTime") + "  ·  " + date, 22);
        trip.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        card.addView(trip);
        boolean reverse = "tbilisi-gori".equals(order.optString("direction"));
        card.addView(text((reverse ? "თბილისი → გორი" : "გორი → თბილისი") + "   №" + order.optLong("id"), 18));
        String type = order.optString("bookingType");
        String service = order.optInt("seats") + " ადგილი";
        if ("parcel".equals(type)) service = "გზავნილი";
        if ("whole_car".equals(type)) service = "მთლიანი მანქანა";
        if (order.optBoolean("luggage")) service += "  ·  ბარგი";
        if (order.optBoolean("dog")) service += "  ·  ძაღლი";
        card.addView(text(service, 18));
        long bookingId = order.optLong("id");
        Button manage = barButton(card, "დადასტურება / უარი", () -> openReview(bookingId));
        manage.setContentDescription("განაცხადი №" + bookingId + " · დადასტურება / უარი");
    }

    private void openReview(long bookingId) {
        if (shownBinding == null || !settings.bindingCurrent(shownBinding)) {
            openFirstPage();
            return;
        }
        Intent intent = new Intent(this, WebsiteBookingReviewActivity.class);
        intent.putExtra(WebsiteBookingReviewActivity.BOOKING_ID, bookingId);
        intent.putExtra(WebsiteBookingReviewActivity.SERVER, shownBinding.server);
        startActivity(intent);
    }

    private void openAdmin() {
        String server = settings.server();
        if (!MainActivity.validServer(server)) return;
        try {
            Uri url = Uri.parse(server).buildUpon().path("/admin").appendQueryParameter("websiteBookings", "1").build();
            startActivity(new Intent(Intent.ACTION_VIEW, url));
        } catch (ActivityNotFoundException unavailable) {
            status.setText("ბრაუზერი ვერ გაიხსნა.");
        }
    }

    private LinearLayout column() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        return layout;
    }

    private TextView text(String label, int size) {
        TextView view = new TextView(this);
        view.setTextColor(INK);
        view.setTextSize(size);
        view.setText(label);
        view.setPadding(0, dp(3), 0, dp(3));
        return view;
    }

    private Button barButton(LinearLayout parent, String label, Runnable action) {
        Button button = new Button(this);
        button.setAllCaps(false);
        button.setText(label);
        button.setTextSize(18);
        button.setTextColor(GREEN);
        button.setMinHeight(dp(52));
        button.setOnClickListener(ignored -> action.run());
        parent.addView(button);
        return button;
    }

    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }
}
