package ge.greentaxi.calls;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.SslErrorHandler;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.io.ByteArrayInputStream;
import java.net.URI;
import java.util.Collections;

/** Staff decisions use the normal site's login and cookie, independently of phone pairing. */
public final class WebsiteBookingReviewActivity extends Activity {
    static final String BOOKING_ID = "booking_id";
    static final String SERVER = "paired_server";
    private static final int BACKGROUND = Color.rgb(242, 247, 244);
    private AppSettings settings;
    private AppSettings.Binding binding;
    private URI reviewUrl;
    private WebView web;
    private LinearLayout notice;
    private TextView message;
    private Button retry;
    private boolean failed;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        settings = new AppSettings(this);
        binding = settings.binding();
        long id = getIntent().getLongExtra(BOOKING_ID, 0);
        if (id <= 0 || id > Integer.MAX_VALUE || !settings.hasToken() || !MainActivity.validServer(binding.server)
                || !binding.server.equals(getIntent().getStringExtra(SERVER))) {
            finish();
            return;
        }
        reviewUrl = URI.create(binding.server).resolve("/admin/operator/website-bookings/" + id);
        LinearLayout screen = new LinearLayout(this);
        screen.setOrientation(LinearLayout.VERTICAL);
        screen.setBackgroundColor(BACKGROUND);
        if (Build.VERSION.SDK_INT >= 30) {
            screen.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                screen.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return insets;
            });
        }
        Button back = button("←  ჯავშნების სიაში დაბრუნება", this::finish);
        screen.addView(back);
        FrameLayout frame = new FrameLayout(this);
        screen.addView(frame, new LinearLayout.LayoutParams(-1, 0, 1));
        web = new WebView(this);
        frame.addView(web, new FrameLayout.LayoutParams(-1, -1));
        notice = new LinearLayout(this);
        notice.setOrientation(LinearLayout.VERTICAL);
        notice.setPadding(dp(20), dp(16), dp(20), dp(16));
        notice.setGravity(Gravity.CENTER);
        notice.setBackgroundColor(BACKGROUND);
        message = new TextView(this);
        message.setTextSize(20);
        message.setGravity(Gravity.CENTER);
        message.setTextColor(Color.rgb(25, 53, 39));
        message.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        notice.addView(message);
        retry = button("ხელახლა ცდა", this::load);
        notice.addView(retry);
        frame.addView(notice, new FrameLayout.LayoutParams(-1, -1));
        setContentView(screen);
        configure();
        load();
    }

    private Button button(String label, Runnable action) {
        Button button = new Button(this);
        button.setAllCaps(false);
        button.setText(label);
        button.setTextSize(18);
        button.setMinHeight(dp(52));
        button.setOnClickListener(v -> action.run());
        return button;
    }

    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }

    private boolean allowed(String url, boolean document) {
        try {
            URI candidate = URI.create(url);
            if (!"https".equalsIgnoreCase(candidate.getScheme()) || candidate.getRawUserInfo() != null
                    || !reviewUrl.getHost().equalsIgnoreCase(candidate.getHost())) return false;
            int port = candidate.getPort() < 0 ? 443 : candidate.getPort();
            int configuredPort = reviewUrl.getPort() < 0 ? 443 : reviewUrl.getPort();
            if (port != configuredPort) return false;
            return !document || (reviewUrl.getRawPath().equals(candidate.getRawPath())
                    && candidate.getRawQuery() == null && candidate.getRawFragment() == null);
        } catch (IllegalArgumentException malformed) { return false; }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configure() {
        WebSettings options = web.getSettings();
        options.setJavaScriptEnabled(true);
        options.setDomStorageEnabled(true);
        options.setAllowFileAccess(false);
        options.setAllowContentAccess(false);
        options.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        options.setJavaScriptCanOpenWindowsAutomatically(false);
        options.setSupportMultipleWindows(false);
        options.setGeolocationEnabled(false);
        options.setSafeBrowsingEnabled(true);
        options.setCacheMode(WebSettings.LOAD_NO_CACHE);
        WebView.setWebContentsDebuggingEnabled(false);
        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(web, false);
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) { request.deny(); }
            @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback answer) {
                answer.invoke(origin, false, false);
            }
        });
        web.setDownloadListener((url, agent, disposition, type, length) -> { });
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !allowed(request.getUrl().toString(), true);
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                boolean main = request.isForMainFrame();
                if (allowed(request.getUrl().toString(), main) && (!main || "GET".equals(request.getMethod()))) return null;
                return new WebResourceResponse("text/plain", "UTF-8", 403, "Blocked", Collections.emptyMap(),
                        new ByteArrayInputStream(new byte[0]));
            }
            @Override public void onPageStarted(WebView view, String url, Bitmap favicon) {
                if (!allowed(url, true)) { view.stopLoading(); showFailure(); }
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (!failed && allowed(url, true)) {
                    CookieManager.getInstance().flush();
                    notice.setVisibility(View.GONE);
                    web.setVisibility(View.VISIBLE);
                }
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) showFailure();
            }
            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse error) {
                if (request.isForMainFrame()) showFailure();
            }
            @Override public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
                handler.cancel();
                showFailure();
            }
        });
    }

    private void load() {
        if (!settings.bindingCurrent(binding)) { finish(); return; }
        failed = false;
        notice.setVisibility(View.VISIBLE);
        web.setVisibility(View.INVISIBLE);
        retry.setVisibility(View.GONE);
        message.setText("განაცხადი იტვირთება…");
        web.loadUrl(reviewUrl.toString());
    }

    private void showFailure() {
        failed = true;
        web.setVisibility(View.INVISIBLE);
        notice.setVisibility(View.VISIBLE);
        message.setText("განაცხადი ვერ გაიხსნა. შეამოწმეთ ინტერნეტი და სცადეთ ხელახლა.");
        retry.setVisibility(View.VISIBLE);
    }

    @Override protected void onResume() {
        super.onResume();
        if (web == null) return;
        if (!settings.bindingCurrent(binding)) { finish(); return; }
        web.onResume();
    }

    @Override protected void onPause() {
        if (web != null) {
            web.onPause();
            CookieManager.getInstance().flush();
        }
        super.onPause();
    }

    @Override protected void onDestroy() {
        if (web != null) {
            web.stopLoading();
            ((FrameLayout) web.getParent()).removeView(web);
            web.destroy();
        }
        super.onDestroy();
    }
}
