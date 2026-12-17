import ast
import json
import os
import string
import sys
from unittest.mock import patch

from django.test import SimpleTestCase

from api.tests.infra.deploy_files import BACKEND_ROOT, REPO_ROOT
from librephotos import app_texts
from librephotos.app_texts import ENGLISH, Text, best_match, catalog, languages

SOURCES = ("librephotos", "api/updates", "api/views")
INSTALLER = "installer."
KEY_MAKERS = ("Text", "notice")
WEB_LOCALES = REPO_ROOT / "apps" / "frontend" / "src" / "locales"
FORMAL = (" Sie ", " Ihr ", " Ihre ", " Ihnen ")


def placeholders(template):
    return {name for _, name, _, _ in string.Formatter().parse(template) if name}


def literal_keys(call):
    argument = call.args[0] if call.args else None
    if isinstance(argument, ast.Constant):
        yield argument.value
    elif isinstance(argument, ast.IfExp):
        yield from (
            part.value
            for part in (argument.body, argument.orelse)
            if isinstance(part, ast.Constant)
        )


def used_keys():
    keys, prefixes = set(), {INSTALLER}
    for folder in SOURCES:
        for path in (BACKEND_ROOT / folder).rglob("*.py"):
            tree = ast.parse(path.read_text(encoding="utf-8"))
            for node in ast.walk(tree):
                name = getattr(node, "func", None)
                called = getattr(name, "id", getattr(name, "attr", None))
                if not isinstance(node, ast.Call) or called not in KEY_MAKERS:
                    continue
                if node.args and isinstance(node.args[0], ast.JoinedStr):
                    first = node.args[0].values[0]
                    if isinstance(first, ast.Constant):
                        prefixes.add(first.value)
                for key in literal_keys(node):
                    if called == "notice":
                        keys |= {f"{key}.title", f"{key}.text"}
                    else:
                        keys.add(key)
    return keys, prefixes


class CatalogTest(SimpleTestCase):
    def test_english_german_and_french_ship(self):
        self.assertLessEqual({"de", "fr", ENGLISH}, set(languages()))

    def test_every_text_the_code_shows_exists_and_is_used(self):
        keys, prefixes = used_keys()
        english = set(catalog(ENGLISH))
        self.assertEqual(sorted(keys - english), [])
        unused = {
            key
            for key in english - keys
            if not any(key.startswith(prefix) for prefix in prefixes)
        }
        self.assertEqual(sorted(unused), [])

    def test_a_translation_keeps_the_keys_and_the_placeholders(self):
        english = catalog(ENGLISH)
        for language in languages():
            for key, template in catalog(language).items():
                with self.subTest(language=language, key=key):
                    self.assertIn(key, english)
                    self.assertEqual(placeholders(template), placeholders(english[key]))
                    self.assertNotIn("—", template)

    def test_german_is_complete_and_says_du(self):
        german = catalog("de")
        self.assertEqual(sorted(set(catalog(ENGLISH)) - set(german)), [])
        for key, template in german.items():
            with self.subTest(key=key):
                self.assertFalse([word for word in FORMAL if word in f" {template} "])

    def test_french_is_complete(self):
        self.assertEqual(sorted(set(catalog(ENGLISH)) - set(catalog("fr"))), [])

    def test_the_files_have_plain_line_ends(self):
        for path in app_texts.FOLDER.glob("*.json"):
            data = path.read_bytes()
            self.assertNotIn(b"\r", data)
            self.assertIsInstance(json.loads(data), dict)


class TextTest(SimpleTestCase):
    def test_the_log_is_english_and_the_screen_speaks_the_language(self):
        text = Text("status.database_update").format(done=3, total=7)
        with patch.object(app_texts._chosen, "language", "de"):
            self.assertEqual(text.shown, "Datenbank wird aktualisiert (3 von 7)")
            self.assertEqual(str(text), "Updating the database (3 of 7)")

    def test_texts_inside_texts_follow(self):
        inner = Text("message.service_port").format(port=1, service="x")
        outer = Text("message.service_ports").format(
            listing=(inner, inner), example="A=1", system="Windows"
        )
        self.assertIn(
            "Port 1 (x): ein anderes Programm\nPort 1 (x)", outer.in_language("de")
        )

    def test_braces_in_a_value_are_only_text(self):
        text = Text("message.unexpected").format(
            message=Text("message.step_failed"), error="{x} {0}"
        )
        self.assertIn("{x} {0}", str(text))

    def test_a_missing_translation_is_english(self):
        catalogs = {"xx": {}, ENGLISH: catalog(ENGLISH)}
        with patch.object(app_texts, "catalog", catalogs.get):
            self.assertEqual(Text("menu.help").in_language("xx"), "Help")


class LanguageTest(SimpleTestCase):
    def test_the_closest_language_wins(self):
        for wanted, found in (
            (["de-DE"], "de"),
            (["de_AT.UTF-8"], "de"),
            (["DE"], "de"),
            (["fr-FR", "de-CH"], "fr"),
            (["it-IT", "de-CH"], "de"),
            (["en-GB", "de"], "en"),
            (["C"], "en"),
            ([], "en"),
        ):
            with self.subTest(wanted=wanted):
                self.assertEqual(best_match(wanted), found)

    def test_a_language_with_a_region_or_a_script_is_found(self):
        for names in (("en", "pt-BR", "zh-Hans"), ("en", "pt_BR", "zh_Hans")):
            portuguese, chinese = names[1:]
            for wanted, found in (
                ("pt-BR", portuguese),
                ("pt_BR", portuguese),
                ("pt-PT", "en"),
                ("zh-Hans-DE", chinese),
                ("zh_CN", chinese),
                ("zh_TW", "en"),
            ):
                with (
                    self.subTest(names=names, wanted=wanted),
                    patch.object(app_texts, "languages", return_value=names),
                ):
                    self.assertEqual(best_match([wanted]), found)

    def test_a_program_that_never_asks_speaks_english(self):
        self.assertEqual(app_texts.language(), ENGLISH)

    def test_the_computer_is_asked_once(self):
        with (
            patch.object(app_texts, "_chosen", app_texts._Chosen()),
            patch.object(
                app_texts, "computer_languages", return_value=["de-DE"]
            ) as asked,
        ):
            app_texts.follow_computer()
            self.assertEqual(app_texts.language(), "de")
            self.assertEqual(app_texts.language(), "de")
        asked.assert_called_once_with()

    def test_a_given_language_wins_over_the_computers(self):
        with patch.dict(os.environ, {app_texts.LANGUAGE_ENV: "de"}):
            self.assertEqual(app_texts.computer_languages(), ["de"])

    def test_windows_says_its_display_language(self):
        if sys.platform != "win32":
            self.assertEqual(app_texts._windows_languages(), [])
            return
        for language_id, name in ((0x0407, "de_DE"), (0x0C07, "de_AT")):
            with patch(
                "ctypes.windll.kernel32.GetUserDefaultUILanguage",
                return_value=language_id,
            ):
                self.assertEqual(app_texts._windows_languages(), [name])
