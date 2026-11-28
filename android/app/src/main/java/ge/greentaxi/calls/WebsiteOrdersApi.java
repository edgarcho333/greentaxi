package ge.greentaxi.calls;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.nio.charset.StandardCharsets;

/** Read-only requests using the phone's existing pairing. Call from a worker. */
final class WebsiteOrdersApi {
    static final class HttpError extends IOException {
        final int status;
        final long retrySeconds;

        HttpError(int status, String retryAfter) {
            super("website_orders_http_" + status);
            this.status = status;
            long seconds = 0;
            try { seconds = Long.parseLong(retryAfter); } catch (NumberFormatException ignored) {}
            retrySeconds = Math.max(0, Math.min(seconds, 3600));
        }
    }

    static JSONObject get(AppSettings.Binding binding, String path) throws Exception {
        URI server = new URI(binding.server);
        if (!"https".equalsIgnoreCase(server.getScheme()) || server.getHost() == null || server.getUserInfo() != null
                || server.getQuery() != null || server.getFragment() != null || !server.getPath().isEmpty()
                || !path.matches("/api/integrations/android/website-bookings(?:/alerts)?(?:\\?afterId=[0-9]+)?")) {
            throw new IOException("website_orders_invalid_endpoint");
        }
        HttpURLConnection connection = (HttpURLConnection)server.resolve(path).toURL().openConnection();
        try {
            connection.setRequestMethod("GET");
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setConnectTimeout(8000);
            connection.setReadTimeout(10000);
            connection.setRequestProperty("Authorization", "Bearer " + binding.token());
            connection.setRequestProperty("Accept", "application/json");
            int status = connection.getResponseCode();
            if (status != 200) throw new HttpError(status, connection.getHeaderField("Retry-After"));
            try (InputStream input = connection.getInputStream(); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[2048];
                int length;
                while ((length = input.read(buffer)) != -1) {
                    if (output.size() + length > 128 * 1024) throw new IOException("website_orders_response_too_large");
                    output.write(buffer, 0, length);
                }
                return new JSONObject(output.toString(StandardCharsets.UTF_8.name()));
            }
        } finally { connection.disconnect(); }
    }

    private WebsiteOrdersApi() {}
}
