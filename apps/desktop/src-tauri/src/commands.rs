use std::sync::{Arc, OnceLock};

use serde::Serialize;
use tauri::{Emitter, State};

use crate::localdb::{self, LocalDb};
use crate::platform::{self, watch::WatchService};
use crate::server::{self, Server};
use crate::{appdirs, blocking, request};

#[tauri::command]
pub fn set_language(language: String) {
    crate::texts::set_language(crate::texts::Language::parse(&language));
}

#[tauri::command]
pub async fn server_status(server: State<'_, Arc<Server>>) -> Result<server::ServerState, String> {
    let server = server.inner().clone();
    blocking(move || Ok(server.state())).await
}

#[tauri::command]
pub fn server_session(server: State<'_, Arc<Server>>) -> server::Session {
    server.session()
}

#[tauri::command]
pub fn server_prepare_sign_in(
    server: State<'_, Arc<Server>>,
    url: String,
) -> Result<String, String> {
    server.prepare_sign_in(&url)
}

#[tauri::command]
pub async fn server_signed_in(
    server: State<'_, Arc<Server>>,
    sign_in: server::SignIn,
) -> Result<server::ServerState, String> {
    let server = server.inner().clone();
    blocking(move || server.signed_in(sign_in)).await
}

#[tauri::command]
pub fn server_set_access(server: State<'_, Arc<Server>>, token: Option<String>) {
    server.set_access(token);
}

#[tauri::command]
pub fn server_video_converting(server: State<'_, Arc<Server>>, src: String) -> bool {
    server.video_converting(&src)
}

#[tauri::command]
pub async fn server_open_web(server: State<'_, Arc<Server>>, path: String) -> Result<(), String> {
    let url = server.web_url(&path)?;
    blocking(move || crate::ops::launch(&url)).await
}

#[tauri::command]
pub async fn server_save_original(
    app: tauri::AppHandle,
    server: State<'_, Arc<Server>>,
    request: server::download::DownloadOriginal,
) -> Result<Option<u64>, String> {
    use tauri_plugin_dialog::DialogExt;
    let server = server.inner().clone();
    let name = server::download::suggested_name(&request.name);
    let picked = blocking(move || {
        let extension = std::path::Path::new(&name)
            .extension()
            .and_then(|e| e.to_str())
            .map(str::to_string);
        let mut dialog = app
            .dialog()
            .file()
            .set_title(crate::texts::tr("Download", "Herunterladen", "Télécharger"))
            .set_file_name(&name);
        if let Some(ext) = extension {
            dialog = dialog.add_filter(ext.to_uppercase(), &[ext.as_str()]);
        }
        Ok(dialog.blocking_save_file())
    })
    .await?;
    let Some(picked) = picked else {
        return Ok(None);
    };
    let path = picked.into_path().map_err(|e| e.to_string())?;
    server
        .save_original(server::download::SaveOriginal {
            server: request.server,
            user_id: request.user_id,
            image_hash: request.image_hash,
            path,
        })
        .await
        .map(Some)
}

#[tauri::command]
pub async fn server_rotated(
    server: State<'_, Arc<Server>>,
    rotated: server::Rotated,
) -> Result<bool, String> {
    let server = server.inner().clone();
    blocking(move || server.rotated(rotated)).await
}

#[tauri::command]
pub fn server_probe(server: State<'_, Arc<Server>>, url: String) -> Result<String, String> {
    server.probe(&url)
}

#[tauri::command]
pub fn server_sso_begin(
    server: State<'_, Arc<Server>>,
    url: String,
) -> Result<server::sso::SsoFlow, String> {
    server.sso_begin(&url)
}

#[tauri::command]
pub async fn server_sso_wait(
    server: State<'_, Arc<Server>>,
    url: String,
    flow: u64,
    start: String,
    state: String,
) -> Result<server::sso::SsoAnswer, String> {
    server.sso_start(&url, &start, &state)?;
    if !server.sso.is_current(flow) {
        return Ok(server::sso::SsoAnswer::Cancelled);
    }
    let server = server.inner().clone();
    blocking(move || {
        crate::ops::launch(&start)?;
        let deadline = std::time::Instant::now() + server::sso::WAIT;
        Ok(server.sso.wait(flow, &state, deadline))
    })
    .await
}

#[tauri::command]
pub fn server_sso_cancel(server: State<'_, Arc<Server>>) {
    server.sso.cancel();
}

#[tauri::command]
pub fn server_signed_out(server: State<'_, Arc<Server>>, reason: Option<String>) {
    server.signed_out(reason);
}

#[tauri::command]
pub fn server_set_backup(server: State<'_, Arc<Server>>, on: bool) -> Result<(), String> {
    server.set_backup(on)
}

#[tauri::command]
pub fn server_set_paused(server: State<'_, Arc<Server>>, paused: bool) -> Result<(), String> {
    server.set_paused(paused)
}

#[tauri::command]
pub async fn http_fetch(
    server: State<'_, Arc<Server>>,
    request: tauri::ipc::Request<'_>,
) -> Result<tauri::ipc::Response, String> {
    let tauri::ipc::InvokeBody::Raw(raw) = request.body() else {
        return Err("http_fetch takes a framed binary request".into());
    };
    let (head, body) = server::http::unframe(raw)?;
    let meta: server::http::RequestMeta =
        serde_json::from_slice(head).map_err(|e| e.to_string())?;
    let body = body.to_vec();
    let server = server.inner().clone();
    server.http(meta, body).await.map(tauri::ipc::Response::new)
}

#[tauri::command]
pub fn http_fetch_abort(server: State<'_, Arc<Server>>, id: String) {
    server.requests.abort(&id);
}

fn trace_db(what: &str, n: usize, t: std::time::Instant, out: &Result<localdb::Answer, String>) {
    static ON: OnceLock<bool> = OnceLock::new();
    if *ON.get_or_init(|| std::env::var_os("LPVIEW_DB_TRACE").is_some()) {
        let size = out.as_ref().map(Vec::len);
        eprintln!("db: {what} x{n}: {:?}, {size:?} bytes", t.elapsed());
    }
}

fn answer(out: Result<localdb::Answer, String>) -> Result<tauri::ipc::Response, String> {
    out.map(tauri::ipc::Response::new)
}

#[tauri::command]
pub async fn db_exec(
    db: State<'_, Arc<LocalDb>>,
    sql: String,
    params: Vec<localdb::value::Param>,
    method: localdb::Method,
) -> Result<tauri::ipc::Response, String> {
    let db = db.inner().clone();
    blocking(move || {
        let t = std::time::Instant::now();
        let out = db.exec(&localdb::Statement {
            sql,
            params,
            method,
        });
        trace_db("exec", 1, t, &out);
        answer(out)
    })
    .await
}

#[tauri::command]
pub async fn db_batch(
    db: State<'_, Arc<LocalDb>>,
    statements: Vec<localdb::Statement>,
) -> Result<tauri::ipc::Response, String> {
    let db = db.inner().clone();
    blocking(move || {
        let t = std::time::Instant::now();
        let out = db.batch(&statements);
        trace_db("batch", statements.len(), t, &out);
        answer(out)
    })
    .await
}

#[tauri::command]
pub fn db_info(db: State<'_, Arc<LocalDb>>) -> localdb::DbInfo {
    db.info()
}

#[tauri::command]
pub async fn fs_walk(
    root: String,
    since: Option<std::collections::HashMap<String, i64>>,
    on_batch: tauri::ipc::Channel<platform::WalkBatch>,
) -> Result<usize, String> {
    blocking(move || {
        platform::walk(
            std::path::Path::new(&root),
            platform::WALK_BATCH,
            since.as_ref(),
            |b| on_batch.send(b).is_ok(),
        )
    })
    .await
}

#[tauri::command]
pub fn fs_watch(watch: State<'_, WatchService>, root: String) -> Result<String, String> {
    watch.watch(&root)
}

#[tauri::command]
pub fn fs_unwatch(watch: State<'_, WatchService>, root: String) -> bool {
    watch.unwatch(&root)
}

fn check_paths(paths: &[String]) -> Result<(), String> {
    if paths.len() > platform::MAX_PATHS {
        return Err(format!("at most {} paths per call", platform::MAX_PATHS));
    }
    Ok(())
}

#[tauri::command]
pub async fn fs_read_metadata(
    paths: Vec<String>,
) -> Result<Vec<Option<platform::FileMeta>>, String> {
    check_paths(&paths)?;
    blocking(move || Ok(platform::read_metadata(&paths))).await
}

#[tauri::command]
pub async fn fs_stat(paths: Vec<String>) -> Result<Vec<Option<platform::FsEntry>>, String> {
    check_paths(&paths)?;
    blocking(move || Ok(platform::stat_many(&paths))).await
}

#[tauri::command]
pub async fn fs_gone(path: String, folder: String) -> Result<bool, String> {
    blocking(move || {
        Ok(platform::gone_from(
            std::path::Path::new(&path),
            std::path::Path::new(&folder),
        ))
    })
    .await
}

#[tauri::command]
pub async fn fs_md5(path: String) -> Result<String, String> {
    blocking(move || {
        server::backup::md5_file(std::path::Path::new(&path)).map_err(|e| format!("{path}: {e}"))
    })
    .await
}

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Fingerprint {
    md5: Option<String>,
    md5_error: Option<String>,
    md5_retry: bool,
    phash: Option<String>,
    phash_error: Option<String>,
    phash_retry: bool,
}

fn fingerprint(path: &std::path::Path, md5: bool, phash: bool) -> Fingerprint {
    let mut out = Fingerprint::default();
    if let Err(e) = std::fs::File::open(path) {
        let error = format!("{}: {e}", path.display());
        if md5 {
            out.md5_error = Some(error.clone());
            out.md5_retry = true;
        }
        if phash {
            out.phash_error = Some(error);
            out.phash_retry = true;
        }
        return out;
    }
    if md5 {
        match server::backup::md5_file(path) {
            Ok(h) => out.md5 = Some(h),
            Err(e) => out.md5_error = Some(format!("{}: {e}", path.display())),
        }
    }
    if phash {
        match crate::phash::phash_file(path) {
            Ok(h) => out.phash = Some(h),
            Err(e) => out.phash_error = Some(e),
        }
    }
    out
}

#[tauri::command]
pub async fn fs_fingerprint(path: String, md5: bool, phash: bool) -> Result<Fingerprint, String> {
    blocking(move || Ok(fingerprint(std::path::Path::new(&path), md5, phash))).await
}

#[tauri::command]
pub async fn phash_groups(
    hashes: Vec<Option<String>>,
    threshold: u32,
) -> Result<Vec<Vec<usize>>, String> {
    blocking(move || Ok(crate::phash::visual_groups(&hashes, threshold.min(64)))).await
}

pub static APP: OnceLock<tauri::AppHandle> = OnceLock::new();

pub(crate) fn emit_event<S: Serialize + Clone>(event: &str, payload: S) {
    if let Some(app) = APP.get() {
        let _ = app.emit(event, payload);
    }
}

pub fn open_local_db() -> Arc<LocalDb> {
    let hub = localdb::changes::ChangeHub::spawn(localdb::changes::WINDOW, |tables| {
        emit_event("db://changed", localdb::changes::Changed { tables })
    });
    let migrations = localdb::migrate::bundled();
    let opened = appdirs::data_dir().and_then(|d| {
        match LocalDb::open(&d.join(localdb::FILE_NAME), &migrations, hub.clone()) {
            Ok(db) => Some(db),
            Err(e) => {
                eprintln!("local database unavailable ({e}); using a temporary one");
                None
            }
        }
    });
    Arc::new(
        opened
            .unwrap_or_else(|| LocalDb::open_memory(&migrations, hub).expect("in-memory database")),
    )
}

pub fn open_watchers() -> WatchService {
    WatchService::new(
        platform::watch::QUIET,
        platform::watch::MAX_WAIT,
        |changes| emit_event("fs://changed", changes),
    )
}

pub fn open_server() -> Arc<Server> {
    let dir = appdirs::data_dir().unwrap_or_else(std::env::temp_dir);
    let store = server::auth::Keychain {
        service: appdirs::keyring_service(),
    };
    Server::new(
        dir,
        Box::new(store),
        Box::new(|| emit_event("server://status", ())),
    )
}

fn plain_error(status: u16, msg: String) -> tauri::http::Result<tauri::http::Response<Vec<u8>>> {
    tauri::http::Response::builder()
        .status(status)
        .header("Content-Type", "text/plain; charset=utf-8")
        .header("Access-Control-Allow-Origin", "*")
        .body(msg.into_bytes())
}

fn original_response(o: server::Original) -> tauri::http::Result<tauri::http::Response<Vec<u8>>> {
    let mut b = tauri::http::Response::builder()
        .status(o.status)
        .header("Content-Type", o.mime)
        .header("Access-Control-Allow-Origin", "*");
    if o.video {
        b = b
            .header("Accept-Ranges", "bytes")
            .header("Cache-Control", "no-cache");
    } else {
        b = b.header("Cache-Control", "private, max-age=600");
    }
    if let Some(range) = o.content_range {
        b = b.header("Content-Range", range);
    }
    b.body(o.bytes)
}

pub fn handle_remote(
    server: Arc<Server>,
    query: Option<&str>,
    range: Option<String>,
    respond: impl FnOnce(tauri::http::Response<Vec<u8>>) + Send + 'static,
) {
    let src = request::query_param(query.unwrap_or(""), "src").unwrap_or_default();
    tauri::async_runtime::spawn(async move {
        let original = server
            .settings()
            .url
            .is_some_and(|base| server::original_path(&base, &src).is_some());
        let r = if original {
            match server.original(&src, range.as_deref()).await {
                Ok(o) => original_response(o),
                Err((status, msg)) => plain_error(status, msg),
            }
        } else {
            match server.media(&src).await {
                Ok((bytes, mime)) => tauri::http::Response::builder()
                    .status(200)
                    .header("Content-Type", mime)
                    .header("Cache-Control", "max-age=31536000, immutable")
                    .header("Access-Control-Allow-Origin", "*")
                    .body(bytes),
                Err((status, msg)) => plain_error(status, msg),
            }
        };
        if let Ok(r) = r {
            respond(r);
        }
    });
}

#[cfg(test)]
mod fingerprint_tests {
    use super::fingerprint;

    #[test]
    fn a_file_that_cannot_be_opened_is_retried_not_failed() {
        let out = fingerprint(std::path::Path::new("Z:/missing/IMG_1.jpg"), true, true);
        assert!(out.md5.is_none() && out.md5_error.is_some() && out.md5_retry);
        assert!(out.phash.is_none() && out.phash_retry);
    }

    #[test]
    fn a_picture_that_does_not_decode_fails_for_good_and_keeps_its_md5() {
        let dir = std::env::temp_dir().join(format!("lp-fingerprint-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("broken.jpg");
        std::fs::write(&path, b"not a jpeg").unwrap();
        let out = fingerprint(&path, true, true);
        std::fs::remove_dir_all(&dir).unwrap();
        assert!(out.md5.is_some() && !out.md5_retry);
        assert!(out.phash.is_none() && out.phash_error.is_some() && !out.phash_retry);
    }
}
