---
title: "Editing videos"
description: "Trim the start and end off a video, and join videos and photos into a short movie. Your original files are never changed."
sidebar_position: 2.6
---

<Since version="1.10.0" /> LibrePhotos can trim a video and make short movies from your videos and
photos. Like [photo edits](./editing-photos.md#how-editing-works), neither changes your files: a trim
is a setting stored with the video, and a movie is a new video that LibrePhotos makes for you.

## Trim a video {#trim-a-video}

![The trim editor: the video, a strip of its frames with yellow handles at 0:05.00 and 0:11.44, and on the right Keep 0:08.4 of 0:15.4, In and Out, and Fast or Exact with Starts at 0:03.04.](/img/guide/trim-video.webp)

1. Open one of your videos in the [photo viewer](./photo-viewer.md).
2. Click the scissors in the toolbar (tooltip *Trim (E)*), or press `e`. On a photo's own
   [page](./photo-details.md#photo-page), the **Trim** button opens the editor too.
3. Drag the yellow handles at the ends of the strip to where the video should start and end. While
   you drag, the picture shows the frame at the handle. You can also type the times into **In** and
   **Out**.
4. Pick how to cut (see [Fast or exact](#fast-or-exact)).
5. Click **Save**.

**Keep** shows how long the trimmed video will be, to a tenth of a second. Click or drag in the strip
to move the playhead, and press `Space` to play the part you keep.

After you save, the viewer says *Cutting the video* for a moment and then plays the trimmed video.
The trimmed video is what everyone sees, in the grids, in downloads and for the people you share it
with. In the viewer's **⋮** menu, **Download trimmed** saves the trimmed video and **Download
original** the untouched file. Only you can trim, and only your own videos: videos someone shares with you, and videos on a
public link, have no trim button.

On a phone the editor shows the video with the strip, the play button, undo and redo, and the cut
choice below it. Turn the phone sideways to see the video on the left and the tools on the right.

![The trim editor on a phone: the video, and below it the time, Keep 0:08.4, the strip with its yellow handles, a play button and Fast or Exact.](/img/guide/trim-video-phone.webp)

### Fast or exact {#fast-or-exact}

- **Fast** copies the video without encoding it again. It is quick and keeps the full quality, but a
  video can only start at a keyframe, so the cut may start a little earlier than your handle. The
  editor shows where, *Starts at 0:03.04*, marks that extra part on the strip and counts it in
  **Keep**. If that keyframe is the very first frame and you keep the end, the video is encoded
  again instead, and the editor says so. When you open the editor again, **In** stands where the cut really starts.
- **Exact** encodes the video again, so it starts and ends exactly at your handles. It takes longer
  and makes an H.264 video.

### Undo a trim {#undo-a-trim}

Open the editor again to change the trim. **Revert** shows the whole video again. The original file
was never changed, so nothing is lost.

### Keys in the trim editor {#keys-in-the-trim-editor}

`?` shows this list in the app.

| Key | Action |
|-----|--------|
| `Space` | Play / pause |
| `k` / `l` | Pause / play |
| `j` | One second back |
| `Home` / `End` | Go to the start / the end of the part you keep |
| `i` / `o` | Set the start / the end at the playhead |
| `←` / `→` | One frame back / forward; on a focused handle, move that handle |
| `Shift` + `←` / `→` | 30 frames back / forward, about a second |
| `Ctrl` + `z` / `Ctrl` + `Shift` + `z` | Undo / redo (`⌘` on macOS) |
| `Ctrl` + `s` | Save |
| `Escape` | Close the editor |

## Make a movie {#make-a-movie}

A movie joins several videos and photos into one video. Start one in any of these ways:

- Select photos and videos in a grid, click **+** in the selection bar and choose **New movie**.
- In the photo viewer, open the **⋮** menu of one of your photos or videos and choose **New movie**.
- In the trim editor, click **New movie**.

The movie puts the clips in the order they were taken and is named after their date, like
*July 2026*. It opens in the movie editor, where you arrange it and make the video. A movie holds at
most 200 clips. **New movie** is for your own photos: photos shared with you are left out, and after
**Select all** pick the photos one by one.

## The movie editor {#the-movie-editor}

![The movie editor: the library on the left, the picture in the middle, the settings of the selected clip on the right, and below them the timeline with clips, a title and music.](/img/guide/movie-editor.webp)

The editor saves by itself; the name of the movie and *Saved* stand at the top. Your videos and
photos are on the left, the picture is in the middle, the settings of what you selected are on the
right, and the timeline is below. On a phone the picture is above the timeline, and the tools for
what you tapped are at the bottom.

- **Add clips.** Double-click a video or photo in the library, or drag it to its place in the
  timeline. On a phone, tap **+** and pick. A photo is shown for 3 seconds at first.
- **Put them in order.** Drag a clip to another place. The others close up, so a movie has no gaps.
  On a phone, press and hold a clip first.
- **Trim and split.** Select a clip and drag its yellow ends, or go to a moment and choose **Split**.
- **Change a clip.** A video has **Speed** (0.5× to 2×) and **Volume**, a photo has **Duration**.
  **Fit** shows the whole picture, **Fill** crops it to fill the frame.
- **Dissolve.** Click the small **+** between two clips to blend one into the next, for up to 2
  seconds.
- **Titles.** **Title** puts text over the picture at the playhead. Pick its size and whether it
  stands at the top, in the middle or at the bottom. It moves with the clip it stands on.
- **Music.** Add one music file from your device, up to 100 MB and 60 minutes: MP3, M4A, WAV, FLAC
  or Ogg. Set its volume, and whether it fades out at the end.
- **Aspect.** Choose 16:9, 9:16, 1:1 or 4:3 at the top.

A movie lasts at most 60 minutes. Trimming, splitting or deleting a clip changes only the movie,
never the photo or video in your library.

### Make the video {#make-the-video}

Click **Make movie**. The server makes the video in the background: you can go on editing or close
the page, and the [job list](./job-system.md#export-movie) shows how far it got. The finished MP4 (H.264, 30
frames a second, 1080p) is added to your library like an upload, dated the moment you made it.
Changes you make later are not in it: click **Make movie** again for a new video.

If the video could not be made, the editor says why and offers **Try again**.

### Keys in the movie editor {#keys-in-the-movie-editor}

`?` shows this list in the app.

| Key | Action |
|-----|--------|
| `Space` | Play / pause |
| `j` / `k` / `l` | One second back / pause / play |
| `←` / `→` | One frame back / forward; with `Shift`, ten frames |
| `↑` / `↓` | Previous / next cut |
| `Home` / `End` | Start / end of the movie |
| `b` | Split at the playhead |
| `i` / `o` | Trim the start / the end of the clip to the playhead |
| `Delete` | Delete what is selected |
| `Ctrl` + `d` | Duplicate the clip |
| `Ctrl` + `t` | Add a title |
| `n` | Snapping on / off |
| `+` / `-` | Zoom the timeline in / out |
| `Shift` + `z` | Show the whole timeline |
| `Ctrl` + `z` / `Ctrl` + `Shift` + `z` | Undo / redo (`⌘` on macOS) |
| `Escape` | Select nothing |

## Your movies {#your-movies}

![The Movies page: five movie cards in their own shapes, each with its name, its length and a 16:9, 1:1 or 9:16 badge.](/img/guide/movies-page.webp)

All your movies are on the **Movies** page: open **Albums** and click **Movies**. Each card shows
the movie's cover in its shape, its name, its length and the day you last changed it. While a movie
is being made, the card shows how far it got; **Made** means its video is in your library.

The **⋮** on a card has **Rename**, **Duplicate** and **Delete movie**, and once the movie is made
**Open video** and **Download**. A copy keeps the clips and
the music. Deleting a movie keeps the videos already made from it in your library.
