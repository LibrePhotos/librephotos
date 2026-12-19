use std::collections::{HashMap, HashSet};
use std::io::{self, ErrorKind, Read};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use super::{Edits, XmpFields, merge_keywords, new_packet, read_fields, update_packet};
use crate::formats::{FileKind, IMAGE_EXTS, RAW_EXTS, ext_of, is_jpeg, kind_of};
use crate::jpegmeta;
use crate::listing::modified_ms;

pub const JPEG_XMP_ID: &[u8] = b"http://ns.adobe.com/xap/1.0/\0";
const SCAN_BYTES: u64 = 4 * 1024 * 1024;
const MAX_SIDECAR_BYTES: u64 = 16 * 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Target {
    Sidecar,
    File,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WriteOutcome {
    pub modified_ms: i64,
    pub sidecar: Option<String>,
    pub sidecar_ms: Option<i64>,
    pub wrote_file: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Seen {
    pub modified_ms: i64,
    pub sidecar_ms: Option<i64>,
}

pub fn seen_now(media: &Path) -> Result<Seen, String> {
    let meta = std::fs::metadata(media).map_err(|e| e.to_string())?;
    Ok(Seen {
        modified_ms: modified_ms(&meta),
        sidecar_ms: find_sidecar(media)
            .map_err(|e| e.to_string())?
            .map(|s| s.modified_ms),
    })
}

fn with_xmp(name: &Path) -> [PathBuf; 2] {
    ["xmp", "XMP"].map(|ext| PathBuf::from(format!("{}.{ext}", name.display())))
}

fn short_names(media: &Path) -> [PathBuf; 2] {
    with_xmp(&media.with_extension(""))
}

pub fn sidecar_candidates(media: &Path) -> Vec<PathBuf> {
    [short_names(media), with_xmp(media)].concat()
}

#[derive(Debug, Clone, PartialEq)]
pub struct Sidecar {
    pub path: PathBuf,
    pub modified_ms: i64,
    len: u64,
}

const INVALID_NAME: i32 = 123;

fn says_missing(e: &io::Error) -> bool {
    matches!(e.kind(), ErrorKind::NotFound | ErrorKind::InvalidFilename)
        || (cfg!(windows) && e.raw_os_error() == Some(INVALID_NAME))
}

fn only_the_opened_file_is_allowed<T>(error: &io::Error, listing: &io::Result<T>) -> bool {
    let denied = |e: &io::Error| e.kind() == ErrorKind::PermissionDenied;
    denied(error) && listing.as_ref().is_err_and(denied)
}

fn out_of_reach(path: &Path, error: &io::Error) -> bool {
    path.parent()
        .is_some_and(|dir| only_the_opened_file_is_allowed(error, &std::fs::read_dir(dir)))
}

fn file_at(path: &Path) -> io::Result<Option<std::fs::Metadata>> {
    match std::fs::metadata(path) {
        Ok(meta) => Ok(Some(meta).filter(std::fs::Metadata::is_file)),
        Err(e) if says_missing(&e) || out_of_reach(path, &e) => Ok(None),
        Err(e) => Err(e),
    }
}

fn first_sidecar(paths: &[PathBuf]) -> io::Result<Option<Sidecar>> {
    for path in paths {
        if let Some(meta) = file_at(path)? {
            return Ok(Some(Sidecar {
                path: path.clone(),
                modified_ms: modified_ms(&meta),
                len: meta.len(),
            }));
        }
    }
    Ok(None)
}

fn is_video(media: &Path) -> bool {
    kind_of(media) == Some(FileKind::Video)
}

fn has_picture_beside(video: &Path) -> io::Result<bool> {
    for ext in IMAGE_EXTS.iter().chain(RAW_EXTS) {
        if file_at(&video.with_extension(ext))?.is_some() {
            return Ok(true);
        }
        if cfg!(not(any(windows, target_os = "macos")))
            && file_at(&video.with_extension(ext.to_uppercase()))?.is_some()
        {
            return Ok(true);
        }
    }
    Ok(false)
}

pub fn find_sidecar(media: &Path) -> io::Result<Option<Sidecar>> {
    let found = if is_video(media) {
        match first_sidecar(&with_xmp(media))? {
            Some(own) => Some(own),
            None => match first_sidecar(&short_names(media))? {
                Some(short) if !has_picture_beside(media)? => Some(short),
                _ => None,
            },
        }
    } else {
        first_sidecar(&sidecar_candidates(media))?
    };
    if found.is_none() {
        std::fs::metadata(media)?;
    }
    Ok(found)
}

pub fn is_sidecar(path: &Path) -> bool {
    ext_of(path) == "xmp"
}

pub fn sidecar_ms(media: &Path) -> Option<i64> {
    find_sidecar(media).ok()?.map(|s| s.modified_ms)
}

#[derive(Default, Debug)]
pub struct SidecarTimes {
    times: HashMap<String, i64>,
    pictures: HashSet<String>,
}

fn name_key(name: &str) -> String {
    if cfg!(any(windows, target_os = "macos")) {
        name.to_lowercase()
    } else {
        name.to_string()
    }
}

impl SidecarTimes {
    pub fn note(&mut self, name: &str, meta: &std::fs::Metadata) {
        self.times.insert(name_key(name), modified_ms(meta));
    }

    pub fn note_media(&mut self, name: &str) {
        let path = Path::new(name);
        if !is_video(path) {
            self.pictures.insert(stem_key(path));
        }
    }

    fn names_for(&self, media_name: &str) -> Vec<PathBuf> {
        let media = Path::new(media_name);
        if !is_video(media) {
            sidecar_candidates(media)
        } else if self.pictures.contains(&stem_key(media)) {
            with_xmp(media).to_vec()
        } else {
            [with_xmp(media), short_names(media)].concat()
        }
    }

    pub fn of(&self, media_name: &str) -> Option<i64> {
        self.names_for(media_name)
            .iter()
            .find_map(|n| self.times.get(&name_key(&n.to_string_lossy())).copied())
    }

    pub fn belongs(&self, sidecar_name: &str, media_name: &str) -> bool {
        let wanted = name_key(sidecar_name);
        self.names_for(media_name)
            .iter()
            .any(|n| name_key(&n.to_string_lossy()) == wanted)
    }
}

fn stem_key(name: &Path) -> String {
    name_key(&name.with_extension("").to_string_lossy())
}

pub fn videos_may_gain_or_lose_a_sidecar(picture: &Path) -> bool {
    kind_of(picture).is_some_and(|k| k != FileKind::Video)
        && short_names(picture).iter().any(|p| p.is_file())
}

pub fn same_stem(a: &Path, b: &Path) -> bool {
    stem_key(a) == stem_key(b)
}

fn read_text(path: &Path) -> Result<String, String> {
    let len = std::fs::metadata(path).map_err(|e| e.to_string())?.len();
    if len > MAX_SIDECAR_BYTES {
        return Err(format!("{} is too big for an XMP sidecar", path.display()));
    }
    let bytes = std::fs::read(path).map_err(|e| e.to_string())?;
    String::from_utf8(bytes).map_err(|_| format!("{} is not UTF-8 text", path.display()))
}

pub fn try_read_sidecar(media: &Path) -> io::Result<Option<(PathBuf, XmpFields)>> {
    find_sidecar(media)?.map_or(Ok(None), read_fields_of)
}

pub fn read_fields_of(sidecar: Sidecar) -> io::Result<Option<(PathBuf, XmpFields)>> {
    if sidecar.len > MAX_SIDECAR_BYTES {
        return Ok(None);
    }
    let bytes = match std::fs::read(&sidecar.path) {
        Ok(bytes) => bytes,
        Err(e) if out_of_reach(&sidecar.path, &e) => return Ok(None),
        Err(e) => return Err(e),
    };
    let fields = String::from_utf8(bytes)
        .ok()
        .and_then(|text| read_fields(&text).ok());
    Ok(fields.map(|f| (sidecar.path, f)))
}

pub fn read_sidecar(media: &Path) -> Option<(PathBuf, XmpFields)> {
    try_read_sidecar(media).ok().flatten()
}

fn jpeg_xmp_segment(data: &[u8]) -> Option<jpegmeta::Segment> {
    jpegmeta::segments(data)?
        .into_iter()
        .find(|s| s.marker == 0xE1 && data[s.payload.clone()].starts_with(JPEG_XMP_ID))
}

fn scan_packet(head: &[u8]) -> Option<String> {
    let open = b"<x:xmpmeta";
    let close = b"</x:xmpmeta>";
    let start = head.windows(open.len()).position(|w| w == open)?;
    let len = head[start..]
        .windows(close.len())
        .position(|w| w == close)?;
    String::from_utf8(head[start..start + len + close.len()].to_vec()).ok()
}

fn jpeg_packet(head: &[u8]) -> Option<String> {
    let seg = jpeg_xmp_segment(head)?;
    let payload = &head[seg.payload.start + JPEG_XMP_ID.len()..seg.payload.end];
    String::from_utf8(payload.to_vec()).ok()
}

fn embedded_packet(path: &Path) -> io::Result<Option<String>> {
    if is_jpeg(&ext_of(path)) {
        return Ok(jpeg_packet(&jpegmeta::read_head(path)?));
    }
    let mut head = Vec::new();
    std::fs::File::open(path)?
        .take(SCAN_BYTES)
        .read_to_end(&mut head)?;
    Ok(scan_packet(&head))
}

pub fn try_read_embedded(path: &Path) -> io::Result<Option<XmpFields>> {
    Ok(embedded_packet(path)?.and_then(|p| read_fields(&p).ok()))
}

pub fn read_embedded(path: &Path) -> Option<XmpFields> {
    try_read_embedded(path).ok().flatten()
}

#[derive(Debug, Default, Clone, PartialEq)]
pub struct Merged {
    pub rating: Option<i32>,
    pub caption: Option<String>,
    pub keywords: Vec<String>,
    pub date_created: Option<String>,
    pub date_time_original: Option<String>,
    pub gps: Option<(f64, f64)>,
    pub sidecar: Option<PathBuf>,
}

pub fn merge(sidecar: Option<(PathBuf, XmpFields)>, embedded: Option<XmpFields>) -> Merged {
    let (path, side) = match sidecar {
        Some((p, f)) => (Some(p), f),
        None => (None, XmpFields::default()),
    };
    let emb = embedded.unwrap_or_default();
    let subject = side
        .subject
        .clone()
        .or(emb.subject.clone())
        .unwrap_or_default();
    let hierarchical = side
        .hierarchical
        .clone()
        .or(emb.hierarchical.clone())
        .unwrap_or_default();
    Merged {
        rating: side.rating.or(emb.rating),
        caption: side.caption.or(emb.caption),
        keywords: merge_keywords(&subject, &hierarchical),
        date_created: side.date_created.or(emb.date_created),
        date_time_original: side.date_time_original,
        gps: side.gps,
        sidecar: path,
    }
}

pub fn read_merged(path: &Path) -> Merged {
    merge(read_sidecar(path), read_embedded(path))
}

pub fn writes_into_file(path: &Path) -> bool {
    is_jpeg(&ext_of(path))
}

fn target_for(path: &Path, target: Target) -> Target {
    if is_video(path) {
        Target::Sidecar
    } else {
        target
    }
}

fn write_sidecar(media: &Path, found: Option<Sidecar>, edits: &Edits) -> Result<PathBuf, String> {
    let (target, read) = match found {
        Some(s) => {
            let stamp = crate::filelock::stamp(&s.path)?;
            (s.path, Some(stamp))
        }
        None => (PathBuf::from(format!("{}.xmp", media.display())), None),
    };
    let text = if read.is_some() {
        update_packet(&read_text(&target)?, edits)
            .map_err(|e| format!("Couldn't update {}: {e}", target.display()))?
    } else {
        new_packet(edits)?
    };
    crate::filelock::replace_file(&target, text.as_bytes(), read)?;
    Ok(target)
}

fn write_jpeg(path: &Path, edits: &Edits) -> Result<(), String> {
    let read = crate::filelock::stamp(path)?;
    let data = std::fs::read(path).map_err(|e| e.to_string())?;
    crate::filelock::replace_file(path, &jpeg_with(data, edits)?, Some(read))
}

pub fn jpeg_with(mut data: Vec<u8>, edits: &Edits) -> Result<Vec<u8>, String> {
    let segs = jpegmeta::segments(&data).ok_or("not a JPEG file")?;
    if !segs.iter().any(|s| s.marker == 0xDA) {
        return Err("the JPEG header is truncated".into());
    }
    if let Some(location) = edits.location
        && let Some(moved) = super::gps::jpeg_with_gps(&data, location)?
    {
        data = moved;
    }
    let xmp_edits = Edits {
        location: edits.location.map(|_| None),
        ..edits.clone()
    };
    let existing = jpeg_xmp_segment(&data);
    if existing.is_none() && xmp_edits.without_location().is_empty() {
        return Ok(data);
    }
    let segs = jpegmeta::segments(&data).ok_or("not a JPEG file")?;
    let packet = match &existing {
        Some(seg) => {
            let text =
                std::str::from_utf8(&data[seg.payload.start + JPEG_XMP_ID.len()..seg.payload.end])
                    .map_err(|_| "the picture's XMP is not UTF-8 text".to_string())?;
            update_packet(text, &xmp_edits)?
        }
        None => new_packet(&xmp_edits)?,
    };
    let len = 2 + JPEG_XMP_ID.len() + packet.len();
    if len > 0xFFFF {
        return Err("the picture's metadata would not fit in one JPEG XMP block".into());
    }
    let mut seg = vec![0xFF, 0xE1];
    seg.extend_from_slice(&(len as u16).to_be_bytes());
    seg.extend_from_slice(JPEG_XMP_ID);
    seg.extend_from_slice(packet.as_bytes());
    let cut = match &existing {
        Some(s) => s.start..s.end(),
        None => {
            let at = segs
                .iter()
                .take_while(|s| (0xE0..=0xEF).contains(&s.marker))
                .filter(|s| s.marker == 0xE0 || s.marker == 0xE1)
                .map(|s| s.end())
                .last()
                .unwrap_or(2);
            at..at
        }
    };
    let mut out = Vec::with_capacity(data.len() + seg.len());
    out.extend_from_slice(&data[..cut.start]);
    out.extend_from_slice(&seg);
    out.extend_from_slice(&data[cut.end..]);
    Ok(out)
}

pub fn write(path: &str, edits: &Edits, target: Target) -> Result<WriteOutcome, String> {
    write_unless_changed(path, edits, target, None)
}

pub fn write_unless_changed(
    path: &str,
    edits: &Edits,
    target: Target,
    seen: Option<Seen>,
) -> Result<WriteOutcome, String> {
    let p = Path::new(path);
    if edits.is_empty() {
        return Err("nothing to save".into());
    }
    let touched: Vec<PathBuf> = std::iter::once(p.to_path_buf())
        .chain(sidecar_candidates(p))
        .collect();
    let _writing = crate::filelock::lock_all_for_write(
        &touched.iter().map(PathBuf::as_path).collect::<Vec<_>>(),
    )?;
    if !p.is_file() {
        return Err(format!("{path} not found"));
    }
    if let Some(seen) = seen
        && seen_now(p)? != seen
    {
        return Err(crate::texts::tr(
            "it changed since it was read, so nothing was saved. Try again.",
            "die Datei hat sich seit dem Lesen geändert, daher wurde nichts gespeichert. Versuch es noch einmal.",
            "le fichier a changé depuis sa lecture : rien n’a été enregistré. Réessayez.",
        )
        .into());
    }
    let found = find_sidecar(p).map_err(|e| e.to_string())?;
    let mut sidecar = None;
    let mut wrote_file = false;
    match target_for(p, target) {
        Target::Sidecar => sidecar = Some(write_sidecar(p, found, edits)?),
        Target::File => {
            if !writes_into_file(p) {
                let ext = ext_of(p);
                return Err(match crate::texts::language() {
                    crate::texts::Language::De => format!(
                        "Speichern in .{ext}-Dateien wird nicht unterstützt. Wähle in den Einstellungen „Neben dem Foto (XMP-Sidecar)“."
                    ),
                    crate::texts::Language::Fr => format!(
                        "L’enregistrement dans les fichiers .{ext} n’est pas pris en charge. Choisissez « À côté de la photo (fichier annexe XMP) » dans les Paramètres."
                    ),
                    crate::texts::Language::En => format!(
                        "Saving into .{ext} files isn't supported. Choose \"Next to the photo (XMP sidecar)\" in Settings."
                    ),
                });
            }
            write_jpeg(p, edits)?;
            wrote_file = true;
            if found.is_some() {
                sidecar = Some(write_sidecar(p, found, edits)?);
            }
        }
    }
    let meta = std::fs::metadata(p).map_err(|e| e.to_string())?;
    Ok(WriteOutcome {
        modified_ms: modified_ms(&meta),
        sidecar: sidecar.map(|s| s.to_string_lossy().into_owned()),
        sidecar_ms: sidecar_ms(p),
        wrote_file,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("lpview-xmp-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn tiny_jpeg() -> Vec<u8> {
        let img = image::RgbImage::from_pixel(8, 8, image::Rgb([200, 30, 30]));
        let mut out = std::io::Cursor::new(Vec::new());
        image::DynamicImage::ImageRgb8(img)
            .write_to(&mut out, image::ImageFormat::Jpeg)
            .unwrap();
        out.into_inner()
    }

    fn rating(r: u8) -> Edits {
        Edits {
            rating: Some(r),
            ..Default::default()
        }
    }

    #[test]
    fn saves_and_rotations_of_one_photo_at_once_leave_a_whole_jpeg() {
        let dir = temp_dir("concurrent");
        let photo = dir.join("a.jpg");
        std::fs::write(&photo, tiny_jpeg()).unwrap();
        let path = photo.to_string_lossy().into_owned();
        let start = std::sync::Arc::new(std::sync::Barrier::new(8));
        let workers: Vec<_> = (0..8u8)
            .map(|i| {
                let (path, start) = (path.clone(), start.clone());
                std::thread::spawn(move || {
                    start.wait();
                    for round in 0..10u8 {
                        if i % 2 == 0 {
                            write(&path, &rating((round + i) % 5 + 1), Target::File).unwrap();
                        } else {
                            crate::ops::rotate_file(&path, round % 2 == 0).unwrap();
                        }
                    }
                })
            })
            .collect();
        for w in workers {
            w.join().unwrap();
        }
        let data = std::fs::read(&photo).unwrap();
        let segs = jpegmeta::segments(&data).unwrap();
        assert!(segs.iter().any(|s| s.marker == 0xDA));
        assert!(image::load_from_memory(&data).is_ok());
        assert!(read_embedded(&photo).is_some_and(|f| f.rating.is_some()));
        let names: Vec<_> = std::fs::read_dir(&dir)
            .unwrap()
            .flatten()
            .map(|e| e.file_name())
            .collect();
        assert_eq!(names, ["a.jpg"]);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn two_pictures_sharing_one_sidecar_never_save_over_each_other() {
        let dir = temp_dir("shared-sidecar");
        let (raw, jpg) = (dir.join("IMG.CR2"), dir.join("IMG.JPG"));
        std::fs::write(&raw, b"raw").unwrap();
        std::fs::write(&jpg, tiny_jpeg()).unwrap();
        let shared = dir.join("IMG.xmp");
        std::fs::write(&shared, new_packet(&rating(1)).unwrap()).unwrap();
        let start = std::sync::Arc::new(std::sync::Barrier::new(2));
        let workers: Vec<_> = [raw.clone(), jpg.clone()]
            .into_iter()
            .enumerate()
            .map(|(i, picture)| {
                let start = start.clone();
                std::thread::spawn(move || {
                    let path = picture.to_string_lossy().into_owned();
                    start.wait();
                    for round in 0..20u8 {
                        let edits = if i == 0 {
                            rating(round % 5 + 1)
                        } else {
                            Edits {
                                caption: Some(format!("caption {round}")),
                                ..Default::default()
                            }
                        };
                        write(&path, &edits, Target::Sidecar).unwrap();
                    }
                })
            })
            .collect();
        for w in workers {
            w.join().unwrap();
        }
        let (_, fields) = read_sidecar(&jpg).unwrap();
        assert_eq!(fields.rating, Some(5));
        assert_eq!(fields.caption.as_deref(), Some("caption 19"));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn refuses_a_write_when_the_picture_changed_since_it_was_read() {
        let dir = temp_dir("seen");
        let jpg = dir.join("a.jpg");
        std::fs::write(&jpg, tiny_jpeg()).unwrap();
        let path = jpg.to_str().unwrap();
        let seen = seen_now(&jpg).unwrap();
        let stale = Seen {
            modified_ms: seen.modified_ms - 1000,
            ..seen
        };
        assert!(write_unless_changed(path, &rating(2), Target::Sidecar, Some(stale)).is_err());
        assert_eq!(find_sidecar(&jpg).unwrap(), None);
        let out = write_unless_changed(path, &rating(3), Target::Sidecar, Some(seen)).unwrap();
        let after = seen_now(&jpg).unwrap();
        assert_eq!(
            (out.modified_ms, out.sidecar_ms),
            (after.modified_ms, after.sidecar_ms)
        );
        let moved = Seen {
            sidecar_ms: None,
            ..seen_now(&jpg).unwrap()
        };
        assert!(write_unless_changed(path, &rating(4), Target::Sidecar, Some(moved)).is_err());
        let (_, fields) = read_sidecar(&jpg).unwrap();
        assert_eq!(fields.rating, Some(3));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn names_sidecars_like_the_server() {
        let c = sidecar_candidates(Path::new("C:/p/IMG_1.CR2"));
        let names: Vec<String> = c
            .iter()
            .map(|p| p.file_name().unwrap().to_string_lossy().into_owned())
            .collect();
        assert_eq!(
            names,
            ["IMG_1.xmp", "IMG_1.XMP", "IMG_1.CR2.xmp", "IMG_1.CR2.XMP"]
        );
    }

    #[test]
    fn creates_an_extension_qualified_sidecar_then_reuses_an_existing_one() {
        let dir = temp_dir("sidecar");
        let jpg = dir.join("a.jpg");
        std::fs::write(&jpg, tiny_jpeg()).unwrap();
        let before = std::fs::read(&jpg).unwrap();
        let out = write(jpg.to_str().unwrap(), &rating(3), Target::Sidecar).unwrap();
        assert!(out.sidecar.as_deref().unwrap().ends_with("a.jpg.xmp"));
        assert!(!out.wrote_file);
        assert_eq!(std::fs::read(&jpg).unwrap(), before);
        assert_eq!(read_merged(&jpg).rating, Some(3));

        let raw = dir.join("b.cr2");
        std::fs::write(&raw, b"not really raw").unwrap();
        std::fs::write(dir.join("b.xmp"), "<x:xmpmeta xmlns:x='adobe:ns:meta/'><rdf:RDF xmlns:rdf='http://www.w3.org/1999/02/22-rdf-syntax-ns#'><rdf:Description rdf:about='' xmlns:xmp='http://ns.adobe.com/xap/1.0/' xmp:Label='Red'/></rdf:RDF></x:xmpmeta>").unwrap();
        let out = write(
            raw.to_str().unwrap(),
            &Edits {
                caption: Some("Shared sidecar".into()),
                ..Default::default()
            },
            Target::Sidecar,
        )
        .unwrap();
        assert!(out.sidecar.as_deref().unwrap().ends_with("b.xmp"));
        let text = std::fs::read_to_string(dir.join("b.xmp")).unwrap();
        assert!(text.contains("xmp:Label='Red'"));
        assert_eq!(read_merged(&raw).caption.as_deref(), Some("Shared sidecar"));
        assert!(!dir.join("b.cr2.xmp").exists());
    }

    fn caption(text: &str) -> Edits {
        Edits {
            caption: Some(text.into()),
            ..Default::default()
        }
    }

    #[test]
    fn a_save_after_one_that_was_cut_off_keeps_what_the_sidecar_had() {
        let dir = temp_dir("cut-off");
        let jpg = dir.join("a.jpg");
        std::fs::write(&jpg, tiny_jpeg()).unwrap();
        let sidecar = dir.join("a.jpg.xmp");
        write(jpg.to_str().unwrap(), &rating(3), Target::Sidecar).unwrap();
        std::fs::rename(&sidecar, dir.join("a.jpg.xmp.1-0.lpview-bak")).unwrap();
        std::fs::write(dir.join("a.jpg.xmp.1-0.lpview-tmp"), b"cut off").unwrap();
        write(jpg.to_str().unwrap(), &caption("kept"), Target::Sidecar).unwrap();
        let merged = read_merged(&jpg);
        assert_eq!(merged.rating, Some(3));
        assert_eq!(merged.caption.as_deref(), Some("kept"));
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 2);

        std::fs::copy(&sidecar, dir.join("a.jpg.xmp.1-1.lpview-bak")).unwrap();
        std::fs::remove_file(&sidecar).unwrap();
        write(jpg.to_str().unwrap(), &caption("fresh"), Target::Sidecar).unwrap();
        let merged = read_merged(&jpg);
        assert_eq!(merged.rating, None);
        assert_eq!(merged.caption.as_deref(), Some("fresh"));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn never_writes_into_a_video() {
        let dir = temp_dir("video");
        let clip = dir.join("v.mp4");
        std::fs::write(&clip, b"the movie").unwrap();
        let path = clip.to_str().unwrap();
        let out = write(path, &rating(4), Target::File).unwrap();
        assert!(!out.wrote_file);
        assert_eq!(std::fs::read(&clip).unwrap(), b"the movie");
        let beside = dir.join("v.mp4.xmp");
        assert_eq!(out.sidecar.as_deref(), beside.to_str());
        assert_eq!(read_sidecar(&clip).unwrap().1.rating, Some(4));

        let other = dir.join("v.xmp");
        std::fs::rename(&beside, &other).unwrap();
        let out = write(path, &rating(2), Target::Sidecar).unwrap();
        assert_eq!(out.sidecar.as_deref(), other.to_str());
        assert!(!beside.exists());
        assert_eq!(read_sidecar(&clip).unwrap().1.rating, Some(2));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_video_beside_a_photo_keeps_its_own_sidecar() {
        let dir = temp_dir("live");
        for (still, movie) in [
            ("IMG_1.jpg", "IMG_1.mp4"),
            ("IMG_2.HEIC", "IMG_2.MOV"),
            ("IMG_3.CR2", "IMG_3.MP4"),
        ] {
            let (photo, clip) = (dir.join(still), dir.join(movie));
            std::fs::write(&photo, b"still").unwrap();
            std::fs::write(&clip, b"movie").unwrap();
            let shared = photo.with_extension("xmp");
            std::fs::write(&shared, new_packet(&caption("of the photo")).unwrap()).unwrap();
            let before = std::fs::read(&shared).unwrap();
            let caption_of = |p: &Path| read_merged(p).caption;

            assert_eq!(caption_of(&clip), None);
            assert_eq!(sidecar_ms(&clip), None);
            let out = write(
                clip.to_str().unwrap(),
                &caption("of the video"),
                Target::File,
            )
            .unwrap();
            let own = dir.join(format!("{movie}.xmp"));
            assert_eq!(out.sidecar.as_deref(), own.to_str());
            assert_eq!(out.sidecar_ms, sidecar_ms(&clip));
            assert_eq!(std::fs::read(&shared).unwrap(), before);
            assert_eq!(caption_of(&clip).as_deref(), Some("of the video"));
            assert_eq!(caption_of(&photo).as_deref(), Some("of the photo"));

            write(photo.to_str().unwrap(), &rating(2), Target::Sidecar).unwrap();
            assert_eq!(read_sidecar(&photo).unwrap().0, shared);
            assert_eq!(read_merged(&photo).rating, Some(2));
            assert_eq!(read_merged(&clip).rating, None);

            std::fs::remove_file(&photo).unwrap();
            assert_eq!(caption_of(&clip).as_deref(), Some("of the video"));
            write(clip.to_str().unwrap(), &rating(4), Target::Sidecar).unwrap();
            assert_eq!(read_sidecar(&clip).unwrap().0, own);
            std::fs::remove_file(&own).unwrap();
            assert_eq!(caption_of(&clip).as_deref(), Some("of the photo"));
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_raw_and_its_jpeg_still_share_one_sidecar() {
        let dir = temp_dir("raw-jpeg");
        let (raw, jpg) = (dir.join("IMG.CR2"), dir.join("IMG.JPG"));
        std::fs::write(&raw, b"raw").unwrap();
        std::fs::write(&jpg, tiny_jpeg()).unwrap();
        let shared = dir.join("IMG.xmp");
        std::fs::write(&shared, new_packet(&rating(1)).unwrap()).unwrap();
        for picture in [&raw, &jpg] {
            let out = write(picture.to_str().unwrap(), &rating(5), Target::Sidecar).unwrap();
            assert_eq!(out.sidecar.as_deref(), shared.to_str());
        }
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 3);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn only_a_missing_sidecar_counts_as_none() {
        let dir = temp_dir("missing");
        let clip = dir.join("v.mp4");
        assert!(find_sidecar(&clip).is_err());
        assert!(try_read_sidecar(&dir.join("gone").join("v.mp4")).is_err());
        std::fs::write(&clip, b"movie").unwrap();
        assert_eq!(find_sidecar(&clip).unwrap(), None);
        std::fs::create_dir(dir.join("v.xmp")).unwrap();
        assert_eq!(find_sidecar(&clip).unwrap(), None);
        let long = dir.join(format!("{}.mp4", "v".repeat(250)));
        if std::fs::write(&long, b"movie").is_ok() {
            assert_eq!(find_sidecar(&long).unwrap(), None);
        }
        assert!(says_missing(&ErrorKind::NotFound.into()));
        assert!(!says_missing(&ErrorKind::PermissionDenied.into()));
        assert!(!says_missing(&ErrorKind::TimedOut.into()));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_sidecar_the_sandbox_hides_counts_as_none() {
        let of = |kind: ErrorKind| io::Error::from(kind);
        let denied: io::Result<()> = Err(of(ErrorKind::PermissionDenied));
        let gone: io::Result<()> = Err(of(ErrorKind::NotFound));
        let error = of(ErrorKind::PermissionDenied);
        assert!(only_the_opened_file_is_allowed(&error, &denied));
        assert!(!only_the_opened_file_is_allowed(&error, &gone));
        assert!(!only_the_opened_file_is_allowed(&error, &Ok(())));
        let late = of(ErrorKind::TimedOut);
        assert!(!only_the_opened_file_is_allowed(&late, &denied));
    }

    #[cfg(unix)]
    #[test]
    fn a_denied_sidecar_is_unread_only_in_a_folder_that_can_be_listed() {
        use std::os::unix::fs::PermissionsExt;
        let dir = temp_dir("denied");
        let sidecar = dir.join("a.jpg.xmp");
        std::fs::write(&sidecar, b"<x/>").unwrap();
        let mode = |m: u32| {
            std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(m)).unwrap();
        };
        mode(0o000);
        let hidden = std::fs::read_dir(&dir).is_err();
        let in_hidden = file_at(&sidecar);
        mode(0o400);
        let in_listed = file_at(&sidecar);
        mode(0o700);
        if hidden {
            assert!(in_hidden.unwrap().is_none());
            assert!(in_listed.is_err());
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn writes_into_a_jpeg_losslessly_and_refuses_other_formats() {
        let dir = temp_dir("embed");
        let jpg = dir.join("c.jpg");
        let original = tiny_jpeg();
        std::fs::write(&jpg, &original).unwrap();
        let edits = Edits {
            rating: Some(5),
            keywords: Some(vec!["k1".into(), "k2".into()]),
            ..Default::default()
        };
        let out = write(jpg.to_str().unwrap(), &edits, Target::File).unwrap();
        assert!(out.wrote_file && out.sidecar.is_none());
        let data = std::fs::read(&jpg).unwrap();
        let sos = |d: &[u8]| {
            let s = jpegmeta::segments(d).unwrap();
            let sos = s.iter().find(|s| s.marker == 0xDA).unwrap().start;
            d[sos..].to_vec()
        };
        assert_eq!(sos(&data), sos(&original));
        let m = read_merged(&jpg);
        assert_eq!(
            (m.rating, m.keywords.clone()),
            (Some(5), vec!["k1".to_string(), "k2".to_string()])
        );
        write(jpg.to_str().unwrap(), &rating(2), Target::File).unwrap();
        let data2 = std::fs::read(&jpg).unwrap();
        assert_eq!(
            data2
                .windows(JPEG_XMP_ID.len())
                .filter(|w| *w == JPEG_XMP_ID)
                .count(),
            1
        );
        assert_eq!(read_merged(&jpg).rating, Some(2));
        assert_eq!(read_merged(&jpg).keywords.len(), 2);
        assert!(image::load_from_memory(&data2).is_ok());

        write(jpg.to_str().unwrap(), &rating(1), Target::Sidecar).unwrap();
        write(jpg.to_str().unwrap(), &rating(4), Target::File).unwrap();
        assert_eq!(read_sidecar(&jpg).unwrap().1.rating, Some(4));

        let png = dir.join("d.png");
        std::fs::write(&png, b"x").unwrap();
        let err = write(png.to_str().unwrap(), &rating(1), Target::File).unwrap_err();
        assert!(err.contains("Saving into .png files isn't supported"));
        assert!(
            write(
                dir.join("missing.jpg").to_str().unwrap(),
                &rating(1),
                Target::Sidecar
            )
            .is_err()
        );
        assert!(write(jpg.to_str().unwrap(), &Edits::default(), Target::Sidecar).is_err());
    }

    #[test]
    fn refuses_to_overwrite_a_sidecar_it_cannot_read() {
        let dir = temp_dir("broken");
        let jpg = dir.join("e.jpg");
        std::fs::write(&jpg, tiny_jpeg()).unwrap();
        std::fs::write(dir.join("e.xmp"), "<x:xmpmeta><unclosed>").unwrap();
        assert!(write(jpg.to_str().unwrap(), &rating(1), Target::Sidecar).is_err());
        assert_eq!(
            std::fs::read_to_string(dir.join("e.xmp")).unwrap(),
            "<x:xmpmeta><unclosed>"
        );
    }

    #[test]
    fn the_sidecar_wins_over_the_embedded_packet() {
        let emb = XmpFields {
            rating: Some(1),
            caption: Some("embedded".into()),
            subject: Some(vec!["e".into()]),
            date_created: Some("2001-01-01T00:00:00".into()),
            ..Default::default()
        };
        let side = XmpFields {
            rating: Some(4),
            hierarchical: Some(vec!["a|b".into()]),
            ..Default::default()
        };
        let m = merge(Some((PathBuf::from("x.xmp"), side)), Some(emb));
        assert_eq!(m.rating, Some(4));
        assert_eq!(m.caption.as_deref(), Some("embedded"));
        assert_eq!(m.keywords, ["e", "b"]);
        assert_eq!(m.date_created.as_deref(), Some("2001-01-01T00:00:00"));
        assert!(scan_packet(b"junk<x:xmpmeta a='1'></x:xmpmeta>junk").is_some());
        assert!(scan_packet(b"<x:xmpmeta>").is_none());
    }

    fn located(at: Option<super::super::LatLon>) -> Edits {
        Edits {
            location: Some(at),
            ..Default::default()
        }
    }

    fn gps_of(path: &Path) -> Option<(f64, f64)> {
        crate::info::image_info(path.to_str().unwrap())
            .unwrap()
            .gps
            .map(|g| (g.lat, g.lon))
    }

    #[test]
    fn writes_and_removes_the_position_in_a_jpeg_or_its_sidecar() {
        let dir = temp_dir("gps");
        let zermatt = super::super::LatLon {
            lat: 46.0207,
            lon: 7.7591,
        };
        let near = |got: Option<(f64, f64)>| {
            got.is_some_and(|(lat, lon)| {
                (lat - 46.0207).abs() < 1e-5 && (lon - 7.7591).abs() < 1e-5
            })
        };

        let jpg = dir.join("in-file.jpg");
        std::fs::write(&jpg, tiny_jpeg()).unwrap();
        let out = write(jpg.to_str().unwrap(), &located(Some(zermatt)), Target::File).unwrap();
        assert!(out.wrote_file);
        assert!(near(gps_of(&jpg)));
        write(jpg.to_str().unwrap(), &rating(3), Target::File).unwrap();
        assert!(near(gps_of(&jpg)));
        write(jpg.to_str().unwrap(), &located(None), Target::File).unwrap();
        assert_eq!(gps_of(&jpg), None);
        assert!(image::load_from_memory(&std::fs::read(&jpg).unwrap()).is_ok());

        let side = dir.join("sidecar.jpg");
        let original = tiny_jpeg();
        std::fs::write(&side, &original).unwrap();
        let out = write(
            side.to_str().unwrap(),
            &located(Some(zermatt)),
            Target::Sidecar,
        )
        .unwrap();
        assert!(!out.wrote_file);
        assert_eq!(std::fs::read(&side).unwrap(), original);
        assert!(near(gps_of(&side)));
        write(side.to_str().unwrap(), &located(None), Target::Sidecar).unwrap();
        assert_eq!(gps_of(&side), None);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
