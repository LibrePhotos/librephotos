use std::ffi::{CStr, CString, c_char, c_int, c_void};
use std::io::Read;
use std::os::unix::ffi::OsStrExt;
use std::path::{Path, PathBuf};
use std::ptr;
use std::sync::OnceLock;

use libloading::Library;
use moxcms::Layout;

use crate::pixels::{PixFmt, Pixels, full_box};
use crate::request::Kind;
use crate::texts::tr;

const LIBRARY: &str = "libheif.so.1";
const MAX_PIXELS: u64 = 1 << 28;
const MAX_EDGE: u32 = 65_000;
const MAX_PROFILE: usize = 8 << 20;
const MIN_EMBEDDED_THUMB: u32 = 160;

const COMPRESSION_HEVC: c_int = 1;
const COMPRESSION_AV1: c_int = 4;
const COLORSPACE_RGB: c_int = 1;
const CHROMA_RGB: c_int = 10;
const CHROMA_RGBA: c_int = 11;
const CHANNEL_INTERLEAVED: c_int = 10;
const OPTIONS_WITH_8_BIT: u8 = 2;

#[repr(C)]
#[derive(Clone, Copy)]
struct HeifError {
    code: c_int,
    subcode: c_int,
    message: *const c_char,
}

#[repr(C)]
struct DecodingOptions {
    version: u8,
    ignore_transformations: u8,
    start_progress: *const c_void,
    on_progress: *const c_void,
    end_progress: *const c_void,
    progress_user_data: *mut c_void,
    convert_hdr_to_8bit: u8,
}

type Raw = *mut c_void;

struct Api {
    context_alloc: unsafe extern "C" fn() -> Raw,
    context_free: unsafe extern "C" fn(Raw),
    read_from_file: unsafe extern "C" fn(Raw, *const c_char, *const c_void) -> HeifError,
    primary_handle: unsafe extern "C" fn(Raw, *mut Raw) -> HeifError,
    handle_release: unsafe extern "C" fn(Raw),
    handle_width: unsafe extern "C" fn(Raw) -> c_int,
    handle_height: unsafe extern "C" fn(Raw) -> c_int,
    has_alpha: unsafe extern "C" fn(Raw) -> c_int,
    thumbnail_ids: unsafe extern "C" fn(Raw, *mut u32, c_int) -> c_int,
    thumbnail: unsafe extern "C" fn(Raw, u32, *mut Raw) -> HeifError,
    profile_size: unsafe extern "C" fn(Raw) -> usize,
    profile: unsafe extern "C" fn(Raw, *mut c_void) -> HeifError,
    options_alloc: unsafe extern "C" fn() -> *mut DecodingOptions,
    options_free: unsafe extern "C" fn(*mut DecodingOptions),
    decode: unsafe extern "C" fn(Raw, *mut Raw, c_int, c_int, *const DecodingOptions) -> HeifError,
    image_release: unsafe extern "C" fn(Raw),
    image_width: unsafe extern "C" fn(Raw, c_int) -> c_int,
    image_height: unsafe extern "C" fn(Raw, c_int) -> c_int,
    plane: unsafe extern "C" fn(Raw, c_int, *mut c_int) -> *const u8,
    have_decoder: unsafe extern "C" fn(c_int) -> c_int,
}

fn bundled() -> Option<PathBuf> {
    let root = std::env::var_os("APPDIR").filter(|d| !d.is_empty())?;
    let file = Path::new(&root).join("usr/lib").join(LIBRARY);
    file.is_file().then_some(file)
}

fn load() -> Result<Api, libloading::Error> {
    unsafe {
        let library = match bundled() {
            Some(file) => Library::new(file)?,
            None => Library::new(LIBRARY)?,
        };
        macro_rules! symbol {
            ($name:literal) => {
                *library.get($name)?
            };
        }
        let api = Api {
            context_alloc: symbol!(c"heif_context_alloc"),
            context_free: symbol!(c"heif_context_free"),
            read_from_file: symbol!(c"heif_context_read_from_file"),
            primary_handle: symbol!(c"heif_context_get_primary_image_handle"),
            handle_release: symbol!(c"heif_image_handle_release"),
            handle_width: symbol!(c"heif_image_handle_get_width"),
            handle_height: symbol!(c"heif_image_handle_get_height"),
            has_alpha: symbol!(c"heif_image_handle_has_alpha_channel"),
            thumbnail_ids: symbol!(c"heif_image_handle_get_list_of_thumbnail_IDs"),
            thumbnail: symbol!(c"heif_image_handle_get_thumbnail"),
            profile_size: symbol!(c"heif_image_handle_get_raw_color_profile_size"),
            profile: symbol!(c"heif_image_handle_get_raw_color_profile"),
            options_alloc: symbol!(c"heif_decoding_options_alloc"),
            options_free: symbol!(c"heif_decoding_options_free"),
            decode: symbol!(c"heif_decode_image"),
            image_release: symbol!(c"heif_image_release"),
            image_width: symbol!(c"heif_image_get_width"),
            image_height: symbol!(c"heif_image_get_height"),
            plane: symbol!(c"heif_image_get_plane_readonly"),
            have_decoder: symbol!(c"heif_have_decoder_for_format"),
        };
        if let Ok(init) =
            library.get::<unsafe extern "C" fn(*const c_void) -> HeifError>(c"heif_init")
        {
            init(ptr::null());
        }
        std::mem::forget(library);
        Ok(api)
    }
}

fn api() -> Option<&'static Api> {
    static API: OnceLock<Option<Api>> = OnceLock::new();
    API.get_or_init(|| load().map_err(|e| eprintln!("libheif: {e}")).ok())
        .as_ref()
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Codec {
    Hevc,
    Av1,
}

fn codec_of(head: &[u8]) -> Option<Codec> {
    if head.get(4..8)? != b"ftyp" {
        return None;
    }
    let size = u32::from_be_bytes(head[..4].try_into().ok()?) as usize;
    let brands = head.get(8..size.clamp(12, head.len()))?;
    let (major, rest) = brands.split_at_checked(4)?;
    let compatible = rest.get(4..).unwrap_or_default().as_chunks::<4>().0;
    std::iter::once(major)
        .chain(compatible.iter().map(<[u8; 4]>::as_slice))
        .find_map(|brand| match brand {
            b"avif" | b"avis" => Some(Codec::Av1),
            b"heic" | b"heix" | b"heim" | b"heis" | b"hevc" | b"hevx" => Some(Codec::Hevc),
            _ => None,
        })
        .or_else(|| (major == b"mif1" || major == b"msf1").then_some(Codec::Hevc))
}

fn codec(path: &Path) -> Option<Codec> {
    let mut head = Vec::with_capacity(256);
    std::fs::File::open(path)
        .ok()?
        .take(256)
        .read_to_end(&mut head)
        .ok()?;
    codec_of(&head)
}

pub fn reads(path: &Path) -> bool {
    codec(path).is_some()
}

fn decodes(api: &Api, codec: Codec) -> bool {
    let format = match codec {
        Codec::Hevc => COMPRESSION_HEVC,
        Codec::Av1 => COMPRESSION_AV1,
    };
    unsafe { (api.have_decoder)(format) != 0 }
}

pub fn missing(path: &Path) -> Option<&'static str> {
    let codec = codec(path)?;
    match (api(), codec) {
        (None, _) => Some(tr(
            "HEIC and AVIF pictures need libheif. Install it and start the app again.",
            "HEIC- und AVIF-Bilder brauchen libheif. Installiere es und starte die App neu.",
            "Les images HEIC et AVIF nécessitent libheif. Installez-le et redémarrez l’application.",
        )),
        (Some(api), codec) if decodes(api, codec) => None,
        (Some(_), Codec::Hevc) => Some(tr(
            "The installed libheif has no HEIC decoder. Add it and start the app again.",
            "Dem installierten libheif fehlt der HEIC-Decoder. Installiere ihn und starte die App neu.",
            "Le libheif installé n’a pas de décodeur HEIC. Ajoutez-le et redémarrez l’application.",
        )),
        (Some(_), Codec::Av1) => Some(tr(
            "The installed libheif has no AVIF decoder. Add it and start the app again.",
            "Dem installierten libheif fehlt der AVIF-Decoder. Installiere ihn und starte die App neu.",
            "Le libheif installé n’a pas de décodeur AVIF. Ajoutez-le et redémarrez l’application.",
        )),
    }
}

fn check(e: HeifError) -> Result<(), String> {
    if e.code == 0 {
        return Ok(());
    }
    let message = if e.message.is_null() {
        String::new()
    } else {
        unsafe { CStr::from_ptr(e.message) }
            .to_string_lossy()
            .into_owned()
    };
    Err(format!("libheif: {message} ({}.{})", e.code, e.subcode))
}

struct Owned {
    raw: Raw,
    release: unsafe extern "C" fn(Raw),
}

impl Drop for Owned {
    fn drop(&mut self) {
        unsafe { (self.release)(self.raw) }
    }
}

fn owned(raw: Raw, release: unsafe extern "C" fn(Raw)) -> Result<Owned, String> {
    if raw.is_null() {
        Err("libheif answered nothing".into())
    } else {
        Ok(Owned { raw, release })
    }
}

struct Picture {
    api: &'static Api,
    handle: Owned,
    _context: Owned,
}

fn open(path: &Path) -> Result<Picture, String> {
    if let Some(text) = missing(path) {
        return Err(text.into());
    }
    let api = api().ok_or("libheif is not installed")?;
    let file = CString::new(path.as_os_str().as_bytes()).map_err(|e| e.to_string())?;
    unsafe {
        let context = owned((api.context_alloc)(), api.context_free)?;
        check((api.read_from_file)(
            context.raw,
            file.as_ptr(),
            ptr::null(),
        ))?;
        let mut raw = ptr::null_mut();
        check((api.primary_handle)(context.raw, &raw mut raw))?;
        Ok(Picture {
            api,
            handle: owned(raw, api.handle_release)?,
            _context: context,
        })
    }
}

fn checked_dims(width: c_int, height: c_int) -> Result<(u32, u32), String> {
    let dims = u32::try_from(width).ok().zip(u32::try_from(height).ok());
    match dims {
        Some((w, h))
            if (1..=MAX_EDGE).contains(&w)
                && (1..=MAX_EDGE).contains(&h)
                && u64::from(w) * u64::from(h) <= MAX_PIXELS =>
        {
            Ok((w, h))
        }
        _ => Err(format!("libheif: {width}x{height} is not a usable size")),
    }
}

impl Picture {
    fn dims(&self, handle: &Owned) -> Result<(u32, u32), String> {
        unsafe {
            checked_dims(
                (self.api.handle_width)(handle.raw),
                (self.api.handle_height)(handle.raw),
            )
        }
    }

    fn embedded_thumbnail(&self) -> Option<Owned> {
        let (w, h) = self.dims(&self.handle).ok()?;
        let mut ids = [0u32; 8];
        let count = unsafe {
            (self.api.thumbnail_ids)(self.handle.raw, ids.as_mut_ptr(), ids.len() as c_int)
        };
        let count = usize::try_from(count).ok()?.min(ids.len());
        ids[..count]
            .iter()
            .filter_map(|id| {
                let mut raw = ptr::null_mut();
                check(unsafe { (self.api.thumbnail)(self.handle.raw, *id, &raw mut raw) }).ok()?;
                let thumb = owned(raw, self.api.handle_release).ok()?;
                let (tw, th) = self.dims(&thumb).ok()?;
                let drift = (f64::from(w) / f64::from(h)) / (f64::from(tw) / f64::from(th));
                let usable = tw.max(th) >= MIN_EMBEDDED_THUMB && (0.97..1.03).contains(&drift);
                usable.then_some((tw.max(th), thumb))
            })
            .min_by_key(|(edge, _)| *edge)
            .map(|(_, thumb)| thumb)
    }

    fn profile(&self) -> Option<Vec<u8>> {
        let size = unsafe { (self.api.profile_size)(self.handle.raw) };
        if size == 0 || size > MAX_PROFILE {
            return None;
        }
        let mut data = vec![0u8; size];
        let read =
            unsafe { (self.api.profile)(self.handle.raw, data.as_mut_ptr().cast::<c_void>()) };
        check(read).ok().map(|()| data)
    }

    fn decode(&self, handle: &Owned) -> Result<Pixels, String> {
        self.dims(handle)?;
        let alpha = unsafe { (self.api.has_alpha)(handle.raw) } != 0;
        let (chroma, format) = if alpha {
            (CHROMA_RGBA, PixFmt::Rgba8)
        } else {
            (CHROMA_RGB, PixFmt::Rgb8)
        };
        let mut raw = ptr::null_mut();
        let decoded = unsafe {
            let options = (self.api.options_alloc)();
            if !options.is_null() && (*options).version >= OPTIONS_WITH_8_BIT {
                (*options).convert_hdr_to_8bit = 1;
            }
            let decoded =
                (self.api.decode)(handle.raw, &raw mut raw, COLORSPACE_RGB, chroma, options);
            if !options.is_null() {
                (self.api.options_free)(options);
            }
            decoded
        };
        check(decoded)?;
        let image = owned(raw, self.api.image_release)?;
        let (width, height) = unsafe {
            checked_dims(
                (self.api.image_width)(image.raw, CHANNEL_INTERLEAVED),
                (self.api.image_height)(image.raw, CHANNEL_INTERLEAVED),
            )?
        };
        let mut stride = 0;
        let plane = unsafe { (self.api.plane)(image.raw, CHANNEL_INTERLEAVED, &raw mut stride) };
        let row = width as usize * format.bytes_per_pixel();
        let stride = usize::try_from(stride).unwrap_or(0);
        if plane.is_null() || stride < row {
            return Err("libheif answered no pixels".into());
        }
        let mut data = Vec::with_capacity(row * height as usize);
        for y in 0..height as usize {
            let line = unsafe { std::slice::from_raw_parts(plane.add(y * stride), row) };
            data.extend_from_slice(line);
        }
        Ok(Pixels {
            width,
            height,
            format,
            data,
        })
    }
}

pub fn oriented_dims(path: &Path) -> Option<(u32, u32)> {
    let picture = open(path).ok()?;
    picture.dims(&picture.handle).ok()
}

pub fn render(path: &Path, kind: Kind, bw: u32, bh: u32) -> Result<Pixels, String> {
    let picture = open(path)?;
    let (bw, bh) = if kind == Kind::Full {
        let (w, h) = picture.dims(&picture.handle)?;
        full_box(w, h)
    } else {
        (bw, bh)
    };
    let embedded = (kind == Kind::Thumb)
        .then(|| picture.embedded_thumbnail())
        .flatten()
        .and_then(|thumb| picture.decode(&thumb).ok());
    let pixels = match embedded {
        Some(pixels) => pixels,
        None => picture.decode(&picture.handle)?,
    };
    let mut pixels = pixels.fit_into(bw, bh)?;
    if let Some(profile) = picture.profile() {
        let layout = if pixels.has_alpha() {
            Layout::Rgba
        } else {
            Layout::Rgb
        };
        crate::colour::to_srgb(&mut pixels.data, pixels.width as usize, layout, &profile);
    }
    Ok(pixels)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture(name: &str) -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tests/heif")
            .join(name)
    }

    fn at(pixels: &Pixels, x: f64, y: f64) -> [u8; 3] {
        let x = (f64::from(pixels.width) * x) as usize;
        let y = (f64::from(pixels.height) * y) as usize;
        let i = (y * pixels.width as usize + x) * pixels.format.bytes_per_pixel();
        [pixels.data[i], pixels.data[i + 1], pixels.data[i + 2]]
    }

    fn is_red(c: [u8; 3]) -> bool {
        c[0] > 180 && c[1] < 80 && c[2] < 80
    }

    fn is_blue(c: [u8; 3]) -> bool {
        c[0] < 80 && c[1] < 100 && c[2] > 180
    }

    #[test]
    fn heic_avif_and_ten_bit_pictures_open() {
        for name in ["plain.heic", "plain.avif"] {
            let path = fixture(name);
            assert_eq!(missing(&path), None, "{name}");
            assert_eq!(oriented_dims(&path), Some((400, 200)), "{name}");
            let full = render(&path, Kind::Full, 0, 0).unwrap();
            assert_eq!((full.width, full.height), (400, 200), "{name}");
            assert!(is_red(at(&full, 0.2, 0.5)), "{name}");
            assert!(is_blue(at(&full, 0.8, 0.5)), "{name}");
        }
        let ten = render(&fixture("ten.heic"), Kind::Screen, 100, 100).unwrap();
        assert_eq!((ten.width, ten.height), (100, 50));
        assert!(is_red(at(&ten, 0.5, 0.0)) && is_blue(at(&ten, 0.5, 0.98)));
    }

    #[test]
    fn a_turned_picture_is_upright_in_every_size() {
        let path = fixture("turned.heic");
        assert_eq!(oriented_dims(&path), Some((200, 400)));
        for (kind, side) in [(Kind::Thumb, 120), (Kind::Screen, 300), (Kind::Full, 0)] {
            let shown = render(&path, kind, side, side).unwrap();
            assert_eq!(shown.height, shown.width * 2, "{kind:?}");
            assert!(is_red(at(&shown, 0.5, 0.2)), "{kind:?}");
            assert!(is_blue(at(&shown, 0.5, 0.8)), "{kind:?}");
        }
    }

    #[test]
    fn the_small_picture_inside_the_file_serves_thumbnails() {
        let inside = |name: &str| {
            let picture = open(&fixture(name)).unwrap();
            let thumb = picture.embedded_thumbnail()?;
            picture.dims(&thumb).ok()
        };
        assert_eq!(inside("turned.heic"), Some((160, 320)));
        assert_eq!(inside("plain.heic"), None);
    }

    #[test]
    fn the_colour_profile_is_applied() {
        let shown = render(&fixture("profile.heic"), Kind::Full, 0, 0).unwrap();
        let [r, g, b] = at(&shown, 0.2, 0.5);
        assert!(g > 180 && r < 100 && b < 100, "{:?}", [r, g, b]);
        assert!(is_blue(at(&shown, 0.8, 0.5)));
    }

    #[test]
    fn a_cut_off_file_is_an_error() {
        let bytes = std::fs::read(fixture("plain.heic")).unwrap();
        let path = std::env::temp_dir().join(format!("lpview-cut-{}.heic", std::process::id()));
        for keep in [40, bytes.len() / 2, bytes.len() - 20] {
            std::fs::write(&path, &bytes[..keep]).unwrap();
            assert!(reads(&path));
            let _ = render(&path, Kind::Full, 0, 0);
            let _ = oriented_dims(&path);
        }
        std::fs::write(&path, &bytes[..40]).unwrap();
        assert!(render(&path, Kind::Full, 0, 0).is_err());
        std::fs::remove_file(&path).unwrap();
    }

    #[test]
    fn sizes_beyond_the_limits_are_refused() {
        assert_eq!(checked_dims(4032, 3024), Ok((4032, 3024)));
        for (w, h) in [(0, 10), (-1, 10), (70_000, 1), (40_000, 40_000)] {
            assert!(checked_dims(w, h).is_err(), "{w}x{h}");
        }
    }

    #[test]
    fn only_heif_files_are_taken() {
        let head = |brands: &[&[u8; 4]]| {
            let mut head = (8 + 4 * (brands.len() as u32 + 1)).to_be_bytes().to_vec();
            head.extend_from_slice(b"ftyp");
            head.extend_from_slice(brands[0]);
            head.extend_from_slice(&[0; 4]);
            brands[1..].iter().for_each(|b| head.extend_from_slice(*b));
            head
        };
        assert_eq!(codec_of(&head(&[b"heic", b"mif1"])), Some(Codec::Hevc));
        assert_eq!(codec_of(&head(&[b"mif1", b"avif"])), Some(Codec::Av1));
        assert_eq!(codec_of(&head(&[b"mif1", b"miaf"])), Some(Codec::Hevc));
        assert_eq!(codec_of(&head(&[b"crx ", b"isom"])), None);
        assert_eq!(codec_of(&head(&[b"isom", b"mp42"])), None);
        assert_eq!(codec_of(b"\xff\xd8\xff\xe0 JPEG data"), None);
        assert_eq!(codec_of(b"ftyp"), None);
    }
}
