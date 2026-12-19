# LibrePhotos Docs

This website is built using [Docusaurus 3](https://docusaurus.io/), a modern static website generator.

### Installation

```
$ bun install
```

### Local Development

```
$ bun run start
```

This command starts a local development server and opens up a browser window. Most changes are reflected live without having to restart the server.

### Build

```
$ bun run build
```

This command generates static content into the `build` directory and can be served using any static contents hosting service.

### Release posts

Every release has a post in `blog/` (`YYYY-MM-DD-<tag>.md`). It is the source of the GitHub release body,
of `src/data/releases.json` (the "New in" block on the landing page and the `<Since>` markers) and of the
in-app "What's new" card. Format, front matter and release steps: `.github/release-notes-template.md`.

```
$ node scripts/build-releases.mjs           # regenerate src/data/releases.json, commit it
$ node scripts/check-release-posts.mjs      # front matter, em dashes, required blocks (CI runs it)
$ node scripts/release-body.mjs 1.3.0       # print the GitHub release body
$ node scripts/social-cards.mjs             # render the link preview of new posts (needs Chrome or Edge)
$ bun run test:scripts                      # tests of the scripts
```

Link previews: a link to a release post in Discord, Reddit, Mastodon or a chat app shows
`static/img/social/<slug>.jpg` and the post's `summary`; every other page shows
`static/img/social/default.jpg` (`src/theme/BlogPostPage/Metadata`). `scripts/social-cards.mjs` renders
each card from the post's front matter: the version, the first three `highlights` titles (or the parts of
the title after the version) and the dark copy of the post's first screenshot (else `timeline`). It renders
only missing cards; pass a version (`node scripts/social-cards.mjs 1.7.0`) after changing a post, or
`--all` after changing the design in `scripts/lib/social-cards.mjs`. Every page also says the card is a 1200x630 JPEG
(`og:image:width`, `og:image:height`, `og:image:type` in `docusaurus.config.js`), so a post that sets its own
`image:` in front matter should use that size too. Set `CHROME_PATH` if the browser is
not found. `check-release-posts.mjs` fails when a post has no card.

### Marking features that are not released yet

Docs deploy from `dev`, so a page can describe a feature before its release. Mark it with
`<Since version="1.4.0" />` (no import needed) on the line under the heading, or at the start of a note
(`:::note` and on the next line `<Since version="1.4.0" /> Up to 1.3.0, ...`). Next to text in an
admonition title it works too (`:::note[Star ratings <Since version="1.3.0" />]`), but not alone there. It shows "Not released yet (comes after 1.3.0)" until the 1.4.0
release post is merged and `releases.json` regenerated, then "New in 1.4.0" with a link to the post.
A version that is not newer than the latest release and has no post fails the build.

### Languages

The site is English (`/`), German (`/de/`) and French (`/fr/`). `bun run start --locale de` (or `--locale fr`) serves
one translated site; `bun run build` builds all of them. German texts say "du", French texts say "vous". Where things
live, with `<locale>` for `de` or `fr`:

- Translated pages: `i18n/<locale>/docusaurus-plugin-content-docs/current/<same path as in docs/>`. A page without a
  translated file shows the English page with a note, `noindex` and a canonical link to the English page
  (`src/components/EnglishFallback`). `docs/development/` stays English and is not in the translated sidebars or
  search. The blog and the pages listed per language in `src/i18n/englishPages.ts` (untranslated custom pages) get
  the same treatment; remove a page from that list once its translation is in.
- Strings of the pages and components: wrap them in `<Translate id="...">` or `translate({ id, message })`,
  then `bun run write-translations --locale <locale>` adds the new ids to `i18n/<locale>/code.json`. Navbar, footer,
  sidebar categories and blog titles are in the other JSON files under `i18n/<locale>/`.
- Longer content in TSX: one file per language under `src/content/<area>/<locale>/`, picked with
  `useLocalized({ en, de, fr })` (`src/i18n/useLocalized.ts`). The roadmap takes `src/content/roadmap/<locale>.json`.
- UI labels: when a text names a button, page or setting of the web app, use the label the app shows in that
  language (`apps/frontend/src/locales/<locale>/translation.json`).
- Search: each language has its own index; it stems the words of that language and also covers pages not
  translated yet.
- Language: the first visit from a browser that prefers German or French stores that language and goes to `/de/` or
  `/fr/` (`src/i18n/locale-redirect.js`). From then on every English page follows the stored language, and a choice
  in the language menu replaces it. A stored English never redirects; neither do translated pages,
  `docs/development/`, paths that already start with a language, crawlers and automated browsers.

To add a language: add it to `src/i18n/locales.js` and to `src/i18n/englishPages.ts`, check that
`@easyops-cn/docusaurus-search-local` can stem it, run `bun run write-translations --locale <locale>` and translate the
JSON files under `i18n/<locale>/`, add `src/content/use-cases/<locale>/` and `src/content/roadmap/<locale>.json` and
import them where `useLocalized` is called, then translate the pages.

Every heading below the page title carries an explicit id (`## Upload photos {#upload-photos}`), so links
and anchors stay the same in every language. Add one to every new heading
(`bun run write-heading-ids docs/<file>.md`).

```
$ node scripts/check-translation.mjs                 # all translations + heading ids (CI runs it)
$ node scripts/check-translation.mjs --locale fr     # one language
$ node scripts/check-translation.mjs i18n/de/...md   # one file
```

It fails when a translation changes a heading id, link, image, code, admonition type, component or prop
or a front matter key other than `title`, `description` and `sidebar_label`, and on em dashes.

### Sidebar and moved sections

The sidebar is written by hand in `sidebars.js`: add a new page to the group where a reader would look for it.
Translated sites use it without the development pages (`sidebars.translated.js`).
`sidebar_position` in the front matter only orders `docs/development/` and `docs/user-guide/desktop/`.

Installed copies of LibrePhotos and other websites link to sections (`/docs/user-guide/sharing#qr-codes`). When a
section moves to another page or gets a new id, add its old address to `src/data/moved-anchors.json`; a click on
the old link then opens the new one, in every language (`src/links/`). `scripts/moved-sections.test.mjs` checks
that every new address exists.

What older releases did differently goes to the **Earlier versions** section at the end of a page, under the
release it was last true for. The text above describes the current release.

### Deployment

Using SSH:

```
$ USE_SSH=true bun run deploy
```

Not using SSH:

```
$ GIT_USER=<Your GitHub username> bun run deploy
```

If you are using GitHub pages for hosting, this command is a convenient way to build the website and push to the `gh-pages` branch.
