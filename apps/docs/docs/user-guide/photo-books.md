---
title: "Photo books"
description: "Lay out your photos on the pages of a book, add text, and download a PDF to print at home or send to a print shop."
sidebar_position: 2.7
---

<Since version="1.10.0" /> A photo book puts your photos on pages, with captions and titles, in the
size of a real book. LibrePhotos fills the first version for you from an album or a selection; you
then change what you like in the editor and download a PDF. Your photos are never changed: a book
only points to them.

## Make a photo book {#make-a-photo-book}

There are three ways to start one:

- **From an album**: open one of your albums, click the **⋮** at the right of its header and pick
  **Make photo book**.
- **From a selection**: select photos in any grid of your own photos, click the **+** in the
  selection bar and pick **New photo book**.
- **From the Photo books page**: on the **Albums** page, open **Photo books** and click **New photo
  book**. Pick one of your albums, or **Empty book** to start with a cover page only.

The **New photo book** dialog then asks for:

| Choice | What it does |
| --- | --- |
| **Size** | the page size of the book (see [Sizes](#sizes)); you can change it later |
| **Photos per page** | **Airy** (one or two), **Balanced** (two or three) or **Dense** (four to six) |
| **Title** | the album's name, or the dates of the photos; it goes on the cover |
| **Captions from dates and places** | writes the date, and the place when the photo has one, under each photo |

The line at the bottom says how many pages the book will have with these choices. Click **Create**:
LibrePhotos puts the photos in date order, makes a cover from one of the first photos, lets a photo
fill a page now and then, and ends on the last photos, never on an empty page; a last page with one photo
shows the years under it. The book opens in the editor.

Only your own photos go into a book, and no videos. When you start from a selection with nothing
of that kind in it, the menu entry says why it is greyed out. A selection made with **Select all**
does not work here: pick the photos one by one, up to 500 at a time.

## Sizes {#sizes}

| Size | Page |
| --- | --- |
| Square | 21 x 21 cm |
| Square | 30 x 30 cm |
| A4 landscape | 29.7 x 21 cm |
| A4 portrait | 21 x 29.7 cm |
| US Letter landscape | 11 x 8.5 in |

Check which sizes your print shop offers before you start; changing the size later scales every
page to the new one.

## The Photo books page {#the-photo-books-page}

**Albums** shows a **Photo books** card next to **Movies**. Its page shows each book with its cover,
its number of pages and its size. Click a book to open it. The **⋮** on a book renames, duplicates
or deletes it; deleting a book leaves your photos where they are.

## The editor {#the-editor}

The editor fills the whole window and is dark, like the photo and video editors. The current two
pages (a spread) are in the middle, the page strip is at the bottom, and the panels open from the
rail on the left: **Layouts**, **Photos**, **Text**, **Background**, **Pages** and, at the bottom,
**Book**. Clicking the open panel's icon again closes it and gives the pages more room.

### Moving and resizing {#moving-and-resizing}

- Click a photo or a text to select it; hold `Shift` to select more. Click next to the pages to
  select nothing.
- Drag to move. Drag a corner or an edge to resize. Lines show when an edge or a centre lines up
  with the page, its margin, the fold or another item, and the item snaps to it.
- The arrow keys move the selection by 1 mm, with `Shift` by 10 mm.
- A photo can reach over the fold onto the facing page.

The toolbar above the pages changes with what is selected. Its **...** menu has the rest, such as
bringing an item forward or sending it back.

### A photo in its frame {#a-photo-in-its-frame}

Double-click a photo, or click **Reposition**, to move the photo inside its frame: drag it, and zoom
with the mouse wheel or the slider under the frame. The part of the photo outside the frame shows
dimmed. `Enter`, `Escape` or a click outside ends it.

**Fit** shows the whole photo inside the frame; **Fill** covers the frame and crops the rest.
**Replace** swaps in another photo from the Photos panel, and **Swap** trades places with the next
photo you click.

To add photos, drag them from the **Photos** panel onto the page: onto a frame to replace its photo,
or onto empty space to add one. The panel shows the photos of the album the book was made from, or
your whole library, with a tick on the ones already in the book.

### Text and captions {#text-and-captions}

The **Text** panel adds a heading, a subheading or body text to the page. Double-click a text to
type in it. The toolbar changes the font (Sans, Serif or Handwriting), the size, the colour, bold,
italic and the alignment. A text you empty is removed.

**Caption** on a selected photo writes its date, its place or its description under it, from what
LibrePhotos knows about the photo.

### Layouts and Shuffle {#layouts-and-shuffle}

The **Layouts** panel shows the layouts for one to six photos. Click one to use it on the page.
**Shuffle** tries the next layout for the same number of photos, and **- 3 photos +** adds an
empty frame or removes the last one. In **Book**, **Re-flow all pages** gives every page that still
has a plain layout the best one for its photos, and **Fill from unused photos** adds pages with the
photos that are not in the book yet.

### Pages {#pages}

The **Pages** panel and the page strip show every spread. Click one to go there; drag it to move it.
Their menus add pages, duplicate a spread or delete it. The first page is the front cover and
stands alone, like the last page when the number of pages is even. **Background** colours this page
or every page.

### Undo and saving {#undo-and-saving}

Undo and redo are in the top bar (`Ctrl+Z`, `Ctrl+Shift+Z`). The book saves itself a moment after
each change; the top bar says **Saved**. If the same book was changed in another window, the editor
asks whether to keep this copy or load the other one.

The [keyboard shortcuts](./keyboard-shortcuts.md) page lists the editor's keys.

## Download the PDF {#download-the-pdf}

Click **Download PDF** in the top bar, choose, and click **Download**:

| Choice | Meaning |
| --- | --- |
| **Screen - 150 dpi** | a smaller file to look at or send |
| **Print - 300 dpi** | full quality, for printing |
| **All** or **This spread** | the whole book, or the two pages on screen |
| **Bleed 3 mm** | each page is 3 mm larger on every side; photos that touch the edge reach into it |
| **Crop marks** | small lines in the corners that show where to cut (only with bleed) |

The PDF is made in your browser, one page after the other, and saved under the book's title. You
can keep working while it runs, or cancel it.

**Bleed** is the extra paper a printer cuts away. Paper never gets cut exactly on the line, so a photo
that should reach the edge needs to go a little past it, or a thin white line may show. **Crop
marks** show the printer where the real page ends.

### Too small for print {#too-small-for-print}

A photo that is printed larger than its pixels allow looks soft. When a photo has fewer than 150
dots per inch at the size of its frame, the editor marks it with an orange badge and the number,
such as **108 dpi**, and the download says how many photos are too small; **Show** takes you to
each one. To fix it, make the frame smaller, or use a photo with more pixels.

## What a print shop usually wants {#what-a-print-shop-wants}

- The **Print - 300 dpi** PDF, with **Bleed** on. Most shops want 3 mm; check theirs.
- Crop marks only if they ask for them.
- The same page size as the book you order.
- An even number of pages, often a multiple of 4, and a minimum such as 20 or 24 pages. Add or
  remove pages before you download.
- Some shops want the cover as a separate file: download the cover with **This spread** while it is
  on screen, and the inner pages from the next spread on.

## Limits {#limits}

- A book has at most 200 pages, with up to 40 photos and texts on a page. A book made from many
  photos stops at 200 pages, and the dialog says how many photos were left out.
- Only your own photos, and no videos. A photo you delete later leaves an empty frame with a
  placeholder.
- The text in the PDF is part of the picture: it prints exactly as you see it, in every script, but
  you cannot select or search it in the PDF.
- Books are made and printed from the web app; the mobile app does not show them.
