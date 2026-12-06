---
title: "Update check"
description: "How the daily update check finds the newest release, where it asks, and how it counts servers whose admin agreed without identifying them"
sidebar_position: 20
---

The code is `apps/backend/api/updates/check.py`. What admins see and the variables that turn it off are in [Checking for new releases](../../../installation/environment-variables.md#update-check).

## When it runs {#when-it-runs}

Once a day from the task schedule (`start_cleaning_service` adds `api.updates.check.check_for_updates`), right after the first start, and when someone picks **Check for updates** in the tray of the Windows or Mac app. It sends nothing while the **Check for new releases** site setting is off, for good while `UPDATE_CHECK=false` (`UPDATE_CHECK_ALLOWED`), and on development builds, which have no version to compare (`IMAGE_TAG` is `dev` or empty).

The result is kept in the `UPDATE_CHECK_RESULT` site setting. The Admin page, the sidebar and the tray read it there and never ask anyone themselves. A failed check is stored with its reason and never raised, and the release found before stays known.

## Where it asks {#where-it-asks}

<Since version="1.8.0" />

1. Only while counting is on (`update_check_counts`): `GET https://stats.librephotos.app/api/releases` with `instance`, `version` and `install` (`count_params`). The stats app answers with GitHub's 30 newest releases, trimmed to the fields below, and counts the server once for the day.
2. Otherwise, or when that fails (no answer, an error status, an answer that is not a list), `GET https://api.github.com/repos/LibrePhotos/librephotos/releases?per_page=30` with nothing about the server.

## Counting is opt-in {#opt-in}

Counting is on only while the `UPDATE_CHECK_COUNT` site setting is true (default false) and neither `UPDATE_CHECK=false` nor `UPDATE_CHECK_COUNT=false` is set (`update_check_count_locked`). An admin turns it on in one of two places:

- `ServerCountPrompt` (`apps/frontend/src/components/servercount`) asks a superuser once while `update_check_count_asked` is false, the check is on and counting is not locked. It waits its turn in the prompt queue, after the error reporting question. **Yes, count it** and **No, thanks** post `update_check_count`; closing the dialog posts `update_check_count_asked: true`.
- **Count this server** in Site settings (`UpdateCountSetting`) posts `update_check_count`.

The site settings view sets `UPDATE_CHECK_COUNT_ASKED` whenever `update_check_count` is posted, so either place answers the question for every admin. A posted `update_check_count_asked: false` is dropped, as for `error_reporting_asked`. The view writes the two settings one after the other; a crash between them only asks again. `verification/platform/UpdateCheckConsent.tla` models the question, the switch and checks running at the same time: a check sends the id only after a yes.

Up to 1.7.0 only GitHub was asked. In the first 1.8.0 builds (#3354) counting was on by default; it never shipped that way.

## Which release is newest {#newest}

The newest release is worked out from the list, not taken from GitHub's "latest" flag: a release is created with `make_latest=false` and only marked latest once its Windows zip is attached, hours later. Drafts, pre-releases and tags that are not versions are left out, and the Windows and Mac apps are offered only a release whose assets include their archive (`STANDALONE_ASSETS`), so they are never told to update while it builds. Of the rest, the highest version wins, not the newest date.

The check reads `tag_name`, `draft`, `prerelease`, `html_url`, `published_at` and the `name` of each asset. Both sources answer with those fields.

## The server id {#server-id}

`instance` is a random `uuid4().hex` kept in the `UPDATE_CHECK_ID` site setting. It is made by the first check that finds no valid id there (`instance_id`). Two checks can find none at the same time (the schedule in several workers, the tray), so the new id is written with `replace_setting`, a single `UPDATE` whose `WHERE` names the value that was read, and both checks send whatever is stored afterwards. A plain write would let the second check replace the id the first one already sent, and the server would count twice. `verification/platform/UpdateCheckId.tla` models both.

The id is random rather than derived from the secret key: installs that copied the same `SECRET_KEY` from an example would otherwise share one. A database restored on a second machine keeps its id, so the two servers count as one.

The stats app stores only the SHA-256 of the id, with the day, version and install type, for 40 days (`librephotos-stats`, `docs/metrics.md`).
