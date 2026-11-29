import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { readReleasePosts } from "./lib/release-posts.mjs";
import { CARD_HEIGHT, CARD_WIDTH, SOCIAL_DIR, cardHtml, defaultCard, releaseCard } from "./lib/social-cards.mjs";

const BROWSERS = [
  process.env.CHROME_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter(Boolean);

function findBrowser() {
  const found = BROWSERS.find((candidate) => fs.existsSync(candidate));
  if (!found) {
    throw new Error("No Chrome or Edge found: set CHROME_PATH");
  }
  return found;
}

function launch(browser, profile) {
  const child = spawn(browser, [
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "--allow-file-access-from-files",
    "--hide-scrollbars",
    "--no-first-run",
    "--no-default-browser-check",
    "about:blank",
  ]);
  const endpoint = new Promise((resolve, reject) => {
    let output = "";
    child.stderr.on("data", (chunk) => {
      output += chunk;
      const match = /DevTools listening on (ws:\/\/\S+)/.exec(output);
      if (match) {
        resolve(match[1]);
      }
    });
    child.on("exit", (code) => reject(new Error(`${browser} exited with ${code}:\n${output}`)));
  });
  return { child, endpoint };
}

function connect(url) {
  const socket = new WebSocket(url);
  const pending = new Map();
  const listeners = new Set();
  let nextId = 1;
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      message.error ? reject(new Error(message.error.message)) : resolve(message.result);
      return;
    }
    for (const listener of listeners) {
      listener(message);
    }
  });
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
  const once = (method, sessionId) =>
    new Promise((resolve) => {
      const listener = (message) => {
        if (message.method === method && message.sessionId === sessionId) {
          listeners.delete(listener);
          resolve(message.params);
        }
      };
      listeners.add(listener);
    });
  const opened = new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  return { opened, send, once, close: () => socket.close() };
}

async function render(cdp, sessionId, htmlFile, outFile) {
  const loaded = cdp.once("Page.loadEventFired", sessionId);
  await cdp.send("Page.navigate", { url: pathToFileURL(htmlFile).href }, sessionId);
  await loaded;
  await cdp.send(
    "Runtime.evaluate",
    {
      expression: "Promise.all([document.fonts.ready, ...[...document.images].map((img) => img.decode())]).then(() => true)",
      awaitPromise: true,
    },
    sessionId,
  );
  const { data } = await cdp.send(
    "Page.captureScreenshot",
    { format: "jpeg", quality: 90, clip: { x: 0, y: 0, width: CARD_WIDTH, height: CARD_HEIGHT, scale: 1 } },
    sessionId,
  );
  fs.writeFileSync(outFile, Buffer.from(data, "base64"));
}

function selectCards(argv) {
  const posts = readReleasePosts();
  const cards = [defaultCard(), ...posts.map(releaseCard)];
  const releases = argv.filter((arg) => !arg.startsWith("--"));
  if (releases.length > 0) {
    const wanted = posts.filter((post) => releases.includes(post.data.release));
    const unknown = releases.filter((release) => !posts.some((post) => post.data.release === release));
    if (unknown.length > 0) {
      throw new Error(`No release post for ${unknown.join(", ")}`);
    }
    return wanted.map(releaseCard);
  }
  if (argv.includes("--all")) {
    return cards;
  }
  return cards.filter((card) => !fs.existsSync(path.join(SOCIAL_DIR, card.file)));
}

async function main(argv) {
  const cards = selectCards(argv);
  if (cards.length === 0) {
    console.log("Social cards: all present (--all renders them again)");
    return 0;
  }
  fs.mkdirSync(SOCIAL_DIR, { recursive: true });
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "social-cards-"));
  const { child, endpoint } = launch(findBrowser(), path.join(work, "profile"));
  try {
    const cdp = connect(await endpoint);
    await cdp.opened;
    const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
    await cdp.send("Page.enable", {}, sessionId);
    await cdp.send(
      "Emulation.setDeviceMetricsOverride",
      { width: CARD_WIDTH, height: CARD_HEIGHT, deviceScaleFactor: 1, mobile: false },
      sessionId,
    );
    for (const card of cards) {
      const htmlFile = path.join(work, `${card.file}.html`);
      fs.writeFileSync(htmlFile, cardHtml(card));
      const outFile = path.join(SOCIAL_DIR, card.file);
      await render(cdp, sessionId, htmlFile, outFile);
      console.log(`static/img/social/${card.file} (${Math.round(fs.statSync(outFile).size / 1024)} KB)`);
    }
    cdp.close();
  } finally {
    child.kill();
  }
  return 0;
}

process.exitCode = await main(process.argv.slice(2));
