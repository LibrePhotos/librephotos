use moxcms::{ColorProfile, DataColorSpace, Layout, TransformOptions};
use rayon::prelude::*;

const ROWS: usize = 64;

pub fn to_srgb(samples: &mut [u8], width: usize, layout: Layout, profile: &[u8]) -> Option<()> {
    let profile = ColorProfile::new_from_slice(profile).ok()?;
    if profile.color_space != DataColorSpace::Rgb || width == 0 {
        return None;
    }
    let transform = profile
        .create_transform_8bit(
            layout,
            &ColorProfile::new_srgb(),
            layout,
            TransformOptions::default(),
        )
        .ok()?;
    samples
        .par_chunks_mut(width * layout.channels() * ROWS)
        .try_for_each(|rows| {
            let from = rows.to_vec();
            transform.transform(&from, rows)
        })
        .ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_display_p3_red_gets_stronger_in_srgb_and_alpha_stays() {
        let p3 = ColorProfile::new_display_p3().encode().unwrap();
        let mut rgb = [200u8, 60, 60].repeat(4 * 100);
        to_srgb(&mut rgb, 4, Layout::Rgb, &p3).unwrap();
        assert!(rgb[0] > 205 && rgb[1] < 60, "{:?}", &rgb[..3]);
        assert_eq!(rgb[..3], rgb[rgb.len() - 3..]);
        let mut rgba = [200u8, 60, 60, 77];
        to_srgb(&mut rgba, 1, Layout::Rgba, &p3).unwrap();
        assert_eq!(rgba, [rgb[0], rgb[1], rgb[2], 77]);
        let mut grey = [128u8; 3];
        to_srgb(&mut grey, 1, Layout::Rgb, &p3).unwrap();
        assert!(grey.iter().all(|c| c.abs_diff(128) <= 1), "{grey:?}");
    }

    #[test]
    fn a_broken_profile_changes_nothing() {
        let mut rgb = [1u8, 2, 3];
        assert_eq!(to_srgb(&mut rgb, 1, Layout::Rgb, b"no profile"), None);
        assert_eq!(rgb, [1, 2, 3]);
    }
}
