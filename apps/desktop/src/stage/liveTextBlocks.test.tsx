import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import type { FileEntry } from "../ipc";
import { createFeature } from "../smart/state";
import type { LiveTextBlock } from "./placeText";

const fake = vi.hoisted(() => ({
  text: new Map<string, string>(),
  changed: () => {},
  tables: [] as readonly string[],
}));

vi.mock("../db/database", () => ({
  hub: {
    watch: (tables: readonly string[], run: () => void) => {
      fake.tables = tables;
      fake.changed = run;
      return () => undefined;
    },
  },
}));
vi.mock("../library/api", () => ({
  libraryTextOf: async (path: string, modifiedMs: number): Promise<LiveTextBlock[]> => {
    const text = fake.text.get(`${path}|${modifiedMs}`);
    return text === undefined ? [] : [{ text, box: [[0, 0], [1, 0], [1, 1], [0, 1]] }];
  },
}));
vi.mock("../smart/state", async original => {
  const real = await original<{ createFeature: typeof createFeature }>();
  return { ...real, useFeature: () => ({ enabled: true, pack: null, failed: null }) };
});
vi.mock("../viewer/serverPhoto", () => ({ useServerPhoto: () => ({ status: "off" }) }));

const { useLiveText } = await import("./liveTextBlocks");

const photo = (name: string, modifiedMs: number): FileEntry => ({
  path: `/p/${name}`,
  name,
  kind: "image",
  size: 1,
  modifiedMs,
});

let root: Root;
let host: HTMLDivElement;

function Shown({ file }: { file: FileEntry }) {
  const { blocks, on, toggle } = useLiveText(file);
  return (
    <button type="button" onClick={toggle}>
      {`${blocks.map(b => b.text).join(" ")}:${on}`}
    </button>
  );
}

const show = (file: FileEntry) => act(async () => root.render(<Shown file={file} />));
const click = () => act(async () => host.querySelector("button")?.click());

beforeAll(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});

beforeEach(() => {
  fake.text.clear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

it("shows only the text of the version of the file that is shown", async () => {
  fake.text.set("/p/a.jpg|1", "upright");
  await show(photo("a.jpg", 1));
  expect(host.textContent).toBe("upright:false");
  await click();
  expect(host.textContent).toBe("upright:true");
  expect(fake.tables).toEqual(["local_asset_text", "local_asset"]);
  act(() => root.render(<Shown file={photo("a.jpg", 2)} />));
  expect(host.textContent).toBe(":null");
  await show(photo("a.jpg", 2));
  expect(host.textContent).toBe(":null");
});

it("shows no text on a picture that is edited here", async () => {
  fake.text.set("/p/d.jpg|1", "original");
  await show({ ...photo("d.jpg", 1), edit: { recipe: "{}", width: null, height: null } });
  expect(host.textContent).toBe(":null");
  await show(photo("d.jpg", 1));
  expect(host.textContent).toBe("original:false");
});

it("stops selecting when another picture is shown, also after going back", async () => {
  fake.text.set("/p/b.jpg|1", "first");
  await show(photo("b.jpg", 1));
  await click();
  expect(host.textContent).toBe("first:true");
  await show(photo("c.jpg", 1));
  expect(host.textContent).toBe(":null");
  await show(photo("b.jpg", 1));
  expect(host.textContent).toBe("first:false");
});
