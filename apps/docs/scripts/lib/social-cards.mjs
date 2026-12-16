import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { DOCS_DIR, SHOTS_DIR, shotIdsInPost } from "./release-posts.mjs";

export const SOCIAL_DIR = path.join(DOCS_DIR, "static", "img", "social");
export const DEFAULT_CARD = "default";
export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

const FALLBACK_SHOT = "timeline";
const MAX_POINTS = 3;
const INTERFACE_FONT = path.join(DOCS_DIR, "..", "..", "packages", "photo-editor", "src", "font", "interfaceFont.css");
const BRAND_LOGO = path.join(DOCS_DIR, "static", "brand", "logo-white.png");

export function socialCardFile(slug) {
  return `${slug}.jpg`;
}

export function socialCardUrl(slug) {
  return `/img/social/${socialCardFile(slug)}`;
}

export function cardShot(post) {
  return shotIdsInPost(post)[0] ?? FALLBACK_SHOT;
}

function titleAfterRelease(title, release) {
  return title.slice(release.length).replace(/^[:\s]+/, "");
}

function splitTitle(text) {
  return text
    .split(/,\s*(?:and\s+)?|\s+and\s+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1));
}

export function cardPoints(post) {
  const highlights = post.data.highlights ?? [];
  const points = highlights.length > 0 ? highlights.map((h) => h.title) : splitTitle(titleAfterRelease(post.data.title, post.data.release));
  return points.slice(0, MAX_POINTS);
}

export function releaseCard(post) {
  return {
    file: socialCardFile(post.data.slug),
    kicker: "Release",
    heading: post.data.release,
    points: cardPoints(post),
    shot: cardShot(post),
    footer: `docs.librephotos.com/blog/${post.data.slug}`,
  };
}

export function defaultCard() {
  return {
    file: socialCardFile(DEFAULT_CARD),
    kicker: "Self-hosted photo management",
    heading: "LibrePhotos",
    points: ["Your photos on your own server", "Faces, places and search by meaning", "Open source, no cloud account"],
    shot: FALLBACK_SHOT,
    footer: "docs.librephotos.com",
  };
}

function escapeHtml(text) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function fileUrl(file) {
  return pathToFileURL(file).href;
}

export function cardHtml(card, shotsDir = SHOTS_DIR) {
  const shot = fileUrl(path.join(shotsDir, `${card.shot}-dark.webp`));
  const points = card.points.map((point) => `<li>${escapeHtml(point)}</li>`).join("");
  const headingSize = card.heading.length > 8 ? 92 : 136;
  return `<!doctype html>
<html><head><meta charset="utf-8"><link rel="stylesheet" href="${fileUrl(INTERFACE_FONT)}"><style>
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { width: ${CARD_WIDTH}px; height: ${CARD_HEIGHT}px; overflow: hidden; }
body {
  font-family: var(--lp-font-family);
  color: #ececee;
  background: #121214;
  position: relative;
}
.text { position: absolute; left: 72px; top: 64px; bottom: 56px; width: 560px; display: flex; flex-direction: column; }
.brand { display: flex; align-items: center; gap: 14px; font-size: 30px; font-weight: 600; letter-spacing: -0.01em; }
.brand img { height: 44px; }
.kicker { margin-top: 56px; font-size: 24px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: #a8c7fa; }
h1 { font-size: ${headingSize}px; font-weight: 700; letter-spacing: -0.04em; line-height: 1; margin-top: 6px; }
ul { list-style: none; margin-top: 30px; display: flex; flex-direction: column; gap: 14px; }
li { font-size: 29px; line-height: 1.2; font-weight: 500; padding-left: 30px; position: relative; color: #ececee; }
li::before { content: ""; position: absolute; left: 2px; top: 12px; width: 12px; height: 12px; border-radius: 50%; background: #4c8df6; }
.footer { margin-top: auto; font-size: 22px; color: #9a9aa2; }
.shot {
  position: absolute; left: 636px; top: 128px; width: 608px; height: 380px;
  border-radius: 14px; overflow: hidden; border: 1px solid #37373d;
  box-shadow: 0 30px 80px -20px rgba(0, 0, 0, 0.8), 0 0 0 8px rgba(255, 255, 255, 0.03);
}
.shot img { width: 100%; height: 100%; object-fit: cover; object-position: left top; display: block; }
</style></head><body>
<div class="text">
  <div class="brand"><img src="${fileUrl(BRAND_LOGO)}" alt="">LibrePhotos</div>
  <div class="kicker">${escapeHtml(card.kicker)}</div>
  <h1>${escapeHtml(card.heading)}</h1>
  <ul>${points}</ul>
  <div class="footer">${escapeHtml(card.footer)}</div>
</div>
<div class="shot"><img src="${shot}" alt=""></div>
</body></html>
`;
}

export function socialCardErrors(posts, socialDir = SOCIAL_DIR) {
  const files = fs.existsSync(socialDir) ? new Set(fs.readdirSync(socialDir)) : new Set();
  const expected = [socialCardFile(DEFAULT_CARD), ...posts.map((post) => socialCardFile(post.data.slug))];
  return expected
    .filter((file) => !files.has(file))
    .map((file) => `static/img/social/${file} is missing: run node scripts/social-cards.mjs`);
}
