---
title: "Error reporting"
description: "Saved error reports, what they hold, and how to share them with the maintainers or your own server"
sidebar_position: 18
---

<Since version="1.6.0" />

When something breaks, LibrePhotos saves a report of the error on your server. Nothing leaves the server until an admin decides so: errors are kept, scrubbed, so you can still share them later, or never.

Both the backend (the web server and the background workers) and the web app save their errors here. The web app hands its errors to your server, never to a reporting server directly. <Since version="1.7.0" /> An error whose stack has no line of the web app's own scripts, such as one a browser extension throws in the page, is not saved. Nor is an error of a tab that was open during an upgrade and could not load a part of the old web app: the tab [reloads itself](../installation/upgrading.md#open-pages) instead. It is saved when the reload a minute before did not help. <Since version="1.9.0" /> A promise rejected without a value (`Promise.reject()`) is not saved either: it showed up as "Error: undefined" with no line to point at.

A problem with one of your files, rather than with LibrePhotos, is a warning in the log and not a report. <Since version="1.7.0" /> That includes a video ffmpeg cannot open at all ("Invalid data found when processing input"), which is most often a recording cut short before the camera or phone finished writing it, or a copy that stopped half-way: the scan lists it among its failed files, and the video gets no thumbnail until a whole copy replaces the file.

<Since version="1.8.0" /> So is a video ffmpeg opens but finds no picture in: no frame it can decode, or no video track at all. Music is not a video either: a song (`.m4a`, `.mp3`, `.flac` and other sound files) in the library is skipped by the scan without a warning, even when its container says MP4. Up to 1.7.0 a song in an MP4 container was taken for a video and each try at its thumbnail saved a report. An upload of a song is refused too. Songs that 1.7.0 already imported stay in the library as videos without a picture: delete them in LibrePhotos, and a later scan does not take them again. A Motion Photo whose video cannot be copied out, because the file went away or the disk is full, is a warning as well, and the photo is kept without its motion.

<Since version="1.7.0" /> The Windows app no longer saves a report when a browser drops its connection while the server is still answering, for example a tab closed or reloaded while the page loads. Python's Windows event loop logs that as "Exception in callback _ProactorBasePipeTransport._call_connection_lost()" with a `ConnectionResetError` (WinError 10054) or WinError 10022; nothing was wrong, and the log still shows the line.

<Since version="1.8.0" /> Nor does a failure of the network or the database around LibrePhotos make a report: a database that cannot be reached while LibrePhotos connects to it, for example for the moment its container restarts, an AI model download that still fails after its last attempt or stops because the disk is full, and a [sign-in provider that does not answer](settings/single-sign-on.md#when-something-goes-wrong). The log has a warning, and a job that needed the model fails and says why. A query that fails on a working database connection, and a model server that answers with an error, are still reported.

<Since version="1.9.0" /> Stopping or updating LibrePhotos while a browser still holds a response open, usually a video it paused or only partly loaded, no longer makes a report either. The server waits for such a response for a while (20 seconds in Docker, `--timeout-graceful-shutdown`), then ends it and logs "Cancel 1 running task(s), timeout graceful shutdown exceeded"; the browser asks the restarted server again. The log also has a warning naming the request that was ended, such as `GET /media/video/... was still answering when the server stopped`. Any other error of a request is still reported.

## The choices {#the-choices}

**Admin area > Error reporting** decides where new reports go:

- **Off: keep reports on this server** (the default). Reports are saved and nothing is sent.
- **My own server**: your own [GlitchTip](https://glitchtip.com) or [Sentry](https://sentry.io) project. Set its DSN in [`SENTRY_DSN`](../installation/environment-variables.md#error-reporting) and restart; until then this choice is greyed out.
- **Share with the LibrePhotos maintainers**: the maintainers' error tracker at `errors.librephotos.app`. It helps us find and fix bugs we would otherwise only hear about in an issue.

<Since version="1.8.0" /> LibrePhotos asks its admins once, when the first report was saved: a **Help fix bugs in LibrePhotos?** dialog with the same choices and **Not now**. As long as nothing goes wrong, it does not ask. Up to 1.7.0 the first-time setup asked in a step of its own, and a server from before error reporting existed asked right after the update. Whichever admin answers first answers for the server: the question does not come back, on any device, and the choice can be changed any time under **Admin area > Error reporting**.

Turning sharing on while reports are saved asks a second question first: **Send the saved reports too?** It lists the saved reports. **Only new reports** leaves them on your server; **Send them too** sends them as well.

## The Error reports page {#the-error-reports-page}

**Error reports** (linked from the setting, at `/admin/error-reports`) lists the saved reports, newest first: the error, whether it came from the server or the web app, when it last happened, how often, the release, and whether it was sent. Each report has:

- **Send once**: send just this report, without turning sharing on. It goes to the server chosen under Error reporting, or to the maintainers while it is off.
- **Download**: save the report as a JSON file, exactly what would be sent.
- **Email**: open your mail app with a message to the maintainers (`bugs@reports.niaz.omg.lol`) that names the error. Mail links cannot attach files, so attach the file **Download** saved. This works for a server without internet access too. The address is received by the maintainers' own [report mail bridge](https://github.com/LibrePhotos/librephotos/tree/dev/tools/report-mail-bridge), which runs on a server in Germany: it passes valid report files on to the maintainers' error tracker and drops everything else in the mail, including your address, the subject and the text. A mail without a valid report file is kept for 30 days with your address, the subject, the text and the attachments so the maintainers can read it, and is then deleted.
- **Delete**: remove it from your server.

**Send all** sends every report not sent yet; **Delete all** removes them all. Reports already sent stay on the server they went to.

At most 30 reports are kept, none older than 30 days. The same error again within a day counts as another occurrence of the same report. <Since version="1.8.0" /> This holds when two processes (the server and a worker) hit the same error at the same moment: one report is made and sent, the other counts as its second occurrence. Up to 1.7.0 they could make two reports, and with sending on, both were sent.

<Since version="1.9.0" /> After an update, the same error from the new release is a new report, even within the day: with sharing on it is sent, so the maintainers learn that a fix did not help. Up to 1.8.0 it was counted on the report of the release before and not sent.

## What a report holds {#what-a-report-holds}

A report is a [Sentry event](https://develop.sentry.dev/sdk/data-model/event-payloads/) rebuilt from an allowlist, so a field LibrePhotos does not know never gets through. It holds:

- the event's id, time, level (`error`), platform, logger name, the LibrePhotos release and the environment (`production`). <Since version="1.9.0" /> A server that runs a build from `dev` or from source gives its release as `dev+` and the first ten characters of its commit, such as `dev+36c95c9c7f`, instead of `dev` alone;
- the error's type and message, and its stack: file, function, line and column, and up to five lines of code around each line;
- for a logged error, the log message with its values filled in;
- the name and version of the error reporting SDK, the Python runtime, the operating system and the browser, and for a web app error the browser's User-Agent;
- for a server error, the HTTP method and the URL pattern (like `/api/photos/{pk}/`), never the address itself;
- whether it came from the server or the web app.

<Since version="1.9.0" /> A report also says how LibrePhotos runs, in words from a short fixed list, so the maintainers can tell a Docker problem from one of the Windows app:

| Tag | Values |
| --- | --- |
| `install` | `docker`, `windows-app`, `mac-app`, `linux-app` or `source` |
| `db` | `sqlite` or `postgresql` |
| `role` | the process: `web`, `worker`, a sidecar such as `thumbnail`, or a management command such as `scan` or `migrate` |
| `os` | `linux`, `windows` or `macos` |
| `arch` | the processor: `x86_64` or `arm64` |
| `origin` | `shell`, only on an error of code typed into a shell (`python -c`, `manage.py shell`) rather than of LibrePhotos itself |

A server error also holds the operating system's name and version (the Windows or macOS version, on Linux the kernel version such as `6.8.0`, with `wsl2` or `linuxkit` added for Docker Desktop) and the Python version. A web app error gets `install` and `db` only. These come from LibrePhotos itself, never from the error, and none of them names a person, a folder or a computer.

Before a report is saved, every text in it is scrubbed. These are replaced by placeholders such as `<library>`, `<name>` or `<email>`:

- paths below a library folder, the data folder and the media folder, other absolute paths, and home folders;
- the file names of photos, videos, RAW and sidecar files;
- usernames, first and last names and email addresses of users, and the names of people, albums, events and tags;
- email addresses, IP addresses, URLs and this server's host names.

<Since version="1.7.0" /> A name is replaced only in the text of a message, not in the names of code (files, modules, functions, error types) that the stack lists. A name that is a number, a word such as "from" or "not", or an HTTP method such as "POST" is left alone, so a tag with that name does not blank it out of every report.

A report never holds: your photos, the request (its address, query, body, cookies and headers, login tokens included), the signed-in user, breadcrumbs, local variables, extra data, the tags the error carried (only the ones above are set), the installed packages, other threads, the server's name, or its command line and folders.

Paths of LibrePhotos' own code are kept, made relative (`api/photos/files.py`, `site-packages/django/...`), so a stack stays readable. The web app's script files are kept as paths only (`/assets/index-abc123.js`).

Sending a report is one HTTPS request from your server to the chosen server, with nothing else about your server. That server sees your server's IP address, as with any connection.

## For your own server {#for-your-own-server}

[`SENTRY_DSN`](../installation/environment-variables.md#error-reporting) takes the DSN of a GlitchTip or Sentry project. Your server gets the same scrubbed reports the maintainers would. [`ERROR_REPORTING_MAINTAINERS_DSN`](../installation/environment-variables.md#error-reporting) holds the maintainers' project; set it empty to make sharing with the maintainers unavailable on your server.
