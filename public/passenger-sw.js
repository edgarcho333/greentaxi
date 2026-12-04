/* Passenger booking notifications. No private links, orders or API responses are cached. */
self.addEventListener('install', event => { event.waitUntil(self.skipWaiting()); });
self.addEventListener('activate', event => { event.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', event => {
  if (event.request.mode !== 'navigate') return;
  const url = new URL(event.request.url);
  if (url.origin === self.location.origin && url.pathname === '/') event.respondWith(fetch(event.request));
});

self.addEventListener('push', event => {
  let message;
  try { message = event.data?.json(); } catch { return; }
  if (!Number.isSafeInteger(message?.bookingId) || message.bookingId <= 0
      || !['confirmed', 'rejected'].includes(message.decision)) return;
  event.waitUntil(self.registration.showNotification('Green Taxi', {
    body: message.decision === 'confirmed' ? 'თქვენი ჯავშანი დადასტურებულია.' : 'თქვენი განაცხადი უარყოფილია.',
    lang: 'ka', icon: '/driver-icons/icon-192.png', tag: 'greentaxi-passenger-' + message.bookingId,
    data: { type: 'passenger-booking', bookingId: message.bookingId },
  }));
});

self.addEventListener('notificationclick', event => {
  const data = event.notification.data;
  if (data?.type !== 'passenger-booking' || !Number.isSafeInteger(data.bookingId) || data.bookingId <= 0) return;
  event.notification.close();
  // Opening a new view also leaves any booking form the passenger was filling intact.
  event.waitUntil(self.clients.openWindow('/booking#notification-' + data.bookingId));
});
