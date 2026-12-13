# LibrePhotos

A self-hosted photo manager. Monorepo: `apps/backend` (Django + DRF, Python 3.14), `apps/frontend` (React, Vite,
Mantine), `apps/mobile` (Expo), `packages/api-client` (the zod schemas and endpoints every client uses),
`packages/local-db` (on-device SQLite), `packages/photo-editor` (the photo editor), `apps/docs` (Docusaurus), `deploy/`.

- Before pushing, run `node scripts/check-changed.mjs`: CI is path-filtered, and it runs the checks of every area
  you changed. A failing check's message names the fix; fix the code, never add a suppression or a baseline entry.
- A change to stateful code (`verification/stateful-paths.json`) is modelled in TLA+ in the same PR: method in
  `verification/README.md`.
- Docs deploy from `dev` before a release: mark what is new with `<Since version="<next release>" />`.
- Name things after `apps/docs/docs/development/glossary.md` (Event, Thing, Tag, Keyword, Person, Face, ...).
- Keep a PR to one concern; a cross-app PR is fine when one feature needs it.
- A new convention is a lint rule, test or CI step whose message names the fix. Add a line to an `AGENTS.md`
  only for what no check can catch.
