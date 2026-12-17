use std::collections::HashSet;
use std::io::{Cursor, Write};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};

use exif::experimental::Writer;
use exif::{Exif, Field, In, Tag, Value};

use super::Edit;
use super::render::Cancel;
use super::show::rendered;
use crate::filelock::{self, Stamp};
use crate::formats::{FileKind, ext_of, kind_of_ext};
use crate::info::{self, ImageInfo};
use crate::server::download::{part_path, sweep_stale_parts};
use crate::xmp::{self, Edits};

const EXPORT_QUALITY: u8 = 92;
const MAX_NAMES: u32 = 10_000;
const MAX_VALUE_BYTES: usize = 4096;
const MAX_SEGMENT: usize = 0xFFFF - 8;

const CAMERA_TAGS: [Tag; 22] = [
    Tag::Make,
    Tag::Model,
    Tag::LensMake,
    Tag::LensModel,
    Tag::LensSpecification,
    Tag::ExposureTime,
    Tag::FNumber,
    Tag::ExposureProgram,
    Tag::PhotographicSensitivity,
    Tag::SensitivityType,
    Tag::ShutterSpeedValue,
    Tag::ApertureValue,
    Tag::BrightnessValue,
    Tag::ExposureBiasValue,
    Tag::MaxApertureValue,
    Tag::MeteringMode,
    Tag::LightSource,
    Tag::Flash,
    Tag::FocalLength,
    Tag::FocalLengthIn35mmFilm,
    Tag::ExposureMode,
    Tag::WhiteBalance,
];

static ONE_AT_A_TIME: Mutex<()> = Mutex::new(());

fn field(tag: Tag, value: Value) -> Field {
    Field {
        tag,
        ifd_num: In::PRIMARY,
        value,
    }
}

fn text(value: &str) -> Value {
    Value::Ascii(vec![value.as_bytes().to_vec()])
}

fn value_bytes(value: &Value) -> Option<usize> {
    Some(match value {
        Value::Byte(v) => v.len(),
        Value::Ascii(v) => v.iter().map(|s| s.len() + 1).sum(),
        Value::Short(v) => v.len() * 2,
        Value::Long(v) => v.len() * 4,
        Value::Rational(v) => v.len() * 8,
        Value::SByte(v) => v.len(),
        Value::Undefined(v, _) => v.len(),
        Value::SShort(v) => v.len() * 2,
        Value::SLong(v) => v.len() * 4,
        Value::SRational(v) => v.len() * 8,
        Value::Float(v) => v.len() * 4,
        Value::Double(v) => v.len() * 8,
        Value::Unknown(..) => return None,
    })
}

fn is_kept(field: &Field) -> bool {
    field.ifd_num == In::PRIMARY
        && CAMERA_TAGS.contains(&field.tag)
        && value_bytes(&field.value).is_some_and(|n| (1..=MAX_VALUE_BYTES).contains(&n))
}

fn source_exif(path: &Path) -> std::io::Result<Option<Exif>> {
    if kind_of_ext(&ext_of(path)) == Some(FileKind::Raw) {
        let tiff = crate::decode::raw::exif_tiff(path);
        return Ok(tiff.and_then(|tiff| exif::Reader::new().read_raw(tiff).ok()));
    }
    info::read_exif_file(path)
}

fn exif_of_the_copy(
    source: Option<&Exif>,
    file: &ImageInfo,
    taken_at: Option<&str>,
    size: (u32, u32),
) -> Option<Vec<u8>> {
    let mut seen = HashSet::new();
    let mut fields: Vec<Field> = source
        .into_iter()
        .flat_map(Exif::fields)
        .filter(|f| is_kept(f) && seen.insert(f.tag))
        .map(|f| field(f.tag, f.value.clone()))
        .collect();
    let taken = taken_at
        .and_then(|t| t.get(..19))
        .map(|t| t.replacen('-', ":", 2).replace('T', " "));
    for (tag, value) in [
        (Tag::Make, file.camera_make.as_deref()),
        (Tag::Model, file.camera_model.as_deref()),
        (Tag::DateTimeOriginal, taken.as_deref()),
    ] {
        if let Some(value) = value.filter(|v| v.is_ascii())
            && seen.insert(tag)
        {
            fields.push(field(tag, text(value)));
        }
    }
    fields.push(field(Tag::Orientation, Value::Short(vec![1])));
    fields.push(field(Tag::ColorSpace, Value::Short(vec![1])));
    fields.push(field(Tag::PixelXDimension, Value::Long(vec![size.0])));
    fields.push(field(Tag::PixelYDimension, Value::Long(vec![size.1])));
    let mut writer = Writer::new();
    for field in &fields {
        writer.push_field(field);
    }
    let mut tiff = Cursor::new(Vec::new());
    writer.write(&mut tiff, false).ok()?;
    Some(tiff.into_inner()).filter(|t| t.len() <= MAX_SEGMENT)
}

fn with_exif(jpeg: Vec<u8>, tiff: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(jpeg.len() + tiff.len() + 10);
    out.extend_from_slice(&jpeg[..2]);
    out.extend_from_slice(&[0xFF, 0xE1]);
    out.extend_from_slice(&((tiff.len() + 8) as u16).to_be_bytes());
    out.extend_from_slice(b"Exif\0\0");
    out.extend_from_slice(tiff);
    out.extend_from_slice(&jpeg[2..]);
    out
}

fn details_beside_the_camera(shown: &Edits) -> Edits {
    Edits {
        rating: shown.rating.filter(|r| *r > 0),
        caption: shown.caption.clone().filter(|c| !c.is_empty()),
        keywords: shown.keywords.clone().filter(|k| !k.is_empty()),
        taken_at: shown
            .taken_at
            .clone()
            .filter(|t| xmp::xmp_date_to_local(t).is_some()),
        location: shown.location.filter(Option::is_some),
    }
}

fn name_of_copy(path: &Path, number: u32) -> Option<PathBuf> {
    let stem = path.file_stem()?.to_string_lossy();
    let name = if number == 1 {
        format!("{stem}-edited.jpg")
    } else {
        format!("{stem}-edited-{number}.jpg")
    };
    Some(path.with_file_name(name))
}

#[cfg(windows)]
fn verbatim(path: &Path) -> std::io::Result<std::ffi::OsString> {
    use std::ffi::OsString;
    use std::os::windows::ffi::{OsStrExt, OsStringExt};
    let full = std::path::absolute(path)?.into_os_string();
    let text = full.to_string_lossy();
    if text.starts_with(r"\\?\") || text.starts_with(r"\\.\") {
        return Ok(full);
    }
    let (prefix, skipped) = if text.starts_with(r"\\") {
        (r"\\?\UNC", 1)
    } else {
        (r"\\?\", 0)
    };
    let rest: Vec<u16> = full.encode_wide().skip(skipped).collect();
    let mut long = OsString::from(prefix);
    long.push(OsString::from_wide(&rest));
    Ok(long)
}

#[cfg(windows)]
fn move_to_free_name(from: &Path, to: &Path) -> std::io::Result<()> {
    use windows::Win32::Storage::FileSystem::{MOVEFILE_WRITE_THROUGH, MoveFileExW};
    use windows::core::HSTRING;
    let (from, to) = (HSTRING::from(verbatim(from)?), HSTRING::from(verbatim(to)?));
    filelock::retrying(
        || {
            unsafe { MoveFileExW(&from, &to, MOVEFILE_WRITE_THROUGH) }
                .map_err(|e| std::io::Error::from_raw_os_error(e.code().0 & 0xFFFF))
        },
        |e| e.kind() != std::io::ErrorKind::AlreadyExists,
    )
}

#[cfg(not(windows))]
fn move_to_free_name(from: &Path, to: &Path) -> std::io::Result<()> {
    use std::io::ErrorKind;
    match std::fs::hard_link(from, to) {
        Ok(()) => {
            let _ = std::fs::remove_file(from);
            Ok(())
        }
        Err(e) if e.kind() == ErrorKind::AlreadyExists => Err(e),
        Err(_) => {
            let mut target = std::fs::File::create_new(to)?;
            let copied = std::fs::File::open(from)
                .and_then(|mut source| std::io::copy(&mut source, &mut target))
                .and_then(|_| target.sync_all());
            let _ = std::fs::remove_file(if copied.is_ok() { from } else { to });
            copied
        }
    }
}

fn publish(part: &Path, photo: &Path) -> Result<PathBuf, String> {
    for number in 1..MAX_NAMES {
        let Some(target) = name_of_copy(photo, number) else {
            break;
        };
        if target.symlink_metadata().is_ok() {
            continue;
        }
        match move_to_free_name(part, &target) {
            Ok(()) => return Ok(target),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {}
            Err(e) => return Err(e.to_string()),
        }
    }
    Err("no free file name for the copy".into())
}

fn write_part(part: &Path, jpeg: &[u8], like: Option<std::time::SystemTime>) -> Result<(), String> {
    let write = || -> std::io::Result<()> {
        let mut file = std::fs::File::create_new(part)?;
        file.write_all(jpeg)?;
        if let Some(time) = like {
            file.set_modified(time)?;
        }
        file.sync_all()
    };
    write().map_err(|e| e.to_string())
}

fn changed() -> String {
    crate::texts::tr(
        "The photo changed on disk meanwhile, so no copy was made. Open the editor again.",
        "Das Foto wurde inzwischen auf der Festplatte geändert, daher wurde keine Kopie erstellt. Öffne den Editor noch einmal.",
        "La photo a été modifiée sur le disque entre-temps : aucune copie n’a été faite. Rouvrez l’éditeur.",
    )
    .into()
}

fn unread() -> String {
    crate::texts::tr(
        "The details of the photo can't be read right now, so no copy was made. Check that its drive is connected and try again.",
        "Die Details des Fotos lassen sich gerade nicht lesen, daher wurde keine Kopie erstellt. Prüfe, ob das Laufwerk verbunden ist, und versuch es noch einmal.",
        "Les détails de la photo ne peuvent pas être lus pour l’instant : aucune copie n’a été faite. Vérifiez que son disque est connecté et réessayez.",
    )
    .into()
}

pub fn export(
    path: &Path,
    edit: &Edit,
    shown: &Edits,
    expected: Option<(i64, u64)>,
) -> Result<PathBuf, String> {
    let _turn = ONE_AT_A_TIME.lock().unwrap_or_else(PoisonError::into_inner);
    let before: Stamp = filelock::stamp(path)?;
    if expected.is_some_and(|known| super::queue::file_identity(path) != Some(known)) {
        return Err(changed());
    }
    let file = info::image_info(&path.to_string_lossy())?;
    if file.unread.is_some() {
        return Err(unread());
    }
    let exif = source_exif(path).map_err(|_| unread())?;
    let details = details_beside_the_camera(shown);
    let dated = details.taken_at.is_some();
    let modified = std::fs::metadata(path).and_then(|m| m.modified()).ok();
    let pixels = rendered(path, edit.recipe(), None, &Cancel::default())?;
    let size = (pixels.width, pixels.height);
    let mut jpeg = pixels.encode_jpeg_full_chroma(EXPORT_QUALITY)?.bytes;
    if let Some(tiff) = exif_of_the_copy(exif.as_ref(), &file, details.taken_at.as_deref(), size) {
        jpeg = with_exif(jpeg, &tiff);
    }
    if !details.is_empty() {
        jpeg = xmp::files::jpeg_with(jpeg, &details)?;
    }
    if filelock::stamp(path)? != before {
        return Err(changed());
    }
    let first = name_of_copy(path, 1).ok_or("the photo has no file name")?;
    sweep_stale_parts(&first);
    let part = part_path(&first).ok_or("the photo has no file name")?;
    let published =
        write_part(&part, &jpeg, modified.filter(|_| !dated)).and_then(|()| publish(&part, path));
    if published.is_err() {
        let _ = std::fs::remove_file(&part);
    }
    published
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::xmp::LatLon;

    fn shown() -> Edits {
        Edits {
            rating: Some(0),
            caption: Some(String::new()),
            keywords: Some(Vec::new()),
            taken_at: Some("2024-05-06T07:08:09".into()),
            location: Some(Some(LatLon {
                lat: 52.5,
                lon: 13.5,
            })),
        }
    }

    fn folder(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("lpview-export-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn photo(dir: &Path) -> PathBuf {
        let path = dir.join("IMG 1.jpg");
        let picture = image::RgbImage::from_fn(120, 80, |x, y| {
            image::Rgb([(x * 2) as u8, (y * 3) as u8, 90])
        });
        let mut jpeg = Cursor::new(Vec::new());
        picture
            .write_to(&mut jpeg, image::ImageFormat::Jpeg)
            .unwrap();
        let degrees = |d: u32| Value::Rational(vec![(d, 1).into(), (30, 1).into(), (0, 1).into()]);
        let fields = [
            field(Tag::Make, text("Canon")),
            field(Tag::Model, text("EOS R6")),
            field(Tag::Orientation, Value::Short(vec![6])),
            field(Tag::DateTimeOriginal, text("2024:05:06 07:08:09")),
            field(Tag::FNumber, Value::Rational(vec![(28, 10).into()])),
            field(Tag::LensModel, text("RF50mm F1.2 L USM")),
            field(Tag::ImageDescription, text("at home")),
            field(Tag::SubjectArea, Value::Short(vec![60, 40])),
            field(Tag::MakerNote, Value::Undefined(vec![1; 64], 0)),
            field(Tag::GPSLatitudeRef, text("N")),
            field(Tag::GPSLatitude, degrees(52)),
            field(Tag::GPSLongitudeRef, text("E")),
            field(Tag::GPSLongitude, degrees(13)),
        ];
        let mut writer = Writer::new();
        fields.iter().for_each(|f| writer.push_field(f));
        writer.set_jpeg(b"thumbnail of the whole picture", In::THUMBNAIL);
        let mut tiff = Cursor::new(Vec::new());
        writer.write(&mut tiff, true).unwrap();
        std::fs::write(&path, with_exif(jpeg.into_inner(), &tiff.into_inner())).unwrap();
        path
    }

    fn crop() -> Edit {
        Edit::parse(r#"{"version":1,"geometry":{"crop":{"cx":0.5,"cy":0.5,"w":0.5,"h":0.5}}}"#)
            .unwrap()
    }

    #[test]
    fn a_copy_keeps_the_date_the_place_and_the_camera_and_leaves_the_original_alone() {
        let dir = folder("metadata");
        let path = photo(&dir);
        let original = std::fs::read(&path).unwrap();
        let copy = export(&path, &crop(), &shown(), None).unwrap();
        assert_eq!(copy, dir.join("IMG 1-edited.jpg"));
        let info = info::image_info(&copy.to_string_lossy()).unwrap();
        assert_eq!(info.taken_at.as_deref(), Some("2024-05-06T07:08:09"));
        assert_eq!(info.camera_model.as_deref(), Some("EOS R6"));
        let gps = info.gps.unwrap();
        assert!((gps.lat - 52.5).abs() < 1e-6 && (gps.lon - 13.5).abs() < 1e-6);
        assert_eq!((info.width, info.height), (Some(40), Some(60)));
        let exif = info::read_exif_file(&copy).unwrap().unwrap();
        let orientation = exif.get_field(Tag::Orientation, In::PRIMARY).unwrap();
        assert_eq!(orientation.value.get_uint(0), Some(1));
        assert!(exif.get_field(Tag::FNumber, In::PRIMARY).is_some());
        assert!(exif.get_field(Tag::LensModel, In::PRIMARY).is_some());
        for left_out in [Tag::MakerNote, Tag::ImageDescription, Tag::SubjectArea] {
            assert!(exif.get_field(left_out, In::PRIMARY).is_none());
        }
        assert!(exif.fields().all(|f| f.ifd_num == In::PRIMARY));
        assert_eq!(std::fs::read(&path).unwrap(), original);
    }

    #[test]
    fn a_copy_never_replaces_a_file() {
        let dir = folder("names");
        let path = photo(&dir);
        std::fs::write(dir.join("IMG 1-edited.jpg"), b"mine").unwrap();
        let copy = export(&path, &crop(), &shown(), None).unwrap();
        assert_eq!(copy, dir.join("IMG 1-edited-2.jpg"));
        assert_eq!(
            std::fs::read(dir.join("IMG 1-edited.jpg")).unwrap(),
            b"mine"
        );
        let taken = dir.join("taken.jpg");
        std::fs::write(&taken, b"theirs").unwrap();
        let error = move_to_free_name(&copy, &taken).unwrap_err();
        assert_eq!(error.kind(), std::io::ErrorKind::AlreadyExists);
        assert_eq!(std::fs::read(&taken).unwrap(), b"theirs");
        assert!(copy.is_file());
        let parts = std::fs::read_dir(&dir).unwrap().flatten();
        assert!(
            parts
                .map(|e| e.file_name())
                .all(|n| !n.to_string_lossy().starts_with('.'))
        );
    }

    #[test]
    fn copies_made_at_once_get_a_name_each() {
        let dir = folder("at-once");
        let path = photo(&dir);
        let copies: HashSet<PathBuf> = std::thread::scope(|scope| {
            let runs: Vec<_> = (0..4)
                .map(|_| scope.spawn(|| export(&path, &crop(), &shown(), None).unwrap()))
                .collect();
            runs.into_iter().map(|r| r.join().unwrap()).collect()
        });
        assert_eq!(copies.len(), 4);
    }

    #[test]
    fn a_photo_that_changed_since_the_edit_is_not_exported() {
        let dir = folder("changed");
        let path = photo(&dir);
        let known = super::super::queue::file_identity(&path);
        assert!(export(&path, &crop(), &shown(), known).is_ok());
        assert!(export(&path, &crop(), &shown(), Some((1, 2))).is_err());
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 2);
    }

    #[test]
    fn a_copy_has_the_details_on_screen_and_not_those_of_the_file() {
        let dir = folder("details");
        let path = photo(&dir);
        let details = Edits {
            rating: Some(4),
            caption: Some("Am See".into()),
            keywords: Some(vec!["Urlaub".into()]),
            taken_at: Some("2020-01-02T03:04:05".into()),
            location: Some(Some(LatLon { lat: 1.5, lon: 2.5 })),
        };
        let copy = export(&path, &crop(), &details, None).unwrap();
        let info = info::image_info(&copy.to_string_lossy()).unwrap();
        assert_eq!(info.rating, Some(4));
        assert_eq!(info.caption.as_deref(), Some("Am See"));
        assert_eq!(info.keywords, ["Urlaub"]);
        assert!(info.taken_at.unwrap().starts_with("2020-01-02T03:04:05"));
        assert!((info.gps.unwrap().lat - 1.5).abs() < 1e-6);
        let exif = info::read_exif_file(&copy).unwrap().unwrap();
        let taken = exif.get_field(Tag::DateTimeOriginal, In::PRIMARY).unwrap();
        assert_eq!(taken.display_value().to_string(), "2020-01-02 03:04:05");
    }

    #[cfg(windows)]
    #[test]
    fn no_copy_is_made_while_the_details_cannot_be_read() {
        use std::os::windows::fs::OpenOptionsExt;
        let dir = folder("unread");
        let path = photo(&dir);
        let sidecar = dir.join("IMG 1.xmp");
        std::fs::write(&sidecar, b"<x/>").unwrap();
        let held = std::fs::OpenOptions::new()
            .read(true)
            .share_mode(0)
            .open(&sidecar)
            .unwrap();
        assert_eq!(export(&path, &crop(), &shown(), None), Err(unread()));
        assert!(!dir.join("IMG 1-edited.jpg").exists());
        drop(held);
        assert!(export(&path, &crop(), &shown(), None).is_ok());
    }

    #[test]
    fn a_date_that_is_none_is_left_out_of_the_copy() {
        let dir = folder("no-date");
        let path = photo(&dir);
        for none in ["2000-00-00T00:00:00", "0000-00-00T00:00:00", ""] {
            let details = Edits {
                taken_at: Some(none.into()),
                rating: Some(3),
                ..Edits::default()
            };
            let copy = export(&path, &crop(), &details, None).unwrap();
            assert_eq!(
                info::image_info(&copy.to_string_lossy()).unwrap().rating,
                Some(3)
            );
            let exif = info::read_exif_file(&copy).unwrap().unwrap();
            assert!(exif.get_field(Tag::DateTimeOriginal, In::PRIMARY).is_none());
        }
    }

    #[test]
    fn a_removed_location_is_nowhere_in_the_copy() {
        let dir = folder("no-place");
        let path = photo(&dir);
        let gps = Edits {
            location: Some(Some(LatLon { lat: 1.5, lon: 2.5 })),
            ..Edits::default()
        };
        xmp::files::write(&path.to_string_lossy(), &gps, xmp::files::Target::Sidecar).unwrap();
        let details = Edits {
            location: Some(None),
            rating: Some(5),
            ..shown()
        };
        let copy = export(&path, &crop(), &details, None).unwrap();
        let info = info::image_info(&copy.to_string_lossy()).unwrap();
        assert_eq!((info.gps, info.rating), (None, Some(5)));
        let bytes = std::fs::read(&copy).unwrap();
        assert!(!bytes.windows(3).any(|w| w.eq_ignore_ascii_case(b"gps")));
        let exif = info::read_exif_file(&copy).unwrap().unwrap();
        assert!(exif.fields().all(|f| f.tag.context() != exif::Context::Gps));
    }

    #[test]
    fn a_copy_goes_next_to_a_photo_whose_path_is_very_long() {
        let dir = folder("long").join("d".repeat(120)).join("e".repeat(120));
        std::fs::create_dir_all(&dir).unwrap();
        let path = photo(&dir);
        assert!(path.as_os_str().len() > 260);
        let copy = export(&path, &crop(), &shown(), None).unwrap();
        assert_eq!(copy, dir.join("IMG 1-edited.jpg"));
        assert!(copy.is_file());
    }

    #[cfg(windows)]
    #[test]
    fn a_network_path_is_made_long_too() {
        let long = |p: &str| verbatim(Path::new(p)).unwrap().into_string().unwrap();
        assert_eq!(long(r"C:\a\b.jpg"), r"\\?\C:\a\b.jpg");
        assert_eq!(long(r"\\nas\photos\b.jpg"), r"\\?\UNC\nas\photos\b.jpg");
        assert_eq!(long(r"\\?\C:\b.jpg"), r"\\?\C:\b.jpg");
    }
}
