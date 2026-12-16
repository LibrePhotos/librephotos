use std::io::{Cursor, ErrorKind, SeekFrom};

use super::iso::parse_iso6709;
use super::*;

const XYZ: [u8; 4] = *b"\xa9xyz";
const APPLE: &str = "com.apple.quicktime.";

fn tz() -> TimeZone {
    TimeZone::fixed(jiff::tz::offset(2))
}

fn read_as(ext: &str, file: &[u8]) -> VideoMeta {
    read_from(ext, Cursor::new(file), &tz()).unwrap()
}

fn mp4(file: &[u8]) -> VideoMeta {
    read_as("mp4", file)
}

fn boxed(kind: &[u8; 4], body: &[u8]) -> Vec<u8> {
    let mut out = u32::try_from(body.len() + 8)
        .unwrap()
        .to_be_bytes()
        .to_vec();
    out.extend_from_slice(kind);
    out.extend_from_slice(body);
    out
}

fn mvhd_at(created: u32, timescale: u32, duration: u32) -> Vec<u8> {
    let mut body = vec![0u8; 4];
    body.extend(created.to_be_bytes());
    body.extend([0u8; 4]);
    body.extend(timescale.to_be_bytes());
    body.extend(duration.to_be_bytes());
    body.extend([0u8; 80]);
    boxed(b"mvhd", &body)
}

fn mvhd_v0(timescale: u32, duration: u32) -> Vec<u8> {
    mvhd_at(0, timescale, duration)
}

fn mvhd_v1(timescale: u32, duration: u64) -> Vec<u8> {
    let mut body = vec![1u8, 0, 0, 0];
    body.extend([0u8; 16]);
    body.extend(timescale.to_be_bytes());
    body.extend(duration.to_be_bytes());
    body.extend([0u8; 80]);
    boxed(b"mvhd", &body)
}

fn data(text: &str) -> Vec<u8> {
    typed_data(1, text.as_bytes())
}

fn typed_data(kind: u32, value: &[u8]) -> Vec<u8> {
    let mut body = kind.to_be_bytes().to_vec();
    body.extend([0u8; 4]);
    body.extend(value);
    boxed(b"data", &body)
}

fn user_text(kind: &[u8; 4], text: &str) -> Vec<u8> {
    let mut body = u16::try_from(text.len()).unwrap().to_be_bytes().to_vec();
    body.extend(0x15c7u16.to_be_bytes());
    body.extend(text.as_bytes());
    boxed(kind, &body)
}

fn keys(names: &[&str]) -> Vec<u8> {
    let mut body = vec![0u8; 4];
    body.extend(u32::try_from(names.len()).unwrap().to_be_bytes());
    for name in names {
        body.extend(u32::try_from(name.len() + 8).unwrap().to_be_bytes());
        body.extend(b"mdta");
        body.extend(name.as_bytes());
    }
    boxed(b"keys", &body)
}

fn keyed(values: &[(&str, Vec<u8>)]) -> Vec<u8> {
    let names: Vec<&str> = values.iter().map(|(name, _)| *name).collect();
    let mut items = Vec::new();
    for (i, (_, value)) in values.iter().enumerate() {
        items.extend(boxed(&(i as u32 + 1).to_be_bytes(), value));
    }
    let mut meta = boxed(b"hdlr", &[0u8; 25]);
    meta.extend(keys(&names));
    meta.extend(boxed(b"ilst", &items));
    boxed(b"meta", &meta)
}

const QUARTER_TURN: [i32; 4] = [0, 0x10000, -0x10000, 0];
const UPRIGHT: [i32; 4] = [0x10000, 0, 0, 0x10000];

fn track_of(
    handler: &[u8; 4],
    format: &[u8; 4],
    size: (u32, u32),
    turn: [i32; 4],
    extra: &[u8],
) -> Vec<u8> {
    let mut tkhd = vec![0u8; 40];
    tkhd.extend(turn[0].to_be_bytes());
    tkhd.extend(turn[1].to_be_bytes());
    tkhd.extend([0u8; 4]);
    tkhd.extend(turn[2].to_be_bytes());
    tkhd.extend(turn[3].to_be_bytes());
    tkhd.extend([0u8; 16]);
    tkhd.extend((size.0 << 16).to_be_bytes());
    tkhd.extend((size.1 << 16).to_be_bytes());
    let mut entry = vec![0u8; 86];
    entry[..4].copy_from_slice(&86u32.to_be_bytes());
    entry[4..8].copy_from_slice(format);
    entry[32..34].copy_from_slice(&(size.0 as u16).to_be_bytes());
    entry[34..36].copy_from_slice(&(size.1 as u16).to_be_bytes());
    let mut description = vec![0, 0, 0, 0, 0, 0, 0, 1];
    description.extend(entry);
    let mut hdlr = vec![0u8; 8];
    hdlr.extend(handler);
    hdlr.extend([0u8; 12]);
    let mut table = boxed(b"stsd", &description);
    table.extend(extra);
    let mut mdia = boxed(b"hdlr", &hdlr);
    mdia.extend(boxed(b"minf", &boxed(b"stbl", &table)));
    let mut trak = boxed(b"tkhd", &tkhd);
    trak.extend(boxed(b"mdia", &mdia));
    trak
}

fn video_track(format: &[u8; 4], size: (u32, u32), turn: [i32; 4]) -> Vec<u8> {
    boxed(b"trak", &track_of(b"vide", format, size, turn, &[]))
}

fn movie(children: &[Vec<u8>]) -> Vec<u8> {
    let mut file = boxed(b"ftyp", b"qt  \0\0\0\0");
    file.extend(boxed(b"mdat", &[7u8; 64]));
    let mut moov = mvhd_v0(600, 4200);
    moov.extend(children.concat());
    file.extend(boxed(b"moov", &moov));
    file
}

fn gps_of(file: &[u8]) -> Option<(f64, f64)> {
    mp4(file).camera.gps
}

fn user(children: &[Vec<u8>]) -> Vec<u8> {
    boxed(b"udta", &children.concat())
}

#[test]
fn reads_the_movie_header_after_the_media_data() {
    let mut file = boxed(b"ftyp", b"isom\0\0\0\0isom");
    file.extend(boxed(b"mdat", &[7u8; 100_000]));
    let mut moov_body = boxed(b"udta", b"x");
    moov_body.extend(mvhd_v0(600, 4200));
    file.extend(boxed(b"moov", &moov_body));
    assert_eq!(mp4(&file).duration_ms, Some(7000));
}

#[test]
fn reads_a_version_one_header_and_a_large_size() {
    let mut file = boxed(b"ftyp", b"qt  \0\0\0\0");
    let mut large = 1u32.to_be_bytes().to_vec();
    large.extend(b"free");
    large.extend(16u64.to_be_bytes());
    file.extend(large);
    file.extend(boxed(b"moov", &mvhd_v1(90_000, 90_000 * 75 + 45_000)));
    assert_eq!(mp4(&file).duration_ms, Some(75_500));
}

#[test]
fn reads_the_length_of_a_fragmented_movie() {
    let mut mehd = vec![0u8; 4];
    mehd.extend(9000u32.to_be_bytes());
    let mut moov = mvhd_v0(1000, 0);
    moov.extend(boxed(b"mvex", &boxed(b"mehd", &mehd)));
    assert_eq!(mp4(&boxed(b"moov", &moov)).duration_ms, Some(9000));
}

#[test]
fn gives_nothing_for_a_broken_or_unknown_length() {
    assert_eq!(mp4(b"not a movie"), VideoMeta::default());
    assert_eq!(mp4(b""), VideoMeta::default());
    assert_eq!(mp4(&boxed(b"moov", &mvhd_v0(0, 10))).duration_ms, None);
    let mut cut = boxed(b"moov", &mvhd_v0(1000, 5000));
    cut.truncate(20);
    assert_eq!(mp4(&cut).duration_ms, None);
    let absurd = boxed(b"moov", &mvhd_v0(1, 4_000_000_000));
    assert_eq!(mp4(&absurd).duration_ms, None);
}

#[test]
fn reads_what_an_iphone_writes() {
    let mut trak = track_of(b"vide", b"hvc1", (3840, 2160), QUARTER_TURN, &[]);
    trak.extend(keyed(&[
        (
            "com.apple.quicktime.camera.lens_model",
            data("iPhone 15 Pro back camera 6.765mm f/1.78"),
        ),
        (
            "com.apple.quicktime.camera.focal_length.35mm_equivalent",
            typed_data(22, &24u32.to_be_bytes()),
        ),
    ]));
    let file = movie(&[
        boxed(b"trak", &trak),
        keyed(&[
            (&format!("{APPLE}make"), data("Apple")),
            (&format!("{APPLE}model"), data("iPhone 15 Pro")),
            (&format!("{APPLE}software"), data("17.1.2")),
            (
                &format!("{APPLE}creationdate"),
                data("2023-11-05T14:20:10-0800"),
            ),
            (
                &format!("{APPLE}location.ISO6709"),
                data("+37.3349-122.0090+009.000/"),
            ),
        ]),
    ]);
    let got = mp4(&file);
    assert_eq!((got.width, got.height), (Some(2160), Some(3840)));
    assert_eq!(got.codec.as_deref(), Some("hevc"));
    assert_eq!(got.duration_ms, Some(7000));
    let camera = got.camera;
    assert_eq!(camera.make.as_deref(), Some("Apple"));
    assert_eq!(camera.model.as_deref(), Some("iPhone 15 Pro"));
    assert_eq!(
        camera.lens.as_deref(),
        Some("iPhone 15 Pro back camera 6.765mm f/1.78")
    );
    assert_eq!(camera.focal_35mm, Some(24));
    assert_eq!(camera.software.as_deref(), Some("17.1.2"));
    assert_eq!(camera.gps, Some((37.3349, -122.009)));
    assert_eq!(
        camera.taken,
        Some(When {
            local: "2023-11-05T14:20:10".into(),
            zone: Some("-08:00".into())
        })
    );
}

#[test]
fn reads_what_android_phones_write() {
    let pixel = movie(&[keyed(&[
        ("com.android.version", data("14")),
        ("com.android.manufacturer", data("Google")),
        ("com.android.model", data("Pixel 8")),
    ])]);
    let camera = mp4(&pixel).camera;
    assert_eq!(camera.make.as_deref(), Some("Google"));
    assert_eq!(camera.model.as_deref(), Some("Pixel 8"));
    let mut smta = vec![0u8; 4];
    smta.extend(boxed(b"mdln", b"SM-G991B"));
    let galaxy = movie(&[user(&[boxed(b"smta", &smta)])]);
    let camera = mp4(&galaxy).camera;
    assert_eq!(camera.make.as_deref(), Some("Samsung"));
    assert_eq!(camera.model.as_deref(), Some("SM-G991B"));
}

#[test]
fn takes_the_date_of_the_header_as_utc() {
    let mut moov = mvhd_at(2_082_844_800 + 1_682_984_096, 600, 600);
    let file = boxed(b"moov", &moov);
    let local = |file: &[u8]| mp4(file).camera.taken.map(|w| w.local);
    assert_eq!(local(&file), Some("2023-05-02T01:34:56".into()));
    moov.extend(user(&[user_text(b"\xa9day", "2022-01-02T03:04:05+0100")]));
    let file = boxed(b"moov", &moov);
    assert_eq!(local(&file), Some("2022-01-02T03:04:05".into()));
    moov.extend(user(&[user_text(b"\xa9day", "2021")]));
    let file = boxed(b"moov", &moov);
    assert_eq!(local(&file), Some("2022-01-02T03:04:05".into()));
    assert_eq!(local(&movie(&[])), None);
}

#[test]
fn reads_user_data_names_and_prefers_them_to_maker_notes() {
    let mut tags = b"NIKON DIGITAL CAMERA\0\0\0\0E5200\0\0\0".to_vec();
    tags.resize(0x100, 0);
    tags[0x26..0x2a].copy_from_slice(&600u32.to_le_bytes());
    tags[0x2a..0x2e].copy_from_slice(&28u32.to_le_bytes());
    tags[0x2e..0x32].copy_from_slice(&10u32.to_le_bytes());
    tags[0x48..0x4c].copy_from_slice(&78u32.to_le_bytes());
    tags[0x4c..0x50].copy_from_slice(&10u32.to_le_bytes());
    tags[0xdf..0xe1].copy_from_slice(&200u16.to_le_bytes());
    let file = movie(&[user(&[boxed(b"TAGS", &tags)])]);
    let camera = mp4(&file).camera;
    assert_eq!(camera.make.as_deref(), Some("NIKON"));
    assert_eq!(camera.model.as_deref(), Some("E5200"));
    assert_eq!(camera.exposure_s, Some(10.0 / 600.0));
    assert_eq!(camera.f_number, Some(2.8));
    assert_eq!(camera.focal_mm, Some(7.8));
    assert_eq!(camera.iso, Some(200));
    let named = movie(&[user(&[
        user_text(b"\xa9mak", "NIKON CORPORATION"),
        user_text(b"\xa9mod", "COOLPIX 5200"),
        boxed(b"TAGS", &tags),
    ])]);
    let camera = mp4(&named).camera;
    assert_eq!(camera.make.as_deref(), Some("NIKON CORPORATION"));
    assert_eq!(camera.model.as_deref(), Some("COOLPIX 5200"));
    assert_eq!(camera.iso, Some(200));
}

fn nikon_record(tag: u32, format: u16, count: u16, value: &[u8]) -> Vec<u8> {
    let mut out = tag.to_be_bytes().to_vec();
    out.extend(format.to_be_bytes());
    out.extend(count.to_be_bytes());
    out.extend(value);
    out
}

#[test]
fn reads_nikon_and_gopro_and_panasonic_and_dji() {
    let records = [
        nikon_record(1, 2, 6, b"NIKON\0"),
        nikon_record(2, 2, 7, b"NIKON Z"),
        nikon_record(0x12, 2, 20, b"2021:07:08 09:10:11\0"),
        nikon_record(0x0110_829a, 5, 1, &[0, 0, 0, 1, 0, 0, 0, 50]),
        nikon_record(0x0110_829d, 5, 1, &[0, 0, 0, 40, 0, 0, 0, 10]),
        nikon_record(0x0110_a434, 2, 12, b"24-70mm f/4\0"),
    ]
    .concat();
    let nikon = movie(&[user(&[boxed(b"NCDT", &boxed(b"NCTG", &records))])]);
    let camera = mp4(&nikon).camera;
    assert_eq!(camera.model.as_deref(), Some("NIKON Z"));
    assert_eq!(camera.lens.as_deref(), Some("24-70mm f/4"));
    assert_eq!(camera.exposure_s, Some(0.02));
    assert_eq!(camera.f_number, Some(4.0));
    assert_eq!(camera.taken.unwrap().local, "2021-07-08T09:10:11");

    let mut settings = b"DEVC\0\x01\0\x20".to_vec();
    settings.extend(b"DVID\x4c\x04\0\x01\0\0\0\x01");
    settings.extend(b"MINFc\x0b\0\x01HERO8 Black\0");
    let gopro = movie(&[user(&[
        boxed(b"FIRM", b"HD8.01.02.50.00"),
        boxed(b"GPMF", &settings),
    ])]);
    let camera = mp4(&gopro).camera;
    assert_eq!(camera.make.as_deref(), Some("GoPro"));
    assert_eq!(camera.model.as_deref(), Some("HERO8 Black"));

    let mut pana = b"\0\0\0\x01DMC-GH2\0".to_vec();
    pana.resize(64, 0);
    let panasonic = movie(&[user(&[boxed(b"PANA", &pana)])]);
    let camera = mp4(&panasonic).camera;
    assert_eq!(camera.make.as_deref(), Some("Panasonic"));
    assert_eq!(camera.model.as_deref(), Some("DMC-GH2"));

    let dji = movie(&[user(&[boxed(b"\xa9mdl", b"FC3582\0")])]);
    let camera = mp4(&dji).camera;
    assert_eq!(camera.make.as_deref(), Some("DJI"));
    assert_eq!(camera.model.as_deref(), Some("FC3582"));
}

fn tiff_with(fields: &[exif::Field]) -> Vec<u8> {
    let mut writer = exif::experimental::Writer::new();
    for field in fields {
        writer.push_field(field);
    }
    let mut out = Cursor::new(Vec::new());
    writer.write(&mut out, false).unwrap();
    out.into_inner()
}

fn ascii_tag(tag: exif::Tag, text: &str) -> exif::Field {
    exif::Field {
        tag,
        ifd_num: exif::In::PRIMARY,
        value: exif::Value::Ascii(vec![text.as_bytes().to_vec()]),
    }
}

fn jpeg_with(tiff: &[u8]) -> Vec<u8> {
    let mut payload = b"Exif\0\0".to_vec();
    payload.extend(tiff);
    let mut jpeg = vec![0xff, 0xd8, 0xff, 0xe1];
    jpeg.extend(u16::try_from(payload.len() + 2).unwrap().to_be_bytes());
    jpeg.extend(payload);
    jpeg.extend([0xff, 0xd9]);
    jpeg
}

fn field_of(tiff: &[u8], tag: exif::Tag) -> String {
    let exif = exif::Reader::new().read_raw(tiff.to_vec()).unwrap();
    let field = exif.get_field(tag, exif::In::PRIMARY).unwrap();
    field.display_value().to_string()
}

#[test]
fn hands_on_the_exif_of_canon_movies() {
    let tiff = tiff_with(&[ascii_tag(exif::Tag::Model, "Canon EOS R6")]);
    let thumbnail = boxed(b"CNTH", &boxed(b"CNDA", &jpeg_with(&tiff)));
    let old = mp4(&movie(&[user(&[
        thumbnail,
        boxed(b"CNMN", b"Canon EOS R6\0"),
    ])]));
    assert_eq!(old.camera.make.as_deref(), Some("Canon"));
    assert_eq!(field_of(&old.exif[0], exif::Tag::Model), "\"Canon EOS R6\"");

    let mut settings = b"II*\0\x08\0\0\0\x01\0".to_vec();
    settings.extend(0x8827u16.to_le_bytes());
    settings.extend(3u16.to_le_bytes());
    settings.extend(1u32.to_le_bytes());
    settings.extend(800u32.to_le_bytes());
    settings.extend([0u8; 4]);
    let mut canon = vec![
        0x85, 0xc0, 0xb6, 0x87, 0x82, 0x0f, 0x11, 0xe0, 0x81, 0x11, 0xf4, 0xce, 0x46, 0x2b, 0x6a,
        0x48,
    ];
    canon.extend(boxed(b"CMT1", &tiff));
    canon.extend(boxed(b"CMT2", &settings));
    let new = mp4(&movie(&[boxed(b"uuid", &canon)]));
    assert_eq!(new.exif.len(), 2);
    assert_eq!(
        field_of(&new.exif[1], exif::Tag::PhotographicSensitivity),
        "800"
    );
}

#[test]
fn reads_the_packet_of_an_xmp_box() {
    let mut body = vec![
        0xbe, 0x7a, 0xcf, 0xcb, 0x97, 0xa9, 0x42, 0xe8, 0x9c, 0x71, 0x99, 0x94, 0x91, 0xe3, 0xaf,
        0xac,
    ];
    body.extend(b"<x:xmpmeta/>");
    let mut file = movie(&[]);
    file.extend(boxed(b"uuid", &body));
    assert_eq!(mp4(&file).xmp.as_deref(), Some("<x:xmpmeta/>"));
    let inside = movie(&[user(&[boxed(b"XMP_", b"<a/>")])]);
    assert_eq!(mp4(&inside).xmp.as_deref(), Some("<a/>"));
}

#[test]
fn reads_the_first_frame_of_sony_metadata() {
    let mut sample = 0x1cu16.to_be_bytes().to_vec();
    sample.resize(0x1c, 0);
    sample.extend([0x81, 0x0b, 0, 2, 0x06, 0x40]);
    sample.extend([0, 0]);
    let mut file = boxed(b"ftyp", b"XAVC\0\0\0\0");
    let at = file.len() + 8;
    file.extend(boxed(b"mdat", &sample));
    let mut stsz = vec![0u8; 4];
    stsz.extend(u32::try_from(sample.len()).unwrap().to_be_bytes());
    stsz.extend([0, 0, 0, 1]);
    let mut stco = vec![0, 0, 0, 0, 0, 0, 0, 1];
    stco.extend(u32::try_from(at).unwrap().to_be_bytes());
    let table = [boxed(b"stsz", &stsz), boxed(b"stco", &stco)].concat();
    let timed = track_of(b"meta", b"rtmd", (0, 0), UPRIGHT, &table);
    let mut moov = mvhd_v0(600, 600);
    moov.extend(video_track(b"avc1", (1920, 1080), UPRIGHT));
    moov.extend(boxed(b"trak", &timed));
    file.extend(boxed(b"moov", &moov));
    let xml = b"<NonRealTimeMeta><Device manufacturer=\"Sony\" modelName=\"ILCE-7M4\"/></NonRealTimeMeta>";
    let mut meta = vec![0u8; 4];
    meta.extend(boxed(b"xml ", xml));
    file.extend(boxed(b"meta", &meta));
    let got = mp4(&file);
    assert_eq!(got.camera.iso, Some(1600));
    assert_eq!(got.camera.model.as_deref(), Some("ILCE-7M4"));
    assert_eq!((got.width, got.height), (Some(1920), Some(1080)));
}

#[test]
fn passes_over_a_cover_picture() {
    let cover = video_track(b"jpeg", (320, 320), UPRIGHT);
    let film = video_track(b"avc1", (1280, 720), UPRIGHT);
    for order in [[cover.clone(), film.clone()], [film.clone(), cover.clone()]] {
        let got = mp4(&movie(&order));
        assert_eq!((got.width, got.height), (Some(1280), Some(720)));
        assert_eq!(got.codec.as_deref(), Some("h264"));
    }
    let only = mp4(&movie(&[cover]));
    assert_eq!(only.codec.as_deref(), Some("mjpeg"));
}

#[test]
fn reads_the_user_data_location() {
    let file = movie(&[user(&[user_text(&XYZ, "-33.8688+151.2093/")])]);
    assert_eq!(gps_of(&file), Some((-33.8688, 151.2093)));
}

#[test]
fn reads_the_item_list_location_in_a_full_box_meta() {
    let mut meta = vec![0u8; 4];
    meta.extend(boxed(b"hdlr", &[0u8; 25]));
    meta.extend(boxed(b"ilst", &boxed(&XYZ, &data("+48.8584+002.2945/"))));
    let file = movie(&[user(&[boxed(b"meta", &meta)])]);
    assert_eq!(gps_of(&file), Some((48.8584, 2.2945)));
}

#[test]
fn reads_the_location_of_3gp_movies_last() {
    let mut loci = vec![0u8; 6];
    loci.extend(b"Paris\0\0");
    loci.extend(163_840i32.to_be_bytes());
    loci.extend((48i32 << 16).to_be_bytes());
    let place = boxed(b"loci", &loci);
    let file = movie(&[user(std::slice::from_ref(&place))]);
    assert_eq!(gps_of(&file), Some((48.0, 2.5)));
    let both = movie(&[user(&[user_text(&XYZ, "+01.0+002.0/"), place])]);
    assert_eq!(gps_of(&both), Some((1.0, 2.0)));
}

#[test]
fn reads_degrees_and_minutes_and_seconds() {
    let close = |text: &[u8]| {
        let (lat, lon) = parse_iso6709(text).unwrap();
        (lat - 37.3349).abs() < 1e-9 && (lon + 122.009).abs() < 1e-9
    };
    assert!(close(b"+3720.094-12200.540/"));
    assert!(close(b"+372005.64-1220032.4CRSWGS_84/"));
    assert_eq!(parse_iso6709(b"+00.0000+000.0000/"), Some((0.0, 0.0)));
}

#[test]
fn reads_short_decimal_degrees_as_exiftool_does() {
    assert_eq!(parse_iso6709(b"+48.8584+2.2945/"), Some((48.8584, 2.2945)));
    assert_eq!(parse_iso6709(b"-3.5+12.25/"), Some((-3.5, 12.25)));
    assert_eq!(parse_iso6709(b"+5-70/"), Some((5.0, -70.0)));
    assert_eq!(parse_iso6709(b"-90+180/"), Some((-90.0, 180.0)));
    assert_eq!(parse_iso6709(b"+91+10/"), None);
    assert_eq!(parse_iso6709(b"+10-180.5/"), None);
}

fn keys_place(iso6709: &str) -> Vec<u8> {
    keyed(&[("com.apple.quicktime.location.ISO6709", data(iso6709))])
}

#[test]
fn takes_the_last_location_in_the_movie_as_exiftool_does() {
    let keys = keys_place("+48.8584+002.2945/");
    let user = user(&[user_text(&XYZ, "-33.8688+151.2093/")]);
    assert_eq!(
        gps_of(&movie(&[keys.clone(), user.clone()])),
        Some((-33.8688, 151.2093))
    );
    assert_eq!(gps_of(&movie(&[user, keys])), Some((48.8584, 2.2945)));
}

#[test]
fn skips_a_location_it_cannot_read() {
    let broken = user(&[user_text(&XYZ, "somewhere")]);
    let file = movie(&[keys_place("+48.8584+002.2945/"), broken.clone()]);
    assert_eq!(gps_of(&file), Some((48.8584, 2.2945)));
    assert_eq!(gps_of(&movie(&[broken])), None);
    assert_eq!(gps_of(&movie(&[user(&[b"x".to_vec()])])), None);
    assert_eq!(parse_iso6709(b"+123.3-122.0/"), None);
    assert_eq!(parse_iso6709(b"+3.3-1220.0/"), None);
    assert_eq!(parse_iso6709(b"+37.3349/"), None);
    assert_eq!(parse_iso6709(b"37.3349-122.0090/"), None);
}

fn ebml(id: &[u8], body: &[u8]) -> Vec<u8> {
    let mut out = id.to_vec();
    out.extend((0x0100_0000_0000_0000u64 | body.len() as u64).to_be_bytes());
    out.extend(body);
    out
}

fn matroska() -> Vec<u8> {
    let info = [
        ebml(&[0x2a, 0xd7, 0xb1], &1_000_000u32.to_be_bytes()),
        ebml(&[0x44, 0x89], &12_500f64.to_be_bytes()),
        ebml(
            &[0x44, 0x61],
            &(704_676_896i64 * 1_000_000_000).to_be_bytes(),
        ),
    ]
    .concat();
    let pixels = [
        ebml(&[0xb0], &1920u16.to_be_bytes()),
        ebml(&[0xba], &1080u16.to_be_bytes()),
    ]
    .concat();
    let sound = ebml(&[0xae], &ebml(&[0x83], &[2]));
    let film = ebml(
        &[0xae],
        &[
            ebml(&[0x83], &[1]),
            ebml(&[0x86], b"V_MPEGH/ISO/HEVC"),
            ebml(&[0xe0], &pixels),
        ]
        .concat(),
    );
    let tag = |name: &str, text: &str| {
        let pair = [
            ebml(&[0x45, 0xa3], name.as_bytes()),
            ebml(&[0x44, 0x87], text.as_bytes()),
        ];
        ebml(&[0x67, 0xc8], &pair.concat())
    };
    let tags = ebml(
        &[0x12, 0x54, 0xc3, 0x67],
        &ebml(
            &[0x73, 0x73],
            &[
                tag("COM.APPLE.QUICKTIME.MAKE", "Apple"),
                tag("COM.APPLE.QUICKTIME.MODEL", "iPhone 12"),
                tag("LOCATION", "+48.8584+002.2945/"),
            ]
            .concat(),
        ),
    );
    let info = ebml(&[0x15, 0x49, 0xa9, 0x66], &info);
    let tracks = ebml(&[0x16, 0x54, 0xae, 0x6b], &[sound, film].concat());
    let cluster = ebml(&[0x1f, 0x43, 0xb6, 0x75], &[0u8; 3000]);
    let seek_head = |at: usize| {
        let seek = [
            ebml(&[0x53, 0xab], &[0x12, 0x54, 0xc3, 0x67]),
            ebml(&[0x53, 0xac], &u32::try_from(at).unwrap().to_be_bytes()),
        ];
        ebml(
            &[0x11, 0x4d, 0x9b, 0x74],
            &ebml(&[0x4d, 0xbb], &seek.concat()),
        )
    };
    let before = seek_head(0).len() + info.len() + tracks.len() + cluster.len();
    let segment = [seek_head(before), info, tracks, cluster, tags].concat();
    [
        ebml(&[0x1a, 0x45, 0xdf, 0xa3], &[0u8; 20]),
        ebml(&[0x18, 0x53, 0x80, 0x67], &segment),
    ]
    .concat()
}

#[test]
fn reads_matroska_and_the_tags_at_its_end() {
    let got = read_as("mkv", &matroska());
    assert_eq!((got.width, got.height), (Some(1920), Some(1080)));
    assert_eq!(got.duration_ms, Some(12_500));
    assert_eq!(got.codec.as_deref(), Some("hevc"));
    assert_eq!(got.camera.taken.unwrap().local, "2023-05-02T01:34:56");
    assert_eq!(got.camera.make.as_deref(), Some("Apple"));
    assert_eq!(got.camera.model.as_deref(), Some("iPhone 12"));
    assert_eq!(got.camera.gps, Some((48.8584, 2.2945)));
}

#[test]
fn follows_one_place_per_part_of_a_matroska_file() {
    let seek = |at: u32| {
        let pair = [
            ebml(&[0x53, 0xab], &[0x12, 0x54, 0xc3, 0x67]),
            ebml(&[0x53, 0xac], &at.to_be_bytes()),
        ];
        ebml(&[0x4d, 0xbb], &pair.concat())
    };
    let heads: Vec<u8> = (0..40u32)
        .flat_map(|h| {
            let seeks: Vec<u8> = (0..1000).flat_map(|i| seek(h * 1000 + i)).collect();
            ebml(&[0x11, 0x4d, 0x9b, 0x74], &seeks)
        })
        .collect();
    let file = [
        ebml(&[0x1a, 0x45, 0xdf, 0xa3], &[0u8; 20]),
        ebml(&[0x18, 0x53, 0x80, 0x67], &heads),
    ]
    .concat();
    let mut s = Source::new(Cursor::new(&file)).unwrap();
    let got = matroska::read(&mut s, &TimeZone::UTC).unwrap();
    assert_eq!(got.camera.make, None);
    assert!(s.bytes_read() < file.len() as u64, "{}", s.bytes_read());
}

fn chunk(kind: &[u8; 4], body: &[u8]) -> Vec<u8> {
    let mut out = kind.to_vec();
    out.extend(u32::try_from(body.len()).unwrap().to_le_bytes());
    out.extend(body);
    if body.len() % 2 == 1 {
        out.push(0);
    }
    out
}

fn list(kind: &[u8; 4], body: &[u8]) -> Vec<u8> {
    chunk(b"LIST", &[kind.as_slice(), body].concat())
}

fn avi() -> Vec<u8> {
    let mut strh = b"vidsXVID".to_vec();
    strh.resize(56, 0);
    strh[20..24].copy_from_slice(&1001u32.to_le_bytes());
    strh[24..28].copy_from_slice(&30_000u32.to_le_bytes());
    strh[32..36].copy_from_slice(&300u32.to_le_bytes());
    let mut strf = vec![0u8; 40];
    strf[4..8].copy_from_slice(&640u32.to_le_bytes());
    strf[8..12].copy_from_slice(&(-480i32).to_le_bytes());
    strf[16..20].copy_from_slice(b"XVID");
    let stream = list(
        b"strl",
        &[chunk(b"strh", &strh), chunk(b"strf", &strf)].concat(),
    );
    let header = [
        chunk(b"avih", &[0u8; 56]),
        stream,
        chunk(b"IDIT", b"Mon Mar 10 15:04:43 2003\n\0"),
    ]
    .concat();
    let body = [
        list(b"hdrl", &header),
        list(b"INFO", &chunk(b"ISFT", b"CanonMVI02\0")),
        list(b"movi", &[0u8; 64]),
    ]
    .concat();
    chunk(b"RIFF", &[b"AVI ".as_slice(), &body].concat())
}

#[test]
fn reads_avi() {
    let got = read_as("avi", &avi());
    assert_eq!((got.width, got.height), (Some(640), Some(480)));
    assert_eq!(got.duration_ms, Some(10_010));
    assert_eq!(got.codec.as_deref(), Some("mpeg4"));
    assert_eq!(got.camera.taken.unwrap().local, "2003-03-10T15:04:43");
    assert_eq!(got.camera.software.as_deref(), Some("CanonMVI02"));
}

fn rich_movie() -> Vec<u8> {
    let tiff = tiff_with(&[ascii_tag(exif::Tag::Model, "Canon EOS R6")]);
    let mut gps = vec![0u8; 8];
    gps.extend([1, 2, 3]);
    movie(&[
        video_track(b"avc1", (1920, 1080), QUARTER_TURN),
        keys_place("+48.8584+002.2945/"),
        user(&[
            user_text(b"\xa9mak", "Canon"),
            boxed(b"CNTH", &boxed(b"CNDA", &jpeg_with(&tiff))),
            boxed(b"NCDT", &boxed(b"NCTG", &nikon_record(1, 2, 6, b"NIKON\0"))),
            boxed(b"GPMF", b"DEVC\0\x01\0\x08MINFc\x04\0\x01HERO"),
            boxed(b"loci", &gps),
        ]),
    ])
}

#[test]
fn survives_files_cut_off_anywhere() {
    for (ext, file) in [("mp4", rich_movie()), ("mkv", matroska()), ("avi", avi())] {
        for cut in 0..file.len() {
            read_as(ext, &file[..cut]);
        }
    }
}

#[test]
fn survives_files_with_wrong_bytes() {
    let mut seed = 0x2545_f491_4f6c_dd1du64;
    let mut random = move || {
        seed ^= seed << 13;
        seed ^= seed >> 7;
        seed ^= seed << 17;
        seed as usize
    };
    for (ext, file) in [("mp4", rich_movie()), ("mkv", matroska()), ("avi", avi())] {
        for _ in 0..4000 {
            let mut broken = file.clone();
            for _ in 0..1 + random() % 6 {
                let at = random() % broken.len();
                broken[at] = match random() % 4 {
                    0 => 0,
                    1 => 0xff,
                    2 => 0x7f,
                    _ => random() as u8,
                };
            }
            read_as(ext, &broken);
        }
    }
}

#[test]
fn survives_boxes_nested_without_end() {
    let mut nested = Vec::new();
    for _ in 0..2000 {
        nested = boxed(b"udta", &boxed(b"meta", &nested));
    }
    mp4(&boxed(b"moov", &nested));
    let empty_boxes = boxed(b"free", &[]).repeat(200_000);
    assert_eq!(mp4(&empty_boxes), VideoMeta::default());
}

struct Unplugged {
    file: Cursor<Vec<u8>>,
    reads: usize,
}

impl Read for Unplugged {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        if self.reads == 0 {
            return Err(io::Error::from(ErrorKind::NotConnected));
        }
        self.reads -= 1;
        self.file.read(buf)
    }
}

impl Seek for Unplugged {
    fn seek(&mut self, to: SeekFrom) -> io::Result<u64> {
        self.file.seek(to)
    }
}

#[test]
fn says_when_the_drive_went_away_while_reading() {
    let mut file = boxed(b"ftyp", b"qt  \0\0\0\0");
    file.extend(boxed(b"mdat", &vec![0u8; 200_000]));
    file.extend(boxed(b"moov", &mvhd_v0(600, 600)));
    let reading = |reads| {
        let inner = Unplugged {
            file: Cursor::new(file.clone()),
            reads,
        };
        read_from("mp4", inner, &tz())
    };
    assert!(reading(0).is_err());
    assert!(reading(1).is_err());
    assert_eq!(reading(9).unwrap().duration_ms, Some(1000));
}

#[test]
fn reads_little_of_a_big_file() {
    let mut file = boxed(b"ftyp", b"qt  \0\0\0\0");
    file.extend(boxed(b"mdat", &vec![0u8; 8_000_000]));
    file.extend(boxed(b"moov", &mvhd_v0(600, 600)));
    let mut source = Source::new(Cursor::new(file)).unwrap();
    iso::read(&mut source, &tz()).unwrap();
    assert!(source.bytes_read() < 64 * 1024, "{}", source.bytes_read());
}

#[test]
fn names_codecs_as_ffprobe_does() {
    let name = |fourcc: &[u8]| codec_name(fourcc);
    assert_eq!(name(b"hvc1").as_deref(), Some("hevc"));
    assert_eq!(name(b"apcn").as_deref(), Some("prores"));
    assert_eq!(name(b"XVID").as_deref(), Some("mpeg4"));
    assert_eq!(name(b"hdv2").as_deref(), Some("mpeg2video"));
    assert_eq!(name(b"cvid").as_deref(), Some("cvid"));
    assert_eq!(name(&[0, 1, 2, 3]), None);
    assert_eq!(name(b""), None);
}
