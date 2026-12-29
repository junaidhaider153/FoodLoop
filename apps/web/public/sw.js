/* Minimal FoodLoop PWA Web Push Service Worker (T2.6) */

self.addEventListener("push", (event) => {
  if (!event.data) return;

  let data = { title: "FoodLoop", body: "New food rescue update", url: "/" };
  try {
    const parsed = event.data.json();
    data = {
      title: parsed.title || "FoodLoop",
      body: parsed.body || "New food rescue update",
      url: parsed.url || "/",
    };
  } catch {
    data.body = event.data.text();
  }

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      data: { url: data.url },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
