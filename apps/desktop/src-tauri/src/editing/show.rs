use std::path::Path;

use super::geometry::output_size;
use super::queue::Key;
use super::recipe::Recipe;
use super::render::{Cancel, render};
use super::source::{self, Loaded};
use crate::decode::RenderError;
use crate::pixels::{Encoded, Pixels, fit};
use crate::request::{Kind, THUMB_EDGE};

const THUMB_RENDER_EDGE: u32 = 1280;
const SHOWN_QUALITY: u8 = 90;

pub fn rendered(
    path: &Path,
    recipe: &Recipe,
    within: Option<(u32, u32)>,
    cancel: &Cancel,
) -> Result<Pixels, String> {
    let full = source::full_size(path)?;
    let (width, height) = output_size(&recipe.geometry, full, None);
    let target = within.map(|(w, h)| {
        let (w, h) = fit(width, height, w, h);
        w.max(h)
    });
    let source_edge = target.and_then(|edge| {
        let long = f64::from(full.0.max(full.1));
        let wanted = (long * f64::from(edge) / f64::from(width.max(height))).ceil();
        (wanted < long).then_some(wanted as u32)
    });
    let Loaded { source, .. } = source::load(path, source_edge)?;
    if cancel.requested() {
        return Err("cancelled".into());
    }
    let picture = render(source, recipe, target, cancel).map_err(|_| "cancelled")?;
    Ok(source::rgb_pixels(picture))
}

pub fn render_key(key: &Key, cancel: &Cancel) -> Result<Encoded, RenderError> {
    let within = match key.kind {
        Kind::Thumb => Some((THUMB_RENDER_EDGE, THUMB_RENDER_EDGE)),
        Kind::Screen => Some((key.w, key.h)),
        Kind::Full => None,
    };
    rendered(&key.path, key.edit.recipe(), within, cancel)
        .and_then(|pixels| match key.kind {
            Kind::Thumb => pixels.fit_into(THUMB_EDGE, THUMB_EDGE),
            _ => Ok(pixels),
        })
        .and_then(|pixels| pixels.encode_jpeg(SHOWN_QUALITY))
        .map_err(RenderError::Failed)
}
