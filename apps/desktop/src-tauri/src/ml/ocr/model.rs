use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::Duration;

use ort::session::Session;
use ort::value::TensorRef;

use super::boxes::{ProbMap, text_area_fraction, text_boxes};
use super::image::{Bgr, Quad, cut_line, resize};
use super::lines::{self, Charset};
use super::{Looked, Page, Rules, Trouble};
use crate::ml::RuntimeFile;
use crate::ml::model::{Loaded, Shapes, environment, open_session};

const MEAN: [f32; 3] = [0.485, 0.456, 0.406];
const STD: [f32; 3] = [0.229, 0.224, 0.225];
const TOO_MANY_ERRORS: usize = 3;

struct Sessions {
    det: Session,
    rec: Session,
    charset: Charset,
}

pub struct Reader {
    dir: PathBuf,
    runtime: Option<RuntimeFile>,
    rules: Rules,
    sessions: Mutex<Option<Loaded<Sessions>>>,
    errors_in_a_row: AtomicUsize,
}

pub fn detector_size(width: usize, height: usize, max_side: usize) -> (usize, usize) {
    const MULTIPLE: usize = 32;
    let longest = width.max(height);
    let ratio = if longest > max_side {
        max_side as f64 / longest as f64
    } else {
        1.0
    };
    let fit = |side: usize| {
        let side = (side as f64 * ratio).round_ties_even().max(1.0) as usize;
        side.div_ceil(MULTIPLE) * MULTIPLE
    };
    (fit(width), fit(height))
}

impl Sessions {
    fn open(dir: &Path, runtime: Option<&RuntimeFile>) -> Result<Sessions, String> {
        let env = environment(runtime)?;
        let det = open_session(&env, &dir.join("det.onnx"), Shapes::Varying)?;
        let rec = open_session(&env, &dir.join("rec.onnx"), Shapes::Varying)?;
        let classes = rec
            .outputs()
            .first()
            .and_then(|o| o.dtype().tensor_shape())
            .and_then(|s| s.last().copied())
            .and_then(|n| usize::try_from(n).ok())
            .ok_or("the recognition model has no fixed number of characters")?;
        let charset = Charset::for_classes(classes)?;
        Ok(Sessions { det, rec, charset })
    }

    fn find(&mut self, picture: &Bgr, rules: &Rules) -> Result<Vec<Quad>, String> {
        let (width, height) = detector_size(picture.width, picture.height, rules.max_side);
        let small = resize(picture, width, height);
        let mut input = vec![0f32; width * height * 3];
        for (i, px) in small.data.as_chunks::<3>().0.iter().enumerate() {
            for c in 0..3 {
                input[c * width * height + i] = (f32::from(px[c]) / 255.0 - MEAN[c]) / STD[c];
            }
        }
        let tensor = TensorRef::from_array_view(([1, 3, height, width], &input[..]))
            .map_err(|e| e.to_string())?;
        let result = self
            .det
            .run(ort::inputs![tensor])
            .map_err(|e| e.to_string())?;
        let (_, values) = result[0]
            .try_extract_tensor::<f32>()
            .map_err(|e| e.to_string())?;
        if values.len() != width * height {
            return Err(format!("the model answered {} values", values.len()));
        }
        let map = ProbMap {
            width,
            height,
            values,
        };
        Ok(text_boxes(
            &map,
            &rules.boxes,
            picture.width,
            picture.height,
        ))
    }

    fn read(&mut self, lines: &[Bgr]) -> Result<Vec<(String, f64)>, String> {
        let width = lines::batch_width(lines);
        let size = lines::CHANNELS * lines::LINE_HEIGHT * width;
        let mut input = vec![0f32; size * lines.len()];
        for (line, room) in lines.iter().zip(input.chunks_exact_mut(size)) {
            lines::lay_in(line, width, room);
        }
        let shape = [lines.len(), lines::CHANNELS, lines::LINE_HEIGHT, width];
        let tensor =
            TensorRef::from_array_view((shape, &input[..])).map_err(|e| e.to_string())?;
        let result = self
            .rec
            .run(ort::inputs![tensor])
            .map_err(|e| e.to_string())?;
        let (_, values) = result[0]
            .try_extract_tensor::<f32>()
            .map_err(|e| e.to_string())?;
        let each = values.len() / lines.len();
        if each == 0 || !each.is_multiple_of(self.charset.classes()) {
            return Err(format!("the model answered {} values", values.len()));
        }
        Ok(values
            .chunks_exact(each)
            .map(|steps| self.charset.decode(steps))
            .collect())
    }
}

fn read_page(
    sessions: &mut Sessions,
    picture: &Bgr,
    rules: &Rules,
    stopped: &dyn Fn() -> bool,
) -> Result<Option<Page>, String> {
    let boxes = sessions.find(picture, rules)?;
    let mut read: Vec<Option<(Quad, String, f64)>> = vec![None; boxes.len()];
    for batch in lines::quad_batches(&boxes) {
        if stopped() {
            return Ok(None);
        }
        let cut: Vec<Bgr> = batch
            .iter()
            .map(|&i| cut_line(picture, &boxes[i]))
            .collect();
        for (&i, (text, sure)) in batch.iter().zip(sessions.read(&cut)?) {
            read[i] = Some((boxes[i], text, sure));
        }
    }
    let blocks = lines::blocks(read.into_iter().flatten().collect(), rules.least_sure);
    Ok(Some(Page {
        width: picture.width,
        height: picture.height,
        blocks: lines::reading_order(blocks),
        text_area: text_area_fraction(&boxes, picture.width, picture.height),
    }))
}

impl Reader {
    pub fn new(dir: PathBuf, runtime: Option<RuntimeFile>, rules: Rules) -> Reader {
        Reader {
            dir,
            runtime,
            rules,
            sessions: Mutex::new(None),
            errors_in_a_row: AtomicUsize::new(0),
        }
    }

    pub fn read(&self, picture: &Bgr, stopped: &dyn Fn() -> bool) -> Looked {
        let mut slot = self.sessions.lock().unwrap_or_else(|e| e.into_inner());
        if slot.is_none() {
            let sessions =
                Sessions::open(&self.dir, self.runtime.as_ref()).map_err(Trouble::Model)?;
            *slot = Some(Loaded::new(sessions));
        }
        let Some(loaded) = slot.as_mut() else {
            return Err(Trouble::Stopped);
        };
        match read_page(loaded.take_up(), picture, &self.rules, stopped) {
            Ok(Some(page)) => {
                self.errors_in_a_row.store(0, Ordering::Relaxed);
                Ok(page)
            }
            Ok(None) => Err(Trouble::Stopped),
            Err(e) => {
                *slot = None;
                if self.errors_in_a_row.fetch_add(1, Ordering::Relaxed) + 1 < TOO_MANY_ERRORS {
                    return Err(Trouble::Picture);
                }
                self.errors_in_a_row.store(0, Ordering::Relaxed);
                Err(Trouble::Model(e))
            }
        }
    }

    pub fn unload(&self) {
        *self.sessions.lock().unwrap_or_else(|e| e.into_inner()) = None;
    }

    pub fn unload_idle(&self, after: Duration) {
        if let Ok(mut slot) = self.sessions.try_lock()
            && slot.as_ref().is_some_and(|l| l.idle(after))
        {
            *slot = None;
        }
    }
}
