from __future__ import annotations

import functools
import json
import locale
import sys
from collections.abc import Iterator, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path

from librephotos.env import env_str

ENGLISH = "en"
LANGUAGE_ENV = "LIBREPHOTOS_LANGUAGE"
FOLDER = Path(__file__).resolve().parents[1] / "app_texts"


def _flat(tree: Mapping[str, object], prefix: str = "") -> Iterator[tuple[str, str]]:
    for name, value in tree.items():
        if isinstance(value, dict):
            yield from _flat(value, f"{prefix}{name}.")
        else:
            yield f"{prefix}{name}", str(value)


@functools.cache
def languages() -> tuple[str, ...]:
    return tuple(sorted(path.stem for path in FOLDER.glob("*.json")))


@functools.cache
def catalog(language: str) -> Mapping[str, str]:
    with open(FOLDER / f"{language}.json", encoding="utf-8") as handle:
        return dict(_flat(json.load(handle)))


@dataclass(frozen=True)
class Text:
    key: str
    values: tuple[tuple[str, object], ...] = ()

    def format(self, **values: object) -> Text:
        return Text(self.key, (*self.values, *values.items()))

    def in_language(self, language: str) -> str:
        template = catalog(language).get(self.key) or catalog(ENGLISH)[self.key]
        return template.format(
            **{name: _filled(value, language) for name, value in self.values}
        )

    def __str__(self) -> str:
        return self.in_language(ENGLISH)

    @property
    def shown(self) -> str:
        return self.in_language(language())


def _filled(value: object, language: str) -> object:
    if isinstance(value, Text):
        return value.in_language(language)
    if isinstance(value, tuple):
        return "\n".join(str(_filled(line, language)) for line in value)
    return value


Notice = tuple[Text, Text]
CHINESE_SCRIPTS = {
    "zh_cn": "zh_hans",
    "zh_sg": "zh_hans",
    "zh_hk": "zh_hant",
    "zh_mo": "zh_hant",
    "zh_tw": "zh_hant",
}


def notice(key: str) -> Notice:
    return Text(f"{key}.title"), Text(f"{key}.text")


def _plain(tag: str) -> str:
    return tag.partition(".")[0].replace("-", "_").lower()


def best_match(wanted: Sequence[str]) -> str:
    known = {_plain(name): name for name in languages()}
    for tag in wanted:
        plain = _plain(tag)
        parts = CHINESE_SCRIPTS.get(plain, plain).split("_")
        while parts:
            found = known.get("_".join(parts))
            if found is not None:
                return found
            parts.pop()
    return ENGLISH


def _windows_languages() -> list[str]:
    if sys.platform != "win32":
        return []
    import ctypes

    language_id = ctypes.windll.kernel32.GetUserDefaultUILanguage()
    name = locale.windows_locale.get(language_id & 0xFFFF)
    return [name] if name else []


def _mac_languages() -> list[str]:
    if sys.platform != "darwin":
        return []
    from Foundation import NSLocale

    return [str(tag) for tag in NSLocale.preferredLanguages()]


def computer_languages() -> list[str]:
    asked = env_str(LANGUAGE_ENV)
    if asked:
        return [asked]
    return _windows_languages() or _mac_languages()


@dataclass
class _Chosen:
    language: str | None = ENGLISH


_chosen = _Chosen()


def follow_computer() -> None:
    _chosen.language = None


def language() -> str:
    if _chosen.language is None:
        _chosen.language = best_match(computer_languages())
    return _chosen.language
