const SCRIPT = "/closed-page.js";
const CACHE = "librephotos-closed-page";
const PAGE = "/closed-page";

export type ClosedPageTexts = { language: string; tab: string; title: string; text: string };

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };

const escaped = (text: string) => text.replace(/[&<>"]/g, character => ENTITIES[character] ?? character);

export function closedPageHtml({ language, tab, title, text }: ClosedPageTexts): string {
  return `<!doctype html>
<html lang="${escaped(language)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escaped(tab)}</title>
<style>
:root { color-scheme: light dark; }
body { margin: 0; min-height: 100vh; display: grid; place-content: center; justify-items: center; gap: 16px;
  padding: 24px; box-sizing: border-box; font: 18px/1.5 system-ui, sans-serif; text-align: center; }
svg { width: 88px; height: 88px; fill: none; stroke: currentColor; stroke-width: 3; }
h1 { margin: 0; font-size: 28px; }
p { margin: 0; max-width: 34em; }
</style>
</head>
<body>
<svg viewBox="0 0 100 100" aria-hidden="true">
<path d="M50 6 88 44 50 82 12 44Z"/><path d="M50 12 88 50 50 88 12 50Z"/><path d="M50 18 88 56 50 94 12 56Z"/>
</svg>
<h1>${escaped(title)}</h1>
<p>${escaped(text)}</p>
<script>
setInterval(async () => {
  const health = await fetch("/api/healthz", { cache: "no-store" }).then(answer => answer.json().catch(() => ({})), () => null);
  if (health !== null && !health.closing) location.reload();
}, 2000);
</script>
</body>
</html>
`;
}

const supported = () => "serviceWorker" in navigator && "caches" in window;

export async function keepClosedPage(texts: ClosedPageTexts): Promise<void> {
  if (!supported()) return;
  const cache = await caches.open(CACHE);
  const headers = { "Content-Type": "text/html; charset=utf-8" };
  await cache.put(PAGE, new Response(closedPageHtml(texts), { headers }));
  await navigator.serviceWorker.register(SCRIPT);
}

export async function dropClosedPage(): Promise<void> {
  if (!supported()) return;
  const registration = await navigator.serviceWorker.getRegistration("/");
  if (!registration?.active?.scriptURL.endsWith(SCRIPT)) return;
  await registration.unregister();
  await caches.delete(CACHE);
}
