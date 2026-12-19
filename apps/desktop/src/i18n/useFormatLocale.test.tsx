import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { formatDate } from "../lib/format";
import { refreshLanguage, useFormatLocale } from ".";

const day = new Date(Date.UTC(2024, 11, 24, 12));

function DayLabel() {
  const formats = useFormatLocale();
  return <output data-formats={formats}>{formatDate(day, { timeZone: "UTC" })}</output>;
}

beforeAll(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});

afterEach(() => {
  vi.restoreAllMocks();
});

it("redraws dates when the system switches region but keeps the language", () => {
  vi.spyOn(navigator, "languages", "get").mockReturnValue(["en-US"]);
  refreshLanguage();
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<DayLabel />));
  expect(host.textContent).toBe("12/24/2024");
  vi.spyOn(navigator, "languages", "get").mockReturnValue(["en-GB"]);
  act(() => refreshLanguage());
  expect(host.textContent).toBe("24/12/2024");
  act(() => root.unmount());
  host.remove();
});
