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
        { "id": "i1", "kind": "photo", "x": 0, "y": -3, "w": 300, "h": 216, "photo_id": "4f1c2d3e-0000-4000-8000-000000000001", "fit": "fill", "focus_x": 0.5, "focus_y": 0.4, "zoom": 1, "radius": 0 },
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
| `text` | `text` (up to 2000 characters: the server counts code points, zod UTF-16 units, and the editor cuts a longer text at 2000 UTF-16 units, never inside an emoji; no NUL and no lone surrogate; line breaks kept), `font` (`sans`, `serif`, `hand`), `size` in points (6 to 200), `colour`, `align`, `bold`, `italic` |

Page ids and item ids match `[A-Za-z0-9_-]{1,36}` and are unique in the book. A stored document is at most 512 KiB, as compact JSON in UTF-8; only the server checks that. Numbers are finite; `version` is the number 1.

### A photo in its frame

- `fill`: the photo is scaled until it covers the frame, then by `zoom`. The point (`focus_x`, `focus_y`) of the photo, as fractions of its width and height, sits at the frame's centre, moved as little as needed so that the photo still covers the frame.
- `fit`: the whole photo is shown inside the frame, centred; `focus_x`, `focus_y` and `zoom` are kept but not used.

`photoPlacement` in `src/components/photobook/layout/placement.ts` is the one place that computes this; the editor and the PDF both call it.

### Spreads

Pages are kept as a flat list. The editor and the PDF pair them into spreads: the first page stands alone on the right, then two by two, and a last page left over stands alone on the left.

An item belongs to one page but is drawn on its whole spread: a frame that reaches over the fold shows on the facing page too. Each page of the PDF therefore draws its own items and the facing page's, moved by one page width, and cuts them at its own edge. Bleed is 3 mm on the three outer edges: the full-bleed layout reaches 3 mm past the top, the bottom and the outer edge and ends exactly at the fold (on a left page `x` -3 to `w`, on a right page and the cover 0 to `w` + 3). When a page with a layout moves to the other side (moved, or a page added, removed or duplicated before it), its layout is applied again for the new side. Only frames the user drags over the fold show on both pages.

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
| `focus` | `{x, y}`, fractions of the upright picture: the centre of the box around the photo's faces (not deleted, found on the photo, not on a video frame; a hidden person's face counts, since the crop is about heads, not names), measured on the big thumbnail the face boxes are stored on; `null` without faces or without a big thumbnail. One query for all photos |
| `available` | `false` for a photo that is removed, in the trash or whose file is missing: its frame shows a placeholder and the PDF leaves it empty |

Only the user's own photos that are not videos are in `photos`; a photo deleted from the library since it was placed is not there at all, and its frame shows the placeholder too. The list has the `photos` of each book's first page only.

Errors are entries of `errors`: `invalid_document` (naming the field, such as `document.pages.0.items.2.zoom`), `unknown_photo` (naming the item's `photo_id`: not one of the user's own photos, or a video), `too_large`, and `photo_book_moved_on` (409, with the stored `version`) when `base_version` is not the stored version. A save also accepts a photo id the stored document already has, so a photo deleted since the last save does not refuse the next one. Only the owner reads or writes a book; anyone else gets a 404. The save is modelled in TLA+: `verification/derived/PhotoBookSave.tla`.

### The print picture

`GET /api/photo-books/pictures/<photo_id>/` (`api/views/photo_books.py`, `api/photo_books/pictures.py`) answers, for the owner only (404 `no_picture` for anyone else, a video or a missing file), with `Cache-Control: private, no-cache`:

| The photo | The answer |
| --- | --- |
| edited | the edited picture, as `/media/photos/` serves it to the owner (a JPEG) |
| a JPEG, PNG or WebP the user has not turned (`local_orientation` 1) | the original file; a JPEG's EXIF orientation is left to the browser, which applies it when it draws |
| anything else: HEIC, AVIF, RAW, TIFF, GIF, JPEG XL, or a photo the user turned | a JPEG (quality 92) made in the request upright, at most 8000 px on the long edge, from the original with the photo editor's decoders (`api/editing/source.py` `load_source`; a RAW is developed as the editor develops it with no edit) |

The original and the edited picture go out as `/media/` sends them: through the proxy with `X-Accel-Redirect`, else as a ranged answer. A made JPEG is not kept: a 12 MP HEIC takes about 0.7 s and a 24 MP RAW about 2 s, so the PDF export asks for one at a time. `?original=1` is ignored here: the edited picture is what goes out. The api-client's `fetchPhotoBookPicture(client, photoId)` reads it as a `Blob` with the user's token.

## The editor

`src/components/photobook/`, opened at `/photo-books/<id>`, its own chunk.

| Folder | Holds |
| --- | --- |
| `document/` | operations on the document: each returns a new document, or the same object when nothing changes |
| `layout/` | page sizes, spreads, the layouts for a number of photos, filling a book from photos, `photoPlacement`, snapping |
| `text/` | fonts and `layoutText` |
| `pdf/` | the PDF writer and the export |
| `editor/` | the editor's state: history, selection, saving |

The list at `/photo-books` and the **New photo book** dialog are in `src/components/photobooks/`. The dialog asks `POST /api/photo-books/photos/` (500 ids at a time) for the photos' focus, dates and places, runs `fillBook` on the photos of an album or a selection (the user's own, no videos), loads the fonts, fits the cover title (`fitTitle`) and the other text heights and creates the book with `POST /api/photo-books/`. A book made from an album remembers the album in the browser (`photobooks/bookAlbum.ts`), and the Photos panel opens on it.

`fillBook` places every photo with `defaultFocus`: the server's `focus`, else a point a little above the centre (0.5, 0.38). Every other operation that puts a photo into a frame without the user choosing a crop does the same; a crop the user set stays when the frame's layout changes. The book ends on its last photos, never on an empty page: the page count is even where the photos allow it, and a last page with one photo has the years of the photos under it. The cover title is 0.2 pt per millimetre of page width (60 pt on a 30 cm page, 42 pt on 21 cm), at most three lines (smaller when it needs more), and grows upwards from the bottom margin.

Every page but the last holds the number of photos the density promises (`DENSITY_RANGES` in `layout/fillGroups.ts`: Airy 1 to 2, Balanced 2 to 3, Dense 4 to 6); Airy puts a single photo across a whole page every third page. **Fill from unused photos** runs `fillBook` with `continuation: true`: photo pages only, no cover page and no page with the years. `setBookSize(document, size, aspectOf)` is the one call for a new size: a page that still follows a layout gets the best layout for the new size (a page with one photo keeps its layout), a page arranged by hand is scaled. A photo added to a page goes under the page's texts. When pages are added, moved or removed, a layout page that changes sides keeps a small nudge of its frames.

Saving works as for a [movie](./video-editing.md#movie): the editor saves 1.5 s after the last change with the version it last got; a 409 asks whether to reload or to keep this copy.

## The PDF

One PDF page per book page, in reading order, written by `pdf/writer.ts` without a library.

- With bleed, a page is 3 mm larger on every side, and its `TrimBox` marks the trimmed page. On the fold side that strip shows the facing page only where a frame reaches over the fold. Crop marks are optional.
- Text is drawn on the CSS line box (half-leading from the font's ascent and descent), so it sits where the editor shows it.
- Each frame's photo is drawn from the full-size picture at no more than the chosen resolution (300 dpi for print, 150 dpi for the screen) and stored as a JPEG.
- Text is a picture in the text colour; emoji keep their own colours. Text with an emoji is drawn twice, the second time in a contrasting colour: the pixels that change follow the text colour, the others keep theirs.
- The export yields to the browser before each picture and text and after each page, so the progress and **Cancel** answer during a long export.
- A frame whose photo has fewer than 150 dpi at its printed size is counted in the warning before the export.
