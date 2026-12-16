import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { BackupEntry } from "./BackupEntry";

const stubs = vi.hoisted(() => ({ onPhone: false }));

vi.mock("@mantine/hooks", () => ({ useMediaQuery: () => stubs.onPhone }));
vi.mock("../ChunkedUploadButton", () => ({ ChunkedUploadButton: () => "upload" }));
vi.mock("./PhoneBackupButton", () => ({ PhoneBackupButton: () => "phone backup" }));

async function entry(onPhone: boolean): Promise<string> {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  stubs.onPhone = onPhone;
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () => root.render(<BackupEntry />));
  const text = container.textContent ?? "";
  act(() => root.unmount());
  return text;
}

it("uploads on a phone and explains the phone backup on a computer", async () => {
  expect(await entry(true)).toBe("upload");
  expect(await entry(false)).toBe("phone backup");
});
