import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
OUT = ROOT / "apps/desktop/src-tauri/tests/clip-tokens/fixture.json"
CONTEXT = 77
WORD_END = "</w>"

CASES = [
    "",
    "   ",
    "a photo of a dog.",
    "Hello, World!!",
    "  two   spaces\tand\na line break\u00a0here  ",
    "Zürich café CRÈME brûlée",
    "Cafe\u0301 and Cafe\u0301s, A\u030angstro\u0308m",
    "ÀÉÎÕÜ ß ẞ straße STRASSE",
    "Łódź, Đà Nẵng, İstanbul, ISPARTA ılık",
    "ΟΔΟΣ ΣΊΣΥΦΟΣ οδός",
    "Москва в ноябре, Київ",
    "שלום עולם",
    "صورة قطة على الشاطئ",
    "नमस्ते दुनिया",
    "สวัสดีชาวโลก",
    "東京タワー",
    "富士山の夜明け、カメラ",
    "北京的猫在沙滩上",
    "서울의 밤",
    "猫と dog と 2 匹",
    "𠮷野家",
    "🐶",
    "dog 🐕 on a beach 🏖️!",
    "👨‍👩‍👧‍👦 family 👋🏽",
    "🇩🇪🇯🇵 flags",
    "😀😀😀",
    "2023",
    "it's 2023 and we're 100% ready",
    "1,234.56 € or $7",
    "IMG_20230814_173205.jpg",
    "f/2.8 1/250s ISO 400",
    "½ ² Ⅷ ① ٣٤ ४२",
    "I'm you're he's she'd we'll they've don't",
    "DON'T I'LL 'S 'Twas 'n' rock'n'roll",
    "it’s the dog’s",
    "'''quoted''' \"double\"",
    "fish &amp; chips",
    "fish &amp;amp; chips",
    "fish &amp;amp;amp; chips",
    "a &lt;b&gt; &quot;c&quot; &#39;d&#x27; &apos;e&apos;",
    "caf&eacute; &Uuml;ber &szlig; &euro;5 &copy; 2023",
    "&nbsp;dog&nbsp;&nbsp;beach&hellip;&mdash;sunset&rsquo;s",
    "&#128054; &#x1F436; &#x4e2d;",
    "&amp no semicolon &copy2023 &notit;",
    "AT&T Q&A & &; &unknown; &#; &#x;",
    "!!! ??? ... --- ***",
    "#sunset @home foo_bar foo-bar",
    "C++ C# .NET",
    "http://example.com/a?b=c&d=e",
    "~`!@#$%^&*()-_=+[]{}\\|;:'\",.<>/?",
    "zero\u200bwidth \ufeffbom soft\u00adhyphen",
    "\u0001control\u007f",
    "supercalifragilisticexpialidocious",
    "Donaudampfschifffahrtsgesellschaftskapitän",
    "qzxjvkwpq",
    "<|startoftext|>",
    "a <|endoftext|> b",
    "<|STARTOFTEXT|> dog <|ENDOFTEXT|>",
    "x" * 80,
    "dog " * 74,
    "dog " * 75,
    "dog " * 76,
    "a very long caption about a dog on a beach at sunset, " * 12,
    "東京タワーの夜景を撮影した写真です。" * 8,
    "🐶" * 90,
    "1234567890" * 10,
]


def reachable(tokenizer, texts):
    words = {
        piece
        for text in texts
        for piece, _ in tokenizer.pre_tokenizer.pre_tokenize_str(
            tokenizer.normalizer.normalize_str(text)
        )
    }
    parts = set()
    for word in words:
        chars = [*word[:-1], word[-1] + WORD_END]
        for start in range(len(chars)):
            for end in range(start + 1, len(chars) + 1):
                parts.add("".join(chars[start:end]))
    return parts


def main(path):
    sys.path.insert(0, str(ROOT / "apps/backend"))
    import html

    from service.tags.openclip.openclip import ClipTokenizer

    server = ClipTokenizer(path, CONTEXT)
    full = json.loads(Path(path).read_text(encoding="utf-8"))
    parts = reachable(server.tokenizer, [html.unescape(html.unescape(t)) for t in CASES])
    special = {added["content"] for added in full["added_tokens"]}
    model = full["model"]
    cases = []
    for text, row in zip(CASES, server(CASES).tolist(), strict=True):
        while row[-1] == 0:
            row.pop()
        cases.append({"text": text, "ids": row})
    fixture = {
        "context": CONTEXT,
        "cases": cases,
        "tokenizer": {
            "added_tokens": full["added_tokens"],
            "model": {
                "end_of_word_suffix": model["end_of_word_suffix"],
                "unk_token": model["unk_token"],
                "vocab": [[t, i] for t, i in model["vocab"].items() if t in parts or t in special],
                "merges": [m for m in model["merges"] if m.replace(" ", "") in parts],
            },
        },
    }
    lines = [f'    {json.dumps(c, ensure_ascii=True)}' for c in cases]
    body = json.dumps(fixture["tokenizer"], ensure_ascii=True)
    OUT.write_text(
        f'{{\n  "context": {CONTEXT},\n  "cases": [\n' + ",\n".join(lines) + f'\n  ],\n  "tokenizer": {body}\n}}\n',
        encoding="utf-8",
        newline="\n",
    )
    print(f"{len(cases)} cases, {len(fixture['tokenizer']['model']['vocab'])} tokens -> {OUT}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("usage, in the backend's environment: generate.py <openclip_vitb32/tokenizer.json>")
    main(sys.argv[1])
