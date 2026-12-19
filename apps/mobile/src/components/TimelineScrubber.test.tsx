import { render } from "@testing-library/react-native";
import { TimelineScrubber } from "./TimelineScrubber";

const BUCKETS = [
  { bucket_day: "2024-05-01", count: 60 },
  { bucket_day: "2023-05-01", count: 60 },
];

describe("TimelineScrubber", () => {
  it("lets taps through to what is under it while it is hidden", () => {
    const { getByTestId } = render(
      <TimelineScrubber buckets={BUCKETS} currentDay={null} visible={false} topInset={0} onScrubEnd={jest.fn()} />
    );
    expect(getByTestId("timeline-scrubber").props.pointerEvents).toBe("none");
  });

  it("takes touches once it shows", () => {
    const { getByTestId } = render(
      <TimelineScrubber buckets={BUCKETS} currentDay={null} visible topInset={0} onScrubEnd={jest.fn()} />
    );
    expect(getByTestId("timeline-scrubber").props.pointerEvents).toBe("auto");
  });
});
