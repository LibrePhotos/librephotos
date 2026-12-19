---
title: "Mobile"
description: "Development Information regarding the LibrePhotos Mobile App."
sidebar_position: 3
last_modified_at: 2026-12-12
---

The LibrePhotos mobile app lives in [`apps/mobile/`](https://github.com/LibrePhotos/librephotos/tree/dev/apps/mobile). It is an [Expo](https://expo.dev/) (React Native, New Architecture) app for Android and iOS with an offline-first data model: a local SQLite mirror of the library, kept current by delta sync against the backend, plus camera-roll backup. The [app README](https://github.com/LibrePhotos/librephotos/tree/dev/apps/mobile#readme) is the full developer guide, and the design documents are in [`plans/mobile-v2/`](https://github.com/LibrePhotos/librephotos/tree/dev/plans/mobile-v2). How the delta feeds page and resume is in [Delta sync cursor](../backend/delta-sync.md).

The database on the phone is the shared package `packages/local-db`, which the desktop app uses too; `apps/mobile/src/db/` only opens it (the expo-sqlite executor), migrates it and provides `useReactiveQuery`. [On-device database](../../local-database.md) describes the package, the executor contract, migrations and live queries.

The photo grids are in `apps/mobile/src/components/pig/`, the phone's version of the web's `react-pig`. `justify.ts` turns photos into rows of equal height that fill the width, with the same row target as the web's `getMinAspectRatio`; `timelineRows.ts` adds the date headings and lets short days share a row. FlashList draws one list item per row and recycles the rows. `useTimelinePosition.ts` keeps the timeline at the same photo when a pinch changes the rows. Use `MirrorGrid` for a plain grid and `TimelineList` for one with date headings.

## 🔨 Setup

You need [Node.js](https://nodejs.org/) 24, which is what CI uses.

The app is an npm workspace together with the shared API client in `packages/api-client`, so install once from the repository root. The root `package-lock.json` is the only lockfile:

1. `npm ci` at the repository root
2. `cd apps/mobile`
3. `npx expo start --go` and scan the QR code with Expo Go, or build a development build with `npx expo run:android` / `npx expo run:ios`

The native `android/` and `ios/` folders are not committed. `expo prebuild` generates them from `app.json`.

## ✨ Code Standards

Every pull request that touches `apps/mobile/`, `packages/` or the root `package.json` / `package-lock.json` runs typecheck, lint and the Jest suites in CI. Run the same checks locally before pushing:

```bash
npm run check --workspace apps/mobile
```

The shared API client and the on-device database have their own checks:

```bash
npm run test --workspace packages/api-client
npm run typecheck --workspace packages/local-db
npm run lint --workspace packages/local-db
npm run test --workspace packages/local-db
npm run db:check --workspace packages/local-db
npm run test --workspace packages/decode-uri-component
```

Gesture callbacks (`Gesture.Pan().onUpdate(...)` and the like) run on the UI thread, unless the gesture says
`.runOnJS(true)`. A function such a callback calls must be a worklet: put `"worklet";` first in its body, or hand
the work back with `runOnJS(fn)(...)`. Calling a plain function there crashes the app at the moment the gesture
fires, and Jest does not notice, because its Reanimated mock runs everything on one thread. A test can check that a
helper is a worklet with `expect(helper).toHaveProperty("__workletHash")`, as `features/viewer/geometry.test.ts`
does for the sheet's `snapTarget`.

`packages/decode-uri-component` is a CommonJS port of decode-uri-component 0.5.1 that the root `package.json` gives to `query-string` 7, which `expo-router` uses to parse deep link queries, in place of the vulnerable 0.2.2. It goes away with Expo SDK 58, whose `expo-router` no longer uses `query-string`; its README lists what to delete.

## 🔑 Tokens on image requests

expo-image has no cookie jar, so a screen puts the access token in the `Authorization` header of each image request it makes. Get the token from `useAccessToken` (`src/hooks/use-access-token.ts`) and pass it on as it changes; do not read it once and keep it. A production server's access tokens live five minutes and the transport renews them in the background, so a token kept from the first render gets every image after that answered with 401. The hook reads the token again after every write in `src/lib/tokenStorage.ts` (a refresh, a sign-in, a server move, a logout), which tells it through `subscribeAccessToken`.

## 🌐 Translations

English strings live in `apps/mobile/src/i18n/locales/en.ts`. Other languages fall back to English until translations are added.
