pub mod appdirs;
pub mod cache;
pub mod commands;
pub mod decode;
pub mod diskcache;
pub mod editing;
pub mod filelock;
pub mod folder_access;
pub mod formats;
pub mod heif;
pub mod info;
pub mod jpegmeta;
pub mod listing;
pub mod localdb;
#[cfg(target_os = "macos")]
pub mod macmenu;
pub mod makernote;
pub mod ml;
pub mod opened;
pub mod ops;
pub mod orient;
pub mod osm;
pub mod packaged;
pub mod phash;
pub mod pipeline;
pub mod pixels;
pub mod places;
pub mod platform;
pub mod pngmeta;
pub mod protocol;
pub mod recyclebin;
pub mod request;
pub mod server;
pub mod texts;
pub mod tiles;
pub mod video;
pub mod xmp;

use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, RunEvent, State};

use crate::editing::queue::EditedPictures;
use crate::editing::sources::EditSources;
use crate::pipeline::{Pipeline, Priority};
use crate::request::{Kind, THUMB_EDGE};
use crate::tiles::{TileInfo, TileService};

pub(crate) async fn blocking<T: Send + 'static>(
    f: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| e.to_string())?
}

fn arg_path() -> Option<String> {
    std::env::args()
        .skip(1)
        .find(|a| !a.is_empty() && !a.starts_with('-'))
}

#[tauri::command]
fn initial_path(launch: State<'_, opened::Launch>) -> Option<String> {
    launch.claim(arg_path())
}

type Listing = Result<listing::FolderListing, String>;

static STARTUP_LISTING: Mutex<Option<(String, JoinHandle<Listing>)>> = Mutex::new(None);

fn start_listing(path: String) {
    let p = path.clone();
    if let Ok(handle) = std::thread::Builder::new()
        .name("lpview-startup-listing".into())
        .spawn(move || listing::list_folder(&p))
    {
        *STARTUP_LISTING.lock().unwrap() = Some((path, handle));
    }
}

fn take_startup_listing(path: &str) -> Option<Listing> {
    let mut slot = STARTUP_LISTING.lock().unwrap();
    if slot.as_ref().is_some_and(|(p, _)| p == path) {
        let (_, handle) = slot.take()?;
        drop(slot);
        return handle.join().ok();
    }
    None
}

#[tauri::command]
async fn list_folder(path: String) -> Result<listing::FolderListing, String> {
    blocking(move || take_startup_listing(&path).unwrap_or_else(|| listing::list_folder(&path)))
        .await
}

#[tauri::command]
async fn image_info(path: String) -> Result<info::ImageInfo, String> {
    blocking(move || info::image_info(&path)).await
}

#[tauri::command]
async fn write_metadata(
    path: String,
    edits: xmp::Edits,
    target: xmp::files::Target,
    seen: Option<xmp::files::Seen>,
) -> Result<xmp::files::WriteOutcome, String> {
    blocking(move || xmp::files::write_unless_changed(&path, &edits, target, seen)).await
}

#[tauri::command]
async fn open_external(url: String) -> Result<(), String> {
    blocking(move || ops::open_external(&url)).await
}

#[tauri::command]
async fn trash_file(path: String) -> Result<(), String> {
    blocking(move || ops::trash_file(&path)).await
}

#[tauri::command]
async fn without_recycle_bin(paths: Vec<String>) -> Result<Vec<String>, String> {
    blocking(move || Ok(recyclebin::unverified(&paths))).await
}

#[tauri::command]
async fn rotate_file(path: String, clockwise: bool) -> Result<i64, String> {
    blocking(move || ops::rotate_file(&path, clockwise)).await
}

#[tauri::command]
async fn reveal_in_folder(path: String) -> Result<(), String> {
    blocking(move || ops::reveal_in_folder(&path)).await
}

#[tauri::command]
async fn copy_image(path: String, edit: Option<String>) -> Result<(), String> {
    blocking(move || {
        let edit = edit.as_deref().map(editing::Edit::parse).transpose()?;
        ops::copy_image(&path, edit.as_ref())
    })
    .await
}

#[tauri::command]
async fn tile_info(
    tiles: State<'_, TileService>,
    path: String,
) -> Result<Option<TileInfo>, String> {
    let tiles = tiles.inner().clone();
    blocking(move || tiles.info(std::path::Path::new(&path))).await
}

#[tauri::command]
fn tile_release(tiles: State<'_, TileService>, path: String) {
    tiles.release(std::path::Path::new(&path));
}

#[tauri::command]
async fn edited_give_up(
    edited: State<'_, EditedPictures>,
    kind: String,
    query: String,
) -> Result<(), String> {
    let edited = edited.inner().clone();
    blocking(move || {
        let request = request::parse(&kind, Some(&query))?;
        if let Some(edit) = &request.edit {
            edited.give_up(&request, edit);
        }
        Ok(())
    })
    .await
}

#[tauri::command]
fn edit_source_give_up(sources: State<'_, EditSources>, up_to: u64) {
    sources.give_up(up_to);
}

#[tauri::command]
async fn export_edited(
    path: String,
    edit: String,
    details: xmp::Edits,
    modified_ms: i64,
    size: u64,
) -> Result<String, String> {
    blocking(move || {
        let edit = editing::Edit::parse(&edit)?;
        let known = Some((modified_ms, size));
        let copy = editing::export::export(std::path::Path::new(&path), &edit, &details, known)?;
        Ok(copy.to_string_lossy().into_owned())
    })
    .await
}

#[tauri::command]
async fn prewarm_thumbs(
    pipeline: State<'_, Arc<Pipeline>>,
    paths: Vec<String>,
) -> Result<usize, String> {
    let pipeline = pipeline.inner().clone();
    blocking(move || Ok(pipeline.prewarm(paths.into_iter().map(PathBuf::from).collect()))).await
}

#[tauri::command]
async fn clear_cache(
    pipeline: State<'_, Arc<Pipeline>>,
    edited: State<'_, EditedPictures>,
    map_tiles: State<'_, Arc<osm::OsmTiles>>,
) -> Result<u64, String> {
    edited.forget_pictures();
    let pipeline = pipeline.inner().clone();
    let map_tiles = map_tiles.inner().clone();
    blocking(move || {
        pipeline.prewarm(Vec::new());
        Ok(pipeline.disk().map_or(0, |d| d.clear()) + map_tiles.clear())
    })
    .await
}

#[tauri::command]
fn map_tiles_wanted(
    map_tiles: State<'_, Arc<osm::OsmTiles>>,
    owner: String,
    tiles: Vec<[u32; 3]>,
) -> Result<(), String> {
    map_tiles.want(&owner, &tiles)
}

#[tauri::command]
async fn remember_folder(app: AppHandle, path: String) -> Result<bool, String> {
    blocking(move || app.state::<folder_access::FolderAccess>().remember(&path)).await
}

#[tauri::command]
async fn open_default_apps_settings() -> Result<(), String> {
    blocking(ops::open_default_apps_settings).await
}

fn initial_picture() -> Option<PathBuf> {
    let path = PathBuf::from(arg_path()?);
    let picture = formats::kind_of_ext(&formats::ext_of(&path))
        .is_some_and(|k| k != formats::FileKind::Video);
    (picture && path.is_file()).then_some(path)
}

const TOPBAR_HEIGHT_CSS_PX: f64 = 48.0;
const FILMSTRIP_HEIGHT_CSS_PX: f64 = 76.0;
const CHROME_CSS_PX: f64 = TOPBAR_HEIGHT_CSS_PX + FILMSTRIP_HEIGHT_CSS_PX;

pub fn predicted_stage_box(inner_w: u32, inner_h: u32, scale: f64) -> Option<(u32, u32)> {
    let scale = if scale > 0.0 { scale } else { 1.0 };
    let w = (inner_w as f64 / scale * scale).round();
    let h = ((inner_h as f64 / scale - CHROME_CSS_PX) * scale).round();
    (w >= 1.0 && h >= 1.0).then_some((w as u32, h as u32))
}

fn preload_initial(pipeline: &Pipeline, screen_box: Option<(u32, u32)>) {
    let Some(path) = initial_picture() else {
        return;
    };
    let (kind, w, h) = match screen_box {
        Some((w, h)) => (Kind::Screen, w, h),
        None => (Kind::Thumb, THUMB_EDGE, THUMB_EDGE),
    };
    pipeline.submit_with(path, kind, w, h, Priority::High, Box::new(|_| ()));
}

fn open_disk_cache() -> Option<diskcache::DiskCache> {
    let dir = diskcache::default_dir()?;
    match diskcache::DiskCache::open(dir.clone(), diskcache::DEFAULT_CAP) {
        Ok(c) => Some(c),
        Err(e) => {
            eprintln!("disk cache disabled: {}: {e}", dir.display());
            None
        }
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn predicts_the_stage_box() {
        assert_eq!(
            super::predicted_stage_box(1280, 820, 1.0),
            Some((1280, 696))
        );
        assert_eq!(
            super::predicted_stage_box(1600, 1025, 1.25),
            Some((1600, 870))
        );
        assert_eq!(super::predicted_stage_box(500, 100, 1.0), None);
    }
}

fn context() -> tauri::Context {
    let mut context = tauri::generate_context!();
    if let Some(root) = appdirs::override_dir().filter(|d| d.is_absolute()) {
        context.config_mut().app.app_directories_override =
            Some(tauri::utils::config::AppDirectoriesOverride::Root(root));
    }
    context
}

#[derive(Clone, Serialize)]
struct OpenPayload {
    path: String,
}

fn focus_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn show_open(app: &AppHandle, path: String) {
    let _ = app.emit("viewer://open", OpenPayload { path });
    focus_main(app);
}

#[cfg(target_os = "macos")]
fn deliver_open(app: &AppHandle, path: String) {
    match app.state::<opened::Launch>().offer(path) {
        opened::Offer::Held(path) => start_listing(path),
        opened::Offer::Deliver(path) => show_open(app, path),
    }
}

fn on_run_event(app: &AppHandle, event: RunEvent) {
    match event {
        RunEvent::Exit => {
            if let Some(db) = app.try_state::<Arc<localdb::LocalDb>>()
                && let Err(e) = db.end_reading()
            {
                eprintln!("local database: {e}");
            }
        }
        #[cfg(target_os = "macos")]
        RunEvent::Opened { urls } => {
            if let Some(path) = urls.iter().find_map(|u| u.to_file_path().ok()) {
                deliver_open(app, path.to_string_lossy().into_owned());
            }
        }
        _ => {}
    }
}

#[cfg(not(target_os = "macos"))]
fn with_platform_parts(builder: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    if std::env::var_os("LPVIEW_MULTI_INSTANCE").is_some() {
        return builder;
    }
    builder.plugin(tauri_plugin_single_instance::init(
        |app, argv, _cwd| match argv.iter().skip(1).find(|a| !a.starts_with('-')) {
            Some(path) => show_open(app, path.clone()),
            None => focus_main(app),
        },
    ))
}

#[cfg(target_os = "macos")]
fn with_platform_parts(builder: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    builder
        .menu(macmenu::build)
        .on_menu_event(macmenu::on_event)
}

fn restore_folder_access() -> folder_access::FolderAccess {
    let (access, restored) = folder_access::open(appdirs::data_dir());
    if !restored.unavailable.is_empty() {
        eprintln!(
            "folders not accessible now, tried again at the next start: {:?}",
            restored.unavailable
        );
    }
    if !restored.forgotten.is_empty() {
        eprintln!(
            "folders forgotten after {} failed starts over 30 days: {:?}",
            folder_access::MAX_FAILED_STARTS,
            restored.forgotten
        );
    }
    access
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    unsafe {
        std::env::set_var("ORT_DISABLE_TELEMETRY", "1");
    }
    let pipeline = Arc::new(Pipeline::with_disk(
        pipeline::DEFAULT_WORKERS,
        pipeline::DEFAULT_CACHE_BYTES,
        open_disk_cache(),
    ));
    if let Some(path) = arg_path() {
        start_listing(path);
    }
    preload_initial(&pipeline, None);
    let for_protocol = pipeline.clone();
    let edited = EditedPictures::new(pipeline.disk().cloned());
    let edited_for_protocol = edited.clone();
    let sources = EditSources::default();
    let sources_for_protocol = sources.clone();
    let tiles = TileService::new(tiles::disk::default_root(), tiles::disk::DEFAULT_CAP_BYTES);
    let tile_handler = tiles.clone();
    let map_tiles = osm::open();
    let map_tile_handler = map_tiles.clone();
    let watchers = commands::open_watchers();
    let builder = tauri::Builder::default()
        .manage(tiles)
        .manage(map_tiles)
        .manage(watchers)
        .manage(opened::Launch::default());
    with_platform_parts(builder)
        .plugin(tauri_plugin_dialog::init())
        .manage(pipeline)
        .manage(edited)
        .manage(sources)
        .setup(|app| {
            let _ = commands::APP.set(app.handle().clone());
            if let Some(outcome) = appdirs::import_installer_data() {
                eprintln!("installer build data: {outcome:?}");
            }
            app.manage(restore_folder_access());
            app.manage(commands::open_local_db());
            app.manage(commands::open_server());
            app.manage(ml::open());
            if let Some(win) = app.get_webview_window("main")
                && let (Ok(size), Ok(scale)) = (win.inner_size(), win.scale_factor())
            {
                let pipeline = app.state::<Arc<Pipeline>>();
                preload_initial(
                    &pipeline,
                    predicted_stage_box(size.width, size.height, scale),
                );
            }
            Ok(())
        })
        .register_asynchronous_uri_scheme_protocol("lpview", move |ctx, request, responder| {
            if request.uri().path() == "/remote" {
                let query = request.uri().query();
                let range = request
                    .headers()
                    .get("range")
                    .and_then(|v| v.to_str().ok())
                    .map(str::to_owned);
                let server = ctx
                    .app_handle()
                    .state::<Arc<server::Server>>()
                    .inner()
                    .clone();
                commands::handle_remote(server, query, range, move |r| responder.respond(r));
            } else if osm::is_osm_url(request.uri().path()) {
                osm::handle(
                    map_tile_handler.clone(),
                    request.uri().path(),
                    request.uri().query(),
                    move |r| responder.respond(r),
                );
            } else if tiles::is_tile_url(request.uri().path()) {
                let query = request.uri().query();
                tiles::handle(&tile_handler, query, move |r| responder.respond(r));
            } else if request.uri().path() == "/edit-source" {
                protocol::source_file(&sources_for_protocol, request.uri().query(), move |r| {
                    responder.respond(r)
                });
            } else {
                protocol::handle(&for_protocol, &edited_for_protocol, &request, move |r| {
                    responder.respond(r)
                });
            }
        })
        .invoke_handler(tauri::generate_handler![
            initial_path,
            list_folder,
            image_info,
            write_metadata,
            open_external,
            trash_file,
            without_recycle_bin,
            rotate_file,
            reveal_in_folder,
            copy_image,
            prewarm_thumbs,
            clear_cache,
            map_tiles_wanted,
            open_default_apps_settings,
            remember_folder,
            tile_info,
            tile_release,
            edited_give_up,
            edit_source_give_up,
            export_edited,
            commands::server_status,
            commands::server_session,
            commands::server_prepare_sign_in,
            commands::server_signed_in,
            commands::server_set_access,
            commands::server_signed_out,
            commands::server_rotated,
            commands::server_probe,
            commands::server_sso_begin,
            commands::server_sso_wait,
            commands::server_sso_cancel,
            commands::server_video_converting,
            commands::server_open_web,
            commands::server_save_original,
            commands::server_set_backup,
            commands::server_set_paused,
            commands::http_fetch,
            commands::http_fetch_abort,
            commands::db_exec,
            commands::db_batch,
            commands::db_info,
            commands::fs_walk,
            commands::fs_watch,
            commands::fs_unwatch,
            commands::fs_read_metadata,
            commands::fs_stat,
            commands::fs_gone,
            commands::fs_md5,
            commands::fs_fingerprint,
            commands::phash_groups,
            commands::set_language,
            places::places_lookup,
            places::places_search,
            places::places_version,
            ml::ml_pack_status,
            ml::ml_pack_install,
            ml::ml_pack_cancel,
            ml::ml_pack_remove,
            ml::smart_info,
            ml::smart_embed,
            ml::smart_release,
            ml::smart_search,
            ml::smart_similar,
            ml::ocr::text_model,
            ml::ocr::text_read,
            ml::ocr::text_release
        ])
        .build(context())
        .expect("error while building the viewer")
        .run(on_run_event);
}
