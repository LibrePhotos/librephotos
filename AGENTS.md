# LibrePhotos

A self-hosted photo manager. This is a monorepo; each app has its own stack and its own
`AGENTS.md`. Read the one for every app you change.

| Path | What | Guide |
| --- | --- | --- |
| `apps/backend` | Django 6.1 + DRF on Python 3.14, its own task queue, ONNX sidecars | `apps/backend/AGENTS.md` |
| `apps/frontend` | React 19, Vite, TanStack Router/Query, Mantine 9, i18next | `apps/frontend/AGENTS.md` |
| `apps/mobile` | Expo SDK 57, offline-first sync | `apps/mobile/AGENTS.md` |
| `packages/api-client` | Shared zod schemas and endpoints for every request, web, mobile and desktop (#2347) | `apps/frontend/AGENTS.md` (API layer) |
| `packages/local-db` | The on-device SQLite database of mobile and desktop: schema, migrations, queries, writers, change hub | its `README.md` |
| `apps/docs` | Docusaurus 3, deployed to docs.librephotos.com from `dev` | |
| `deploy/` | Dockerfiles, compose, k8s, e2e setup | |
| `tools/report-mail-bridge` | Bun SMTP server that forwards mailed error reports to the maintainers' GlitchTip | its `README.md` |

## Rules

- Every change to what an app or package does (`apps/backend`, `apps/frontend/src`, `apps/mobile/src`,
  `apps/desktop`, `packages/*/src`, `deploy/`) is reflected in `apps/docs/docs` or `apps/docs/blog` in the
  same PR: the user guide for what users see, installation for deploy, settings and env vars, `development/`
  for internal changes. Tests, workflows, lockfiles, translations and version-only dependency bumps are
  exempt; `scripts/check-conventions.mjs` (CI: `conventions.yml`) fails otherwise.
  Docs deploy from `dev` before a release, so say when something is not released yet: write
  `<Since version="<next release>" />` on the line under a heading or at the start of a note
  (`<Since version="1.4.0" /> Up to 1.3.0, ...`). It turns into "New in 1.4.0" when that release post
  is merged (`apps/docs/src/data/releases.json`), and the docs build fails on a version that is neither
  released nor newer than the latest.
- Every change to stateful code (listed in `verification/stateful-paths.json`) is formally verified with TLA+:
  model the steps it changes (state, interleavings, crashes, retries) under `verification/<area>/`, run everystate,
  and record the result in `verification/expectations.json` in the same PR. A fix flips its bug entry to `ok`;
  never weaken a model to change a result. `scripts/check-verification.mjs` (CI: `verification.yml`) fails on a
  result that differs from its expectation, and `scripts/check-conventions.mjs` (CI: `conventions.yml`) on a
  stateful change without a `verification/` change. Never commit a `verification/**/private/` folder.
- New or changed code carries no comments, docstrings included: names, types and tests explain it, and the
  why goes in the commit message, the PR or the docs. A line you touch loses its comment.
  `scripts/check-conventions.mjs` (CI: `conventions.yml`) fails on a comment on an added line; only shebangs,
  `/// <reference>`, `@ts-check`, coding lines, `# raw-create:`, the `# vX.Y.Z` after a SHA-pinned `uses:` and
  generated or vendored files pass.
- Release notes follow `.github/release-notes-template.md`: plain "What's new for you" and "After you update"
  blocks above the technical part, UI labels from `locales/en`, no em dashes. They are written as a post in
  `apps/docs/blog/` and the GitHub release body is generated from it (`scripts/check-release-posts.mjs` in CI).
- Name new code, UI strings and docs after the terms in `apps/docs/docs/development/glossary.md`
  (Event, Thing, Tag, Keyword, Person, Face, ...). Its legacy names stay only where clients depend on them.
- Edit only English strings (`apps/frontend/src/locales/en`). Weblate owns the other languages.
- Make checks pass by fixing the code. Adding `any`, `# type: ignore`, `eslint-disable` or a
  baseline entry to get green is not a fix. The frontend has no baseline (its `tsc` reports zero
  errors); the backend mypy baseline only shrinks.
- CI is path-filtered, so a PR only runs the pipelines of the apps it touches. Run the checks of
  every app you changed before pushing, including `packages/api-client` when mobile or web use it.
- A cross-app PR is fine when one feature needs it (API change plus client). Keep a PR to one concern.
- New convention? Enforce it with a lint rule, test or CI step, then add one line to the relevant
  `AGENTS.md`. Unenforced guidance drifts.
- Use the tool versions the repo pins: Node from `apps/frontend/.nvmrc`, ruff and mypy from
  `apps/backend/requirements.dev.txt`.

## Deploy

- `deploy/compose/docker-compose.yml` and `docker-compose.unified.yml` both read `librephotos.env`: a new backend
  variable goes into both compose files and `librephotos.env`, with the same `${key:-default}`
  (`apps/backend/api/tests/infra/test_compose_files_in_sync.py` fails otherwise). Build the unified image from the repo root.
- One entrypoint, `deploy/docker/backend/entrypoint.sh`, for the backend and unified images: an image
  difference is a guarded block in it or an `ENV` default in that Dockerfile, never a copy. It touches the
  admin only through `manage.py createadmin`. Every `image:`/`FROM` names a tag other than `latest` and
  `pip install` only takes `-r requirements*.txt`, so Renovate owns every bump (pgautoupgrade majors come as
  their own PR). `apps/backend/api/tests/infra/test_deploy_images.py` enforces all of it.
- A package whose declared dependencies LibrePhotos never uses (tokenizers and huggingface-hub) goes into
  `apps/backend/requirements.nodeps.txt`, installed with `pip install --no-deps` after every install of
  `requirements.txt` (images, `setup_test_env.sh`, workflows, docs); `api/tests/infra/test_no_deps_requirements.py`
  fails on an install that skips it and on a bump that declares a dependency not installed otherwise.

## Commands

- Backend (`apps/backend`): `python manage.py test api.tests`, `ruff check .`, `ruff format .`,
  `python scripts/typecheck.py`, `python scripts/check_dead_code.py`. Details and the no-Docker
  setup: `apps/backend/AGENTS.md`.
- Frontend (`apps/frontend`): `yarn install`, `yarn lint:error`, `yarn format:check`, `yarn typecheck`
  (plain `tsc`, must report 0 errors), `yarn typecheck:e2e`, `yarn test`, `yarn build`, `yarn start`.
- Mobile: `npm ci` once at the repo root (the root `package-lock.json` is the only lockfile), then
  `npm run check --workspace apps/mobile`.
- API client (`packages/api-client`): `npm run typecheck|lint|test --workspace packages/api-client`
  (CI: `api-client.yml`). Its TypeScript, ESLint and vitest majors follow `apps/frontend`, which
  compiles it; its formatting is the web app's `yarn format:check`. No `package-lock.json` but the root one.
  Both apps run its schemas on their own zod 4, so use zod 4 APIs only (lint: `no-deprecated`), and
  bump zod or React Query in the web, mobile, package and root manifests together:
  `node scripts/check-shared-deps.mjs` (CI) fails on a peer-range or zod-major mismatch.
- Local database (`packages/local-db`): `npm run typecheck|lint|test|db:check --workspace packages/local-db`
  (CI: `local-db.yml`). On-device SQLite lives there and only there: schema, migrations, every query and writer.
  An app only provides an executor (`apps/mobile/src/db/client.ts`); everything is async, and atomic writes are
  `db.batch([...])`, never `db.transaction()` (lint in both). Change the schema, then `npm run db:generate --workspace
  packages/local-db`; CI fails when `migrations/migrations.json` is stale.
- Docs (`apps/docs`): `yarn install --frozen-lockfile`, `yarn build`. Every heading below a page title has an explicit
  `{#id}` and a German page under `i18n/de/` changes only words: `node scripts/check-translation.mjs` (CI: `docs.yml`).
- Formal verification (repo root): `node scripts/check-verification.mjs` (`--only <area>/`; `EVERYSTATE=<binary>`
  instead of `npx everystate@0.4.1`) and `node --test scripts/check-verification.test.mjs`. Method and layout:
  `verification/README.md`.
- Conventions (repo root): `node scripts/check-conventions.mjs` (diffs against `origin/dev`; `--base <rev>`,
  `--only comments|docs|verification`) and `node --test scripts/check-conventions.test.mjs`. It needs `typescript` in a
  `node_modules` (`npm ci --workspace packages/api-client --ignore-scripts`) and Python 3.12+ (`PYTHON=`).

## History

The five source repos were imported with `git filter-repo --to-subdirectory-filter`, so
`git log --follow apps/<app>/<file>` shows full history. Tags are namespaced (`backend/`,
`frontend/`, `mobile/`, `docker/`).
