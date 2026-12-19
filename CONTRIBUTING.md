# Contributing to LibrePhotos

Thanks for your interest in contributing! This is a monorepo — contributions to any of the apps or to the deployment tooling live in this single repository. Open issues and pull requests here, not against the archived `librephotos-frontend`, `librephotos-docker`, `librephotos.docs`, or `librephotos-mobile` repositories.

> **Found a security vulnerability?** Do not open an issue for it — see
> [SECURITY.md](SECURITY.md) for how to report it privately.

## Where to start

| You want to work on… | Go to |
|---|---|
| The Django API, ML pipelines, background jobs | [apps/backend/](apps/backend/) and [apps/backend/CONTRIBUTING.md](apps/backend/CONTRIBUTING.md) |
| The React web client | [apps/frontend/](apps/frontend/) and [apps/frontend/README.md](apps/frontend/README.md) |
| The Expo mobile app (Android and iOS) | [apps/mobile/](apps/mobile/) and [apps/mobile/README.md](apps/mobile/README.md) |
| The documentation site | [apps/docs/](apps/docs/) |
| Docker images, Compose configs, Kubernetes manifests | [deploy/](deploy/) |
| Translations | https://hosted.weblate.org/engage/librephotos/ |

## Dev environment

The full stack (backend + frontend + db + proxy) runs via Docker Compose from [`deploy/`](deploy/). See the [development install guide](https://docs.librephotos.com/docs/development/dev-install) for step-by-step instructions.

Each app can also be worked on standalone:
- Backend: see [apps/backend/CONTRIBUTING.md](apps/backend/CONTRIBUTING.md)
- Frontend: `cd apps/frontend && bun install && bun run start`
- Mobile: `npm ci` at the repo root, then `cd apps/mobile && npx expo start` (see [apps/mobile/README.md](apps/mobile/README.md))
- Docs: `cd apps/docs && bun install && bun run start`

## Pull requests

- **One PR, one concern.** Cross-app PRs (e.g. backend API change + frontend client update) are welcome and encouraged — that's a core reason for the monorepo — but unrelated changes should be separate PRs.
- **Target `dev`**, not `main`. `dev` is the default branch.
- **Conventional commit messages** are appreciated but not required.
- **Docs and no comments.** Every change to an app, a package or `deploy/` changes the docs in `apps/docs` in the same PR, and new or changed code carries no comments. The `conventions` workflow checks both on every PR; run `node scripts/check-conventions.mjs` before pushing. See [Conventions](https://docs.librephotos.com/docs/development/contribution/conventions).
- **CI runs path-filtered workflows.** A PR touching only `apps/frontend/` will only trigger the frontend lint/build; a PR touching backend + frontend triggers both.

## Code of conduct

Be kind. Disagreements happen; make them about code, not people.

## License

By contributing, you agree your contributions are licensed under the [MIT License](LICENSE).
