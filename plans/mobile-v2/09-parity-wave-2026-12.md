# 09 — Parity wave (December 2026)

Doc 08 closed the shell, the person page, the folder browser and most viewer actions (#2914). A fresh
audit on 2026-12-07 (origin/dev 93ceba4b95) compared `apps/frontend` with `apps/mobile` area by area. This
doc is what was left and the order the waves take it in.

## Deliberately not on the phone

Statistics, date/burst rules, site settings, email, logs, setup wizard, Nextcloud, user management, library
folders, SSO settings, move to folder, rename by pattern, rights/license, the photo editor, panorama/360,
drawing face boxes, raw metadata and file versions, copy to clipboard, fullscreen, zoom HUD, hotkeys, wall
display, other-devices sign-in, admin support prompts. Android-native backup fixes (#3250, #3278 and the
native half of #3253) need a dev build and are tracked in their issues, not here.

## Waves

### Wave 1
- **W1-A selection and views**: "Without location" and "Not in album" views (local SQL filters in
  `packages/local-db` + `libraryViews` + Collections utilities); empty trash / restore all; select all;
  bulk add tags; bulk mark as photo/screenshot/document plus the viewer category badge; bulk make
  public/private; tile badges (favorite star, stack count).
- **W1-B albums and collections**: event cover/delete, events regenerate and sort; tag rename/merge/delete;
  multi-select on thing/place/tag grids; sort on thing/place/tag lists; owner guard on remove-from-album
  and set-cover for albums you do not own (`AlbumDetailScreen` and `InfoSections`); leave shared album;
  lock album; locked/public/shared badges on album cards.
- **W1-C search**: filter sheet (people, date range, rating, camera, media type), sort, "Find similar"
  from the viewer, the "search index still building" state, multi-select on search results.

### Wave 2
- **W2-D people and faces**: person birth date/age, people list sort and delete/merge from the list,
  "Review faces" from a person, faces Named and Deleted tabs with delete/restore, a swipe-through review,
  reassign/remove a face from the viewer, a friendly "name already used" refusal (#3228 mobile half),
  the PersonScreen sheet timer cleanup.
- **W2-E account and library**: profile name/email/avatar/public sharing, simple user settings (semantic
  search, rating style, share people names, what's new), login password toggle and prefilled server URL,
  a Library screen for every user (processing status, scan with progress, library actions, jobs with
  cancel/delete), what's new, an honest language picker.
- **W2-F sharing**: album members and public link, unshare, library sharing, link management (photo links
  with expiry/revoke), shared-with-me people/places/things.

### Wave 3
- **W3-G memories**: server memories (month and "N years ago"), memory slideshow, Rewind as a story flow.
- **W3-H organizing**: duplicates review as a swipe-through card flow, stacks review, stacks in the viewer
  and the selection bar.
- **W3-I viewer extras**: AI caption suggestion, OCR text overlay, motion photo playback, download options,
  bulk date shift and bulk location.

### Wave 4
- **W4-J places**: "Your places", a pannable OSM tile map of photos (Expo Go has no native map).
- **W4-K sign-in and upload**: SSO/OIDC through `expo-web-browser`, upload into an album.
- **W4-L people extras and albums**: person groups, share a person, album collections, album comments
  and likes.
- **W4-M memories strip switch** (after #3407): the phone's timeline honours `show_memories_in_timeline`
  (#3400, shipped in 1.8.0): no strip until the profile loaded and says on, plus the switch in Settings.

## Outcome (2026-12-10)

| Item | PR |
|---|---|
| W1-A selection and views | #3404 |
| W1-B albums and collections | #3402 |
| W1-C search | #3403 |
| W2-D people and faces | #3405 |
| W2-E account and library | #3407 |
| W2-F sharing | #3409 |
| W3-G memories | #3406 |
| W3-H organizing | #3408 |
| W3-I viewer extras | #3410 |
| W4-J places | #3412 |
| W4-K sign-in and upload | #3413 |
| W4-L album collections, comments and likes | #3416 |
| W4-L person groups and sharing a person | #3435 |
| W4-M memories strip switch | #3434 |

Fixes found on the way: the info sheet's drag crashed Expo Go because `snapTarget` was not a worklet
(#3430); OpenStreetMap answered the default User-Agent with its "Access blocked" tile (#3431); image
requests kept the access token from before a background refresh, so new images failed after five minutes
(#3433); the osv-scanner ignores for css-what 6 until css-select 7 reaches its users (#3429).

Left out on purpose: the Faces page's group filter and the `?group=` address on People (#3435); editing a
place's circle or icon (#3412); single sign-on is untested against a real identity provider (#3413).

## Rules for every wave agent

- Work only in your own git worktree created from `origin/dev`
  (`git -C C:/Users/Niaz/librephotos/monorepo worktree add C:/Users/Niaz/librephotos/<wt-name> -b <branch> origin/dev`).
  Never touch `C:/Users/Niaz/librephotos/monorepo` itself, never `git stash` (shared stack: use WIP
  commits), never `grep -r` from `C:/Users/Niaz/librephotos` (150+ worktrees). Absolute paths only.
- Install with `fnm exec --using=26.14.0 -- npm.cmd ci --ignore-scripts --no-audit --no-fund` at the
  worktree root (about 3 minutes). Do not junction another worktree's `node_modules`.
- Checks: `fnm exec --using=26.14.0 -- node node_modules/typescript/bin/tsc -p apps/mobile --noEmit`,
  eslint for `apps/mobile`, and only the jest tests you touch locally
  (`node ../../node_modules/jest/bin/jest.js <paths>` from `apps/mobile`). The full suite runs on CI;
  the machine is shared, so do not run the full suite locally.
- Read `apps/mobile/AGENTS.md`, `apps/mobile/README.md` (constraints) and the Expo SDK 57 docs. Expo Go
  only: no native modules outside Expo Go. Synced entities render from SQLite, everything else through
  TanStack Query. Queueable edits go through the outbox, online-only controls show the offline state.
  Every string through `t()` (English in `src/i18n/locales/en.ts`).
- TypeScript: no `any`, no `@ts-ignore`/`@ts-expect-error`, no `as unknown as`, no eslint-disable.
  Endpoints come from `packages/api-client` (zod schemas); add a schema there only when missing, and run
  the frontend prettier check on `packages/api-client` if you touch it.
- No code comments on added lines (docstrings included). Every PR updates the user docs under
  `apps/docs/docs/user-guide/mobile/` and keeps the German copy under
  `apps/docs/i18n/de/docusaurus-plugin-content-docs/current/user-guide/mobile/` structurally in step.
- Stateful files (globs in `verification/stateful-paths.json`) need a TLA+ model change under
  `verification/mobile-sync/` or `verification/mobile-device/` plus `expectations.json` in the same PR;
  run `node scripts/check-verification.mjs --only <area>/`. Prefer putting online-only actions in
  non-stateful files when that is the natural design anyway.
- Mark new docs with `<Since version="1.9.0" />` (1.8.0 shipped on 2026-12-08) and name things after
  `apps/docs/docs/development/glossary.md`.
- Run `node scripts/check-changed.mjs` (runs the checks of every area you changed) and
  `node scripts/check-conventions.mjs --base origin/dev` before pushing. Fix failures, never add a
  suppression or baseline entry.
- Tests: every new action gets a jest test (rn project for screens, node project for SQL).
- One PR per agent against `dev`, title in the style of recent PRs, body with a summary, a test plan and
  `🤖 Generated with [Claude Code](https://claude.com/claude-code)`. Commits end with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Check `git branch --show-current` before
  committing and `git ls-remote origin refs/heads/<branch>` after pushing.
- Do not merge. Report the PR number, head SHA, what was done, what was skipped and why.

## Found while shooting PR screenshots (already on dev)

- Viewer opens with a black main image when opened from further down the timeline; it renders after a swipe or filmstrip tap.
- Tapping a filmstrip neighbour changes the image but not the title or filmstrip highlight.
- `OptionSheet` stops above Android's gesture-navigation bar, leaving an undimmed strip.
- Contributors cannot remove their own photos from someone else's album (the outbox uses the owner-only edit endpoint).
- Entering selection mode on the Photos timeline hides the Memories strip, so the list jumps about 550 px under the finger.
- The day-header check circle looks the same whether the day is fully selected or not.
- The bulk Set location sheet is titled "Edit location" and does not say how many items it applies to.
- On the Named tab opened from Review faces, the chosen person's chip starts scrolled out of view.
- The Change person sheet leaves the info sheet's Albums row visible under it.
- Place albums have no covers on the phone: the sync feed sends none.
- The Places section in Collections is hidden when there are no place albums, which also hides the Map card.
- With the Memories strip turned off, only the memories notification opens the Memories list.
- Locally on Windows, `AlbumThreadSection.test.tsx` "deletes your own comment after asking" fails every
  time while it passes on CI.
