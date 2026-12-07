---
title: "Update check"
description: "How the daily update check finds the newest release, where it asks, and how it counts servers without identifying them"
sidebar_position: 20
---

The code is `apps/backend/api/updates/check.py`. What admins see and the variables that turn it off are in [Checking for new releases](../../../installation/environment-variables.md#update-check).

## When it runs {#when-it-runs}

Once a day from the task schedule (`start_cleaning_service` adds `api.updates.check.check_for_updates`), right after the first start, and when someone picks **Check for updates** in the tray of the Windows or Mac app. It sends nothing while the **Check for new releases** site setting is off, for good while `UPDATE_CHECK=false` (`UPDATE_CHECK_ALLOWED`), and on development builds, which have no version to compare (`IMAGE_TAG` is `dev` or empty).

The result is kept in the `UPDATE_CHECK_RESULT` site setting. The Admin page, the sidebar and the tray read it there and never ask anyone themselves. A failed check is stored with its reason and never raised, and the release found before stays known.

## Where it asks {#where-it-asks}

<Since version="1.8.0" />

1. While counting is on (`update_check_counts`): `GET https://stats.librephotos.app/api/releases` with `instance`, `version` and `install` (`count_params`). The stats app answers with GitHub's 30 newest releases, trimmed to the fields below, and counts the server once for the day.
2. Otherwise, or when that fails (no answer, an error status, an answer that is not a list), `GET https://api.github.com/repos/LibrePhotos/librephotos/releases?per_page=30` with nothing about the server.

Up to 1.7.0 only the second step existed.

## Turning counting off {#count-switch}

Counting is on while the `UPDATE_CHECK_COUNT` site setting is true (the default) and neither `UPDATE_CHECK=false` nor `UPDATE_CHECK_COUNT=false` is set (`update_check_count_locked`). Admins turn it off with **Count this server** in Site settings (`UpdateCountSetting`), which posts `update_check_count`; while it is locked, turning it on is a 400 `update_check_count_locked`. The check reads the setting from the database on every run, never from a per-process copy, so a check that starts after an admin turned it off sends no id. `verification/platform/UpdateCheckOptOut.tla` models the switch against checks running at the same time.

## Which release is newest {#newest}

The newest release is worked out from the list, not taken from GitHub's "latest" flag: a release is created with `make_latest=false` and only marked latest once its Windows zip is attached, hours later. Drafts, pre-releases and tags that are not versions are left out, and the Windows and Mac apps are offered only a release whose assets include their archive (`STANDALONE_ASSETS`), so they are never told to update while it builds. Of the rest, the highest version wins, not the newest date.

The check reads `tag_name`, `draft`, `prerelease`, `html_url`, `published_at` and the `name` of each asset. Both sources answer with those fields.

## The server id {#server-id}

`instance` is a random `uuid4().hex` kept in the `UPDATE_CHECK_ID` site setting. It is made by the first check that finds no valid id there (`instance_id`). Two checks can find none at the same time (the schedule in several workers, the tray), so the new id is written with `replace_setting`, a single `UPDATE` whose `WHERE` names the value that was read, and both checks send whatever is stored afterwards. A plain write would let the second check replace the id the first one already sent, and the server would count twice. `verification/platform/UpdateCheckId.tla` models both.

The id is random rather than derived from the secret key: installs that copied the same `SECRET_KEY` from an example would otherwise share one. A database restored on a second machine keeps its id, so the two servers count as one.

The stats app stores only the SHA-256 of the id, with the day, version and install type, for 40 days (`librephotos-stats`, `docs/metrics.md`).
