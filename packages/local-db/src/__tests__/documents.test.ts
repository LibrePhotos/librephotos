import { isDocument } from "../documents";

const DENSE = "The quick brown fox jumps over the lazy dog and then keeps on running.";
const SHORT = "Twenty five chars here!";

const classify = (text: string | null, textArea: number | null, ...things: string[]) => isDocument({ text, textArea, things });

describe("the server's document rules", () => {
  it("needs evidence", () => {
    expect(classify(null, null)).toBe(false);
    expect(classify("", 0)).toBe(false);
    expect(classify("some text", null, "ticket")).toBe(false);
  });

  it.each(["receipt", "document", "invoice", "business card", "identity document", "book page", "Receipt"])("takes the thing %s alone", (thing) => {
    expect(classify(null, null, thing)).toBe(true);
  });

  it.each([
    ["dense text", DENSE, 0.2, []],
    ["a receipt's price and total", "TOTAL $9.99", 0.01, []],
    ["moderate text", SHORT, 0.1, []],
    ["a weak thing", null, null, ["menu"]],
  ])("does not take %s alone", (_, text, area, things) => {
    expect(classify(text, area, ...things)).toBe(false);
  });

  it.each([
    ["dense text with a price and total", "MARKET STORE\nItem A 4,00\nItem B 6,00\nTOTAL 10,00 €\nThank you", 0.3, []],
    ["dense text with a weak thing", DENSE, 0.2, ["whiteboard"]],
    ["a price and total with a weak thing", "TOTAL $9.99", 0.01, ["ticket"]],
    ["moderate text with a weak thing", SHORT, 0.1, ["menu"]],
    ["moderate text with a price and total", "Cafe latte 3,50 Total 3,50 €", 0.1, []],
  ])("takes %s", (_, text, area, things) => {
    expect(classify(text, area, ...things)).toBe(true);
  });

  const withTotal = (text: string) => classify(`${text} TOTAL`, 0, "ticket");
  it.each(["$12.34", "12,34 €", "£9.99", "¥1200 合計", "5€"])("reads %s as a price", (text) => {
    expect(withTotal(text)).toBe(true);
  });
  it.each(["version 2.0", "12.34.56.78", "12.03.2024", "released 3.11"])("does not read %s as a price", (text) => {
    expect(withTotal(text)).toBe(false);
  });

  const withPrice = (text: string) => classify(`${text} $5`, 0, "ticket");
  it.each(["SUBTOTAL: 9.00", "Summe 4,00", "Gesamt 4", "MwSt 0,76", "TVA 2", "IVA 1", "Totaal 5", "ИТОГО 500", "итого", "合計 1200", "小計 1000"])(
    "knows the total in %s",
    (text) => {
      expect(withPrice(text)).toBe(true);
    }
  );
  it.each(["anecdotal evidence", "подитоговый"])("finds no total in %s", (text) => {
    expect(withPrice(text)).toBe(false);
  });
});
