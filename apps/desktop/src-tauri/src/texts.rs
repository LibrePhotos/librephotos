use std::sync::atomic::{AtomicU8, Ordering};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Language {
    En,
    De,
    Fr,
}

static CURRENT: AtomicU8 = AtomicU8::new(0);

impl Language {
    pub fn parse(code: &str) -> Language {
        match code.split(['-', '_']).next().unwrap_or("") {
            "de" => Language::De,
            "fr" => Language::Fr,
            _ => Language::En,
        }
    }

    pub fn code(self) -> &'static str {
        match self {
            Language::En => "en",
            Language::De => "de",
            Language::Fr => "fr",
        }
    }
}

pub fn set_language(language: Language) {
    CURRENT.store(language as u8, Ordering::Relaxed);
}

pub fn language() -> Language {
    match CURRENT.load(Ordering::Relaxed) {
        1 => Language::De,
        2 => Language::Fr,
        _ => Language::En,
    }
}

pub fn tr(en: &'static str, de: &'static str, fr: &'static str) -> &'static str {
    match language() {
        Language::En => en,
        Language::De => de,
        Language::Fr => fr,
    }
}

pub fn any_language(text: &str, en: &str, de: &str, fr: &str) -> bool {
    text == en || text == de || text == fr
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_region_or_unknown_code_falls_back_sensibly() {
        assert_eq!(Language::parse("de-AT"), Language::De);
        assert_eq!(Language::parse("de"), Language::De);
        assert_eq!(Language::parse("en-GB"), Language::En);
        assert_eq!(Language::parse("fr-CA"), Language::Fr);
        assert_eq!(Language::parse("it"), Language::En);
        assert_eq!(Language::De.code(), "de");
        assert_eq!(Language::Fr.code(), "fr");
    }
}
