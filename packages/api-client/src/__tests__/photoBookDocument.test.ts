import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { PhotoBookDocument } from "../schemas";

const GoldenCase = z.object({ name: z.string(), document: z.unknown() });
const InvalidCase = GoldenCase.extend({ field: z.string(), code: z.string() });
const Goldens = z.object({
  valid: GoldenCase.array(),
  invalid: InvalidCase.array(),
});

const goldens = Goldens.parse(
  JSON.parse(
    readFileSync(
      new URL("../../../../apps/backend/api/photo_books/testdata/document_goldens.json", import.meta.url),
      "utf8"
    )
  )
);

function issueFields(issues: readonly z.core.$ZodIssue[]): string[] {
  return issues.flatMap(issue => {
    const path = ["document", ...issue.path.map(String)];
    if (issue.code === "unrecognized_keys") return issue.keys.map(key => [...path, key].join("."));
    return [path.join(".")];
  });
}

describe("photo book document goldens", () => {
  it("has cases on both sides", () => {
    expect(goldens.valid.length).toBeGreaterThanOrEqual(10);
    expect(goldens.invalid.length).toBeGreaterThanOrEqual(30);
  });

  it.each(goldens.valid.map(entry => [entry.name, entry.document] as const))("accepts %s", (_name, document) => {
    expect(PhotoBookDocument.safeParse(document).error).toBeUndefined();
  });

  it.each(goldens.invalid.map(entry => [entry.name, entry.document, entry.field] as const))(
    "refuses %s where the server does",
    (_name, document, field) => {
      const parsed = PhotoBookDocument.safeParse(document);
      expect(parsed.success).toBe(false);
      const fields = issueFields(parsed.error?.issues ?? []);
      expect(fields.some(found => field.startsWith(found))).toBe(true);
    }
  );
});
