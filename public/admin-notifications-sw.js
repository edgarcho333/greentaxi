/* Admin booking alerts only. No fetch handlers, caches, push or passenger data. */
const bookingNotificationTag = 'greentaxi-website-bookings';
const cancelNotificationTag = 'greentaxi-passenger-cancel';
self.addEventListener('install', event => { event.waitUntil(self.skipWaiting()); });
self.addEventListener('activate', event => { event.waitUntil(self.clients.claim()); });
self.addEventListener('notificationclick', event => {
  const type = event.notification.data?.type;
  if (type !== bookingNotificationTag && type !== cancelNotificationTag) return;
  event.notification.close();
  const isCancel = type === cancelNotificationTag;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const admin = windows.find(client => {
      try {
        const url = new URL(client.url);
        return url.origin === self.location.origin && /^\/admin(?:\/|$)/.test(url.pathname);
      } catch { return false; }
    });
    if (admin) {
      try {
        await admin.focus();
        admin.postMessage({ type: isCancel ? 'GREENTAXI_OPEN_HISTORY' : 'GREENTAXI_OPEN_WEBSITE_BOOKINGS' });
        return;
      } catch { /* The old tab may have closed while notification was clicked. */ }
    }
    await self.clients.openWindow(isCancel ? '/admin?history=1' : '/admin?websiteBookings=1');
  })());
});
