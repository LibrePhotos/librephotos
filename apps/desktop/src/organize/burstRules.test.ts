import { describe, expect, it } from "vitest";
import { burstCover, burstModeIsOn, burstNameOf, captureMs, continuousDriveIsOn, detectBursts, sequencePosition, type Frame } from "./burstRules";

function frame(name: string, second: number | null, subsec: string | null = null, extra: Partial<Frame> = {}): Frame {
  const path = extra.path ?? `/photos/${name}.jpg`;
  const takenAt = second === null ? null : new Date(Date.UTC(2020, 0, 1, 12, 0, 0) + second * 1000).toISOString().slice(0, 19);
  return {
    id: name,
    path,
    takenAt,
    subsec,
    addedMs: 0,
    camera: "Canon EOS R5",
    serial: null,
    imageNumber: null,
    burstMode: null,
    continuousDrive: null,
    sequenceNumber: null,
    ...extra,
  };
}

const names = (bursts: Frame[][]) => bursts.map(b => new Set(b.map(f => f.path.split("/").pop())));
const burst = { burstMode: 1 };

describe("camera tags", () => {
  it("reads Canon continuous drive codes", () => {
    const cases: [number, boolean][] = [
      [0, false],
      [1, true],
      [2, false],
      [3, true],
      [4, true],
      [5, true],
      [6, false],
      [8, true],
      [9, false],
      [10, true],
    ];
    for (const [code, on] of cases) expect(continuousDriveIsOn(code)).toBe(on);
  });

  it("reads printed continuous drive values", () => {
    const cases: [string, boolean][] = [
      ["Continuous", true],
      ["Continuous, High", true],
      ["Single", false],
      ["Single, Silent", false],
      ["Movie", false],
    ];
    for (const [value, on] of cases) expect(continuousDriveIsOn(value)).toBe(on);
  });

  it("reads burst mode codes and words", () => {
    const cases: [number | string, boolean][] = [
      [0, false],
      [1, true],
      ["Off", false],
      ["On", true],
    ];
    for (const [value, on] of cases) expect(burstModeIsOn(value)).toBe(on);
    expect(burstModeIsOn(null)).toBe(false);
  });

  it("takes no position from a single-shot sequence number", () => {
    expect([0, 255, 65535, 3].map(sequencePosition)).toEqual([null, null, null, 3]);
  });
});

describe("capture time", () => {
  it("adds the sub-second digits", () => {
    expect(captureMs(frame("a", 1, "25"))).toBe((captureMs(frame("a", 1)) ?? 0) + 250);
    expect(captureMs(frame("a", 1, "x"))).toBe(captureMs(frame("a", 1)));
    expect(captureMs(frame("a", null))).toBeNull();
  });
});

describe("hard-rule bursts", () => {
  it("keeps a burst across a second boundary in frame order, cover in the middle", () => {
    const frames = [frame("f3", 1, "000", burst), frame("f1", 0, "600", burst), frame("f4", 1, "200", burst), frame("f2", 0, "800", burst)];
    const found = detectBursts(frames);
    expect(names(found)).toEqual([new Set(["f1.jpg", "f2.jpg", "f3.jpg", "f4.jpg"])]);
    expect(burstCover(found[0] ?? [])?.id).toBe("f3");
  });

  it("splits two cameras in the same second", () => {
    const nikon = { ...burst, camera: "NIKON Z 6" };
    const frames = [
      frame("a1", 0, "100", burst),
      frame("b1", 0, "200", nikon),
      frame("a2", 0, "300", burst),
      frame("b2", 0, "400", nikon),
      frame("a3", 0, "500", burst),
    ];
    expect(names(detectBursts(frames))).toEqual(
      expect.arrayContaining([new Set(["a1.jpg", "a2.jpg", "a3.jpg"]), new Set(["b1.jpg", "b2.jpg"])]),
    );
    expect(detectBursts(frames)).toHaveLength(2);
  });

  it("lets a frame without a serial number join the only body", () => {
    const frames = [frame("f1", 0, "100", burst), frame("f2", 0, "300", { ...burst, serial: "123" }), frame("f3", 0, "500", burst)];
    expect(names(detectBursts(frames))).toEqual([new Set(["f1.jpg", "f2.jpg", "f3.jpg"])]);
  });

  it("splits two bodies of one model and leaves an unknown body out", () => {
    const frames = [
      frame("a1", 0, "100", { ...burst, serial: "111" }),
      frame("b1", 0, "200", { ...burst, serial: "222" }),
      frame("a2", 0, "300", { ...burst, serial: "111" }),
      frame("b2", 0, "400", { ...burst, serial: "222" }),
      frame("a3", 0, "500", burst),
    ];
    const found = detectBursts(frames);
    expect(found).toHaveLength(2);
    expect(names(found)).toEqual(expect.arrayContaining([new Set(["a1.jpg", "a2.jpg"]), new Set(["b1.jpg", "b2.jpg"])]));
  });

  it("starts a new burst after a pause longer than the interval", () => {
    const frames = [frame("a1", 0, "000", burst), frame("a2", 0, "500", burst), frame("b1", 5, "000", burst), frame("b2", 5, "500", burst)];
    expect(detectBursts(frames)).toHaveLength(2);
  });

  it("starts a new burst when the sequence number restarts", () => {
    const frames = [
      frame("a1", 0, "000", { sequenceNumber: 1 }),
      frame("a2", 0, "300", { sequenceNumber: 2 }),
      frame("b1", 0, "600", { sequenceNumber: 1 }),
      frame("b2", 0, "900", { sequenceNumber: 2 }),
    ];
    const found = detectBursts(frames);
    expect(found).toHaveLength(2);
    expect(names(found)).toEqual(expect.arrayContaining([new Set(["a1.jpg", "a2.jpg"]), new Set(["b1.jpg", "b2.jpg"])]));
  });

  it("lets a burst frame without a capture time fall through to its burst name", () => {
    const frames = [1, 2].map(i => frame(`g${i}`, null, null, { burstMode: 1, path: `/photos/g/IMG_20151009_143426_BURST${i}.jpg` }));
    expect(names(detectBursts(frames))).toEqual([new Set(["IMG_20151009_143426_BURST1.jpg", "IMG_20151009_143426_BURST2.jpg"])]);
  });

  it("does not stack a burst frame without a capture time", () => {
    expect(detectBursts([frame("a1", null, null, burst), frame("a2", null, null, burst)])).toEqual([]);
  });
});

describe("file name bursts", () => {
  it("leaves plain counters alone", () => {
    for (const name of ["IMG_0001", "IMG_4711", "DSC_0815", "vacation (1)", "IMG_1234_5"]) expect(burstNameOf(`/p/${name}.jpg`)).toBeNull();
    const frames = ["IMG_0001", "IMG_0002", "DSC_0815", "DSC_0816"].map((n, i) => frame(n, i * 40));
    expect(detectBursts(frames)).toEqual([]);
  });

  it("groups Pixel bursts with a cover", () => {
    const b = "BURST20200302155220435";
    const frames = [0, 1, 2].map(i =>
      frame(`p${i}`, 0, null, { path: `/photos/pixel/${String(i).padStart(5, "0")}IMG_${String(i).padStart(5, "0")}_${b}${i === 1 ? "_COVER" : ""}.jpg` }),
    );
    frames.push(frame("other", 600, null, { path: "/photos/pixel/00000IMG_00000_BURST20200302160000000.jpg" }));
    expect(names(detectBursts(frames))).toEqual([new Set([`00000IMG_00000_${b}.jpg`, `00001IMG_00001_${b}_COVER.jpg`, `00002IMG_00002_${b}.jpg`])]);
  });

  it("groups the Google burst suffix per burst", () => {
    const frames = [1, 2, 3].map(i => frame(`g${i}`, 0, null, { path: `/photos/g/IMG_20151009_143426_BURST${i}.jpg` }));
    frames.push(frame("h1", 1800, null, { path: "/photos/g/IMG_20151009_150000_BURST1.jpg" }));
    frames.push(frame("h2", 1800, null, { path: "/photos/g/IMG_20151009_150000_BURST2.jpg" }));
    expect(detectBursts(frames)).toHaveLength(2);
  });

  it("groups Samsung bursts with a cover", () => {
    const frames = [
      "20200115_123456_001_COVER",
      "20200115_123456_002",
      "20200115_123456_003",
      "20200115_123556_001",
      "20200115_123556_002",
      "20200115_130000",
    ].map((n, i) => frame(`s${i}`, i, null, { path: `/photos/s/${n}.jpg` }));
    expect(names(detectBursts(frames))).toEqual(
      expect.arrayContaining([
        new Set(["20200115_123456_001_COVER.jpg", "20200115_123456_002.jpg", "20200115_123456_003.jpg"]),
        new Set(["20200115_123556_001.jpg", "20200115_123556_002.jpg"]),
      ]),
    );
  });

  it("needs no capture time and keeps folders apart", () => {
    const frames = ["a", "b"].flatMap(folder => [1, 2].map(i => frame(`${folder}${i}`, null, null, { path: `/photos/${folder}/IMG_1_BURST${i}.jpg` })));
    expect(detectBursts(frames)).toHaveLength(2);
  });
});
