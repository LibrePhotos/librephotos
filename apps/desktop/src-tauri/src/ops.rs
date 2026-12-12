use std::io::Cursor;
use std::path::Path;

use image::ImageDecoder;

use crate::filelock;
use crate::formats::{ext_of, is_jpeg};
use crate::jpegmeta;
use crate::listing::modified_ms;
use crate::orient;
use crate::pngmeta;

pub fn trash_file(path: &str) -> Result<(), String> {
    let p = Path::new(path);
    if !p.exists() {
        return Err(format!("{path} not found"));
    }
    let _writing = filelock::lock(p);
    trash_context().delete(path).map_err(|e| e.to_string())
}

pub fn without_recycle_bin(paths: &[String]) -> Vec<String> {
    let mut volumes: std::collections::HashMap<String, bool> = std::collections::HashMap::new();
    paths
        .iter()
        .filter(|path| {
            let volume = volume_of(Path::new(path.as_str()));
            !*volumes
                .entry(volume.clone())
                .or_insert_with(|| volume_recycles(&volume))
        })
        .cloned()
        .collect()
}

#[cfg(windows)]
const DRIVE_FIXED: u32 = 3;

#[cfg(windows)]
fn volume_of(path: &Path) -> String {
    use std::os::windows::ffi::OsStrExt;
    use windows::Win32::Storage::FileSystem::GetVolumePathNameW;
    use windows::core::PCWSTR;
    let wide: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
    let mut root = [0u16; 1024];
    match unsafe { GetVolumePathNameW(PCWSTR(wide.as_ptr()), &mut root) } {
        Ok(()) => {
            let end = root.iter().position(|&c| c == 0).unwrap_or(root.len());
            String::from_utf16_lossy(&root[..end])
        }
        Err(_) => String::new(),
    }
}

#[cfg(windows)]
fn volume_recycles(volume: &str) -> bool {
    use windows::Win32::Storage::FileSystem::GetDriveTypeW;
    use windows::core::PCWSTR;
    if volume.is_empty() {
        return false;
    }
    let wide: Vec<u16> = volume.encode_utf16().chain(Some(0)).collect();
    unsafe { GetDriveTypeW(PCWSTR(wide.as_ptr())) == DRIVE_FIXED }
}

#[cfg(not(windows))]
fn volume_of(_path: &Path) -> String {
    String::new()
}

#[cfg(not(windows))]
fn volume_recycles(_volume: &str) -> bool {
    true
}

#[cfg(target_os = "macos")]
fn trash_context() -> trash::TrashContext {
    use trash::macos::{DeleteMethod, TrashContextExtMacos};
    let mut context = trash::TrashContext::new();
    context.set_delete_method(DeleteMethod::NsFileManager);
    context
}

#[cfg(not(target_os = "macos"))]
fn trash_context() -> trash::TrashContext {
    trash::TrashContext::new()
}

pub fn rotate_file(path: &str, clockwise: bool) -> Result<i64, String> {
    let p = Path::new(path);
    let _writing = filelock::lock_for_write(p)?;
    let before = filelock::stamp(p)?;
    let ext = ext_of(p);
    if is_jpeg(&ext) {
        let head = jpegmeta::read_head(p).map_err(|e| e.to_string())?;
        let o = jpegmeta::parse_head(&head)
            .ok_or("not a JPEG file")?
            .orientation;
        jpegmeta::set_file_orientation(p, orient::rotated(o, clockwise))?;
    } else if matches!(ext.as_str(), "tif" | "tiff") {
        let head = std::fs::read(p).map_err(|e| e.to_string())?;
        let o = jpegmeta::tiff_orientation(&head);
        jpegmeta::set_tiff_file_orientation(p, orient::rotated(o, clockwise))?;
    } else if matches!(ext.as_str(), "png" | "bmp") {
        rotate_reencode(p, clockwise)?;
    } else {
        return Err(format!("rotating .{ext} files on disk is not supported"));
    }
    let _ = filelock::move_mtime_past(p, before);
    let meta = std::fs::metadata(p).map_err(|e| e.to_string())?;
    Ok(modified_ms(&meta))
}

pub const ANIMATED_PNG: &str = "rotating an animated PNG on disk would drop its animation";

fn rotate_reencode(p: &Path, clockwise: bool) -> Result<(), String> {
    let read = filelock::stamp(p)?;
    let data = std::fs::read(p).map_err(|e| e.to_string())?;
    let fmt = image::ImageFormat::from_path(p).map_err(|e| e.to_string())?;
    if fmt == image::ImageFormat::Png && pngmeta::is_animated(&data) {
        return Err(ANIMATED_PNG.into());
    }
    let mut dec = image::ImageReader::with_format(Cursor::new(&data), fmt)
        .into_decoder()
        .map_err(|e| e.to_string())?;
    let o = dec
        .orientation()
        .unwrap_or(image::metadata::Orientation::NoTransforms);
    let mut img = image::DynamicImage::from_decoder(dec).map_err(|e| e.to_string())?;
    img.apply_orientation(o);
    let img = if clockwise {
        img.rotate90()
    } else {
        img.rotate270()
    };
    let mut buf = Cursor::new(Vec::new());
    img.write_to(&mut buf, fmt).map_err(|e| e.to_string())?;
    let out = if fmt == image::ImageFormat::Png {
        let axes_swapped = !orient::swaps_axes(u16::from(o.to_exif()));
        pngmeta::carry_metadata(&data, buf.get_ref(), axes_swapped)?
    } else {
        buf.into_inner()
    };
    filelock::replace_file(p, &out, Some(read))
}

pub fn reveal_in_folder(path: &str) -> Result<(), String> {
    let p = Path::new(path);
    if !p.exists() {
        return Err(format!("{path} not found"));
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        std::process::Command::new("explorer")
            .raw_arg(format!("/select,\"{path}\""))
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg("-R")
            .arg(p)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let dir = p.parent().unwrap_or(p);
        std::process::Command::new("xdg-open")
            .arg(dir)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn checked_web_url(url: &str) -> Result<&str, String> {
    let ok = url.starts_with("https://")
        && url.len() < 2048
        && !url
            .chars()
            .any(|c| c.is_whitespace() || c.is_control() || matches!(c, '"' | '\'' | '<' | '>'));
    ok.then_some(url)
        .ok_or_else(|| "only https links can be opened".to_string())
}

pub fn open_external(url: &str) -> Result<(), String> {
    launch(checked_web_url(url)?)
}

pub fn launch(url: &str) -> Result<(), String> {
    #[cfg(windows)]
    let mut cmd = {
        let mut c = std::process::Command::new("rundll32");
        c.args(["url.dll,FileProtocolHandler", url]);
        c
    };
    #[cfg(target_os = "macos")]
    let mut cmd = {
        let mut c = std::process::Command::new("open");
        c.arg(url);
        c
    };
    #[cfg(all(unix, not(target_os = "macos")))]
    let mut cmd = {
        let mut c = std::process::Command::new("xdg-open");
        c.arg(url);
        c
    };
    cmd.spawn().map(|_| ()).map_err(|e| e.to_string())
}

pub const CLIPBOARD_EDGE: u32 = 5120;

pub fn copy_image(path: &str) -> Result<(), String> {
    let px = crate::decode::pixels(Path::new(path), CLIPBOARD_EDGE)?;
    let (width, height) = (px.width as usize, px.height as usize);
    let bytes = px.into_rgba();
    let mut cb = arboard::Clipboard::new().map_err(|e| e.to_string())?;
    cb.set_image(arboard::ImageData {
        width,
        height,
        bytes: bytes.into(),
    })
    .map_err(|e| e.to_string())
}

pub const REGISTERED_APP_NAME: &str = "LibrePhotos Viewer";

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Registration {
    Package(String),
    User,
    Machine,
    None,
}

pub fn default_apps_uri(reg: &Registration) -> String {
    let encode = |s: &str| {
        percent_encoding::utf8_percent_encode(s, percent_encoding::NON_ALPHANUMERIC).to_string()
    };
    let name = encode(REGISTERED_APP_NAME);
    match reg {
        Registration::Package(aumid) => {
            format!("ms-settings:defaultapps?registeredAUMID={}", encode(aumid))
        }
        Registration::User => format!("ms-settings:defaultapps?registeredAppUser={name}"),
        Registration::Machine => format!("ms-settings:defaultapps?registeredAppMachine={name}"),
        Registration::None => "ms-settings:defaultapps".into(),
    }
}

#[cfg(windows)]
fn registration() -> Registration {
    use windows::Win32::System::Registry::{
        HKEY, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, RRF_RT_REG_SZ, RegGetValueW,
    };
    use windows::core::{HSTRING, w};
    if let Some(identity) = crate::packaged::identity() {
        return Registration::Package(identity.app_user_model_id.clone());
    }
    let name = HSTRING::from(REGISTERED_APP_NAME);
    let has = |root: HKEY| unsafe {
        RegGetValueW(
            root,
            w!(r"Software\RegisteredApplications"),
            &name,
            RRF_RT_REG_SZ,
            None,
            None,
            None,
        )
        .is_ok()
    };
    if has(HKEY_CURRENT_USER) {
        Registration::User
    } else if has(HKEY_LOCAL_MACHINE) {
        Registration::Machine
    } else {
        Registration::None
    }
}

#[cfg(windows)]
pub fn open_default_apps_settings() -> Result<(), String> {
    use windows::Win32::UI::Shell::ShellExecuteW;
    use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
    use windows::core::{HSTRING, w};
    let open = |uri: &str| {
        let r = unsafe {
            ShellExecuteW(
                None,
                w!("open"),
                &HSTRING::from(uri),
                None,
                None,
                SW_SHOWNORMAL,
            )
        };
        r.0 as usize > 32
    };
    let reg = registration();
    if open(&default_apps_uri(&reg))
        || (reg != Registration::None && open(&default_apps_uri(&Registration::None)))
    {
        Ok(())
    } else {
        Err(crate::texts::tr(
            "couldn't open Settings",
            "die Einstellungen konnten nicht geöffnet werden",
        )
        .into())
    }
}

#[cfg(not(windows))]
pub fn open_default_apps_settings() -> Result<(), String> {
    Err(crate::texts::tr(
        "Setting the default photo viewer from the app isn't supported on this system yet",
        "Die Standard-Fotoanzeige lässt sich auf diesem System noch nicht aus der App festlegen",
    )
    .into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(windows)]
    #[test]
    fn a_fixed_drive_has_a_recycle_bin_and_a_network_share_has_none() {
        let here = std::env::current_dir()
            .unwrap()
            .to_string_lossy()
            .to_string();
        assert!(without_recycle_bin(&[here]).is_empty());
        let share = r"\\nowhere.invalid\share\a.jpg".to_string();
        assert_eq!(
            without_recycle_bin(std::slice::from_ref(&share)),
            vec![share]
        );
    }

    #[test]
    fn opens_only_plain_https_links() {
        assert!(checked_web_url("https://www.openstreetmap.org/?mlat=1&mlon=2#map=15/1/2").is_ok());
        assert!(checked_web_url("http://example.com").is_err());
        assert!(checked_web_url("https://a b").is_err());
        assert!(checked_web_url("https://x\"&calc").is_err());
        assert!(checked_web_url("file:///C:/x").is_err());
    }

    #[test]
    fn default_apps_uris() {
        assert_eq!(
            default_apps_uri(&Registration::Package(
                "LibrePhotos.Viewer_8wekyb3d8bbwe!App".into()
            )),
            "ms-settings:defaultapps?registeredAUMID=LibrePhotos%2EViewer%5F8wekyb3d8bbwe%21App"
        );
        assert_eq!(
            default_apps_uri(&Registration::User),
            "ms-settings:defaultapps?registeredAppUser=LibrePhotos%20Viewer"
        );
        assert_eq!(
            default_apps_uri(&Registration::Machine),
            "ms-settings:defaultapps?registeredAppMachine=LibrePhotos%20Viewer"
        );
        assert_eq!(
            default_apps_uri(&Registration::None),
            "ms-settings:defaultapps"
        );
    }

    #[test]
    fn rotates_png_losslessly_and_refuses_others() {
        let dir = std::env::temp_dir().join(format!("lpview-ops-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let p = dir.join("r.png");
        let mut img = image::RgbImage::new(4, 2);
        img.put_pixel(0, 0, image::Rgb([255, 0, 0]));
        img.save(&p).unwrap();
        rotate_file(p.to_str().unwrap(), true).unwrap();
        let r = image::open(&p).unwrap().into_rgb8();
        assert_eq!(r.dimensions(), (2, 4));
        assert_eq!(
            r.get_pixel(1, 0),
            &image::Rgb([255, 0, 0]),
            "top-left moved to top-right"
        );
        let w = dir.join("x.webp");
        std::fs::write(&w, b"RIFF").unwrap();
        assert!(rotate_file(w.to_str().unwrap(), true).is_err());
    }

    fn scratch(tag: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("lpview-ops-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn exif_with_orientation(o: u16) -> Vec<u8> {
        let mut d = vec![b'I', b'I', 42, 0, 8, 0, 0, 0, 1, 0];
        d.extend_from_slice(&0x0112u16.to_le_bytes());
        d.extend_from_slice(&3u16.to_le_bytes());
        d.extend_from_slice(&1u32.to_le_bytes());
        d.extend_from_slice(&o.to_le_bytes());
        d.extend_from_slice(&[0, 0, 0, 0, 0, 0]);
        d
    }

    fn png_with(img: image::RgbImage, extra: &[(&[u8; 4], Vec<u8>)]) -> Vec<u8> {
        let mut plain = Cursor::new(Vec::new());
        img.write_to(&mut plain, image::ImageFormat::Png).unwrap();
        let plain = plain.into_inner();
        let ihdr_end = 8 + 25;
        let mut out = plain[..ihdr_end].to_vec();
        for (kind, data) in extra {
            out.extend(pngmeta::chunk(kind, data));
        }
        out.extend_from_slice(&plain[ihdr_end..]);
        out
    }

    fn kinds(png: &[u8]) -> Vec<String> {
        pngmeta::chunks(png)
            .unwrap()
            .iter()
            .map(|c| String::from_utf8_lossy(&c.kind).into_owned())
            .collect()
    }

    #[test]
    fn rotating_a_png_keeps_its_colour_profile_and_metadata() {
        let dir = scratch("png-meta");
        let p = dir.join("m.png");
        let icc = b"profile\0\0x\x9c\x03\0\0\0\0\x01".to_vec();
        let xmp = b"XML:com.adobe.xmp\0\0\0\0\0<x:xmpmeta/>".to_vec();
        let phys = [&2835u32.to_be_bytes()[..], &3780u32.to_be_bytes()[..], &[1]].concat();
        let png = png_with(
            image::RgbImage::new(4, 2),
            &[
                (b"iCCP", icc.clone()),
                (b"pHYs", phys),
                (b"eXIf", exif_with_orientation(1)),
                (b"iTXt", xmp.clone()),
            ],
        );
        std::fs::write(&p, &png).unwrap();
        rotate_file(p.to_str().unwrap(), true).unwrap();
        let after = std::fs::read(&p).unwrap();
        let k = kinds(&after);
        for kind in ["iCCP", "pHYs", "eXIf", "iTXt"] {
            assert!(k.contains(&kind.to_string()), "{kind} kept: {k:?}");
        }
        let chunks = pngmeta::chunks(&after).unwrap();
        let data = |kind: &[u8; 4]| {
            chunks
                .iter()
                .find(|c| &c.kind == kind)
                .unwrap()
                .data
                .to_vec()
        };
        assert_eq!(data(b"iCCP"), icc);
        assert_eq!(data(b"iTXt"), xmp);
        assert_eq!(
            data(b"pHYs"),
            [&3780u32.to_be_bytes()[..], &2835u32.to_be_bytes()[..], &[1]].concat()
        );
        assert_eq!(image::open(&p).unwrap().into_rgb8().dimensions(), (2, 4));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn rotating_a_png_with_an_exif_orientation_turns_what_is_shown() {
        let dir = scratch("png-orient");
        let p = dir.join("o.png");
        let mut img = image::RgbImage::new(4, 2);
        img.put_pixel(0, 0, image::Rgb([255, 0, 0]));
        std::fs::write(&p, png_with(img, &[(b"eXIf", exif_with_orientation(6))])).unwrap();
        rotate_file(p.to_str().unwrap(), true).unwrap();
        let mut dec = image::ImageReader::open(&p)
            .unwrap()
            .with_guessed_format()
            .unwrap()
            .into_decoder()
            .unwrap();
        assert_eq!(dec.orientation().unwrap().to_exif(), 1);
        let shown = image::DynamicImage::from_decoder(dec).unwrap().into_rgb8();
        assert_eq!(shown.dimensions(), (4, 2));
        assert_eq!(shown.get_pixel(3, 1), &image::Rgb([255, 0, 0]));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    fn chunk_data(png: &[u8], kind: &[u8; 4]) -> Vec<u8> {
        pngmeta::chunks(png)
            .unwrap()
            .iter()
            .find(|c| &c.kind == kind)
            .unwrap()
            .data
            .to_vec()
    }

    fn xmp_itxt(compressed: bool, packet: &[u8]) -> Vec<u8> {
        let mut d = b"XML:com.adobe.xmp\0".to_vec();
        d.extend_from_slice(&[u8::from(compressed), 0, 0, 0]);
        if compressed {
            use std::io::Write;
            let mut z = flate2::write::ZlibEncoder::new(Vec::new(), flate2::Compression::default());
            z.write_all(packet).unwrap();
            d.extend(z.finish().unwrap());
        } else {
            d.extend_from_slice(packet);
        }
        d
    }

    #[test]
    fn rotating_a_png_resets_the_xmp_orientation_it_applied() {
        let dir = scratch("png-xmp-orient");
        let packet = b"<x:xmpmeta><rdf:Description tiff:Orientation=\"6\" xmp:Rating=\"6\"/><tiff:Orientation>6</tiff:Orientation></x:xmpmeta>";
        for compressed in [false, true] {
            let p = dir.join(format!("x{compressed}.png"));
            std::fs::write(
                &p,
                png_with(
                    image::RgbImage::new(4, 2),
                    &[
                        (b"eXIf", exif_with_orientation(6)),
                        (b"iTXt", xmp_itxt(compressed, packet)),
                    ],
                ),
            )
            .unwrap();
            rotate_file(p.to_str().unwrap(), true).unwrap();
            let itxt = chunk_data(&std::fs::read(&p).unwrap(), b"iTXt");
            let text = String::from_utf8_lossy(&itxt);
            assert!(text.contains("tiff:Orientation=\"1\""), "{text}");
            assert!(text.contains("<tiff:Orientation>1<"), "{text}");
            assert!(text.contains("xmp:Rating=\"6\""), "{text}");
            assert_eq!(itxt[18], 0, "stored uncompressed");
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn rotating_a_png_swaps_phys_only_when_the_axes_swap() {
        let dir = scratch("png-phys");
        let phys = [&2835u32.to_be_bytes()[..], &3780u32.to_be_bytes()[..], &[1]].concat();
        let turned = [&3780u32.to_be_bytes()[..], &2835u32.to_be_bytes()[..], &[1]].concat();
        for o in 1..=8u16 {
            let p = dir.join(format!("o{o}.png"));
            std::fs::write(
                &p,
                png_with(
                    image::RgbImage::new(4, 2),
                    &[(b"pHYs", phys.clone()), (b"eXIf", exif_with_orientation(o))],
                ),
            )
            .unwrap();
            rotate_file(p.to_str().unwrap(), true).unwrap();
            let after = std::fs::read(&p).unwrap();
            let dims = image::load_from_memory(&after)
                .unwrap()
                .into_rgb8()
                .dimensions();
            let swapped = !orient::swaps_axes(o);
            assert_eq!(
                dims,
                if swapped { (2, 4) } else { (4, 2) },
                "orientation {o}"
            );
            assert_eq!(
                chunk_data(&after, b"pHYs"),
                if swapped {
                    turned.clone()
                } else {
                    phys.clone()
                },
                "orientation {o}"
            );
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_png_whose_xmp_is_too_large_to_update_is_not_rotated_on_disk() {
        let dir = scratch("png-xmp-bomb");
        let p = dir.join("b.png");
        let packet = vec![b' '; 64 << 20];
        let png = png_with(
            image::RgbImage::new(4, 2),
            &[
                (b"eXIf", exif_with_orientation(6)),
                (b"iTXt", xmp_itxt(true, &packet)),
            ],
        );
        assert!(png.len() < 100_000);
        std::fs::write(&p, &png).unwrap();
        assert_eq!(
            rotate_file(p.to_str().unwrap(), true),
            Err(pngmeta::XMP_TOO_LARGE.to_string())
        );
        assert_eq!(std::fs::read(&p).unwrap(), png);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn an_animated_png_is_not_rotated_on_disk() {
        let dir = scratch("apng");
        let p = dir.join("a.png");
        let actl = [&1u32.to_be_bytes()[..], &0u32.to_be_bytes()[..]].concat();
        let png = png_with(image::RgbImage::new(4, 2), &[(b"acTL", actl)]);
        std::fs::write(&p, &png).unwrap();
        assert_eq!(
            rotate_file(p.to_str().unwrap(), true),
            Err(ANIMATED_PNG.to_string())
        );
        assert_eq!(std::fs::read(&p).unwrap(), png);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_rotation_always_moves_the_mtime_forward() {
        let dir = scratch("rotate-mtime");
        let p = dir.join("r.png");
        image::RgbImage::new(4, 2).save(&p).unwrap();
        let ahead = std::time::SystemTime::now() + std::time::Duration::from_secs(3600);
        std::fs::OpenOptions::new()
            .write(true)
            .open(&p)
            .unwrap()
            .set_modified(ahead)
            .unwrap();
        let before = modified_ms(&std::fs::metadata(&p).unwrap());
        let after = rotate_file(p.to_str().unwrap(), true).unwrap();
        assert!(after > before, "{after} > {before}");
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
