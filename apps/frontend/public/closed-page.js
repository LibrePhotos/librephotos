self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

async function closedPage() {
  return (await caches.match("/closed-page")) ?? Response.error();
}

async function leaveToAnotherProgram() {
  const health = await fetch("/api/healthz", { cache: "no-store" });
  const answer = await health.json().catch(() => null);
  if (answer?.status === "ok") return;
  await self.registration.unregister();
  await caches.delete("librephotos-closed-page");
}

self.addEventListener("fetch", event => {
  if (event.request.mode !== "navigate") return;
  const answer = fetch(event.request);
  event.respondWith(answer.catch(closedPage));
  event.waitUntil(answer.then(leaveToAnotherProgram).catch(() => {}));
});
