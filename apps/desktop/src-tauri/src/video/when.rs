use jiff::Timestamp;
use jiff::civil::DateTime;
use jiff::tz::TimeZone;

const FORMAT: &str = "%Y-%m-%dT%H:%M:%S";

#[derive(Debug, Clone, PartialEq)]
pub struct When {
    pub local: String,
    pub zone: Option<String>,
}

fn plausible(at: DateTime) -> Option<DateTime> {
    (1900..=2200).contains(&at.year()).then_some(at)
}

fn local_at(seconds: i64, tz: &TimeZone) -> Option<String> {
    let at = Timestamp::from_second(seconds)
        .ok()?
        .to_zoned_datetime(tz.clone());
    plausible(at.datetime()).map(|d| d.strftime(FORMAT).to_string())
}

fn offset_of(rest: &str) -> Option<String> {
    let sign = rest.chars().next().filter(|c| matches!(c, '+' | '-'))?;
    let digits: String = rest[1..].chars().filter(char::is_ascii_digit).collect();
    let (hours, minutes) = match digits.len() {
        2 => (digits.as_str(), "00"),
        4 => digits.split_at(2),
        _ => return None,
    };
    (hours.parse::<u8>().ok()? <= 14 && minutes.parse::<u8>().ok()? < 60)
        .then(|| format!("{sign}{hours}:{minutes}"))
}

pub fn parse(text: &str, tz: &TimeZone) -> Option<When> {
    let text = text.trim();
    let head = text.get(..19)?;
    let mut iso = head.replacen([':', '/'], "-", 2);
    if head.get(4..5) == Some("-") {
        iso = head.to_string();
    }
    let iso = iso.replacen(' ', "T", 1);
    let civil = plausible(DateTime::strptime(FORMAT, &iso).ok()?)?;
    let rest = text
        .get(19..)?
        .trim_start_matches(|c: char| c == '.' || c.is_ascii_digit())
        .trim_start();
    if rest.starts_with(['Z', 'z']) {
        let seconds = TimeZone::UTC.to_timestamp(civil).ok()?.as_second();
        return local_at(seconds, tz).map(|local| When { local, zone: None });
    }
    Some(When {
        local: civil.strftime(FORMAT).to_string(),
        zone: offset_of(rest),
    })
}

const SECONDS_1904_TO_1970: u64 = 2_082_844_800;

pub fn quicktime(seconds: u64, tz: &TimeZone) -> Option<String> {
    if seconds == 0 || seconds == SECONDS_1904_TO_1970 {
        return None;
    }
    let unix = seconds.checked_sub(SECONDS_1904_TO_1970).unwrap_or(seconds);
    local_at(i64::try_from(unix).ok()?, tz)
}

const SECONDS_1970_TO_2001: i64 = 978_307_200;

pub fn matroska(nanoseconds: i64, tz: &TimeZone) -> Option<String> {
    if nanoseconds == 0 {
        return None;
    }
    local_at(
        nanoseconds.div_euclid(1_000_000_000) + SECONDS_1970_TO_2001,
        tz,
    )
}

const MONTHS: [&str; 12] = [
    "jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec",
];

pub fn riff(text: &str, tz: &TimeZone) -> Option<String> {
    if let Some(when) = parse(text, tz) {
        return Some(when.local);
    }
    let words: Vec<&str> = text.split_whitespace().collect();
    let [_, month, day, time, year] = words.get(..5)? else {
        return None;
    };
    let month = MONTHS
        .iter()
        .position(|m| month.eq_ignore_ascii_case(m))
        .map(|i| i + 1)?;
    let day: u8 = day.parse().ok()?;
    parse(&format!("{year}-{month:02}-{day:02}T{time}"), tz).map(|w| w.local)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn berlin() -> TimeZone {
        TimeZone::fixed(jiff::tz::offset(2))
    }

    fn local(text: &str) -> Option<String> {
        parse(text, &berlin()).map(|w| w.local)
    }

    #[test]
    fn keeps_the_local_time_before_an_offset() {
        let apple = parse("2023-05-01T12:34:56-0700", &berlin()).unwrap();
        assert_eq!(apple.local, "2023-05-01T12:34:56");
        assert_eq!(apple.zone.as_deref(), Some("-07:00"));
        let sony = parse("2023-05-01T12:34:56+09:00", &berlin()).unwrap();
        assert_eq!(sony.zone.as_deref(), Some("+09:00"));
        assert_eq!(
            local("2023:05:01 12:34:56"),
            Some("2023-05-01T12:34:56".into())
        );
        assert_eq!(
            local("2023/05/01 12:34:56"),
            Some("2023-05-01T12:34:56".into())
        );
    }

    #[test]
    fn turns_utc_into_the_time_zone_of_the_computer() {
        assert_eq!(
            local("2023-05-01T23:34:56.000Z"),
            Some("2023-05-02T01:34:56".into())
        );
        assert_eq!(
            quicktime(SECONDS_1904_TO_1970 + 1_682_984_096, &berlin()),
            Some("2023-05-02T01:34:56".into())
        );
        assert_eq!(
            quicktime(1_682_984_096, &berlin()),
            Some("2023-05-02T01:34:56".into())
        );
        assert_eq!(
            matroska(
                (1_682_984_096 - SECONDS_1970_TO_2001) * 1_000_000_000,
                &berlin()
            ),
            Some("2023-05-02T01:34:56".into())
        );
    }

    #[test]
    fn refuses_what_is_not_a_date() {
        for text in [
            "",
            "2019",
            "0000:00:00 00:00:00",
            "2023-13-01T00:00:00",
            "2023-02-30T00:00:00",
            "äääääääääääääääääääääää",
            "9999-01-01T00:00:00",
        ] {
            assert_eq!(parse(text, &berlin()), None, "{text}");
        }
        assert_eq!(quicktime(0, &berlin()), None);
        assert_eq!(quicktime(u64::MAX, &berlin()), None);
        assert_eq!(matroska(0, &berlin()), None);
        assert_eq!(
            parse("2023-05-01T12:34:56+9900", &berlin()).unwrap().zone,
            None
        );
    }

    #[test]
    fn reads_the_dates_of_avi_files() {
        assert_eq!(
            riff("Mon Mar 10 15:04:43 2003\n", &berlin()),
            Some("2003-03-10T15:04:43".into())
        );
        assert_eq!(
            riff("2005:08:17 11:42:43", &berlin()),
            Some("2005-08-17T11:42:43".into())
        );
        assert_eq!(riff("yesterday", &berlin()), None);
        assert_eq!(riff("a b c d e", &berlin()), None);
    }
}
