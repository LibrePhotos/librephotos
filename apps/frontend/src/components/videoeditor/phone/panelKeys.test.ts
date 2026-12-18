import { describe, expect, it, vi } from "vitest";
import { closeOnEscape } from "./panelKeys";

describe("closeOnEscape", () => {
  it("closes the panel on Escape and keeps the key from deselecting", () => {
    const onDone = vi.fn<() => void>();
    const preventDefault = vi.fn<() => void>();
    closeOnEscape(onDone)({ key: "Escape", preventDefault });
    expect(onDone).toHaveBeenCalledOnce();
    expect(preventDefault).toHaveBeenCalledOnce();
  });

  it("leaves other keys to the text field", () => {
    const onDone = vi.fn<() => void>();
    closeOnEscape(onDone)({ key: "a", preventDefault: vi.fn<() => void>() });
    expect(onDone).not.toHaveBeenCalled();
  });
});
