# LibrePhotos web app

React 19 + TypeScript, Vite, TanStack Router (file routes in `src/routes`, `routeTree.gen.ts` is
generated) and TanStack Query, Mantine 9, i18next, zod. Node is the version in `.nvmrc`; Yarn 1.

## Commands

Run from `apps/frontend`:

- `yarn install --frozen-lockfile`
- `yarn lint:error`: ESLint over src, e2e and the config files, zero warnings (`--max-warnings 0`), Prettier included; unused or undescribed disable comments fail too
- `yarn format:check`: Prettier over this app and `packages/api-client` (one config, `prettier.config.cjs`); `yarn format` fixes. Non-English locales are ignored
- `yarn typecheck`: plain `tsc --noEmit` over `src/` (`tsconfig.json`) and `vite.config.ts` (`tsconfig.node.json`). Zero errors, no baseline; any error fails
- `yarn typecheck:e2e`: `tsc --noEmit` over the Playwright suite (`e2e/tsconfig.json`); needs `e2e/` dependencies installed
- `yarn --cwd e2e screens:unit`: the helpers of the docs screenshot run. The shots in `apps/docs/static/img/shots/` and their `manifest.json` come from `yarn --cwd e2e screens` (`e2e/screens/manifest.ts`); never edit `manifest.json` by hand, `e2e/screens/files.test.ts` fails when it differs from what the run writes
- `yarn knip`: unused dependencies, files and exports (`knip.json`), zero findings
- `yarn test`: vitest (includes `src/fileNames.test.ts`, the file-name rule)
- `yarn build`, `yarn start`

CI (`lint-frontend.yml`, `typecheck-frontend.yml`) runs the same scripts, so a green local run means a
green CI run. To develop against a local backend, copy `.env.development.example` to
`.env.development` and set `VITE_BACKEND_URL`; Vite proxies `/api` and `/media`.

## Rules

- A change to stateful code (API layer, upload queue, editor state, selection; listed in
  `verification/stateful-paths.json`) is formally verified with TLA+ in the same PR: see the root `AGENTS.md`
  and `verification/README.md`.
- No `any`, written or inherited (`JSON.parse`, an untyped mock, a catch-all prop), and no assertion
  that claims more than the value is, `!` included. Narrow unknown data with a type guard or parse it
  with its zod schema. In tests, use `defined()` from `src/util/defined.test-utils.ts` when a value
  must be there.
- Type mocks: `vi.fn<(arg: T) => R>()` or `vi.fn(implementation)`, never a bare `vi.fn()`.
- Tests stay inside vitest's 5 s on a busy machine: no `@mantine/core/styles.css` (`ban/test-mantine-stylesheet`; jsdom's `getComputedStyle`, which focus and popovers call all the time, matches every loaded rule, so import only the per-component sheets an assertion reads), no real-time polling for something that should not happen, and a test that is heavy by design gets its own `{ timeout }` with the reason, never a higher global one.
- Size: a file in `src` has at most 400 lines and a function at most 250, blank lines and comments not counted (`max-lines`, `max-lines-per-function`; tests exempt), and a route file renders one component (`react/no-multi-comp`): everything else lives under `components/`. A file over a limit is in `eslint-size-baseline.json` at its measured size, so it can shrink but not grow: extract before you add to it, and never add an entry. After shrinking one, run `UPDATE_SIZE_BASELINE=1 yarn test eslint.config.test.mjs` and commit the JSON (the test fails while it is stale).
- File names have no dashes or underscores (`src/fileNames.test.ts` fails on them). Components are `PascalCase.tsx`, hooks `useX.ts(x)`, other modules `camelCase.ts`; route files follow TanStack's `$param`/`_layout` syntax. There is no lodash: native code, or the helpers in `src/util/helpers.ts` (lint bans `lodash` and `lodash-es`).
- Knip (`yarn knip`) runs in CI: an unused dependency, file or export fails it. Delete the code or drop the `export`; do not add a dependency nothing imports.
- A failed mutation is toasted once by the QueryClient (`src/api_client/mutationErrors.ts`) unless the hook has its own `onError`; a caller that reports a failure itself in `mutate(..., { onError })` calls the hook with `{ reportsErrors: true }` (hooks take `MutationErrorOptions`), and a success toast waits for `onSuccess` (`src/architecture/mutationErrors.test.ts`).
- Toasts go through `notification.success|error|warning|hide` from `src/service/notifications`, never
  `@mantine/notifications` (lint bans it; the colours live in `toast.ts`). A message shown from two
  places gets a named helper there.
- No `@ts-ignore`, `@ts-expect-error` or `@ts-nocheck`; fix the type.
- Every promise is awaited, returned or discarded with `void`. In a mutation's `onSuccess`/`onSettled`,
  return the invalidation (`Promise.all` for several) when the UI should wait for fresh data, `void` it
  when it should not. Event props get a sync function: `onClick={() => void navigate(...)}`. Old findings
  sit in `eslint-suppressions.json` (ESLint bulk suppressions): never add to it to get a PR green; after
  fixing some, run eslint with `--prune-suppressions`, since a stale entry fails the lint.
- A `switch` over a union names every member (a `default` does not count). `type`, not `interface`
  (module augmentation excepted); `import type` for type-only imports. No `console.log`, `.debug` or
  `.info`; `console.warn`/`console.error` stay until there is an error reporter.
- A new "use X, not Y" convention is one entry in `importBans`, `syntaxBans`, `globalBans` or
  `propertyBans` in `eslint.config.mjs` (with `allowIn` for the module that owns Y) plus its planted
  violation in `eslint.config.test.mjs`; never set a `no-restricted-*` rule in a config block. Each entry
  becomes its own rule `ban/<id>`, so one ban's exemption cannot drop another.
- `tsconfig.json` is strict with `noImplicitReturns`, `noImplicitOverride` and `noUncheckedIndexedAccess`
  (an index read is `T | undefined`: guard it, use `?.`, or `defined()` in tests). `allowJs` is off.
- Dates: parse and format only through `src/util/dateUtils.ts` (luxon). Pick the parser by what the value is: `parsePhotoTimestamp` for an `exif_timestamp` (wall clock tagged UTC), `parseInstant` for a real instant, `fromUnixSeconds` for epoch seconds, the wall-clock helpers (`photoTimestampWallClock`, `wallClockToPhotoTimestamp`, `toDateTimeInputValue`, `fromDateTimeInputValue`) for the strings of the date and time inputs. Date and time fields are `components/common/NativeDateInput` (native inputs, no picker library). No `.setLocale()`: the UI language is luxon's default, set in `i18n.ts`. The `ban/date-*` and `ban/dayjs` lint rules enforce it.
- Server data goes through the API layer (see "API layer" below), not components. A component, route,
  `hooks/` or `util/` module never fetches: add a hook or function in `src/api_client/<domain>` (lint bans
  `fetch` and importing `apiClient` outside the API layer). Media URLs come from `mediaUrl` and media files from
  `fetchMedia`/`probeMedia` (`src/api_client/media/mediaUrl.ts`, `ban/media-url` on a `/media/` string), so
  paths, cookies and errors are handled in one place.
- React Query keys come from the domain's factory (`albumKeys`, `userKeys`, ...) in `@librephotos/api-client`
  (`packages/api-client/src/hooks/queryKeys.ts`, shared with the mobile app's hooks), and every photo grid's
  from `photoGridKeys` (root `["photoGrid"]`): add the key to the factory, invalidate by prefix
  (`photoGridKeys.all` refreshes every grid), never write a key literal (`ban/query-key-literal`); every value
  a `queryFn` reads goes into the key (`@tanstack/query/exhaustive-deps`). Hooks get the client from
  `useQueryClient()`; the `queryClient` singleton is for `api_client/api.ts` and `index.tsx` (`ban/query-client-singleton`).
- Cookies go through `src/api_client/authCookies.ts` (`getAuthCookie`, `setAuthCookie`, `clearAuthCookies`),
  which gives them their flags (path `/`, SameSite=Lax, Secure on HTTPS) over `documentCookie.ts`; lint bans `document.cookie`
  everywhere else (`ban/document-cookie`; tests may read it).
  The `jwt` cookie is HttpOnly and the server clears it on logout (`/api/auth/token/blacklist/`).
- Follow a job or wait on a condition with `pollWhile`, `pollUntil` or `invalidateAfter` from
  `@librephotos/api-client` (`packages/api-client/src/polling.ts`), with a `POLL_*_MS` name for the
  interval. Lint bans a number in `refetchInterval`/`pollingInterval` and a raw `setTimeout`/`setInterval`
  in `src/api_client` and `packages/api-client` (the polling module is the one place that sets timers).
- A list the UI shows whole is read with `fetchAllPages(client, endpoint)` from `@librephotos/api-client`
  (`packages/api-client/src/transport/pages.ts`), which follows the server's `next` links; parse its rows with
  the list's zod schema. Reading one page of a paginated list drops every row past it (backend
  `api/drf/pagination.py`). Page envelopes spread `PageFields` from the package's `schemas/common.ts`.
- A failed request rejects with `ApiError`: branch on its `status` or `serverCode` (the backend's
  `errors[0].code`), never on message text; show only `serverMessage`, never `message`.
- `packages/api-client` runs on this app's zod and React Query (`resolve.dedupe`, tsconfig `paths`) and on the mobile app's: shared schemas use zod 4 APIs only, and a zod or React Query bump here moves `apps/mobile`, the package and the root `package.json` too (`scripts/check-shared-deps.mjs` fails otherwise). `yarn test` runs the package's suite as the `api-client` vitest project.
- A response schema in `packages/api-client` is listed in `src/__tests__/contract-map.ts` with its OpenAPI component (or in `UNMAPPED` with the reason), and `openapi.contract.test.ts` compares the two (field names, required, nullability, types) against `apps/backend/openapi.json`. A difference fails unless `contract-baseline.json` lists it with a reason; that file only shrinks. Optional-for-older-servers is allowed and needs no entry.
- An integer id that a server sends, or once sent, as a string is read with `IntegerId` from `packages/api-client/src/schemas/common.ts`, which always gives a number, so ids from different responses compare and key alike. The contract test reports a server `id` that is a non-UUID string, or an `IntegerId` field the schema types as a string, as `string-id`.
- User-visible text uses `t()` with a key in `src/locales/en/translation.json`: add the English string
  there first. Never edit the other locales; Weblate fills them in.
- Translation keys are type-checked against the English file (`src/@types/i18next.d.ts`), so `t()` takes
  a key literal, never a `string`. A key picked at runtime comes from a typed map
  (`Partial<Record<Value, ParseKeys>>`, e.g. `components/job/jobTypeLabel.ts`, with a fallback for a value
  the map lacks) or a template literal over a union type. No English defaults (`t(key, "Text")`,
  `defaultValue`) and no children in `<Trans>` (`ban/t-default*`, `ban/trans-children`).
  `src/i18n.keys.test.ts` fails on an English key no source file uses; `src/locales/unusedKeysBaseline.txt`
  only shrinks.
- Every page header is `components/PageHeader` (the page's one `h1`); `PageHeader.test.tsx` fails on any other `order={1}` or `<h1` in source. A `PhotoListView` under a page's own header (any component, or a route with a PageHeader) passes `header` (`null` or its own) or, to keep the default header's selection bar, `titleOrder={2}`; the same test fails otherwise.
- Page gutter: the app shell adds no padding, and every page keeps `PAGE_GUTTER` (20px, `PAGE_GUTTER_MOBILE` 12px on a phone, both in `uiConstants.ts`; `PAGE_GUTTER_PX` is the responsive prop) through PageHeader plus `components/PageBody` (PhotoListView and TileGrid keep it themselves), so content edges do not jump between routes. A route file puts no theme-size `p`/`px` on a layout element and no `Container` (`src/architecture/pageGutter.test.ts`); the settings-type pages (Settings, Profile, Library, Admin, Jobs, a job) wrap header and body in `components/SettingsPageFrame`, which keeps the same gutter and a left-aligned reading-width column holding the header and the cards (plus SectionNav's list where there is one).
- Dialogs are components: a `*Modal.tsx` with `opened` and `onClose` props (under `components/modals` when shared, next to its feature otherwise), opened by its parent with `useDisclosure` from `@mantine/hooks`. Lint bans `<Modal` in `src/routes`, `useState` for open state and `@mantine/modals`, so there is one way to open a dialog.
- Tabs: hidden `Tabs.Panel`s stay mounted under React `<Activity mode="hidden">` (Mantine 9 default: no effects or query fetches, per-tab state kept). To unmount them, set `keepMounted={false}` on `<Tabs>`; on a `Tabs.Panel` it does nothing (`ban/tabs-panel-keep-mounted`).
- Forms: a component that collects input and submits it uses `useForm` from `@mantine/form` with `validate: schemaResolver(make<Form>Schema(t), { sync: true })`, the zod schema in a `<Form>.schema.ts` next to it (`-<form>.schema.ts` in `src/routes`). The factory takes `t`, so every message is translated text. Shared rules live in `util/formSchemas.ts` (`email`/`optionalEmail` on `z.email()`, never a regex; `uniqueName` for a trimmed, case-insensitive name clash, `newName` for a person/album/tag name; `withMatchingPasswords`; `withNewPassword` for `settings/PasswordEntry`, whose fields belong to the parent form). An external check (a picker's path validity) is a factory argument; an async one (name availability) feeds `form.setFieldError`. Lint bans an object of rule functions in `validate`, and `src/architecture/forms.test.ts` fails on a `useState` form: one with a submit button, or a `useState` input with an `error` or a Button `disabled` by its value.
- Persist UI state with `useStoredState` (or `readStored`/`writeStored`) from `util/storage`, with a key in `STORAGE_KEYS`; the key is versioned, and a change of shape moves the old value across. Lint bans `localStorage` and `sessionStorage` everywhere else, because every other read has to be the one that survives a corrupt value.
- Components talk through props or context (the lightbox's `useLightboxCommands`), not `window` custom events: lint bans `CustomEvent` and `window.dispatchEvent`, since any listener on the page would receive them.
- A control that cannot be used says why: wrap it in `components/common/DisabledReason` with a `reason` instead of setting `disabled` (it stays focusable, `aria-disabled`, and shows the reason on hover and focus; a `Menu.Item` also stays in the menu's arrow-key order). A Tooltip around a `disabled` control never opens (`ban/tooltip-disabled-control`), and lint bans `disabled` on a `Menu.Item` (`ban/menu-item-disabled`) and on a menu's button (`ban/menu-target-disabled`: put `DisabledReason` around the `Menu.Target`).
- Accessible names: a Tooltip is not a name. An `ActionIcon` has an `aria-label` (a decorative one is `component="span"`, `ban/action-icon-name`), an image has `alt` (`alt=""` when text next to it says the same; `Tile` defaults to that), and a link or button that holds only an image is named with `aria-label` or the image's `alt`. A clickable element that cannot be a `<button>` spreads `buttonRoleProps` from `util/a11y.ts`. `eslint-plugin-jsx-a11y` (`alt-text`, `anchor-has-content`, `control-has-associated-label`, block `a11y/names` in `eslint.config.mjs`) checks Mantine's `Image`, `Anchor` and buttons as the elements they render.
- Loading and errors: a page or section's first load is `src/components/common/PageLoader.tsx` (a refetch keeps an inline `<Loader size="xs" />`), no data is `EmptyState`, a failed list request is `ErrorState` (`compact` in a card or table row) from `useListFailure` (or `ListEmptyState`, or `PhotoListView`'s `error`) so a failure never reads as an empty library (`src/architecture/errorStates.test.ts`), and a component that wraps a third-party renderer (lightbox, maps, statistics charts) puts `FeatureBoundary.tsx` inside itself so its render error does not replace the page. Lint bans a returned `<Loader />`, `Center`/`Stack` + `Loader` and `componentDidCatch` outside those two files.
- Lists and grids: photo layouts render through `components/photolist/PhotoListView` (react-pig is its engine), fixed-size tiles through `components/virtual/TileGrid` (the faces grid on `VirtualGrid` is the one exception) and rows whose height depends on their text through `components/virtual/VirtualList`; lint bans other imports of react-pig, `@tanstack/react-virtual` and `VirtualGrid`, and `rowIndex *` cell math. A plain `.map()` is only for a list bounded by a server page size or a hard cap of at most 100 items; anything that grows with the library uses one of them, or a long list mounts thousands of nodes.

## API layer

- Decided in #2347: `packages/api-client` owns every request. One endpoint function per call in
  `packages/api-client/src/endpoints` parses the answer with its zod schema (`src/schemas`) and returns
  the parsed type, so web and mobile share one typed copy. `src/api_client/<domain>` keeps thin hooks:
  `useQuery`/`useMutation` around `endpoints.<name>(apiClient, ...)`, keys from the package's factories,
  invalidation and toasts. Package schemas, types and keys are imported from `@librephotos/api-client`
  where they are used, never re-exported (`ban/api-client-reexport`); a domain's `types.ts` holds only
  web-only types (hook parameters, UI shapes).
  A value the server gives meaning to (the unknown group's name, `UNKNOWN_PERSON_NAME`) is the package's
  constant, never a typed copy (`ban/unknown-person-literal`).
- Two hooks share a key only when they cache the same value: where a web hook reshapes an answer
  (groups, sorts, placeholders), the package hook keys the raw answer with the `...Raw` entry in the same
  family (`src/api_client/hookConvergence.test.tsx`). Changing a key value moves mobile too: `src/api_client/queryKeys.test.ts`
  pins which queries each invalidation refreshes.
- A new call: schema (plus its `contract-map.ts` entry), endpoint and a fixture test in
  `packages/api-client/src/__tests__`, then the hook. Run the package's and `apps/mobile`'s checks too: the
  package ships to mobile. A parse failure throws `ResponseParseError`, which the QueryClient in `api.ts`
  reports, so a hook adds no parse handling of its own.
- Lint: `ban/api-client-method` (an `apiClient.<method>` call outside `api.ts` and tests), `ban/api-client-zod`
  and `ban/api-client-zod-utils` (zod or `util/zodUtils` in `src/api_client`). Every domain is on the package
  and `eslint-suppressions.json` has no entry for these rules, so a new violation fails lint. A UI-only zod
  enum (a route's search params) lives next to its component, not in `src/api_client`.
  `endpointReturnTypes.test.ts` in the package fails on an endpoint returning `Promise<unknown>` (no exceptions left).

## Styling

- Colours come from the theme so dark mode works: Mantine colour props (`c`, `color`, `bg`), `var(--mantine-color-*)`, and `light-dark()` when a value differs per scheme. Deliberate non-theme colours have one home each: chart palettes in `src/theme/chartColors.ts`, map layer colours in `src/theme/mapColors.ts`, the dark scheme's neutral scale in `src/theme/palette.ts`, and CSS variables in `src/theme/colors.css`: neutral black/white shades for scrims, borders and shadows (`--app-scrim-black-30` is black at 30 % opacity; add a step there rather than writing `rgba()`) and a few named accents.
- `light-dark()` works in a build only because `src/theme/colors.css` declares a literal `color-scheme` for each of Mantine's schemes: Lightning CSS (Vite's CSS minifier) rewrites `light-dark()` into variables that only such a declaration sets, and the dev server never rewrites it, so check a CSS change in `yarn build` output. `src/theme/colors.test.ts` fails if the rewrite reads a variable that is not set.
- Static styling is Mantine style props or a CSS module (`Foo.module.css` next to the component); `style={{}}` is for values computed at runtime. Hover and focus are CSS (`:hover`, `:focus-visible`), never a handler that writes `style` (lint: `ban/style-from-handler`). No `!important` and no global component stylesheet: global CSS is only `App.module.css` and the theme setup in `src/index.tsx`.
- Colours name a role: no colour or `brand` (the primary), `gray`/`dark`/`dimmed`, `red` (danger), `orange` (warning), `green` (success); `var(--mantine-primary-color-*)` in CSS. Palette hues (`blue`, `cyan`, `grape`, `indigo`, `lime`, `pink`, `teal`, `violet`, `yellow`) only appear in `src/theme/colors.css` as a named `--app-*` accent (`ban/palette-color`; `styles.test.ts` counts `--mantine-color-<hue>-*` in CSS).
- Surfaces come from `components/common/surfaces`: `ContentCard` (a page block; `SettingsCard` builds on it), `Panel` (inside a card or dialog), `FloatingCard` (over the page), `MediaCard` (with an edge-to-edge photo). Only that folder imports Mantine's `Card`/`Paper` (`ban/raw-surface`), and their props omit `radius`, `shadow` and `withBorder`.
- Mantine style props take any string, so a typo or wrong value fails silently: check a converted component's computed styles in light and dark.
- `src/architecture/styles.test.ts` counts colour literals, `!important`, global stylesheet imports and `style={{` per file against `src/architecture/stylesBaseline.json`. A file may not go above its count and a new file starts at zero. The baseline only shrinks: after lowering a count, run `UPDATE_STYLES_BASELINE=1 yarn test src/architecture/styles.test.ts` and commit the JSON (the test fails while it is stale).
