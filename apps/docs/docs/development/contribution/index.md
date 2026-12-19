---
title: "Contribution"
description: "How to contribute to LibrePhotos across the backend, frontend, mobile, and Docker."
sidebar_position: 2
---

# Contributing to LibrePhotos

Thank you for considering contributing to LibrePhotos! We welcome contributions from everyone. Here are some guidelines to help you get started.

## How to Contribute

1. **Fork the Repository**: LibrePhotos is a single monorepo, so there is just one repository to fork: [github.com/LibrePhotos/librephotos](https://github.com/LibrePhotos/librephotos). Everything lives there — `apps/backend/`, `apps/frontend/`, `apps/mobile/`, `apps/docs/`, and `deploy/`. Do not open pull requests against the archived `librephotos-frontend`, `librephotos-docker`, `librephotos.docs`, or `librephotos-mobile` repositories. Depending on what you're working on, see the [Frontend](https://docs.librephotos.com/docs/development/contribution/frontend/), [Backend](https://docs.librephotos.com/docs/development/contribution/backend/), [Docker](https://docs.librephotos.com/docs/development/contribution/docker), and [Mobile](https://docs.librephotos.com/docs/development/contribution/mobile/) guides.

2. **Clone the Repository**: Clone your forked repository to your local machine. A GitHub fork keeps the name `librephotos` by default.
    ```sh
    git clone https://github.com/your-username/librephotos.git
    ```

3. **Create a Branch**: Create a new branch for your feature or bug fix.
    ```sh
    git checkout -b my-feature-branch
    ```

4. **Make Changes**: Make your changes to the codebase. Ensure your code follows the project's coding standards, including the [conventions](./conventions.md) every pull request is checked for: no comments in new code, the docs updated with the change, and a change to stateful code [formally verified](./formal-verification.md) with TLA+.

5. **Commit Changes**: Commit your changes with a descriptive commit message.
    ```sh
    git commit -m "Description of my changes"
    ```

6. **Push Changes**: Push your changes to your forked repository.
    ```sh
    git push origin my-feature-branch
    ```

7. **Create a Pull Request**: Open a pull request against the upstream repository, targeting the `dev` branch (the default branch — not `main`). Provide a clear description of your changes and why they are necessary. See the repository's [CONTRIBUTING.md](https://github.com/LibrePhotos/librephotos/blob/dev/CONTRIBUTING.md) for the full pull-request guidelines.

<!-- ## Code of Conduct

Please note that this project is released with a [Contributor Code of Conduct](https://github.com/LibrePhotos/librephotos/blob/main/CODE_OF_CONDUCT.md). By participating in this project, you agree to abide by its terms. -->

## Reporting Issues

LibrePhotos is a monorepo with a single [issue tracker](https://github.com/LibrePhotos/librephotos/issues) — bugs, feature requests, and documentation problems all go there, not to the archived `librephotos-frontend`, `librephotos-docker`, `librephotos.docs`, or `librephotos-mobile` repositories. Pick the **Bug report**, **Enhancement request**, or **Incorrect/outdated information** template, and label the issue with the affected area (for example `frontend` or `mobile`).

## Getting Help

If you need help, feel free to ask questions on our [Discord server](https://discord.com/invite/xwRvtSDGWb). You can also watch development videos on [Niaz Faridani-Rad's channel](https://www.youtube.com/channel/UCZJ2pk2BPKxwbuCV9LWDR0w).

## Documentation

The documentation site is built with [Docusaurus](https://docusaurus.io/) and lives in [`apps/docs/`](https://github.com/LibrePhotos/librephotos/tree/dev/apps/docs) in the main repository. Improving it is as simple as opening a pull request against that folder — the pages under `apps/docs/docs/` are plain Markdown. To preview your changes locally, run `cd apps/docs && bun install && bun run start`.

## Translations

Translations are contributed through [Weblate](https://hosted.weblate.org/engage/librephotos/), not by editing `apps/frontend/src/locales/<lang>/translation.json` directly — direct edits to the non-English files are overwritten by Weblate. The web app's Weblate component, `librephotos-frontend`, translates the files matching `apps/frontend/src/locales/*/translation.json` in this repository (branch `dev`), with `apps/frontend/src/locales/en/translation.json` as the source. Change only the English strings in code, and translators will pick them up from there. The names of things, `apps/frontend/src/locales/<lang>/tags.json`, are a second component with `apps/frontend/src/locales/en/tags.json` as the source.

### The documentation in other languages {#docs-languages}

This site is also in German, at [`/de/`](pathname:///de/). Its pages are pull requests, not Weblate: a German page is a copy of the English Markdown file under `apps/docs/i18n/de/docusaurus-plugin-content-docs/current/`, with the same path, where only the words change. Heading ids (`{#upload-photos}`), links, code, components and front matter keys stay as they are. `node scripts/check-translation.mjs` in `apps/docs` checks that, and CI runs it. A page that has no German file yet shows the English one with a short note. The `development/` pages stay English. Every new heading in an English page needs an explicit id: `bun run write-heading-ids docs/<file>.md` adds it. Details: `apps/docs/README.md`.

### What's new in other languages {#whats-new-languages}

<Since version="1.9.0" /> The **What's new** window of the web app and the phone app, and the "New in" block on the landing page of this site, show a release in German or French when the app or the site is in that language. The texts come from the release post's front matter (`summary`, `highlights`, `after_update`) and its title, and the translations from one file per language: `apps/docs/src/data/whats-new/de.json` and `apps/docs/src/data/whats-new/fr.json`. Each file is keyed by release, with `title`, `summary` and, for each `highlights` and `after_update` id of the post, its `title` and `body`, as plain text. German uses "du", French uses "vous", and a button or page the text names has the label the app shows in that language.

A release post needs both translations before it is merged. `node scripts/check-release-posts.mjs` in `apps/docs`, which CI runs, fails when a release the **What's new** window shows (the newest 5 posts, those with `highlights` or `after_update`) has no translation in one of the files, misses an id or has an id the post does not have. After changing a translation, run `node scripts/build-releases.mjs` and commit the two `releases.json` files it writes. In German and French, **Learn more** links to the docs in that language (`/de/docs/...`, `/fr/docs/...`).

We appreciate your contributions and look forward to working with you!
