---
title: "Memories"
description: "Rediscover the photos you took on this day in earlier years"
sidebar_position: 5
---

# Memories

**Memories** answers "what was I doing a year ago today?". It collects the photos you took around this date in each earlier year and lets you play them back as a slideshow.

Open it with **See all** on the row of memories above the timeline, from **Memories** in the dropdown of the **Photos** page title, or type "memories" (or "on this day", "years ago") into the [spotlight search](./search.md). <Since version="1.6.0" /> To keep it one click away, pin it: **Customize sidebar** under the sidebar's pages, then tick **Memories**.

<Since version="1.8.0" /> If you prefer a cleaner timeline, turn off **Show memories above the timeline** in [**Settings → Language and look**](./settings/index.md#interface). The dedicated **Memories** page remains available at any time.

---

## What you see {#what-you-see}

The page shows one tile per earlier year that has photos near today's date, nearest year first. Each tile carries:

- A **cover photo** — a favourite from that day if there is one, otherwise the earliest still photo. Videos are never used as covers. ("Favourite" here means the rating threshold set by **Stars that make a favorite** in [Settings](./settings/index.md).)
- **How long ago** it was — "1 year ago", "4 years ago".
- **The exact day** and, when reverse geocoding has filled it in, **where you were** — for example *Jul 14, 2022 · Lisbon*.
- **How many photos** that memory holds.

Clicking a tile plays that year as a slideshow. **Play all** at the top plays every year in a row, oldest year first, in the order the photos were taken.

### Tiles and Gallery {#tiles-and-gallery}

The header has a **Tiles / Gallery** switch:

- **Tiles** (the default) shows one cover per year — a quick overview.
- **Gallery** shows all the photos from every memory in the normal photo grid, so you can select, favourite, share or add them to an album exactly as you would anywhere else.

Switching to Gallery, or pressing Play all, fetches the full set of photos; the tiles view only needs the covers, so it stays fast on large libraries.

:::note
A memory returns at most 200 photos per year. If a day of yours is bigger than that, the count on the tile still shows the true total and the page notes that it is *showing the first 200 photos of each year*.
:::

---

## How memories are chosen {#how-memories-are-chosen}

A memory is built from the days your timeline already groups photos under, so a memory always covers exactly the days the timeline shows.

- **The window.** An exact "on this day" match is empty on most days for most libraries, so a memory covers the anniversary **plus or minus 3 days**. A weekend trip stays together without pulling in an unrelated week.
- **The month fallback.** If no year has anything in that window, the page widens to whole months instead and shows "August 2019"-style tiles. Better a memory of the right month than an empty page.
- **This year is excluded.** Photos from this year's anniversary are still near the top of your timeline, so they are not a memory yet.
- **29 February** falls back to the 28th in years that do not have one.
- **Your day, not the server's.** The anniversary is taken from your own timezone (**Settings → Photos → Advanced → Time zone**), so memories roll over at your midnight rather than the server's.

### Birthdays {#birthdays}

<Since version="1.9.0" /> Each of your people with a [birth date](./albums.md#birth-date-and-age) gets birthday memories: from 3 days before their birthday to 3 days after it, the row of memories and the Memories page start with one tile per earlier year that has photos of that person within 3 days of their birthday, nearest year first. The tile reads "Emma's birthday" with the age the person turned and the year ("Age 5 · 2024"); the year they were born reads "Newborn". Playing it shows only the photos the person is on, and the slideshow names their age on each photo.

- The photos come from your own library, by the faces labelled with that person; a deleted face does not count. A [hidden person](./albums.md#hiding-people) has no birthday memories.
- This year's birthday is not a memory yet, like for the other memories.
- A birthday on 29 February is the 28th in other years.
- A person without a birth date has no birthday memories, and nobody but you sees them.
- A photo that is in a birthday memory and in an ordinary memory of the same days is shown and counted once in **Gallery** and **Play all**.

### What is left out {#what-is-left-out}

Memories draw from the same photos your timeline shows — your own photos, not hidden, not [archived](./viewing-photos.md#archive), not in the trash, and only the primary photo of a [stack](./stacks-and-file-variants.md) so a RAW/JPEG pair is not shown twice. On top of that, photos detected as **screenshots** and **documents** are skipped: a screenshot from four years ago is not a memory of anything.

Place names come from reverse geocoding. If you have not run **Add geolocation**, tiles simply show no place — see [Places](./places.md).

---

## Playback {#playback}

Playing a memory opens the normal [lightbox](./viewing-photos.md) already in slideshow mode, so everything you know from there still works: the interval dropdown (3, 5, 10, 15 or 30 seconds, defaulting to your **Settings → Language and look → Time per photo in a slideshow**), `s` to stop and start, arrow keys to step through by hand, `g` for fullscreen and `Esc` to close.

Picking a different memory always starts its slideshow from the beginning.

---

## When the page is empty {#when-the-page-is-empty}

If you see *"No memories yet"*, your library does not yet reach back more than a year from today — memories only look at **earlier** years. This is expected on a freshly scanned library of recent photos. It also appears if every candidate photo was filtered out, for example a day that holds nothing but screenshots.

Nothing needs to be generated or scheduled: memories are computed when you open the page, so newly scanned photos show up immediately.
