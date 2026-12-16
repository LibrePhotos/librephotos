use std::sync::atomic::{AtomicU8, Ordering};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Language {
    En,
    De,
}

static CURRENT: AtomicU8 = AtomicU8::new(0);

impl Language {
    pub fn parse(code: &str) -> Language {
        match code.split(['-', '_']).next().unwrap_or("") {
            "de" => Language::De,
            _ => Language::En,
        }
    }

    pub fn code(self) -> &'static str {
        match self {
            Language::En => "en",
            Language::De => "de",
        }
    }
}

pub fn set_language(language: Language) {
    CURRENT.store(language as u8, Ordering::Relaxed);
}

pub fn language() -> Language {
    match CURRENT.load(Ordering::Relaxed) {
        1 => Language::De,
        _ => Language::En,
    }
}

pub fn tr(en: &'static str, de: &'static str) -> &'static str {
    match language() {
        Language::En => en,
        Language::De => de,
    }
}

pub fn any_language(text: &str, en: &str, de: &str) -> bool {
    text == en || text == de
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_region_or_unknown_code_falls_back_sensibly() {
        assert_eq!(Language::parse("de-AT"), Language::De);
        assert_eq!(Language::parse("de"), Language::De);
        assert_eq!(Language::parse("en-GB"), Language::En);
        assert_eq!(Language::parse("fr"), Language::En);
        assert_eq!(Language::De.code(), "de");
    }
}
