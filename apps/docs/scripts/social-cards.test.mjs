import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { readReleasePosts } from "./lib/release-posts.mjs";
import { cardHtml, cardPoints, cardShot, defaultCard, releaseCard, socialCardErrors, socialCardUrl } from "./lib/social-cards.mjs";

function post(data, body = "") {
  return { file: "post.md", data: { slug: "1-9-0", release: "1.9.0", title: "1.9.0: Something", ...data }, body };
}

describe("social cards", () => {
  it("lists the first three highlight titles", () => {
    const highlights = ["One", "Two", "Three", "Four"].map((title) => ({ title }));
    assert.deepEqual(cardPoints(post({ highlights })), ["One", "Two", "Three"]);
  });

  it("splits the title into points when a post has no highlights", () => {
    const title = "1.1.0: Single sign-on, text search in your photos, and a security fix";
    assert.deepEqual(cardPoints(post({ release: "1.1.0", title })), ["Single sign-on", "Text search in your photos", "A security fix"]);
  });

  it("shows the post's first screenshot, else the timeline", () => {
    assert.equal(cardShot(post({ highlights: [{ title: "A", shot: "photo-editor" }] })), "photo-editor");
    assert.equal(cardShot(post({}, '<Screenshot id="places" />')), "places");
    assert.equal(cardShot(post({})), "timeline");
  });

  it("names the card after the post's slug", () => {
    const card = releaseCard(post({}));
    assert.equal(card.file, "1-9-0.jpg");
    assert.equal(card.heading, "1.9.0");
    assert.equal(socialCardUrl("1-9-0"), "/img/social/1-9-0.jpg");
  });

  it("escapes text in the card's HTML", () => {
    const html = cardHtml({ ...defaultCard(), points: ["<b>&"] });
    assert.match(html, /&lt;b&gt;&amp;/);
    assert.doesNotMatch(html, /<li><b>/);
  });

  it("reports cards that were not rendered", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "social-"));
    fs.writeFileSync(path.join(dir, "default.jpg"), "");
    assert.deepEqual(socialCardErrors([post({})], dir), [
      "static/img/social/1-9-0.jpg is missing: run node scripts/social-cards.mjs",
    ]);
  });

  it("has a card for the site and for every release post", () => {
    assert.deepEqual(socialCardErrors(readReleasePosts()), []);
  });
});
