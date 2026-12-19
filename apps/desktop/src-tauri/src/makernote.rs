use exif::{Exif, In, Tag, Value};

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub struct BurstTags {
    pub burst_mode: Option<i64>,
    pub continuous_drive: Option<i64>,
    pub sequence_number: Option<i64>,
}

struct Ifd<'a> {
    base: &'a [u8],
    at: usize,
    le: bool,
}

impl Ifd<'_> {
    fn u16(&self, at: usize) -> Option<u16> {
        let b = self.base.get(at..at.checked_add(2)?)?;
        Some(if self.le {
            u16::from_le_bytes([b[0], b[1]])
        } else {
            u16::from_be_bytes([b[0], b[1]])
        })
    }

    fn u32(&self, at: usize) -> Option<u32> {
        let b = self.base.get(at..at.checked_add(4)?)?;
        let b = [b[0], b[1], b[2], b[3]];
        Some(if self.le {
            u32::from_le_bytes(b)
        } else {
            u32::from_be_bytes(b)
        })
    }

    fn entry(&self, tag: u16) -> Option<usize> {
        let n = self.u16(self.at)? as usize;
        (0..n.min(512))
            .map_while(|i| self.at.checked_add(2)?.checked_add(i * 12))
            .find(|&e| self.u16(e) == Some(tag))
    }

    fn values(&self, tag: u16) -> Option<Vec<i64>> {
        let e = self.entry(tag)?;
        let kind = self.u16(e.checked_add(2)?)?;
        let count = self.u32(e.checked_add(4)?)? as usize;
        let size = match kind {
            1 | 6 | 7 => 1,
            3 | 8 => 2,
            4 | 9 => 4,
            _ => return None,
        };
        let count = count.min(1024);
        let start = if count * size <= 4 {
            e.checked_add(8)?
        } else {
            self.u32(e.checked_add(8)?)? as usize
        };
        (0..count)
            .map(|i| {
                let at = start.checked_add(i * size)?;
                Some(match kind {
                    1 | 7 => *self.base.get(at)? as i64,
                    6 => *self.base.get(at)? as i8 as i64,
                    3 => self.u16(at)? as i64,
                    8 => self.u16(at)? as i16 as i64,
                    4 => self.u32(at)? as i64,
                    _ => self.u32(at)? as i32 as i64,
                })
            })
            .collect()
    }

    fn value(&self, tag: u16, index: usize) -> Option<i64> {
        self.values(tag)?.get(index).copied()
    }
}

fn make_of(exif: &Exif) -> String {
    exif.get_field(Tag::Make, In::PRIMARY)
        .map(|f| {
            f.display_value()
                .to_string()
                .trim_matches('"')
                .to_lowercase()
        })
        .unwrap_or_default()
}

pub fn burst_tags(exif: &Exif) -> BurstTags {
    let Some(field) = exif.get_field(Tag::MakerNote, In::PRIMARY) else {
        return BurstTags::default();
    };
    let Value::Undefined(note, offset) = &field.value else {
        return BurstTags::default();
    };
    from_makernote(
        &make_of(exif),
        note,
        exif.buf(),
        *offset as usize,
        exif.little_endian(),
    )
}

pub fn from_makernote(make: &str, note: &[u8], tiff: &[u8], offset: usize, le: bool) -> BurstTags {
    let in_tiff = |header: usize| Ifd {
        base: tiff,
        at: offset.saturating_add(header),
        le,
    };
    let mut out = BurstTags::default();
    if make.starts_with("canon") {
        let ifd = in_tiff(0);
        out.continuous_drive = ifd.value(0x0001, 5);
        out.sequence_number = ifd.value(0x0004, 9);
    } else if make.starts_with("panasonic") && note.starts_with(b"Panasonic\0") {
        let ifd = in_tiff(12);
        out.burst_mode = ifd.value(0x002a, 0);
        out.sequence_number = ifd.value(0x002b, 0);
    } else if make.starts_with("sony") {
        let header = if note.starts_with(b"SONY") { 12 } else { 0 };
        out.sequence_number = in_tiff(header).value(0xb04a, 0);
    } else if make.starts_with("fujifilm") && note.starts_with(b"FUJIFILM") {
        let at = note
            .get(8..12)
            .map_or(0, |b| u32::from_le_bytes([b[0], b[1], b[2], b[3]]) as usize);
        let ifd = Ifd {
            base: note,
            at,
            le: true,
        };
        out.sequence_number = ifd.value(0x1101, 0);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ifd_bytes(le: bool, entries: &[(u16, u16, u32, u32)], tail: &[u8], base: usize) -> Vec<u8> {
        let w16 = |v: u16| if le { v.to_le_bytes() } else { v.to_be_bytes() };
        let w32 = |v: u32| if le { v.to_le_bytes() } else { v.to_be_bytes() };
        let mut out = w16(entries.len() as u16).to_vec();
        let tail_at = (base + 2 + entries.len() * 12 + 4) as u32;
        for &(tag, kind, count, value) in entries {
            out.extend(w16(tag));
            out.extend(w16(kind));
            out.extend(w32(count));
            let points_to_tail = value == u32::MAX;
            if points_to_tail {
                out.extend(w32(tail_at));
            } else if kind == 3 && count == 1 {
                out.extend(w16(value as u16));
                out.extend([0, 0]);
            } else {
                out.extend(w32(value));
            }
        }
        out.extend([0, 0, 0, 0]);
        out.extend(tail);
        out
    }

    fn shorts(le: bool, values: &[u16]) -> Vec<u8> {
        values
            .iter()
            .flat_map(|v| if le { v.to_le_bytes() } else { v.to_be_bytes() })
            .collect()
    }

    #[test]
    fn reads_canons_continuous_drive_and_sequence_number() {
        for le in [true, false] {
            let offset = 40;
            let mut settings = vec![0u16; 12];
            settings[5] = 1;
            let note = ifd_bytes(
                le,
                &[(0x0001, 3, 12, u32::MAX)],
                &shorts(le, &settings),
                offset,
            );
            let mut tiff = vec![0u8; offset];
            tiff.extend(&note);
            let tags = from_makernote("canon", &note, &tiff, offset, le);
            assert_eq!(tags.continuous_drive, Some(1));
            assert_eq!(tags.sequence_number, None);
        }
    }

    #[test]
    fn reads_panasonics_burst_mode_and_sequence_number() {
        let offset = 20;
        let mut note = b"Panasonic\0\0\0".to_vec();
        note.extend(ifd_bytes(
            true,
            &[(0x002a, 3, 1, 2), (0x002b, 4, 1, 7)],
            &[],
            offset + 12,
        ));
        let mut tiff = vec![0u8; offset];
        tiff.extend(&note);
        let tags = from_makernote("panasonic", &note, &tiff, offset, true);
        assert_eq!(tags.burst_mode, Some(2));
        assert_eq!(tags.sequence_number, Some(7));
    }

    #[test]
    fn reads_fujifilms_sequence_number_relative_to_its_note() {
        let mut note = b"FUJIFILM".to_vec();
        note.extend(12u32.to_le_bytes());
        note.extend(ifd_bytes(true, &[(0x1101, 3, 1, 3)], &[], 12));
        let tags = from_makernote("fujifilm", &note, &[], 999, false);
        assert_eq!(tags.sequence_number, Some(3));
    }

    #[test]
    fn reads_sonys_sequence_number_with_or_without_its_header() {
        for header in [&b""[..], &b"SONY DSC \0\0\0"[..]] {
            let offset = 30;
            let mut note = header.to_vec();
            note.extend(ifd_bytes(
                true,
                &[(0xb04a, 3, 1, 4)],
                &[],
                offset + header.len(),
            ));
            let mut tiff = vec![0u8; offset];
            tiff.extend(&note);
            let tags = from_makernote("sony", &note, &tiff, offset, true);
            assert_eq!(tags.sequence_number, Some(4));
            assert_eq!(tags.burst_mode, None);
        }
    }

    #[test]
    fn offsets_past_the_end_of_memory_read_nothing() {
        let note = b"SONY DSC \0\0\0".to_vec();
        for make in ["canon", "sony"] {
            assert_eq!(
                from_makernote(make, &note, &[0xff; 64], usize::MAX - 4, true),
                BurstTags::default()
            );
        }
        let mut fuji = b"FUJIFILM".to_vec();
        fuji.extend(u32::MAX.to_le_bytes());
        assert_eq!(
            from_makernote("fujifilm", &fuji, &[], 0, true),
            BurstTags::default()
        );
    }

    #[test]
    fn other_makes_and_broken_notes_have_no_burst_tags() {
        assert_eq!(
            from_makernote("nikon", b"Nikon\0", &[], 0, true),
            BurstTags::default()
        );
        assert_eq!(
            from_makernote("canon", &[1, 2], &[1, 2], 0, true),
            BurstTags::default()
        );
        assert_eq!(
            from_makernote("canon", &[], &[], 5000, true),
            BurstTags::default()
        );
    }
}
