import { render } from "@testing-library/react-native";
import { I18nextProvider } from "react-i18next";
import { Memory } from "@librephotos/api-client";
import i18n from "@/i18n";
import { memoryJson, pigPhoto } from "@/test/memories";
import { MemoryCard, scrimBands } from "./MemoryCard";

describe("MemoryCard", () => {
  it("fades its scrim in from nothing instead of a hard edge", () => {
    const bands = scrimBands();
    expect(bands[0]).toBeLessThan(0.01);
    expect(bands.at(-1)).toBe(0.6);
    expect(bands.every((alpha, i) => i === 0 || alpha > (bands[i - 1] ?? 0))).toBe(true);
  });

  it("writes the place and day as the story does", () => {
    const memory = Memory.parse(memoryJson({ items: [pigPhoto("c1")] }));
    const { getByText, getByTestId } = render(
      <I18nextProvider i18n={i18n}>
        <MemoryCard memory={memory} width={132} base="https://test.local" headers={{}} onPress={jest.fn()} />
      </I18nextProvider>
    );
    expect(getByText("Rome, Italy · Aug 24")).toBeTruthy();
    expect(getByTestId("memory-card-scrim")).toBeTruthy();
  });
});
