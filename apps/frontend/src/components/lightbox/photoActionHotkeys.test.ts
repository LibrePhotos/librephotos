/**
 * The photo keys reach the toolbar as commands, run through Mantine's own
 * dispatcher with the event a browser sends: F, H, A, P, D and the digits 0-5
 * (#2202), and none of them on a public page or without photo details.
 */
import type { ColorLabel, Pick } from "@librephotos/api-client";
import { getHotkeyHandler } from "@mantine/hooks";
import { describe, expect, it, vi } from "vitest";
import { createLightboxCommands } from "./lightboxCommands";
import { photoActionHotkeys } from "./photoActionHotkeys";

function press(enabled: boolean, key: string, shiftKey = false, labels = true) {
  const commands = createLightboxCommands();
  const rate = vi.fn<(rating: number) => void>();
  const favorite = vi.fn<() => void>();
  const hide = vi.fn<() => void>();
  const archive = vi.fn<() => void>();
  const colorLabel = vi.fn<(label: ColorLabel) => void>();
  const pick = vi.fn<(value: Pick) => void>();
  const share = vi.fn<() => void>();
  commands.on("colorLabel", colorLabel);
  commands.on("pick", pick);
  commands.on("public", share);
  commands.on("rate", rate);
  commands.on("favorite", favorite);
  commands.on("hide", hide);
  commands.on("archive", archive);
  getHotkeyHandler(photoActionHotkeys(commands, enabled, labels))(
    new KeyboardEvent("keydown", { key, code: key, shiftKey })
  );
  return { rate, favorite, hide, archive, colorLabel, pick, share };
}

describe("photoActionHotkeys", () => {
  it("sends each digit from 0 to 5 as a rating", () => {
    for (const rating of [0, 1, 2, 3, 4, 5]) {
      expect(press(true, String(rating)).rate).toHaveBeenCalledWith(rating);
    }
    expect(press(true, "6").rate).not.toHaveBeenCalled();
  });

  it("sends F, H and A as their commands", () => {
    expect(press(true, "f").favorite).toHaveBeenCalledTimes(1);
    expect(press(true, "h").hide).toHaveBeenCalledTimes(1);
    expect(press(true, "a").archive).toHaveBeenCalledTimes(1);
    expect(press(false, "a").archive).not.toHaveBeenCalled();
  });

  it("labels with 6 to 9 and flags with Shift+P, X and U, as in Lightroom", () => {
    expect(press(true, "6").colorLabel).toHaveBeenCalledWith("red");
    expect(press(true, "7").colorLabel).toHaveBeenCalledWith("yellow");
    expect(press(true, "8").colorLabel).toHaveBeenCalledWith("green");
    expect(press(true, "9").colorLabel).toHaveBeenCalledWith("blue");
    const shifted = press(true, "P", true);
    expect(shifted.pick).toHaveBeenCalledWith("picked");
    expect(shifted.share).not.toHaveBeenCalled();
    const plain = press(true, "p");
    expect(plain.share).toHaveBeenCalledTimes(1);
    expect(plain.pick).not.toHaveBeenCalled();
    expect(press(true, "x").pick).toHaveBeenCalledWith("rejected");
    expect(press(true, "u").pick).toHaveBeenCalledWith("none");
    expect(press(false, "x").pick).not.toHaveBeenCalled();
  });

  it("leaves 6 to 9, Shift+P, X and U alone while the labels are hidden", () => {
    for (const key of ["6", "7", "8", "9"]) expect(press(true, key, false, false).colorLabel).not.toHaveBeenCalled();
    expect(press(true, "P", true, false).pick).not.toHaveBeenCalled();
    expect(press(true, "x", false, false).pick).not.toHaveBeenCalled();
    expect(press(true, "u", false, false).pick).not.toHaveBeenCalled();
    expect(press(true, "4", false, false).rate).toHaveBeenCalledWith(4);
    expect(press(true, "p", false, false).share).toHaveBeenCalledTimes(1);
  });

  it("sends nothing while disabled", () => {
    const { rate, favorite } = press(false, "4");
    expect(rate).not.toHaveBeenCalled();
    expect(press(false, "f").favorite).not.toHaveBeenCalled();
    expect(favorite).not.toHaveBeenCalled();
  });
});
