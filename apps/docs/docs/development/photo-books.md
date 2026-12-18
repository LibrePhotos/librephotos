---
title: "Photo books"
description: "How a photo book is stored, laid out and edited in the browser, and written to a PDF there."
sidebar_position: 6
---

<Since version="1.10.0" /> A **photo book** is a project that lays the user's own photos out on pages, with text, and is written to a print PDF in the browser. The server stores the book and checks it; it never renders one.

Backend paths are relative to `apps/backend`, frontend paths to `apps/frontend`.

## Who does what

| Job | Where | Why there |
| --- | --- | --- |
| Storing the book, checking the document and whose photos it uses | the server (`api/photo_books`) | a book is worked on for days and from more than one computer |
| Laying out pages, filling a book from an album | the browser (`src/components/photobook/layout`) | the editor needs the same code for every drag, and the server does no work per open editor |
| The PDF | the browser (`src/components/photobook/pdf`) | the file goes straight to the user's disk, in every script the browser can draw, and the server needs no PDF library and no fonts |
| A full-size JPEG of a photo the browser cannot draw (HEIC, RAW, TIFF) | the server (`api/photo_books/pictures.py`) | print needs more pixels than the big thumbnail has |

## The document

The api-client's `PhotoBookDocument` (`packages/api-client/src/schemas/photoBooks.ts`) and `api/photo_books/document.py` accept the same documents; unknown keys are refused. `api/photo_books/testdata/document_goldens.json` holds documents both must accept and documents both must refuse, each with the field the server names; `api/tests/photo_books/test_document.py` and the api-client's `photoBookDocument.test.ts` read it. A change to either side adds a case there.

```json
{
  "version": 1,
  "size": "a4-landscape",
  "margin": 12,
  "gap": 4,
  "pages": [
    {
      "id": "p1",
      "background": "#ffffff",
      "items": [
        { "id": "i1", "kind": "photo", "x": -3, "y": -3, "w": 303, "h": 216, "photo_id": "4f1c2d3e-0000-4000-8000-000000000001", "fit": "fill", "focus_x": 0.5, "focus_y": 0.4, "zoom": 1, "radius": 0 },
        { "id": "i2", "kind": "text", "x": 20, "y": 170, "w": 180, "h": 22, "text": "Summer in Norway", "font": "serif", "size": 36, "colour": "#ffffff", "align": "left", "bold": true, "italic": false }
      ]
    }
  ]
}
```

| Field | Meaning |
| --- | --- |
| `size` | the trimmed page: `square-21` (210 x 210 mm), `square-30` (300 x 300), `a4-landscape` (297 x 210), `a4-portrait` (210 x 297), `letter-landscape` (279.4 x 215.9) |
| `margin`, `gap` | millimetres the layouts keep to the page edge (0 to 50) and between frames (0 to 30); changing them places the frames of every page that still has one of the layouts again (`setMarginGap`), and moves nothing else |
| `pages` | 1 to 200 pages in reading order; the first is the front cover |
| `background` | the page's colour, `#rrggbb` in lower case |
| `items` | up to 40 per page, drawn in order, the last on top |

Every length is in millimetres. An item's `x` and `y` are measured from the top left corner of its page's trimmed area; `w` and `h` are at least 1.

| Item | Fields |
| --- | --- |
| `photo` | `photo_id` (`null`: an empty frame), `fit`, `focus_x`, `focus_y`, `zoom` (1 to 8), `radius` (corner radius, capped at half the shorter side when drawn) |
| `text` | `text` (up to 2000 characters, counted as code points as zod counts them, so an emoji is one; line breaks kept), `font` (`sans`, `serif`, `hand`), `size` in points (6 to 200), `colour`, `align`, `bold`, `italic` |

Page ids and item ids match `[A-Za-z0-9_-]{1,36}` and are unique in the book. A stored document is at most 512 KiB, as compact JSON in UTF-8; only the server checks that. Numbers are finite; `version` is the number 1.

### A photo in its frame

- `fill`: the photo is scaled until it covers the frame, then by `zoom`. The point (`focus_x`, `focus_y`) of the photo, as fractions of its width and height, sits at the frame's centre, moved as little as needed so that the photo still covers the frame.
- `fit`: the whole photo is shown inside the frame, centred; `focus_x`, `focus_y` and `zoom` are kept but not used.

`photoPlacement` in `src/components/photobook/layout/placement.ts` is the one place that computes this; the editor and the PDF both call it.

### Spreads

Pages are kept as a flat list. The editor and the PDF pair them into spreads: the first page stands alone on the right, then two by two, and a last page left over stands alone on the left.

An item belongs to one page but is drawn on its whole spread: a frame that reaches over the fold shows on the facing page too. Each page of the PDF therefore draws its own items and the facing page's, moved by one page width, and cuts them at its own edge. Bleed is 3 mm on the three outer edges; a full-bleed frame reaches 3 mm past the trimmed edge.

### Text

`layoutText` in `src/components/photobook/text/layout.ts` breaks a text item into lines from the browser's own measurements. The editor shows those lines and the PDF draws the same ones, so a line never breaks differently in print. A text item's `h` is the height of its lines; the editor writes it when the text or the width changes.

The three fonts are bundled (`sans` is the interface font); the PDF holds text as pictures at 600 dpi, so every script and emoji the browser can draw prints as seen, and the PDF has no selectable text.

## API

| Route | Does |
| --- | --- |
| `GET /api/photo-books/` | the user's books, last changed first, each with its first page and that page's photos |
| `POST /api/photo-books/` | makes a book from `{title, document}`; 201 with the book |
| `POST /api/photo-books/photos/` | `{photo_ids}` (up to 500) to `{photos}`: what the editor needs to know about photos it adds |
| `GET /api/photo-books/<id>/` | the book with its document and every photo it uses |
| `PUT /api/photo-books/<id>/` | saves `{title, document, base_version}`; answers the book |
| `DELETE /api/photo-books/<id>/` | 204 |
| `POST /api/photo-books/<id>/duplicate/` | a copy, `{title}` optional; 201 |
| `GET /api/photo-books/pictures/<photo_id>/` | the photo as the browser can draw it at full size, for the PDF |

`photos` maps a photo's id to (`api/photo_books/photos.py`, the thumbnail version from `api/serializers/photo_book_answers.py`):

| Field | Meaning |
| --- | --- |
| `image_hash`, `thumbnail_version` | for the thumbnail URLs |
| `width`, `height` | pixels of the picture `GET /api/photo-books/pictures/<photo_id>/` answers, upright: the edited picture's size for an edited photo (the rendition's, or the smaller save's render while the rendition is not ready), else the size the photo is shown at (`PhotoMetadata.width`, `height`: the file's orientation and the user's turn applied); `null` when unknown |
| `taken_at`, `place`, `caption` | what a caption is filled from: the photo's date, the first two parts of its place name as the lightbox shows it ("Bryggen, Bergen"), the user's own caption; `null` when there is none |
| `available` | `false` for a photo that is removed, in the trash or whose file is missing: its frame shows a placeholder and the PDF leaves it empty |

Only the user's own photos that are not videos are in `photos`; a photo deleted from the library since it was placed is not there at all, and its frame shows the placeholder too. The list has the `photos` of each book's first page only.

Errors are entries of `errors`: `invalid_document` (naming the field, such as `document.pages.0.items.2.zoom`), `unknown_photo` (naming the item's `photo_id`: not one of the user's own photos, or a video), `too_large`, and `photo_book_moved_on` (409, with the stored `version`) when `base_version` is not the stored version. A save also accepts a photo id the stored document already has, so a photo deleted since the last save does not refuse the next one. Only the owner reads or writes a book; anyone else gets a 404. The save is modelled in TLA+: `verification/derived/PhotoBookSave.tla`.

### The print picture

`GET /api/photo-books/pictures/<photo_id>/` (`api/views/photo_books.py`, `api/photo_books/pictures.py`) answers, for the owner only (404 `no_picture` for anyone else, a video or a missing file), with `Cache-Control: private, no-cache`:

| The photo | The answer |
| --- | --- |
| edited | the edited picture, as `/media/photos/` serves it to the owner (a JPEG) |
| a JPEG, PNG or WebP the user has not turned (`local_orientation` 1) | the original file; a JPEG's EXIF orientation is left to the browser, which applies it when it draws |
| anything else: HEIC, AVIF, RAW, TIFF, GIF, JPEG XL, or a photo the user turned | a JPEG (quality 92) made in the request at full size and upright from the original with the photo editor's decoders (`api/editing/source.py` `load_source`; a RAW is developed as the editor develops it with no edit) |

The original and the edited picture go out as `/media/` sends them: through the proxy with `X-Accel-Redirect`, else as a ranged answer. A made JPEG is not kept: a 12 MP HEIC takes about 0.7 s and a 24 MP RAW about 2 s, so the PDF export asks for a few at a time. The api-client's `fetchPhotoBookPicture(client, photoId)` reads it as a `Blob` with the user's token.

## The editor

`src/components/photobook/`, opened at `/photo-books/<id>`, its own chunk.

| Folder | Holds |
| --- | --- |
| `document/` | operations on the document: each returns a new document, or the same object when nothing changes |
| `layout/` | page sizes, spreads, the layouts for a number of photos, filling a book from photos, `photoPlacement`, snapping |
| `text/` | fonts and `layoutText` |
| `pdf/` | the PDF writer and the export |
| `editor/` | the editor's state: history, selection, saving |

The list at `/photo-books` and the **New photo book** dialog are in `src/components/photobooks/`. The dialog runs `fillBook` on the photos of an album or a selection (the user's own, no videos), loads the fonts, fits the text heights and creates the book with `POST /api/photo-books/`.

Saving works as for a [movie](./video-editing.md#movie): the editor saves 1.5 s after the last change with the version it last got; a 409 asks whether to reload or to keep this copy.

## The PDF

One PDF page per book page, in reading order, written by `pdf/writer.ts` without a library.

- With bleed, a page is 3 mm larger on every side, and its `TrimBox` marks the trimmed page. Crop marks are optional.
- Each frame's photo is drawn from the full-size picture at no more than the chosen resolution (300 dpi for print, 150 dpi for the screen) and stored as a JPEG.
- A frame whose photo has fewer than 150 dpi at its printed size is counted in the warning before the export.
