[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=plastic)](https://github.com/LibrePhotos/librephotos/blob/dev/apps/frontend/LICENSE)
<a href="https://hosted.weblate.org/engage/librephotos/">
<img src="https://hosted.weblate.org/widgets/librephotos/-/librephotos-frontend/svg-badge.svg" alt="Translation status" />
</a>

# LibrePhotos Frontend

The web frontend for [LibrePhotos](https://github.com/LibrePhotos/librephotos) — a self-hosted, open-source photo management service.

Built with **React 19**, **TypeScript**, and **Vite**.

## Tech Stack

| Category             | Technology                                                                                     |
| -------------------- | ---------------------------------------------------------------------------------------------- |
| UI Framework         | [React 19](https://react.dev/) with [TypeScript](https://www.typescriptlang.org/)              |
| Build Tool           | [Vite](https://vite.dev/)                                                                      |
| Component Library    | [Mantine 9](https://mantine.dev/)                                                              |
| Routing              | [TanStack Router](https://tanstack.com/router)                                                 |
| Data Fetching        | [TanStack Query](https://tanstack.com/query)                                                   |
| Maps                 | [MapLibre GL](https://maplibre.org/) via [react-map-gl](https://visgl.github.io/react-map-gl/) |
| Charts               | [Recharts](https://recharts.org/)                                                              |
| Internationalization | [i18next](https://www.i18next.com/)                                                            |
| Form Validation      | [Zod](https://zod.dev/)                                                                        |
| Tooling              | [Bun](https://bun.com/): install, `bun fmt`, `bun lint`, `bun check`, `bun test` (Vitest API)  |

## Development

### Using Docker (recommended)

The easiest way to develop is via Docker Compose, which sets up the full stack (backend, frontend, database, proxy) with hot-reload enabled. See the [development install guide](https://docs.librephotos.com/docs/development/dev-install) and the backend [CONTRIBUTING.md](https://github.com/LibrePhotos/librephotos/blob/dev/apps/backend/CONTRIBUTING.md) for step-by-step instructions.

### Standalone (frontend only)

If you want to work on the frontend independently:

```bash
# Install dependencies (Bun, the version in ../../.bun-version)
bun install

# Start the development server
bun run start

# Run tests
bun run test

# Run tests with coverage
bun run test:coverage

# Type check
bun run typecheck

# Production build
bun run build
```

> **Note:** The frontend expects a running LibrePhotos backend. See the [backend repo](https://github.com/LibrePhotos/librephotos) for setup instructions.

### Linting & Formatting

`bun lint` runs the ESLint config (`eslint.config.mjs`) and `bun fmt` formats like Prettier with
`prettier.config.cjs`, import sorting included.

```bash
# Check for linting errors
bun run lint:error

# Auto-fix linting issues
bun run lint:error:fix

# Format, or check the formatting
bun run format
bun run format:check
```

Code style conventions:

- Line length: 120 characters
- `bun fmt` for formatting (configured in `prettier.config.cjs`)
- Functional components with hooks
- TypeScript types preferred over interfaces

## Contributing

Contributions are welcome! Please see the [CONTRIBUTING.md](https://github.com/LibrePhotos/librephotos/blob/dev/apps/backend/CONTRIBUTING.md) in the backend app for:

- Development environment setup
- Docker architecture overview
- Code quality standards
- Pull request guidelines

For translations, help out on [Weblate](https://hosted.weblate.org/engage/librephotos/).

## License

This project is licensed under the [MIT License](LICENSE).
