pub mod boxes;
#[cfg(test)]
mod goldens;
pub mod image;
pub mod lines;
#[cfg(ml_runtime)]
pub mod model;

use std::path::Path;
use std::sync::Arc;

use serde::{Deserialize, Serialize};
use tauri::State;

use super::failures::{Failures, Trouble};
use super::manifest::Pack;
use super::{Ml, Outcome, TEXT_IN_PICTURES, look_at, on_battery};
use crate::texts::tr;
use boxes::BoxRules;
use image::Bgr;
use lines::Block;

pub const MAX_TEXT_CHARS: usize = 20_000;
pub const MAX_BLOCKS: usize = 500;
const MAX_INPUT_PIXELS: u64 = 40_000_000;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Rules {
    pub boxes: BoxRules,
    pub max_side: usize,
    pub least_sure: f64,
}

impl Rules {
    pub fn of(pack: Option<&Pack>) -> Rules {
        let setting =
            |key: &str, fallback: f64| pack.and_then(|p| p.setting_f64(key)).unwrap_or(fallback);
        Rules {
            boxes: BoxRules {
                thresh: setting("thresh", 0.2) as f32,
                box_thresh: setting("boxThresh", 0.45),
                unclip_ratio: setting("unclipRatio", 1.4),
                max_candidates: setting("maxCandidates", 3000.0) as usize,
            },
            max_side: setting("maxSide", 1600.0) as usize,
            least_sure: setting("minConfidence", 0.6),
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct Page {
    pub width: usize,
    pub height: usize,
    pub blocks: Vec<Block>,
    pub text_area: f64,
}

#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct PlacedBlock {
    pub text: String,
    #[serde(rename = "box")]
    pub quad: [[f64; 2]; 4],
}

#[derive(Serialize, Debug, Clone, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct Found {
    pub text: String,
    pub blocks: Vec<PlacedBlock>,
    pub text_area: f64,
}

fn share(at: i32, whole: f64) -> f64 {
    (f64::from(at) / whole * 1e5).round() / 1e5
}

impl Page {
    pub fn text(&self) -> String {
        let lines: Vec<&str> = self.blocks.iter().map(|b| b.text.as_str()).collect();
        lines.join("\n")
    }

    pub fn found(&self) -> Found {
        let (w, h) = (self.width.max(1) as f64, self.height.max(1) as f64);
        Found {
            text: self.text().chars().take(MAX_TEXT_CHARS).collect(),
            blocks: self
                .blocks
                .iter()
                .take(MAX_BLOCKS)
                .map(|b| PlacedBlock {
                    text: b.text.clone(),
                    quad: b.quad.map(|[x, y]| [share(x, w), share(y, h)]),
                })
                .collect(),
            text_area: self.text_area,
        }
    }
}

pub fn picture(path: &Path) -> Result<Bgr, String> {
    crate::decode::pixels_up_to(path, MAX_INPUT_PIXELS).map(Bgr::from_pixels)
}

pub fn turned_off() -> &'static str {
    tr(
        "Text in pictures was turned off",
        "Text in Bildern wurde ausgeschaltet",
        "Le texte dans les images a été désactivé",
    )
}

#[derive(Deserialize, Debug, Clone)]
pub struct ReadItem {
    pub id: String,
    pub path: String,
}

#[derive(Serialize, Debug, Clone)]
pub struct ReadResult {
    pub id: String,
    pub outcome: Outcome,
    pub found: Option<Found>,
}

#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ReadReply {
    pub on_battery: bool,
    pub results: Vec<ReadResult>,
}

type Looked = Result<Page, Trouble>;

fn read_all(
    items: Vec<ReadItem>,
    failures: &Failures,
    read: &(dyn Fn(&Bgr) -> Looked + Sync),
) -> Result<Vec<ReadResult>, String> {
    let look = |path: &Path| picture(path).map(|p| read(&p));
    items
        .into_iter()
        .map(|item| {
            let (outcome, found) = match look_at(Path::new(&item.path), &look) {
                Ok(Ok(page)) => {
                    failures.worked(&item.path);
                    (Outcome::Done, Some(page.found()))
                }
                Ok(Err(Trouble::Picture(e))) => (failures.outcome(&item.path, e)?, None),
                Ok(Err(Trouble::Stopped)) => return Err(turned_off().into()),
                Ok(Err(Trouble::Model(e))) => return Err(e),
                Err(outcome) => (outcome, None),
            };
            Ok(ReadResult {
                id: item.id,
                outcome,
                found,
            })
        })
        .collect()
}

fn ready(ml: &Ml) -> Result<(), String> {
    if ml.packs.is_ready(TEXT_IN_PICTURES) && super::runtime_available() {
        Ok(())
    } else {
        Err(tr(
            "Text in pictures is not ready yet",
            "Text in Bildern ist noch nicht bereit",
            "Le texte dans les images n’est pas encore prêt",
        )
        .into())
    }
}

#[cfg(ml_runtime)]
fn read_picture(ml: &Ml, picture: &Bgr) -> Looked {
    ml.reader.read(picture, &|| ml.text_gate.stopped())
}

#[cfg(not(ml_runtime))]
fn read_picture(_ml: &Ml, _picture: &Bgr) -> Looked {
    Err(Trouble::Model("no runtime".into()))
}

#[tauri::command]
pub fn text_model(ml: State<'_, Arc<Ml>>) -> String {
    ml.packs
        .manifest()
        .pack(TEXT_IN_PICTURES)
        .and_then(|p| p.setting_str("model"))
        .unwrap_or("ppocrv6_small")
        .to_string()
}

#[tauri::command]
pub async fn text_read(ml: State<'_, Arc<Ml>>, items: Vec<ReadItem>) -> Result<ReadReply, String> {
    let ml = ml.inner().clone();
    crate::blocking(move || {
        ml.text_gate.work(|| {
            ready(&ml)?;
            let results = read_all(items, &ml.text_failures, &|picture| {
                read_picture(&ml, picture)
            })?;
            Ok(ReadReply {
                on_battery: on_battery(),
                results,
            })
        })
    })
    .await
}

#[tauri::command]
pub async fn text_release(ml: State<'_, Arc<Ml>>) -> Result<(), String> {
    let ml = ml.inner().clone();
    crate::blocking(move || {
        ml.text_gate.stop(|| ml.release_reader());
        Ok(())
    })
    .await
}
