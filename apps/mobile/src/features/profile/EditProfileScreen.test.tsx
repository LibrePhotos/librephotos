import { fireEvent, waitFor } from "@testing-library/react-native";
import { jsonResponse, makeMockClient, renderWithProviders } from "@/test/test-utils";
import { useAuthStore } from "@/stores/auth";
import { useSettingsStore } from "@/stores/settings";
import { useToastStore } from "@/stores/toasts";
import SELF_USER from "../../../../../packages/api-client/src/__tests__/fixtures/user.json";
import { uploadFaceAsAvatar } from "./avatarUpload";
import { EditProfileScreen } from "./EditProfileScreen";

jest.mock("./avatarUpload", () => ({ uploadFaceAsAvatar: jest.fn(async () => undefined) }));

const PEOPLE = {
  count: 2,
  next: null,
  previous: null,
  results: [
    { id: 11, name: "Grace", face_url: "/media/faces/11.jpg", face_count: 3, face_photo_url: null },
    { id: 12, name: "Nobody", face_url: null, face_count: 1, face_photo_url: null },
  ],
};

function client(patches: unknown[], answer: () => Response = () => jsonResponse(SELF_USER)) {
  return makeMockClient(async (url, init) => {
    if (url.includes("/user/1/") && init?.method === "PATCH") {
      patches.push(JSON.parse(String(init.body)));
      return answer();
    }
    if (url.includes("/user/1/")) return jsonResponse({ ...SELF_USER, has_password: true });
    if (url.includes("/persons/")) return jsonResponse(PEOPLE);
    return jsonResponse({}, 404);
  });
}

describe("EditProfileScreen", () => {
  beforeEach(() => {
    useAuthStore.setState({ userId: 1 });
    useSettingsStore.setState({ serverUrl: "https://test.local" });
    useToastStore.setState({ toasts: [] });
    globalThis.__mockNetworkConnected = true;
    jest.mocked(uploadFaceAsAvatar).mockClear();
  });

  it("saves a new name and public sharing", async () => {
    const patches: unknown[] = [];
    const { getByTestId } = renderWithProviders(<EditProfileScreen />, client(patches));
    await waitFor(() => expect(getByTestId("profile-first-name").props.value).toBe(SELF_USER.first_name));
    expect(getByTestId("profile-save")).toBeDisabled();
    fireEvent.changeText(getByTestId("profile-first-name"), "Grace");
    fireEvent(getByTestId("profile-public-sharing"), "valueChange", true);
    fireEvent.press(getByTestId("profile-save"));
    await waitFor(() =>
      expect(patches).toEqual([
        { first_name: "Grace", last_name: SELF_USER.last_name, email: SELF_USER.email, public_sharing: true },
      ])
    );
  });

  it("asks for the current password before changing the email address", async () => {
    const patches: unknown[] = [];
    const { getByTestId } = renderWithProviders(<EditProfileScreen />, client(patches));
    await waitFor(() => expect(getByTestId("profile-email")).toBeTruthy());
    fireEvent.changeText(getByTestId("profile-email"), "new@example.com");
    fireEvent.press(getByTestId("profile-save"));
    fireEvent.changeText(getByTestId("profile-current-password-input"), "secret");
    fireEvent.press(getByTestId("profile-current-password-submit"));
    await waitFor(() => expect(patches).toHaveLength(1));
    expect(patches[0]).toMatchObject({ email: "new@example.com", current_password: "secret" });
  });

  it("says when the current password is wrong", async () => {
    const patches: unknown[] = [];
    const refused = () =>
      jsonResponse({ errors: [{ field: "current_password", message: "No", code: "current_password_incorrect" }] }, 400);
    const { getByTestId } = renderWithProviders(<EditProfileScreen />, client(patches, refused));
    await waitFor(() => expect(getByTestId("profile-email")).toBeTruthy());
    fireEvent.changeText(getByTestId("profile-email"), "new@example.com");
    fireEvent.press(getByTestId("profile-save"));
    fireEvent.changeText(getByTestId("profile-current-password-input"), "wrong");
    fireEvent.press(getByTestId("profile-current-password-submit"));
    await waitFor(() => expect(useToastStore.getState().toasts.at(-1)?.message).toBe("That is not your current password."));
  });

  it("makes a person's face the profile picture", async () => {
    const { getByTestId, queryByTestId } = renderWithProviders(<EditProfileScreen />, client([]));
    await waitFor(() => expect(getByTestId("avatar-choose-face")).toBeTruthy());
    fireEvent.press(getByTestId("avatar-choose-face"));
    await waitFor(() => expect(getByTestId("avatar-face-11")).toBeTruthy());
    expect(queryByTestId("avatar-face-12")).toBeNull();
    fireEvent.press(getByTestId("avatar-face-11"));
    fireEvent.press(getByTestId("avatar-upload"));
    await waitFor(() => expect(uploadFaceAsAvatar).toHaveBeenCalledWith(expect.anything(), "https://test.local/media/faces/11.jpg", 1));
  });
});
