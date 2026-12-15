---
title: "The Mac app"
description: "How LibrePhotos Server.app is built, signed and proven on GitHub's macOS runners, how the built-in updater swaps an app bundle, what the menu bar needs from the main thread, and why the server is not in the Mac App Store."
sidebar_position: 9
---

<Since version="1.7.0" /> The same Nuitka build as the [Windows app](windows-installer.md), packed as
`LibrePhotos Server.app` for Apple silicon ([Mac app](../../../installation/macos.md) has the user's side).
`.github/workflows/standalone-macos.yml` builds it, proves it on a `macos-15` runner and, for a release,
attaches the Mac assets. It never marks a release Latest; `standalone-windows.yml` does that.

## Building it

```bash
cd apps/backend
python3.14 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt -r requirements.standalone.txt ffmpeg_bin-*-macosx_14_0_arm64.whl
pip install --no-deps -r requirements.nodeps.txt
python scripts/build_standalone.py --zip
```

Xcode's command line tools provide `clang`, `codesign`, `hdiutil`, `iconutil` and `sips`. There is no
published macOS wheel of ffmpeg yet: `scripts/ffmpeg/build.sh macos-arm64` builds it with the same sources
and switches as the Linux and Windows wheels ([The ffmpeg build](ffmpeg-build.md)), with
`--install-name-dir=@rpath` and `@loader_path` run paths so the libraries load from the app, and
`scripts/build_ffmpeg_wheel.py ... macos-arm64` packs it. The workflow caches the wheel by the hash of the
build scripts: <Since version="1.9.0" /> its `ffmpeg-cache` job looks the cache up on Linux and, when the cache was
evicted, the newest artifact of the same name from `dev` or the pull request's own branch (kept 90 days; artifacts
of forks are never used). The
`ffmpeg` job runs on a Mac only when neither exists, so a known wheel costs no wait for a Mac runner. `ffmpeg-wheel.yml` does not build the Mac wheel yet;
once it does and the release has it, `requirements.txt` can name it with a `sys_platform == "darwin"`
marker like the other platforms.

On macOS, `build_standalone.py` hands the Nuitka folder to `scripts/macos_bundle.py`, which writes into
`build/standalone/`:

| File | What |
| --- | --- |
| `LibrePhotos Server.app` | the app |
| `librephotos-<version>-macos-arm64.zip`, `librephotos-macos-arm64.zip` | the app zipped, what the updater downloads |
| `LibrePhotos-Server-<version>-macos-arm64.dmg`, `LibrePhotos-Server-macos-arm64.dmg` | the disk image with an Applications shortcut |
| `SHA256SUMS-macos-arm64` | the checksums of all four |

The Mac checksums have their own file so the two workflows never upload the same release asset; the
updater reads the file named in its release layout (`librephotos/release_layout.py`).

## The bundle

```text
LibrePhotos Server.app/Contents/
  Info.plist                 com.librephotos.server, LSUIElement, LSMinimumSystemVersion 14.0
  MacOS/LibrePhotos Server   apps/backend/macos/launcher.c, compiled at build time
  Resources/LibrePhotos.icns
  Resources/uninstall.sh     apps/backend/macos/uninstall.sh
  Resources/librephotos/     the Nuitka folder: librephotos, its libraries, frontend_build, static, ...
```

Nuitka builds with `--mode=app` on macOS (PyObjC, which the menu bar needs, refuses to compile otherwise),
and its app bundle puts every file into `Contents/MacOS`. `codesign` treats everything there as code and
signs data files through extended attributes, which a zip loses, so `build_standalone.py` takes Nuitka's
`Contents/MacOS` as the Nuitka folder and `macos_bundle.py` puts it into `Contents/Resources` instead, as
Electron apps do with their native modules. The bundle executable is a
40-line C program that `execv`s `Resources/librephotos/librephotos` with its own arguments: a symbolic link
or a script cannot be a bundle's main executable for notarization. The process keeps its process ID, so
Launch Services, the menu bar and the privacy prompts see the app. `LSUIElement` keeps it out of the Dock.

The data folder is `~/Library/Application Support/LibrePhotos` (`default_data_dir()`), never inside the
bundle. Nothing at run time writes into the bundle either: no process-name hard links as on Windows
(`named_executable`), no `.pyc` files (`sys.dont_write_bytecode`), and the prepared-update marker lives
next to the prepared app. The smoke test checks `codesign --verify --deep --strict` after running.

The updater refuses links in a zip, so the build replaces each symbolic link Nuitka leaves in the folder,
such as a versioned library alias like `libzstd.1.dylib`, with a copy of its file, and fails on any link
without a file behind it.

## Signing and notarization

`macos_bundle.sign_app` signs every Mach-O file in the bundle inside out (deepest first), each with the
hardened runtime, executables with `ENTITLEMENTS`, then the bundle itself, and verifies it:

| Entitlement | Why |
| --- | --- |
| `com.apple.security.cs.disable-library-validation` | the wheels' libraries (numpy, onnxruntime, pyvips, opencv) are re-signed by us, and an ad hoc signature has no team ID to match |
| `com.apple.security.cs.allow-unsigned-executable-memory` | libffi closures (ctypes, cffi, PyObjC) |
| `com.apple.security.cs.allow-jit` | the same, on the newer allocation path |

None of these is a sandbox entitlement, and the app needs no `com.apple.security.network.server`: only a
sandboxed app needs it to listen.

The server and the [desktop app's macOS builds](../../desktop-macos.md#signing-and-publishing) share one
Apple account and one set of repository settings; that page has the account steps (**What the maintainer
sets up once**) and what each setting holds (**Repository settings**). The server needs only the Developer
ID Application certificate in the `.p12` and uses these settings:

| Name | Kind | Used for |
| --- | --- | --- |
| `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD` | secrets | the `.p12` with the Developer ID Application certificate and its password |
| `APPLE_TEAM_ID` | variable | checked against the identity |
| `APPLE_SIGNING_IDENTITY` | variable | `Developer ID Application: <name> (<team>)`, what `codesign` signs with |
| `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`, `APPLE_API_PRIVATE_KEY` | secrets | the App Store Connect API key `notarytool` notarizes with |

Without the first four the workflow signs ad hoc (`codesign --sign -`) and says in a notice which are
missing: that is enough to run on the runner, and Gatekeeper blocks a downloaded copy. With them but without
the API key it signs with the Developer ID and does not notarize. Pull requests never get these secrets and always sign ad hoc, so a dependency update or a branch cannot sign with the maintainer's certificate; pushes to `dev`, manual runs and releases sign and notarize. The certificate goes into a temporary keychain. The app is zipped with `ditto`, submitted with
`xcrun notarytool submit --wait` and stapled; then the disk image is made from the stapled app, signed,
submitted and stapled too. Only the maintainer can create the Developer ID (an Apple Developer Program
membership), the certificate and the API key.

## The disk image

<Since version="1.9.0" /> `scripts/macos_dmg.py` makes the disk image of the server and of the
[Viewer](../../desktop-macos.md) with [dmgbuild](https://github.com/dmgbuild/dmgbuild): a window of 680 x 440 points with
the app on the left, an arrow, and the Applications folder on the right. dmgbuild writes the window's `.DS_Store`
itself; `hdiutil` alone leaves the window to Finder's defaults, and Tauri's own disk image skips the layout when
`CI` is set, because it needs Finder and AppleScript. The picture is `macos/disk-image/background.svg`, rendered to
`background.png` and `background@2x.png`, which dmgbuild joins for Retina screens. Finder writes the two names in black or in white, after
the Mac's appearance, so the blue is one on which both can be read. Keep that when changing it.

## Installing itself

<Since version="1.9.0" /> Someone who double-clicks the app on the disk image instead of dragging it used to get a
LibrePhotos that was gone after the next restart. `librephotos/self_install.py` asks instead. `standalone.main` calls
`handed_over` before it touches the environment, and only for `run` without `--no-browser`, started by Launch Services,
from a place that is not installed (`is_installed`): a read-only volume, which a disk image is and an app that macOS
moves to a read-only place of its own (App Translocation) too, or `~/Downloads`. An app on a writable external
drive was put there on purpose and is not asked. `next_step` decides:

| In Applications | LibrePhotos is open | What happens |
| --- | --- | --- |
| nothing | no | asks **Install** or **Open just this once** |
| nothing | yes | the usual second start: shows the open one |
| an older version | no | asks **Replace** or **Cancel**; never runs once, because it would migrate the database past the older one |
| an older version | yes | says to quit it first |
| the same or a newer version | either | opens that one |

- It holds the data folder's lock (`instance_lock`) from the decision until the app is in place, and lets go of it
  before it opens the copy. The older app cannot start in between.
- `ditto` copies into `LibrePhotos Server.app-installing`, `xattr -dr com.apple.quarantine` takes the mark of a download off
  the copy (`ditto --noqtn` keeps it, measured on macOS 26), `codesign --verify --deep --strict` checks it, and
  only then is it renamed. Without the mark macOS neither asks a second time nor translocates the copy.
  Gatekeeper has checked the app by then: it is running.
- An older app goes to `LibrePhotos Server.app-old` with the updater's `plan_swap` and `apply_swap`.
- The copy is opened with `open -n -a ... --env LIBREPHOTOS_JUST_INSTALLED=1`. `main` takes the variable out of the
  environment and then never asks, so a copy that macOS still runs from a read-only place cannot open itself over and over.
- A login item that points to the old place follows the app (`login_item.follow`). Without an installed app there is no
  login item: `autostart()` is `None`, which hides the menu item and the setting.
- `macos_app.eject_after_exit` leaves a shell behind that waits for this process and then detaches the disk image.

`install` on the command line does the same without the question. Model: `verification/platform/SelfInstall.tla`.

## The menu bar

The tray is `pystray` on both systems; on macOS its backend is AppKit through PyObjC, which must run on the
main thread. `standalone.main()` therefore runs the server in a thread (`run_with_menu_bar`) and gives the
main thread to `macos_app.MainThread`: it runs queued work until the icon starts, then AppKit's run loop,
and every later change to the icon goes there with `AppHelper.callAfter`. uvicorn skips its signal handlers
off the main thread, and Python runs a signal handler only once the main thread runs Python again, which
it does not while AppKit's run loop waits. `macos_app.quit_on_signal` therefore lets the C-level handler
write SIGTERM and SIGINT to a wakeup pipe (`signal.set_wakeup_fd`) that a thread reads. Only that thread
quits. The Python handler does nothing: it runs on the main thread at some point of whatever that does next,
such as the click handler that holds the lock quitting needs.
`macos_app.install_quit_handlers` answers the quit Apple Event (`applicationShouldTerminate:` answers
`NSTerminateLater` and replies once the server stopped). Both work like **Quit LibrePhotos**.
<Since version="1.8.0" /> `macos_app.install_app_handlers` adds `applicationShouldHandleReopen:hasVisibleWindows:`, which
macOS calls when someone opens the app that already runs. It calls `Startup.open`: the browser opens at the
address in use, or as soon as there is one, or, while the app quits or after a failed start, the app starts
again once everything stopped. The icon stays with **Quitting...** until then, because AppKit has to run to
receive that event. Dialogs and
notifications are `osascript`, started without waiting so a failure never stops the server.

Windows ends the children with a job object. macOS has none, so the root exports `LIBREPHOTOS_ROOT_PID`
and every child (services, workers, start-up commands) watches it (`librephotos/root_watch.py`, started
by `bootstrap_process` and by the services' `serve_forever`). When the root is gone, also after
`kill -9`, a child ends its own children first (ExifTool's Perl) and then itself.

<Since version="1.8.0" /> The children also hold the data folder. The root keeps its exclusive `flock` on
`librephotos.lock` for its whole life, and every child takes a shared `flock` on a second file,
`librephotos.members.lock` (`watch_root` calls `instance_lock.hold_shared`; a forked worker shares its parent's).
`instance_lock.acquire`, once it has the main lock, try-locks the members file exclusively and lets go of both
when that fails: a child of a dead root is still running. `_wait_for_other_instance` calls `acquire` again on
each poll and starts once it succeeds. The lock is never converted: a `flock` conversion may release before it
relocks, and two starts could then both get through. A child that cannot take its shared lock (a new start is
checking the members file) exits at once. Right after taking its shared lock, `watch_root` checks that its root is
still alive, before the child does anything else, and exits when it is not: a child the old root started just
before it died would otherwise join a new instance's members after that start checked, and work until its
root-watch thread noticed. Up to 1.7.0 only the root held a lock, so a start right after a `kill -9` of the root migrated while
the old workers still wrote, for up to the half minute `root_watch` gives them. Model:
`verification/platform/InstanceLock.tla`.

## The window

<Since version="1.8.0" /> `librephotos/app_window.py` decides where LibrePhotos opens. On macOS, with the menu bar
running and WebKit importable, it is `macos_window.MacWindow`: one `NSWindow` with a `WKWebView` inside the AppKit
process, built on the main thread through `MainThread.submit`. The first window switches the activation policy to
Regular (Dock icon, main menu from `MAIN_MENU`), `windowWillClose_` switches it back to Accessory. The window is never
released, so tray **Open my photos**, `applicationShouldHandleReopen:` and a second start (through the reopen event)
show the same window: `present` loads only when the window shows no LibrePhotos page of the same origin or shows
`/login`, so an open window keeps its place. After `Startup.quit`, `present` does nothing.

The web view uses the default website data store (cookies survive restarts) and allows element full screen. Its
delegates handle `target=_blank` and other websites (`NSWorkspace` opens them in the default browser), same-origin
`/media/` links in a new window, `Content-Disposition: attachment` and types WebKit cannot show (all three become
`WKDownload`s into `~/Downloads`, revealed in Finder), `<input type="file">` (`NSOpenPanel`) and `alert`, `confirm`
and `prompt` (`NSAlert`). `Info.plist` sets `NSAllowsLocalNetworking`; a load refused by App Transport Security
(-1022) and any exception while building the window fall back to the Chromium window below.

<Since version="1.9.0" /> macOS fills saved passwords into web pages only in Safari and in browsers Apple approved, not in
the `WKWebView` of another app, whatever the fields' `autocomplete` says. An associated domain would not help either:
the page is `http://127.0.0.1`. AppKit's own list does open for a web field, though: it is what **Edit > AutoFill >
Passwords…** sends, `_handleInsertFromPasswordsCommand:`, answered by `NSApplication` (the menu item itself is greyed
out over a web view on macOS 26). The web view therefore has a message handler, `librephotosPasswords`; the web app
shows a key in its sign-in fields when it exists (`useSavedPasswordKey`), puts the cursor in the field and posts to it,
and `open_passwords` sends the command a moment later, when AppKit knows the field. macOS asks for Touch ID or the
password of the Mac and types the login into the field; LibrePhotos does not read the list. The command is private, so
the handler is added only where `NSApplication` answers it. Measured on macOS 15.8 and 26.7. Offering to save a new
password is not possible for an app that is not a browser. Model: `verification/platform/AppWindowMacPasswords.tla`.

PyObjC can call a WebKit completion handler only when it knows the block's signature, and the WebKit bindings do not
name them for delegate methods written in Python: `register_block_arguments` registers them (`BLOCK_ARGUMENTS`) before
the delegate class is made, and the class is a plain `NSObject` subclass: declared with the WebKit protocols, PyObjC
took the handler's type from the protocol and dropped the block signature. Either way, the first navigation raised
`cannot call block without a signature`, which AppKit turned into an uncaught exception that ended the app. Every delegate method runs through `CocoaScreen.safely`,
so an exception there is logged and falls back to the browser instead of crossing into AppKit. A new delegate method
with a handler gets its entry in `BLOCK_ARGUMENTS`.

Elsewhere, and on macOS without WebKit, it is `app_window.ChromiumWindow`: Edge (App Paths in the registry, then the
program folders), Chrome or Brave with `--app=<url> --user-data-dir=<data>/app-window --no-first-run
--no-default-browser-check`, started detached (`CREATE_BREAKAWAY_FROM_JOB` on Windows, so the job object does not end
it with LibrePhotos) and in the browser's own folder (a window that outlives a restart to update must not hold the program folder the update swaps). Chromium keeps one browser process per profile: a start while one runs hands its window over and
exits within `HANDOVER_SECONDS`. Every started process is written to `app-window.json` at once (pid and start time),
so a Quit right after a click still finds it; a click focuses a noted process with a window instead of starting
another. `close` asks each noted process that is still the app window (same start time, same `--user-data-dir`) to
close its windows (`WM_CLOSE`), and ends it after `CLOSE_SECONDS`. `Startup.quit` closes on its own thread,
`Startup.close` closes again; only the program that holds the data folder's lock closes (`Startup.owns_window`), and without an Open of its own (a start with `--no-browser`) it closes the windows `app-window.json` names. A second start waits until its window settled before it exits, and a second start that raced a Quit asks again whether LibrePhotos runs and ends what
it started. Without a browser, or with `run --browser-tab` or `LIBREPHOTOS_OPEN_IN=browser`, it is a tab through
`webbrowser.open`. **Open in browser** in the tray always opens a tab. The start-up page names and serves `/favicon.ico` and
`/icons/icon-192x192.png` from the web app's files (`startup_page.read_icons`, `img-src 'self'`), and Django serves
`/icons/` too, so the title bar and the taskbar button show the LibrePhotos icon from the first page on. Models: `verification/platform/AppWindowMac.tla`
and `AppWindowWindows.tla`.

## Updating an app bundle

The updater (`api/updates`, `librephotos/updater.py`) works on the app as its program folder:
`ReleaseLayout.program_folder` goes up from `Resources/librephotos` to `LibrePhotos Server.app`.
`LibrePhotos Server.app-<version>` and `LibrePhotos Server.app-old` sit next to it; without the `.app`
suffix Launch Services never registers them. The extractor restores the executable bits from the zip, the
check wants both the launcher and the binary, and `finish-update` runs from the prepared app's binary. An
app that Launch Services started (it sets `__CFBundleIdentifier`) is started again with `open -n -a`, so it
is again the app macOS knows, with its privacy permissions; a start from Terminal is repeated as it was.
The update check offers a Mac only releases that have `librephotos-macos-arm64.zip`.

<Since version="1.8.0" /> `stage_release` writes the marker next to the prepared app
(`LibrePhotos Server.app-<version>.librephotos-update.json`) before it renames the unpacked app to that
name, and removes it again when the rename fails. Up to 1.7.0 it wrote the marker after the rename, so a
quit between the two left a prepared app without a marker, which every later try refused as
`folder_in_the_way`. Model: `verification/platform/StageMarker.tla`.

The move to an installed version is a Windows matter (`Moves` stays off on macOS).

## Start when the computer starts

`librephotos/login_item.py` writes `~/Library/LaunchAgents/com.librephotos.server.plist`, which runs
`open -g -a <app> --args run --no-browser` at login and names the bundle in `AssociatedBundleIdentifiers`
so System Settings shows the app. A launch agent rather than `SMAppService`: it needs no extra PyObjC
framework, works with an ad hoc signature, and `launchctl` can prove it in CI.

## The proof

`scripts/smoke_macos.py` runs on the runner, scripted and asserting, in this order:

- **self-install** <Since version="1.9.0" />: attaches the disk image like Finder and takes a picture of its window
  (`disk-image`), checks that a copy of an app marked as downloaded loses the mark, opens the app, takes a picture of the question (`install-question`) and presses Return, or runs `install` where the
  runner may not press keys. Then the copy in `/Applications` must run, with a valid signature, and the disk image must be gone.
  Opening the app on the disk image again must show the installed one without a question. It ends with `uninstall.sh --delete-data`, so
  the next scenario starts on a fresh Mac;
- **fresh**: mounts the build's disk image and checks its Applications shortcut and the app's signature,
  makes releases 98.0.0 (a disk image) and 98.0.1 (zip and checksums in a local feed served on
  `127.0.0.1`), copies 98.0.0 from its disk image to `/Applications`, opens it with `open` like Finder,
  checks the root was started by launchd, the data folder is `~/Library/Application Support/LibrePhotos`,
  every migration ran, creates the admin, checks every always-on service through the API and on its port,
  computes a perceptual hash, scans the three sample photos in `deploy/e2e/photos`, waits for their
  thumbnails, lists them through the API, shows one of them in Finder <Since version="1.8.0" /> (the runner's
  screenshot `show-in-finder` is in the artifact), and verifies the signature again after running;
- **update**: offers 98.0.1 with `UPDATE_RELEASE_SOURCE`, downloads it through `POST /api/updates/install/`,
  checks the prepared app's signature, restarts through `POST /api/updates/restart/`, and checks 98.0.1
  runs from the same path, `LibrePhotos Server.app-old` holds 98.0.0, both pass `codesign --verify --deep
  --strict`, the photos are unchanged and `update.log` ends with "the update is done";
- **autostart**: off by default, `start-at-login on` writes the launch agent, `launchctl bootstrap` loads it
  without a second instance, `off` removes it;
- **reopen** <Since version="1.8.0" />: opens the app again while it starts, while it runs and while it quits, and checks
  with a recorded `BROWSER` which address each click opened and that one copy runs; then starts it through the
  launch agent, checks that no browser came, clicks, and waits for a real browser to load the page;
- **window** <Since version="1.8.0" />: a start without `LIBREPHOTOS_OPEN_IN` opens one `WKWebView` window of the root
  (counted with `CGWindowListCopyWindowInfo`), which loads the web app; the screenshot `app-window` of that window is
  in the artifact. A click on the running app keeps one copy and one window, and quitting leaves no window. The
  scenarios before and after it set `LIBREPHOTOS_OPEN_IN=browser` with their recorded `BROWSER`;
- **port** <Since version="1.8.0" />: another program holds port 8000, so the app must start, open and reopen on 8020, and
  answer on both once 8000 is free;
- **failure** <Since version="1.8.0" />: a start that fails shows the failure on its page, ends once the page was read, and
  does not block the next start;
- **quit**: SIGTERM ends every process and uvicorn shuts down cleanly; <Since version="1.8.0" /> so does **Quit
  LibrePhotos** of the web app, which must know that the app is in the Applications folder and can turn the login item
  on and off; the quit Apple Event (where the
  runner lets `osascript` send it); `kill -9` of the root ends its children;
- **uninstall**: `uninstall.sh` quits the app and removes it, its rollback and the login item, and keeps the
  library;
- **cask**: installs and uninstalls `deploy/homebrew/librephotos-server.rb` from a local tap, then
  `uninstall.sh --delete-data` deletes the library.

It takes screenshots with `screencapture` (the desktop with the menu bar icon, and the web UI in
Chromium). The `from-source` job runs `smoke_standalone.py --from-source` on macOS as a quick check of the
same code without the two-hour build. `REUSE_BUILD_FROM_RUN` at the top of the workflow, set to a run ID,
skips the build and tests that run's app, to iterate on packaging and the smoke test; it must stay empty
on `dev` (`api/tests/infra/test_macos_app.py` checks).

<Since version="1.9.0" /> A pull request builds the C with `CCFLAGS=-O0` and runs the same smoke test; `dev`, manual
runs and releases build it optimized. With the libraries that ship as bytecode (see the [Windows app](windows-installer.md#ci)),
the C compile of a pull request takes about two minutes instead of ten. Both write Nuitka's
compilation report (`--report`), uploaded as `nuitka-report-macos-arm64`, which lists every module and whether it is
C or bytecode. The cask step lets Homebrew read its formulae from its API; with `HOMEBREW_NO_INSTALL_FROM_API` it
cloned all of `homebrew/core` (1.5 GB, six minutes) to uninstall the cask.

## What is not done

- **Intel**: onnxruntime 1.31, rawpy 0.28 and cryptography 50 have no `macosx_x86_64` wheels for Python
  3.14, so there is no `macos-x64` build.
- **Mac App Store**: not a fit. App Review Guideline 2.4.5 requires the sandbox (file access only to
  folders picked in a native panel, kept as security-scoped bookmarks; the web UI's folder picker cannot
  grant that), updates through the App Store only (the built-in updater would go), no downloading of
  code or resources that add features (the models), helpers signed to inherit the sandbox (every service,
  ExifTool's Perl, ffmpeg), and the GPL ffmpeg build cannot be distributed there. A sandboxed server is
  possible in principle (`com.apple.security.network.server`), but it would be a different product. The
  Viewer is the app that fits the store.
- **Homebrew**: the cask is in the repository; publishing it needs a tap or homebrew/cask, which wants
  notarized apps. The releases are notarized since 1.7.0.
- **Docker data**: no importer; see [Coming from Docker](../../../installation/macos.md#coming-from-docker).
