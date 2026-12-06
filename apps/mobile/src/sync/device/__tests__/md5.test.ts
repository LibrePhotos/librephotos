import { createHash } from "node:crypto";
import { Md5 } from "../md5";

function expected(bytes: Uint8Array): string {
  return createHash("md5").update(bytes).digest("hex");
}

function bytesOf(length: number, seed: number): Uint8Array {
  return Uint8Array.from({ length }, (_, i) => (i * seed + (i >> 3)) & 0xff);
}

describe("Md5", () => {
  it("matches the known digests", () => {
    expect(new Md5().digest()).toBe("d41d8cd98f00b204e9800998ecf8427e");
    expect(new Md5().update(new TextEncoder().encode("abc")).digest()).toBe("900150983cd24fb0d6963f7d28e17f72");
  });

  it.each([1, 55, 56, 63, 64, 65, 119, 120, 128, 1000, 70_000])("matches node for %i bytes in one piece", (length) => {
    const bytes = bytesOf(length, 7);
    expect(new Md5().update(bytes).digest()).toBe(expected(bytes));
  });

  it("gives the same digest however the bytes are split into chunks", () => {
    const bytes = bytesOf(10_000, 13);
    for (const chunk of [1, 3, 63, 64, 65, 999, 4096]) {
      const md5 = new Md5();
      for (let offset = 0; offset < bytes.length; offset += chunk) md5.update(bytes.subarray(offset, offset + chunk));
      expect(md5.digest()).toBe(expected(bytes));
    }
  });
});
