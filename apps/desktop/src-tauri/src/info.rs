use std::io::{self, ErrorKind};
use std::path::{Path, PathBuf};

use exif::{Exif, In, Tag, Value};
use serde::Serialize;

use crate::formats::{FileKind, ext_of, format_name, is_jpeg, kind_of_ext};
use crate::jpegmeta;
use crate::listing::modified_ms;
use crate::orient;
use crate::video::VideoMeta;
use crate::xmp::{self, XmpFields};

const CAMERA_PLACEHOLDER_CAPTIONS: [&str; 7] = [
    "olympus digital camera",
    "sony dsc",
    "digital camera",
    "minolta digital camera",
    "konica minolta digital camera",
    "samsung camera pictures",
    "exif_jpeg_picture",
];

fn real_caption(text: String) -> Option<String> {
    let folded = text
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase();
    (!folded.is_empty() && !CAMERA_PLACEHOLDER_CAPTIONS.contains(&folded.as_str())).then_some(text)
}

#[derive(Serialize, Debug, Clone, Copy, PartialEq)]
pub struct Gps {
    pub lat: f64,
    pub lon: f64,
}

pub fn usable_gps(lat: f64, lon: f64) -> Option<Gps> {
    (lat.abs() <= 90.0 && lon.abs() <= 180.0 && !(lat == 0.0 && lon == 0.0))
        .then_some(Gps { lat, lon })
}

#[derive(Serialize, Debug, Clone, Copy, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Unread {
    File,
    Sidecar,
}

#[derive(Serialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct ImageInfo {
    pub path: String,
    pub name: String,
    pub size: u64,
    pub modified_ms: i64,
    pub format: String,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub taken_at: Option<String>,
    pub camera_make: Option<String>,
    pub camera_model: Option<String>,
    pub lens: Option<String>,
    #[serde(skip)]
    pub exif_lens: Option<String>,
    pub exposure: Option<String>,
    pub f_number: Option<String>,
    pub iso: Option<u32>,
    pub focal_length: Option<String>,
    #[serde(skip)]
    pub aperture: Option<f64>,
    #[serde(skip)]
    pub focal_mm: Option<f64>,
    #[serde(skip)]
    pub focal_35mm: Option<u32>,
    #[serde(skip)]
    pub exposure_s: Option<f64>,
    pub gps: Option<Gps>,
    pub extra: Vec<(String, String)>,
    pub rating: Option<u8>,
    pub caption: Option<String>,
    pub keywords: Vec<String>,
    pub sidecar: Option<String>,
    pub sidecar_ms: Option<i64>,
    pub writable_in_file: bool,
    pub duration_ms: Option<u64>,
    pub video_codec: Option<String>,
    pub unread: Option<Unread>,
    #[serde(skip)]
    pub subsec: Option<String>,
    #[serde(skip)]
    pub serial: Option<String>,
    #[serde(skip)]
    pub image_number: Option<i64>,
    #[serde(skip)]
    pub burst: crate::makernote::BurstTags,
}

pub fn fmt_exposure(t: f64) -> Option<String> {
    if !(t.is_finite() && t > 0.0) {
        return None;
    }
    if t < 0.3 {
        return Some(format!("1/{} s", (1.0 / t).round() as u64));
    }
    Some(format!("{} s", trim_num(t, 1)))
}

pub fn fmt_f_number(f: f64) -> Option<String> {
    (f.is_finite() && f > 0.0).then(|| format!("f/{}", trim_num(f, 1)))
}

pub fn fmt_focal(mm: f64) -> Option<String> {
    (mm.is_finite() && mm > 0.0).then(|| format!("{} mm", trim_num(mm, 1)))
}

pub fn exif_number(v: f64) -> Option<f64> {
    if !(v.is_finite() && v > 0.0) {
        return None;
    }
    format!("{v:.9e}").parse().ok()
}

pub fn exif_number_f32(v: f32) -> Option<f64> {
    v.to_string().parse().ok().and_then(exif_number)
}

pub fn fmt_flash(v: u32) -> String {
    if v & 0x20 != 0 {
        return "No flash".into();
    }
    let fired = v & 1 != 0;
    let mode = (v >> 3) & 3;
    let mut s = match (fired, mode) {
        (true, 1) => "Fired (forced)",
        (true, 3) => "Fired (auto)",
        (true, _) => "Fired",
        (false, 2) => "Off",
        (false, 3) => "Did not fire (auto)",
        (false, _) => "Did not fire",
    }
    .to_string();
    if v & 0x40 != 0 {
        s.push_str(", red-eye reduction");
    }
    s
}

fn trim_num(v: f64, decimals: usize) -> String {
    let s = format!("{v:.decimals$}");
    if s.contains('.') {
        s.trim_end_matches('0').trim_end_matches('.').to_string()
    } else {
        s
    }
}

pub fn exif_datetime_to_iso(s: &str) -> Option<String> {
    let s = s.trim().trim_end_matches('\0');
    let b = s.as_bytes();
    if b.len() < 19 || b[4] != b':' || b[7] != b':' || !(b[10] == b' ' || b[10] == b'T') {
        return None;
    }
    let (date, time) = (&s[..10], &s[11..19]);
    if !date.bytes().enumerate().all(|(i, c)| {
        if i == 4 || i == 7 {
            c == b':'
        } else {
            c.is_ascii_digit()
        }
    }) || date.starts_with("0000")
    {
        return None;
    }
    Some(format!("{}T{time}", date.replace(':', "-")))
}

fn ascii(exif: &Exif, tag: Tag) -> Option<String> {
    let f = exif.get_field(tag, In::PRIMARY)?;
    match &f.value {
        Value::Ascii(v) => {
            let s = v
                .iter()
                .map(|x| String::from_utf8_lossy(x).into_owned())
                .collect::<Vec<_>>()
                .join(" ");
            let s = s
                .trim_matches(|c: char| c == '\0' || c.is_whitespace())
                .to_string();
            (!s.is_empty()).then_some(s)
        }
        _ => None,
    }
}

fn rational(exif: &Exif, tag: Tag) -> Option<f64> {
    let f = exif.get_field(tag, In::PRIMARY)?;
    match &f.value {
        Value::Rational(v) => v.first().map(|r| r.to_f64()),
        Value::SRational(v) => v.first().map(|r| r.to_f64()),
        _ => f.value.get_uint(0).map(f64::from),
    }
}

fn shown(exif: &Exif, tag: Tag) -> Option<String> {
    let f = exif.get_field(tag, In::PRIMARY)?;
    let s = f.display_value().with_unit(exif).to_string();
    let s = s.trim_matches('"').trim().to_string();
    (!s.is_empty() && s != "unknown").then_some(s)
}

fn gps_coord(exif: &Exif, tag: Tag, ref_tag: Tag, neg: &str) -> Option<f64> {
    let f = exif.get_field(tag, In::PRIMARY)?;
    let Value::Rational(v) = &f.value else {
        return None;
    };
    let deg = v.first()?.to_f64()
        + v.get(1).map_or(0.0, |r| r.to_f64()) / 60.0
        + v.get(2).map_or(0.0, |r| r.to_f64()) / 3600.0;
    let sign = if ascii(exif, ref_tag).is_some_and(|r| r.eq_ignore_ascii_case(neg)) {
        -1.0
    } else {
        1.0
    };
    deg.is_finite().then_some(sign * deg)
}

pub(crate) fn fill_from_exif(info: &mut ImageInfo, exif: &Exif) {
    info.taken_at = info.taken_at.take().or_else(|| {
        ascii(exif, Tag::DateTimeOriginal)
            .or_else(|| ascii(exif, Tag::DateTime))
            .and_then(|s| exif_datetime_to_iso(&s))
    });
    info.camera_make = info.camera_make.take().or_else(|| ascii(exif, Tag::Make));
    info.camera_model = info.camera_model.take().or_else(|| ascii(exif, Tag::Model));
    info.exif_lens = ascii(exif, Tag::LensModel).or(info.exif_lens.take());
    info.lens = info.lens.take().or_else(|| info.exif_lens.clone());
    info.exposure = info
        .exposure
        .take()
        .or_else(|| rational(exif, Tag::ExposureTime).and_then(fmt_exposure));
    info.f_number = info
        .f_number
        .take()
        .or_else(|| rational(exif, Tag::FNumber).and_then(fmt_f_number));
    info.iso = info.iso.or_else(|| {
        exif.get_field(Tag::PhotographicSensitivity, In::PRIMARY)
            .and_then(|f| f.value.get_uint(0))
    });
    info.focal_length = info
        .focal_length
        .take()
        .or_else(|| rational(exif, Tag::FocalLength).and_then(fmt_focal));
    info.aperture = rational(exif, Tag::FNumber)
        .and_then(exif_number)
        .or(info.aperture);
    info.focal_mm = rational(exif, Tag::FocalLength)
        .and_then(exif_number)
        .or(info.focal_mm);
    info.exposure_s = rational(exif, Tag::ExposureTime)
        .and_then(exif_number)
        .or(info.exposure_s);
    info.focal_35mm = exif
        .get_field(Tag::FocalLengthIn35mmFilm, In::PRIMARY)
        .and_then(|f| f.value.get_uint(0))
        .filter(|&v| v > 0)
        .or(info.focal_35mm);
    if info.gps.is_none()
        && let (Some(lat), Some(lon)) = (
            gps_coord(exif, Tag::GPSLatitude, Tag::GPSLatitudeRef, "S"),
            gps_coord(exif, Tag::GPSLongitude, Tag::GPSLongitudeRef, "W"),
        )
    {
        info.gps = usable_gps(lat, lon);
    }
    let mut add = |label: &str, v: Option<String>| {
        if let Some(v) = v
            && !info.extra.iter().any(|(l, _)| l == label)
        {
            info.extra.push((label.to_string(), v));
        }
    };
    add(
        "35 mm equivalent",
        exif.get_field(Tag::FocalLengthIn35mmFilm, In::PRIMARY)
            .and_then(|f| f.value.get_uint(0))
            .filter(|&v| v > 0)
            .map(|v| format!("{v} mm")),
    );
    add(
        "Exposure bias",
        rational(exif, Tag::ExposureBiasValue).map(|v| format!("{} EV", trim_num(v, 1))),
    );
    add("Exposure program", shown(exif, Tag::ExposureProgram));
    add("Metering", shown(exif, Tag::MeteringMode));
    add(
        "Flash",
        exif.get_field(Tag::Flash, In::PRIMARY)
            .and_then(|f| f.value.get_uint(0))
            .map(fmt_flash),
    );
    add("White balance", shown(exif, Tag::WhiteBalance));
    add("Color space", shown(exif, Tag::ColorSpace));
    add(
        "Altitude",
        rational(exif, Tag::GPSAltitude).map(|v| format!("{} m", trim_num(v, 0))),
    );
    add("Software", ascii(exif, Tag::Software));
    add("Artist", ascii(exif, Tag::Artist));
    add("Copyright", ascii(exif, Tag::Copyright));
    add("Time zone", ascii(exif, Tag::OffsetTimeOriginal));
    info.rating = info.rating.or_else(|| {
        exif.get_field(Tag(exif::Context::Tiff, 0x4746), In::PRIMARY)
            .and_then(|f| f.value.get_uint(0))
            .map(|r| r.min(5) as u8)
    });
    info.caption = info
        .caption
        .take()
        .or_else(|| ascii(exif, Tag::ImageDescription).and_then(real_caption));
    fill_sequence_tags(info, exif);
}

fn fill_sequence_tags(info: &mut ImageInfo, exif: &Exif) {
    info.subsec = info.subsec.take().or_else(|| {
        ascii(exif, Tag::SubSecTimeOriginal)
            .map(|s| s.chars().take(10).collect::<String>())
            .filter(|s| s.starts_with(|c: char| c.is_ascii_digit()))
    });
    info.serial = info
        .serial
        .take()
        .or_else(|| ascii(exif, Tag::BodySerialNumber));
    info.image_number = info.image_number.or_else(|| {
        [exif::Context::Exif, exif::Context::Tiff]
            .into_iter()
            .find_map(|c| exif.get_field(Tag(c, 0x9211), In::PRIMARY))
            .and_then(|f| f.value.get_uint(0))
            .map(i64::from)
    });
    let tags = crate::makernote::burst_tags(exif);
    let b = &mut info.burst;
    b.burst_mode = b.burst_mode.or(tags.burst_mode);
    b.continuous_drive = b.continuous_drive.or(tags.continuous_drive);
    b.sequence_number = b.sequence_number.or(tags.sequence_number);
}

fn apply_xmp(
    info: &mut ImageInfo,
    path: &Path,
    sidecar: io::Result<Option<(PathBuf, XmpFields)>>,
    embedded: Option<XmpFields>,
) {
    let sidecar = sidecar.unwrap_or_else(|_| {
        info.unread = info.unread.or(Some(Unread::Sidecar));
        None
    });
    let merged = xmp::files::merge(sidecar, embedded);
    if let Some(r) = merged.rating {
        info.rating = Some(r.clamp(0, 5) as u8);
    }
    if let Some(c) = merged.caption {
        info.caption = Some(c);
    }
    if !merged.keywords.is_empty() {
        info.keywords = merged.keywords;
    }
    if let Some(d) = merged.date_created.or(merged.date_time_original) {
        info.taken_at = Some(d);
    }
    if let Some(gps) = merged.gps.and_then(|(lat, lon)| usable_gps(lat, lon)) {
        info.gps = Some(gps);
    }
    info.sidecar = merged.sidecar.map(|p| p.to_string_lossy().into_owned());
    info.writable_in_file = xmp::files::writes_into_file(path);
}

pub(crate) fn read_exif_file(path: &Path) -> io::Result<Option<Exif>> {
    let f = std::fs::File::open(path)?;
    match exif::Reader::new().read_from_container(&mut io::BufReader::new(f)) {
        Ok(exif) => Ok(Some(exif)),
        Err(exif::Error::Io(e)) if !comes_from_a_broken_file(&e) => Err(e),
        Err(_) => Ok(None),
    }
}

fn comes_from_a_broken_file(e: &io::Error) -> bool {
    matches!(
        e.kind(),
        ErrorKind::UnexpectedEof | ErrorKind::InvalidInput | ErrorKind::InvalidData
    )
}

pub(crate) fn image_dims(path: &Path, ext: &str) -> Option<(u32, u32)> {
    if is_jpeg(ext) {
        let head = jpegmeta::read_head(path).ok()?;
        let h = jpegmeta::parse_head(&head)?;
        if h.width > 0 {
            return Some(orient::oriented_dims(h.width, h.height, h.orientation));
        }
    }
    #[cfg(windows)]
    if let Ok(src) = crate::decode::wic::open_file(path) {
        return Some(src.oriented_dims());
    }
    #[cfg(target_os = "macos")]
    if let Some(dims) = crate::decode::imageio::oriented_dims(path) {
        return Some(dims);
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    if crate::decode::libheif::reads(path) {
        return crate::decode::libheif::oriented_dims(path);
    }
    let (w, h) = image::image_dimensions(path).ok()?;
    let o = if matches!(ext, "tif" | "tiff") {
        std::fs::read(path)
            .map(|b| jpegmeta::tiff_orientation(&b))
            .unwrap_or(1)
    } else {
        1
    };
    Some(orient::oriented_dims(w, h, o))
}

fn raw_info(path: &Path, info: &mut ImageInfo) -> Result<(), String> {
    let md = crate::decode::raw::metadata(path)?;
    let make = if md.canonical_make.is_empty() {
        md.make.clone()
    } else {
        md.canonical_make.clone()
    };
    let fmt = md
        .format
        .map(|f| f.name().to_string())
        .unwrap_or_else(|| ext_of(path).to_ascii_uppercase());
    info.format = if make.is_empty() || fmt == "DNG" {
        fmt
    } else {
        format!("{make} {fmt}")
    };
    let (w, h) = orient::oriented_dims(md.width, md.height, md.orientation as u16);
    if w > 0 && h > 0 {
        (info.width, info.height) = (Some(w), Some(h));
    }
    let nz = |s: &str| (!s.trim().is_empty()).then(|| s.trim().to_string());
    info.camera_make = nz(&md.make);
    info.camera_model = nz(&md.model);
    info.lens = md.lens.model.as_deref().and_then(nz);
    info.taken_at = md
        .capture_time
        .as_deref()
        .map(|t| t.chars().take(19).collect());
    info.exposure = md.exposure.exposure_time.and_then(fmt_exposure);
    info.f_number = md.exposure.f_number.and_then(|f| fmt_f_number(f as f64));
    info.iso = md.exposure.iso;
    info.focal_length = md.exposure.focal_length.and_then(|f| fmt_focal(f as f64));
    info.aperture = md.exposure.f_number.and_then(exif_number_f32);
    info.focal_mm = md.exposure.focal_length.and_then(exif_number_f32);
    info.exposure_s = md.exposure.exposure_time.and_then(exif_number);
    info.focal_35mm = md.exposure.focal_length_35mm.filter(|&v| v > 0);
    info.gps = md
        .gps
        .as_ref()
        .and_then(|g| usable_gps(g.latitude?, g.longitude?));
    if let Some(e) = md.exposure.focal_length_35mm.filter(|&v| v > 0) {
        info.extra
            .push(("35 mm equivalent".into(), format!("{e} mm")));
    }
    if let Some(b) = md.exposure.exposure_bias {
        info.extra.push((
            "Exposure bias".into(),
            format!("{} EV", trim_num(b as f64, 1)),
        ));
    }
    if md.bits_per_sample > 0 {
        info.extra
            .push(("Bit depth".into(), format!("{} bit", md.bits_per_sample)));
    }
    if let Some(c) = md.compression {
        info.extra.push(("Compression".into(), format!("{c:?}")));
    }
    if let Some(fw) = md.firmware.as_deref().and_then(nz) {
        info.extra.push(("Firmware".into(), fw));
    }
    if let Some(tiff) = crate::decode::raw::exif_tiff(path)
        && let Ok(exif) = exif::Reader::new().read_raw(tiff)
    {
        fill_from_exif(info, &exif);
    }
    Ok(())
}

fn fill_from_video(info: &mut ImageInfo, video: VideoMeta) -> Option<XmpFields> {
    for tiff in video.exif {
        if let Ok(exif) = exif::Reader::new().read_raw(tiff) {
            fill_from_exif(info, &exif);
        }
    }
    let camera = video.camera;
    (info.width, info.height) = (video.width, video.height);
    info.duration_ms = video.duration_ms;
    info.video_codec = video.codec;
    info.camera_make = info.camera_make.take().or(camera.make);
    info.camera_model = info.camera_model.take().or(camera.model);
    info.exif_lens = info.exif_lens.take().or(camera.lens);
    info.lens = info.exif_lens.clone();
    info.serial = info.serial.take().or(camera.serial);
    info.exposure_s = info
        .exposure_s
        .or_else(|| camera.exposure_s.and_then(exif_number));
    info.aperture = info
        .aperture
        .or_else(|| camera.f_number.and_then(exif_number));
    info.focal_mm = info
        .focal_mm
        .or_else(|| camera.focal_mm.and_then(exif_number));
    info.iso = info.iso.or(camera.iso);
    info.exposure = info.exposure_s.and_then(fmt_exposure);
    info.f_number = info.aperture.and_then(fmt_f_number);
    info.focal_length = info.focal_mm.and_then(fmt_focal);
    if info.focal_35mm.is_none()
        && let Some(focal) = camera.focal_35mm
    {
        info.focal_35mm = Some(focal);
        info.extra
            .push(("35 mm equivalent".into(), format!("{focal} mm")));
    }
    if info.taken_at.is_none()
        && let Some(taken) = camera.taken
    {
        info.taken_at = Some(taken.local);
        let zone = taken.zone.map(|z| ("Time zone".into(), z));
        info.extra.extend(zone);
    }
    if !info.extra.iter().any(|(label, _)| label == "Software") {
        let software = camera.software.map(|s| ("Software".into(), s));
        info.extra.extend(software);
    }
    info.gps = info
        .gps
        .or_else(|| camera.gps.and_then(|(lat, lon)| usable_gps(lat, lon)));
    video.xmp.and_then(|packet| xmp::read_fields(&packet).ok())
}

pub fn image_info(path: &str) -> Result<ImageInfo, String> {
    let p = Path::new(path);
    let meta = std::fs::metadata(p).map_err(|e| format!("{path}: {e}"))?;
    let sidecar = xmp::files::find_sidecar(p);
    let ext = ext_of(p);
    let mut info = ImageInfo {
        path: path.to_string(),
        name: p
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default(),
        size: meta.len(),
        modified_ms: modified_ms(&meta),
        sidecar_ms: sidecar
            .as_ref()
            .ok()
            .and_then(|s| Some(s.as_ref()?.modified_ms)),
        format: format_name(&ext),
        ..Default::default()
    };
    match kind_of_ext(&ext) {
        Some(FileKind::Raw) => {
            if let Err(e) = raw_info(p, &mut info) {
                info.extra.push(("Note".into(), e));
            }
        }
        Some(FileKind::Image) => {
            if let Some((w, h)) = image_dims(p, &ext) {
                (info.width, info.height) = (Some(w), Some(h));
            }
            match read_exif_file(p) {
                Ok(exif) => exif.iter().for_each(|e| fill_from_exif(&mut info, e)),
                Err(_) => info.unread = Some(Unread::File),
            }
        }
        Some(FileKind::Video) | None => {}
    }
    let embedded = match kind_of_ext(&ext) {
        Some(FileKind::Raw | FileKind::Image) => xmp::files::try_read_embedded(p),
        Some(FileKind::Video) => {
            crate::video::read(p).map(|video| fill_from_video(&mut info, video))
        }
        None => Ok(None),
    }
    .unwrap_or_else(|_| {
        info.unread = Some(Unread::File);
        None
    });
    let sidecar = sidecar.and_then(|s| s.map_or(Ok(None), xmp::files::read_fields_of));
    apply_xmp(&mut info, p, sidecar, embedded);
    Ok(info)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_values() {
        assert_eq!(fmt_exposure(1.0 / 250.0).as_deref(), Some("1/250 s"));
        assert_eq!(fmt_exposure(0.0166).as_deref(), Some("1/60 s"));
        assert_eq!(fmt_exposure(0.5).as_deref(), Some("0.5 s"));
        assert_eq!(fmt_exposure(2.0).as_deref(), Some("2 s"));
        assert_eq!(fmt_exposure(0.0), None);
        assert_eq!(fmt_f_number(2.8).as_deref(), Some("f/2.8"));
        assert_eq!(fmt_f_number(8.0).as_deref(), Some("f/8"));
        assert_eq!(fmt_f_number(1.7799999).as_deref(), Some("f/1.8"));
        assert_eq!(fmt_focal(35.0).as_deref(), Some("35 mm"));
        assert_eq!(fmt_focal(4.25).as_deref(), Some("4.2 mm"));
        assert_eq!(fmt_flash(0x10), "Off");
        assert_eq!(fmt_flash(0x18), "Did not fire (auto)");
        assert_eq!(fmt_flash(0x19), "Fired (auto)");
        assert_eq!(fmt_flash(0x09), "Fired (forced)");
        assert_eq!(fmt_flash(0x59), "Fired (auto), red-eye reduction");
        assert_eq!(fmt_flash(0x20), "No flash");
        assert_eq!(fmt_flash(0), "Did not fire");
    }

    #[test]
    fn exif_numbers_as_exiftool_reads_them() {
        assert_eq!(exif_number(1.0 / 60.0), Some(0.01666666667));
        assert_eq!(exif_number(1.0 / 250.0), Some(0.004));
        assert_eq!(exif_number(28.0 / 10.0), Some(2.8));
        assert_eq!(exif_number(0.0), None);
        assert_eq!(exif_number(f64::NAN), None);
        assert_eq!(exif_number_f32(2.8), Some(2.8));
        assert_eq!(exif_number_f32(4.25), Some(4.25));
        assert_eq!(exif_number_f32(0.0), None);
    }

    #[test]
    fn exif_dates() {
        assert_eq!(
            exif_datetime_to_iso("2023:05:01 12:34:56").as_deref(),
            Some("2023-05-01T12:34:56")
        );
        assert_eq!(
            exif_datetime_to_iso("2023:05:01 12:34:56\0").as_deref(),
            Some("2023-05-01T12:34:56")
        );
        assert_eq!(exif_datetime_to_iso("0000:00:00 00:00:00"), None);
        assert_eq!(exif_datetime_to_iso("    :  :     :  :  "), None);
        assert_eq!(exif_datetime_to_iso("garbage"), None);
    }

    #[test]
    fn keeps_only_a_real_position() {
        assert_eq!(
            usable_gps(48.85, 2.29),
            Some(Gps {
                lat: 48.85,
                lon: 2.29
            })
        );
        assert_eq!(
            usable_gps(0.0, 2.29),
            Some(Gps {
                lat: 0.0,
                lon: 2.29
            })
        );
        assert_eq!(usable_gps(0.0, 0.0), None);
        assert_eq!(usable_gps(f64::NAN, 2.29), None);
        assert_eq!(usable_gps(90.1, 2.29), None);
        assert_eq!(usable_gps(48.85, -180.1), None);
        assert!(usable_gps(-90.0, 180.0).is_some());
        assert_eq!(usable_gps(48.85, f64::INFINITY), None);
    }

    fn exif_of(fields: &[exif::Field]) -> Exif {
        let mut writer = exif::experimental::Writer::new();
        for f in fields {
            writer.push_field(f);
        }
        let mut out = std::io::Cursor::new(Vec::new());
        writer.write(&mut out, false).unwrap();
        exif::Reader::new().read_raw(out.into_inner()).unwrap()
    }

    fn ascii_field(tag: Tag, text: &str) -> exif::Field {
        exif::Field {
            tag,
            ifd_num: In::PRIMARY,
            value: exif::Value::Ascii(vec![text.as_bytes().to_vec()]),
        }
    }

    fn degrees_field(tag: Tag, degrees: u32) -> exif::Field {
        let r = |num| exif::Rational { num, denom: 1 };
        exif::Field {
            tag,
            ifd_num: In::PRIMARY,
            value: exif::Value::Rational(vec![r(degrees), r(0), r(0)]),
        }
    }

    #[test]
    fn searches_by_the_exif_lens_model_only() {
        let mut info = ImageInfo {
            lens: Some("RF24-105mm F4 L IS USM".into()),
            ..Default::default()
        };
        fill_from_exif(&mut info, &exif_of(&[ascii_field(Tag::Make, "Canon")]));
        assert_eq!(info.lens.as_deref(), Some("RF24-105mm F4 L IS USM"));
        assert_eq!(info.exif_lens, None);
        fill_from_exif(
            &mut info,
            &exif_of(&[ascii_field(Tag::LensModel, "XF23mmF1.4 R")]),
        );
        assert_eq!(info.exif_lens.as_deref(), Some("XF23mmF1.4 R"));
    }

    #[test]
    fn drops_a_null_island_exif_position() {
        let position = |lat, lon| {
            let mut info = ImageInfo::default();
            fill_from_exif(
                &mut info,
                &exif_of(&[
                    degrees_field(Tag::GPSLatitude, lat),
                    ascii_field(Tag::GPSLatitudeRef, "N"),
                    degrees_field(Tag::GPSLongitude, lon),
                    ascii_field(Tag::GPSLongitudeRef, "E"),
                ]),
            );
            info.gps
        };
        assert_eq!(position(0, 0), None);
        assert_eq!(
            position(48, 2),
            Some(Gps {
                lat: 48.0,
                lon: 2.0
            })
        );
    }

    fn boxed(kind: &[u8], body: &[u8]) -> Vec<u8> {
        let mut out = u32::try_from(body.len() + 8)
            .unwrap()
            .to_be_bytes()
            .to_vec();
        out.extend_from_slice(kind);
        out.extend_from_slice(body);
        out
    }

    #[test]
    fn a_sidecar_wins_over_the_packet_inside_a_video() {
        let packet = |rating: u8, words: &[&str]| {
            xmp::new_packet(&xmp::Edits {
                rating: Some(rating),
                caption: Some(format!("caption {rating}")),
                keywords: Some(words.iter().map(|w| w.to_string()).collect()),
                ..Default::default()
            })
            .unwrap()
        };
        let mut file = boxed(b"ftyp", b"isom\0\0\0\0");
        let inside = boxed(b"XMP_", packet(2, &["inside"]).as_bytes());
        file.extend(boxed(b"moov", &boxed(b"udta", &inside)));
        let dir = std::env::temp_dir().join(format!("lpview-info-packet-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let clip = dir.join("c.mov");
        std::fs::write(&clip, file).unwrap();
        let read = || {
            let i = image_info(clip.to_str().unwrap()).unwrap();
            assert!(i.unread.is_none() && !i.writable_in_file);
            (i.rating, i.caption.unwrap(), i.keywords)
        };
        let of = |n: u8, word: &str| (Some(n), format!("caption {n}"), vec![word.to_string()]);
        assert_eq!(read(), of(2, "inside"));
        std::fs::write(dir.join("c.xmp"), packet(5, &["short"])).unwrap();
        assert_eq!(read(), of(5, "short"));
        std::fs::write(dir.join("c.mov.xmp"), packet(4, &["beside"])).unwrap();
        assert_eq!(read(), of(4, "beside"));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_heic_whose_exif_is_at_an_absurd_offset_has_no_details() {
        let full = |kind: &[u8; 4], body: &[u8]| boxed(kind, &[&[0u8; 4], body].concat());
        let infe = boxed(b"infe", b"\x02\0\0\0\0\x01\0\0Exif\0");
        let iinf = full(b"iinf", &[&[0u8, 1], infe.as_slice()].concat());
        let dir = std::env::temp_dir().join(format!("lpview-info-heic-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        for offset in [u64::MAX, 1 << 63, (1 << 63) - 1, 1 << 40] {
            let place = [&offset.to_be_bytes()[..], &16u32.to_be_bytes()].concat();
            let head = b"\x84\0\0\x01\0\x01\0\0\0\x01";
            let iloc = full(b"iloc", &[&head[..], &place].concat());
            let mut file = boxed(b"ftyp", b"heic\0\0\0\0mif1heic");
            file.extend(full(b"meta", &[iinf.clone(), iloc].concat()));
            let photo = dir.join("a.heic");
            std::fs::write(&photo, file).unwrap();
            assert!(read_exif_file(&photo).unwrap().is_none(), "{offset}");
            let info = image_info(photo.to_str().unwrap()).unwrap();
            assert_eq!(info.unread, None, "{offset}");
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn says_what_another_program_keeps_locked() {
        use std::os::windows::fs::OpenOptionsExt;
        let dir = std::env::temp_dir().join(format!("lpview-info-locked-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let photo = dir.join("a.jpg");
        let picture = image::RgbImage::from_pixel(8, 6, image::Rgb([200, 30, 30]));
        picture.save(&photo).unwrap();
        let sidecar = dir.join("a.xmp");
        std::fs::write(&sidecar, b"<x/>").unwrap();
        let raw = dir.join("b.cr2");
        std::fs::write(&raw, b"not really raw").unwrap();
        let lock = |path: &Path| {
            std::fs::OpenOptions::new()
                .read(true)
                .share_mode(0)
                .open(path)
                .unwrap()
        };
        let read = |path: &Path| image_info(path.to_str().unwrap()).unwrap();
        assert_eq!(read(&photo).unread, None);
        assert_eq!(read(&raw).unread, None);
        for path in [&photo, &raw] {
            let held = lock(path);
            assert_eq!(read(path).unread, Some(Unread::File));
            drop(held);
        }
        let held = lock(&sidecar);
        let info = read(&photo);
        assert_eq!(info.unread, Some(Unread::Sidecar));
        assert_eq!((info.width, info.height), (Some(8), Some(6)));
        drop(held);
        assert_eq!(read(&photo).unread, None);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    fn movie_at(name: &str, iso6709: &str) -> std::path::PathBuf {
        let mut text = u16::try_from(iso6709.len()).unwrap().to_be_bytes().to_vec();
        text.extend_from_slice(&[0x15, 0xc7]);
        text.extend_from_slice(iso6709.as_bytes());
        let mut file = boxed(b"ftyp", b"qt  \0\0\0\0");
        file.extend(boxed(b"moov", &boxed(b"udta", &boxed(b"\xa9xyz", &text))));
        let dir = std::env::temp_dir().join(format!("lpview-info-video-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join(name);
        std::fs::write(&path, file).unwrap();
        path
    }

    #[test]
    fn reads_a_video_position() {
        let located = movie_at("located.mp4", "+48.8584+002.2945/");
        let island = movie_at("island.mov", "+00.0000+000.0000/");
        let info = |p: &std::path::Path| image_info(p.to_str().unwrap()).unwrap().gps;
        assert_eq!(
            info(&located),
            Some(Gps {
                lat: 48.8584,
                lon: 2.2945
            })
        );
        assert_eq!(info(&island), None);
        let _ = std::fs::remove_dir_all(located.parent().unwrap());
    }
}
