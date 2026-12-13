use std::collections::{HashMap, HashSet};
use std::sync::Mutex;

use super::Outcome;

const TOO_MANY: usize = 3;

#[derive(Debug, Clone, PartialEq)]
pub enum Trouble {
    Stopped,
    Model(String),
    Picture(String),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Verdict {
    TryAgain,
    GiveUpPicture,
    ModelBroken,
}

#[derive(Default)]
struct Attempts {
    failed: usize,
    others_worked: bool,
}

#[derive(Default)]
struct Seen {
    since_success: HashSet<String>,
    pictures: HashMap<String, Attempts>,
}

#[derive(Default)]
pub struct Failures(Mutex<Seen>);

impl Failures {
    pub fn worked(&self, path: &str) {
        let mut seen = self.0.lock().unwrap_or_else(|e| e.into_inner());
        seen.since_success.clear();
        seen.pictures.remove(path);
        for attempts in seen.pictures.values_mut() {
            attempts.others_worked = true;
        }
    }

    pub fn failed(&self, path: &str) -> Verdict {
        let mut seen = self.0.lock().unwrap_or_else(|e| e.into_inner());
        seen.since_success.insert(path.to_string());
        if seen.since_success.len() >= TOO_MANY {
            *seen = Seen::default();
            return Verdict::ModelBroken;
        }
        let attempts = seen.pictures.entry(path.to_string()).or_default();
        attempts.failed += 1;
        if attempts.failed < TOO_MANY || !attempts.others_worked {
            return Verdict::TryAgain;
        }
        seen.pictures.remove(path);
        Verdict::GiveUpPicture
    }

    pub fn outcome(&self, path: &str, error: String) -> Result<Outcome, String> {
        match self.failed(path) {
            Verdict::TryAgain => Ok(Outcome::Retry),
            Verdict::GiveUpPicture => Ok(Outcome::Failed),
            Verdict::ModelBroken => Err(error),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{Failures, Verdict};

    #[test]
    fn one_bad_picture_never_breaks_the_model() {
        let failures = Failures::default();
        for _ in 0..10 {
            assert_eq!(failures.failed("bad"), Verdict::TryAgain);
        }
        failures.worked("good");
        assert_eq!(failures.failed("bad"), Verdict::GiveUpPicture);
        assert_eq!(failures.failed("bad"), Verdict::TryAgain);
    }

    #[test]
    fn three_pictures_in_a_row_break_the_model() {
        let failures = Failures::default();
        assert_eq!(failures.failed("a"), Verdict::TryAgain);
        assert_eq!(failures.failed("b"), Verdict::TryAgain);
        failures.worked("c");
        assert_eq!(failures.failed("a"), Verdict::TryAgain);
        assert_eq!(failures.failed("b"), Verdict::TryAgain);
        assert_eq!(failures.failed("d"), Verdict::ModelBroken);
        assert_eq!(failures.failed("a"), Verdict::TryAgain);
    }

    #[test]
    fn a_picture_that_works_again_starts_over() {
        let failures = Failures::default();
        assert_eq!(failures.failed("a"), Verdict::TryAgain);
        failures.worked("b");
        assert_eq!(failures.failed("a"), Verdict::TryAgain);
        failures.worked("a");
        assert_eq!(failures.failed("a"), Verdict::TryAgain);
    }
}
