self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {} } catch (_) { d = { title: 'Hermora', body: e.data ? e.data.text() : '' } }
  e.waitUntil(self.registration.showNotification(d.title || 'Hermora', { body: d.body || '', icon: '/icon-192.png', badge: '/icon-192.png', tag: 'hermora-' + Date.now(), renotify: true, requireInteraction: true, vibrate: [400, 150, 400, 150, 700], data: { kind: d.kind || '', title: d.title || '' } }))
})
// Tapping a phone notification opens the app on the section it is about (the app works that out from the kind / title).
self.addEventListener('notificationclick', (e) => {
  const note = { type: 'open-note', ...(e.notification.data || {}) }
  e.notification.close()
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) { if ('focus' in c) { c.postMessage(note); return c.focus() } }
    return self.clients.openWindow('/?open=' + encodeURIComponent(JSON.stringify({ kind: note.kind, title: note.title })))
  }))
})
