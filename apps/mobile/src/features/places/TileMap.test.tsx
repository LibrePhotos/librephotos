import { act, waitFor } from "@testing-library/react-native";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";
import { State } from "react-native-gesture-handler";
import { jsonResponse, makeMockClient, renderWithProviders } from "@/test/test-utils";
import { TileMap } from "./TileMap";
import type { MapView } from "./mapGeometry";

const SIZE = { width: 400, height: 600 };
const VIEW: MapView = { zoom: 12, x: 563_000, y: 343_000 };

async function pinch(focal: { x: number; y: number }, scale: number) {
  await act(async () => {
    fireGestureHandler(getByGestureTestId("tile-map-pinch"), [
      { state: State.BEGAN, focalX: focal.x, focalY: focal.y, scale: 1 },
      { state: State.ACTIVE, focalX: focal.x, focalY: focal.y, scale: 1 },
      { state: State.ACTIVE, focalX: focal.x, focalY: focal.y, scale },
      { state: State.END, focalX: focal.x, focalY: focal.y, scale },
    ]);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  });
}

describe("TileMap", () => {
  const client = makeMockClient(async () => jsonResponse({}, 404));

  it("zooms in around the fingers, not the middle of the screen", async () => {
    const onViewChange = jest.fn<void, [MapView]>();
    renderWithProviders(<TileMap view={VIEW} size={SIZE} onViewChange={onViewChange} />, client);
    const focal = { x: 320, y: 120 };
    await pinch(focal, 2.2);
    await waitFor(() => expect(onViewChange).toHaveBeenCalled());
    const committed = onViewChange.mock.calls.at(-1)?.[0];
    expect(committed?.zoom).toBe(13);
    const offset = { x: focal.x - SIZE.width / 2, y: focal.y - SIZE.height / 2 };
    const before = { x: VIEW.x + offset.x, y: VIEW.y + offset.y };
    expect((committed?.x ?? 0) + offset.x).toBeCloseTo(before.x * 2, 6);
    expect((committed?.y ?? 0) + offset.y).toBeCloseTo(before.y * 2, 6);
  });

  it("keeps the view when a pinch snaps back to the same zoom", async () => {
    const onViewChange = jest.fn<void, [MapView]>();
    renderWithProviders(<TileMap view={VIEW} size={SIZE} onViewChange={onViewChange} />, client);
    await pinch({ x: 100, y: 500 }, 1.2);
    await waitFor(() => expect(onViewChange).toHaveBeenCalled());
    expect(onViewChange.mock.calls.at(-1)?.[0]).toEqual(VIEW);
  });
});
