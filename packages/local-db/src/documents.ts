export type DocumentFacts = { text: string | null; textArea: number | null; things: readonly string[] };

const DENSE_TEXT_AREA = 0.18;
const DENSE_TEXT_CHARS = 40;
const MODERATE_TEXT_AREA = 0.08;
const MODERATE_TEXT_CHARS = 20;

const STRONG_THINGS: ReadonlySet<string> = new Set(["receipt", "document", "invoice", "business card", "identity document", "book page"]);
const WEAK_THINGS: ReadonlySet<string> = new Set(["ticket", "menu", "whiteboard", "handwritten note"]);

const AMOUNT = "\\p{Nd}(?:[\\p{Nd}.,]*\\p{Nd})?";
const CURRENCY = "[$€£¥₹₩₽]";
const PRICE = new RegExp(`${CURRENCY}\\s?${AMOUNT}|${AMOUNT}\\s?${CURRENCY}`, "u");
const TOTAL = /(?<![\p{L}\p{N}_])(?:TOTAL|SUBTOTAL|SUMME|GESAMT|MWST|TVA|IVA|TOTAAL|ИТОГО)(?![\p{L}\p{N}_])|合計|小計/iu;

export function isDocument(f: DocumentFacts): boolean {
  const things = f.things.map((t) => t.toLowerCase());
  if (things.some((t) => STRONG_THINGS.has(t))) return true;
  const text = f.text ?? "";
  const chars = [...text.replace(/\s+/g, "")].length;
  const area = f.textArea ?? 0;
  const dense = area >= DENSE_TEXT_AREA && chars >= DENSE_TEXT_CHARS;
  const moderate = !dense && area >= MODERATE_TEXT_AREA && chars >= MODERATE_TEXT_CHARS;
  const receipt = PRICE.test(text) && TOTAL.test(text);
  const weak = things.some((t) => WEAK_THINGS.has(t));
  return [dense, moderate, receipt, weak].filter(Boolean).length >= 2;
}
