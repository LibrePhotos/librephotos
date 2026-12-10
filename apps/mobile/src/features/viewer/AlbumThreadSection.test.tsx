import { Alert, type AlertButton } from "react-native";
import { act, fireEvent, waitFor } from "@testing-library/react-native";
import type { AlbumComment, ApiClient, SimpleUser } from "@librephotos/api-client";
import { useToastStore } from "@/stores/toasts";
import { jsonResponse, makeMockClient, renderWithProviders } from "@/test/test-utils";
import { AlbumThreadSection } from "./AlbumThreadSection";
import { photoRoute, threadAlbumFromParams } from "./route";

type Sent = { call: string; body: unknown };

const ME = { id: 1, username: "alice", first_name: "Alice", last_name: "" };
const ANNA = { id: 2, username: "anna", first_name: "Anna", last_name: "Berg" };
const THREAD = "/api/albums/user/5/photos/p1/";

function comment(id: number, author: SimpleUser, text: string, own: boolean): AlbumComment {
  return {
    id,
    author,
    text,
    created_at: "2026-11-01T10:00:00Z",
    edited_at: null,
    can_edit: own,
    can_delete: own,
  };
}

type Options = { commentsEnabled?: boolean; comments?: AlbumComment[]; addFails?: string };

function server(sent: Sent[], options: Options = {}): ApiClient {
  let comments = options.comments ?? [comment(1, ANNA, "Lovely light", false), comment(2, ME, "Thanks!", true)];
  let likes = { count: 1, liked_by_me: false, users: [ANNA] };
  return makeMockClient(async (url, init) => {
    const method = init?.method ?? "GET";
    const path = url.replace(/^.*?\/api\//, "/api/").split("?")[0];
    const body: unknown = init?.body ? JSON.parse(String(init.body)) : null;
    if (method !== "GET") sent.push({ call: `${method} ${path}`, body });
    const text = typeof body === "object" && body !== null && "text" in body ? String(body.text) : "";
    if (path === `${THREAD}comments/` && method === "GET") {
      return jsonResponse({ count: comments.length, next: null, previous: null, results: comments });
    }
    if (path === `${THREAD}comments/` && method === "POST") {
      if (options.addFails) return jsonResponse({ errors: [{ message: "The album's owner turned comments off", code: options.addFails }] }, 403);
      const added = comment(3, ME, text, true);
      comments = [...comments, added];
      return jsonResponse(added, 201);
    }
    if (path === `${THREAD}comments/2/` && method === "PATCH") {
      const edited = { ...comment(2, ME, text, true), edited_at: "2026-11-02T10:00:00Z" };
      comments = comments.map((c) => (c.id === 2 ? edited : c));
      return jsonResponse(edited);
    }
    if (path === `${THREAD}comments/2/` && method === "DELETE") {
      comments = comments.filter((c) => c.id !== 2);
      return new Response(null, { status: 204 });
    }
    if (path === `${THREAD}likes/`) {
      if (method === "PUT") likes = { count: 2, liked_by_me: true, users: [ANNA, ME] };
      if (method === "DELETE") likes = { count: 1, liked_by_me: false, users: [ANNA] };
      return jsonResponse(likes);
    }
    if (path === "/api/albums/user/5/") {
      return jsonResponse({
        id: 5,
        title: "Trip",
        owner: ANNA,
        shared_to: [ME],
        locked: false,
        date: "2026-11-01",
        location: null,
        grouped_photos: [],
        comments_enabled: options.commentsEnabled ?? true,
      });
    }
    return jsonResponse({}, 404);
  });
}

type AlertSpy = jest.SpyInstance<void, Parameters<typeof Alert.alert>>;

function confirmLastAlert(alert: AlertSpy) {
  const buttons: AlertButton[] = alert.mock.calls.at(-1)?.[2] ?? [];
  act(() => buttons.find((b) => b.style === "destructive")?.onPress?.());
}

const toasts = () => useToastStore.getState().toasts.map((x) => x.message);

const renderThread = (client: ApiClient, isOnline = true, onComposerFocus = jest.fn()) =>
  renderWithProviders(
    <AlbumThreadSection albumId={5} photoId="p1" isOnline={isOnline} onComposerFocus={onComposerFocus} />,
    client
  );

beforeEach(() => {
  useToastStore.setState({ toasts: [] });
});
afterEach(() => jest.restoreAllMocks());

describe("Comments and likes on a photo in an album", () => {
  it("lists the comments with who liked the photo", async () => {
    const { getByTestId, queryByTestId } = renderThread(server([]));
    await waitFor(() => expect(getByTestId("album-comment-text-1").props.children).toBe("Lovely light"));
    expect(getByTestId("album-comment-text-2").props.children).toBe("Thanks!");
    expect(getByTestId("album-thread-liked-by").props.children).toBe("Liked by Anna Berg");
    expect(getByTestId("album-thread-like-count").props.children).toBe(1);
    expect(getByTestId("album-thread-like").props.accessibilityLabel).toBe("Like, 1 so far");
    expect(queryByTestId("album-comment-actions-1")).toBeNull();
    expect(getByTestId("album-comment-actions-2")).toBeTruthy();
  });

  it("says when there are no comments yet", async () => {
    const { getByTestId } = renderThread(server([], { comments: [] }));
    await waitFor(() => expect(getByTestId("album-thread-empty")).toBeTruthy());
  });

  it("likes and unlikes the photo", async () => {
    const sent: Sent[] = [];
    const { getByTestId } = renderThread(server(sent));
    await waitFor(() => expect(getByTestId("album-thread-like").props.accessibilityState).toMatchObject({ disabled: false }));
    fireEvent.press(getByTestId("album-thread-like"));
    await waitFor(() => expect(getByTestId("album-thread-like-count").props.children).toBe(2));
    expect(getByTestId("album-thread-like").props.accessibilityLabel).toBe("Unlike, 2 so far");
    fireEvent.press(getByTestId("album-thread-like"));
    await waitFor(() => expect(getByTestId("album-thread-like-count").props.children).toBe(1));
    expect(sent.map((s) => s.call)).toEqual([`PUT ${THREAD}likes/`, `DELETE ${THREAD}likes/`]);
  });

  it("adds a comment and clears the field", async () => {
    const sent: Sent[] = [];
    const focus = jest.fn();
    const { getByTestId } = renderThread(server(sent), true, focus);
    await waitFor(() => expect(getByTestId("album-thread-input")).toBeTruthy());
    expect(getByTestId("album-thread-send").props.accessibilityState).toMatchObject({ disabled: true });
    fireEvent(getByTestId("album-thread-input"), "focus");
    expect(focus).toHaveBeenCalled();
    fireEvent.changeText(getByTestId("album-thread-input"), "  Great shot  ");
    fireEvent.press(getByTestId("album-thread-send"));
    await waitFor(() => expect(getByTestId("album-comment-text-3").props.children).toBe("Great shot"));
    expect(sent).toEqual([{ call: `POST ${THREAD}comments/`, body: { text: "Great shot" } }]);
    expect(getByTestId("album-thread-input").props.value).toBe("");
  });

  it("says so when the owner turned comments off meanwhile", async () => {
    const { getByTestId } = renderThread(server([], { addFails: "comments_off" }));
    await waitFor(() => expect(getByTestId("album-thread-input")).toBeTruthy());
    fireEvent.changeText(getByTestId("album-thread-input"), "Hi");
    fireEvent.press(getByTestId("album-thread-send"));
    await waitFor(() => expect(toasts()).toContain("The album's owner turned comments off."));
  });

  it("edits your own comment", async () => {
    const sent: Sent[] = [];
    const { getByTestId } = renderThread(server(sent));
    await waitFor(() => expect(getByTestId("album-comment-actions-2")).toBeTruthy());
    fireEvent.press(getByTestId("album-comment-actions-2"));
    fireEvent.press(getByTestId("album-comment-menu-edit"));
    await waitFor(() => expect(getByTestId("album-comment-edit-prompt-input").props.value).toBe("Thanks!"));
    fireEvent.changeText(getByTestId("album-comment-edit-prompt-input"), "Thank you!");
    fireEvent.press(getByTestId("album-comment-edit-prompt-submit"));
    await waitFor(() => expect(getByTestId("album-comment-text-2").props.children).toBe("Thank you!"));
    expect(sent).toEqual([{ call: `PATCH ${THREAD}comments/2/`, body: { text: "Thank you!" } }]);
  });

  it("deletes your own comment after asking", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const sent: Sent[] = [];
    const { getByTestId, queryByTestId } = renderThread(server(sent));
    await waitFor(() => expect(getByTestId("album-comment-actions-2")).toBeTruthy());
    fireEvent.press(getByTestId("album-comment-actions-2"));
    fireEvent.press(getByTestId("album-comment-menu-delete"));
    expect(alert).toHaveBeenCalledWith("Delete this comment?", "Nobody in the album sees it any more.", expect.any(Array));
    expect(sent).toEqual([]);
    confirmLastAlert(alert);
    await waitFor(() => expect(queryByTestId("album-comment-2")).toBeNull());
    expect(sent).toEqual([{ call: `DELETE ${THREAD}comments/2/`, body: null }]);
  });

  it("offers only delete on a comment the owner may delete but not edit", async () => {
    const theirs = { ...comment(4, ANNA, "Hello", false), can_delete: true };
    const { getByTestId, queryByTestId } = renderThread(server([], { comments: [theirs] }));
    await waitFor(() => expect(getByTestId("album-comment-actions-4")).toBeTruthy());
    fireEvent.press(getByTestId("album-comment-actions-4"));
    expect(getByTestId("album-comment-menu-delete")).toBeTruthy();
    expect(queryByTestId("album-comment-menu-edit")).toBeNull();
  });

  it("hides the field and the heart when comments are off", async () => {
    const { getByTestId, queryByTestId } = renderThread(server([], { commentsEnabled: false }));
    await waitFor(() => expect(getByTestId("album-thread-comments-off")).toBeTruthy());
    expect(queryByTestId("album-thread-input")).toBeNull();
    expect(queryByTestId("album-thread-like")).toBeNull();
    expect(getByTestId("album-thread-liked-by")).toBeTruthy();
  });

  it("shows the offline state and sends nothing", async () => {
    const sent: Sent[] = [];
    const { getByTestId, queryByTestId } = renderThread(server(sent), false);
    expect(getByTestId("album-thread-offline")).toBeTruthy();
    expect(queryByTestId("album-thread-input")).toBeNull();
    expect(getByTestId("album-thread-like").props.accessibilityState).toMatchObject({ disabled: true });
    expect(sent).toEqual([]);
  });
});

describe("The viewer's album context", () => {
  it("rides along in the route from an album and reads back", () => {
    const route = photoRoute({ key: "k", photoId: "p1", imageHash: "h1" }, { albumId: 5 });
    expect(route.params.ua).toBe("5");
    expect(threadAlbumFromParams(route.params)).toBe(5);
    expect(photoRoute({ key: "k", imageHash: "h1" }).params.ua).toBeUndefined();
    expect(threadAlbumFromParams({ ua: "-3" })).toBeNull();
    expect(threadAlbumFromParams({ ua: "x" })).toBeNull();
    expect(threadAlbumFromParams({})).toBeNull();
  });
});
