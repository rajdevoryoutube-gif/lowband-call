self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});   // network only; makes the app installable

// Incoming call (or missed call) pushed by the server: works even when Chrome / the app is closed.
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch (x) {}
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (wins.some(w => w.visibilityState === 'visible')) return;   // the open app rings by itself
    if (d.missed) return self.registration.showNotification('Missed call', { body: (d.name || d.from) + ' (' + d.from + ')', tag: 'call', icon: '/icon.svg', badge: '/icon.svg', vibrate: [200] });
    return self.registration.showNotification(d.name || d.from || 'Incoming call', {
      body: 'Incoming voice call', tag: 'call', renotify: true, requireInteraction: true,
      vibrate: [600, 300, 600, 300, 600, 300, 600, 300, 600], icon: '/icon.svg', badge: '/icon.svg', data: d,
      actions: [{ action: 'answer', title: 'Answer' }, { action: 'decline', title: 'Decline' }]
    });
  })());
});
self.addEventListener('notificationclick', e => {
  const d = e.notification.data || {}; e.notification.close();
  if (e.action === 'decline') {
    return e.waitUntil(fetch('/api/decline', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dk: d.dk }) }).catch(() => {}));
  }
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (wins.length) { await wins[0].focus(); if (d.callId) wins[0].postMessage({ answer: d.callId }); }
    else await self.clients.openWindow('/?answer=' + encodeURIComponent(d.callId || ''));
  })());
});
