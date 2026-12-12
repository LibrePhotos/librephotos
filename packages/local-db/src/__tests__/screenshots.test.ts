import { isScreenshot, type ScreenshotFacts } from "../screenshots";

const meta = (overrides: Partial<ScreenshotFacts> = {}) => ({
  cameraModel: null,
  aperture: null,
  iso: null,
  focalLength: null,
  ...overrides,
});

const photo = (path: string, metadata: Partial<ScreenshotFacts> | null = null, latitude: number | null = null, longitude: number | null = null) =>
  isScreenshot({ path, ...(metadata ?? {}), latitude, longitude });

describe("rule 1: path and file name", () => {
  it.each([
    ["/a/Screenshot_2020-01-01.png"],
    ["/a/Screen Shot 2020-01-01 at 10.00.00.png"],
    ["/a/Bildschirmfoto 2020-01-01.png"],
    ["/a/Captura de pantalla 2020-01-01.png"],
    ["/a/Capture d\u2019écran 2020.png"],
    ["/a/Capture d'écran 2020.png"],
    ["/a/Снимок экрана 2020.png"],
    ["/a/スクリーンショット 2020.png"],
    ["/a/screenshot-1.png"],
    ["/a/Screenshot.png"],
  ])("%s is a screenshot", (path) => {
    expect(photo(path)).toBe(true);
  });

  it("the prefix wins even for a JPEG with a camera", () => {
    expect(photo("/a/Screenshot_2020.jpg", meta({ cameraModel: "Canon" }))).toBe(true);
  });

  it("a Screenshots parent folder counts, in any case and with backslashes", () => {
    expect(photo("/home/u/Screenshots/IMG_1234.jpg", meta({ cameraModel: "Canon" }))).toBe(true);
    expect(photo("/home/u/screenshots/IMG_1234.jpg")).toBe(true);
    expect(photo("C:\\Users\\u\\Screenshots\\IMG_1234.jpg")).toBe(true);
  });

  it("a word that only starts with the prefix does not", () => {
    expect(photo("/a/screenshotly.jpg")).toBe(false);
  });

  it("only parent folders count, not the file name", () => {
    expect(photo("/a/screenshots")).toBe(false);
  });

  it("the French name matches with or without its accent, even as a JPEG with a camera", () => {
    expect(photo("/a/Capture d\u2019\u00e9cran 2020.jpg", meta({ cameraModel: "Canon" }))).toBe(true);
    expect(photo("/a/Capture d'ecran 2020.jpg", meta({ cameraModel: "Canon" }))).toBe(true);
  });

  it("the Russian prefix is matched without regard to case", () => {
    expect(photo("C:\\Pictures\\СНИМОК ЭКРАНА 2020.jpg")).toBe(true);
  });
});

describe("rule 2: a PNG without camera metadata", () => {
  it("a PNG without camera metadata is a screenshot", () => {
    expect(photo("/a/random.png", meta())).toBe(true);
  });

  it("a PNG with no metadata at all is a screenshot", () => {
    expect(photo("/a/random.png", null)).toBe(true);
  });

  it.each([
    [{ cameraModel: "NIKON" }],
    [{ aperture: 2.8 }],
    [{ iso: 100 }],
    [{ focalLength: 35 }],
  ])("a PNG with %o is not", (overrides) => {
    expect(photo("/a/random.png", meta(overrides))).toBe(false);
  });

  it("a PNG with a location is not", () => {
    expect(photo("/a/random.png", meta(), 52.5, 13.4)).toBe(false);
  });

  it("a WhatsApp JPEG is not", () => {
    expect(photo("/a/IMG-20200101-WA0001.jpg", null)).toBe(false);
  });

  it("a camera JPEG is not", () => {
    expect(photo("/a/IMG_1234.jpg", meta({ cameraModel: "SONY" }))).toBe(false);
  });

  it("an empty path is not", () => {
    expect(photo("")).toBe(false);
  });

  it("a hidden file named .png has no extension", () => {
    expect(photo("/a/.png")).toBe(false);
  });
});
