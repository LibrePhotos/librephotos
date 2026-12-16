import { fireEvent } from "@testing-library/react-native";
import type { PhotoStackDetail } from "@librephotos/api-client";
import { jsonResponse, makeMockClient, renderWithProviders } from "@/test/test-utils";
import { StackSection, type StackSectionProps } from "./StackSection";

const STACK: PhotoStackDetail = {
  id: "s1",
  type: "burst",
  type_display: "Burst",
  photo_count: 3,
  is_primary: false,
  photos: [
    { id: "p1", image_hash: "h1", is_primary: true, thumbnail_url: null, size: 1, width: 1, height: 1 },
    { id: "p2", image_hash: "h2", is_primary: false, thumbnail_url: null, size: 1, width: 1, height: 1 },
    { id: "p3", image_hash: "h3", is_primary: false, thumbnail_url: null, size: 1, width: 1, height: 1 },
  ],
};

function renderSection(over: Partial<StackSectionProps> = {}) {
  const props: StackSectionProps = {
    detail: { image_hash: "h2", stacks: [STACK] },
    isCached: true,
    isOnline: true,
    canEdit: true,
    busy: false,
    serverAddress: "https://test.local",
    headers: {},
    onOpenPhoto: jest.fn(),
    onOpenStack: jest.fn(),
    onSetCover: jest.fn(),
    onRemove: jest.fn(),
    ...over,
  };
  const client = makeMockClient(async () => jsonResponse({}, 404));
  return { props, screen: renderWithProviders(<StackSection {...props} />, client) };
}

describe("StackSection", () => {
  it("shows the other photos of the stack and acts on the current one", () => {
    const { props, screen } = renderSection();
    expect(screen.getByTestId("viewer-stack-s1")).toHaveTextContent(/Burst · 3 photos/);
    fireEvent.press(screen.getByTestId("viewer-stack-photo-h3"));
    expect(props.onOpenPhoto).toHaveBeenCalledWith("h3");
    fireEvent.press(screen.getByTestId("viewer-stack-open-s1"));
    expect(props.onOpenStack).toHaveBeenCalledWith("s1");

    const target = { stackId: "s1", imageHash: "h2", stackHashes: ["h1", "h2", "h3"] };
    fireEvent.press(screen.getByTestId("viewer-stack-cover-s1"));
    expect(props.onSetCover).toHaveBeenCalledWith(target);
    fireEvent.press(screen.getByTestId("viewer-stack-remove-s1"));
    expect(props.onRemove).toHaveBeenCalledWith(target);
  });

  it("says when the photo is the cover, and offers no actions on someone else's photo", () => {
    const cover = renderSection({ detail: { image_hash: "h1", stacks: [STACK] } });
    expect(cover.screen.getByTestId("viewer-stack-is-cover-s1")).toBeTruthy();
    expect(cover.screen.queryByTestId("viewer-stack-cover-s1")).toBeNull();

    const shared = renderSection({ canEdit: false });
    expect(shared.screen.queryByTestId("viewer-stack-remove-s1")).toBeNull();
    expect(shared.screen.queryByTestId("viewer-stack-open-s1")).toBeNull();
  });

  it("names the empty, unsynced and offline states", () => {
    expect(renderSection({ detail: { image_hash: "h2", stacks: [] } }).screen.getByTestId("viewer-stack-empty")).toHaveTextContent(
      "Not in a stack"
    );
    expect(renderSection({ detail: null, isCached: false }).screen.getByTestId("viewer-stack-unsynced")).toBeTruthy();
    const offline = renderSection({ isOnline: false });
    expect(offline.screen.getByTestId("viewer-stack-remove-s1")).toHaveTextContent(/Remove from stack · /);
    fireEvent.press(offline.screen.getByTestId("viewer-stack-remove-s1"));
    expect(offline.props.onRemove).not.toHaveBeenCalled();
  });
});
