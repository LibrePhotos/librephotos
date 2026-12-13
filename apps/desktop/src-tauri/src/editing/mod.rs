pub mod develop;
pub mod export;
pub mod finish;
pub mod geometry;
pub mod mathf;
pub mod queue;
pub mod recipe;
pub mod render;
pub mod show;
pub mod source;
pub mod sources;
pub mod spatial;
pub mod tables;

#[cfg(test)]
mod goldens;

use std::hash::{Hash, Hasher};
use std::sync::Arc;

use md5::{Digest, Md5};

use recipe::Recipe;

pub const PIPELINE_VERSION: u32 = 1;

#[derive(Debug, Clone)]
pub struct Edit {
    id: String,
    recipe: Arc<Recipe>,
}

impl Edit {
    pub fn parse(json: &str) -> Result<Edit, String> {
        let recipe = Recipe::parse(json)?;
        let digest = Md5::digest(format!("{PIPELINE_VERSION} {recipe:?}"));
        Ok(Edit {
            id: digest.iter().map(|b| format!("{b:02x}")).collect(),
            recipe: Arc::new(recipe),
        })
    }

    pub fn id(&self) -> &str {
        &self.id
    }

    pub fn recipe(&self) -> &Recipe {
        &self.recipe
    }
}

impl PartialEq for Edit {
    fn eq(&self, other: &Edit) -> bool {
        self.id == other.id
    }
}

impl Eq for Edit {}

impl Hash for Edit {
    fn hash<H: Hasher>(&self, state: &mut H) {
        self.id.hash(state);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_edit_is_known_by_what_it_does_not_by_how_it_is_written() {
        let plain = Edit::parse(r#"{"version":1,"light":{"exposure":0.5}}"#).unwrap();
        let spelled_out = Edit::parse(
            r#"{"light":{"contrast":-0.0,"exposure":0.50},"color":{"saturation":0},"version":1}"#,
        )
        .unwrap();
        let other = Edit::parse(r#"{"version":1,"light":{"exposure":0.6}}"#).unwrap();
        assert_eq!(plain, spelled_out);
        assert_eq!(plain.id(), spelled_out.id());
        assert_ne!(plain, other);
        assert!(Edit::parse(r#"{"version":2}"#).is_err());
    }
}
