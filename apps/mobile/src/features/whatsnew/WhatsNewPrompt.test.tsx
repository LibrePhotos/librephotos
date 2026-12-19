import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { jsonResponse, makeMockClient, renderWithProviders } from "@/test/test-utils";
import i18n from "@/i18n";
import { useAuthStore } from "@/stores/auth";
import SELF_USER from "../../../../../packages/api-client/src/__tests__/fixtures/user.json";
import SITE_SETTINGS from "../../../../../packages/api-client/src/__tests__/fixtures/siteSettings.json";
import { WHATS_NEW_RELEASES } from "./releases";
import { WhatsNewPrompt } from "./WhatsNewPrompt";

const newest = WHATS_NEW_RELEASES[0];
const oldest = WHATS_NEW_RELEASES[WHATS_NEW_RELEASES.length - 1];

function client(user: object, patches: unknown[]) {
  return makeMockClient(async (url, init) => {
    if (url.includes("/user/1/") && init?.method === "PATCH") {
      const body: unknown = JSON.parse(String(init.body));
      patches.push(body);
      return jsonResponse({ ...SELF_USER, ...user, last_seen_release: newest?.versions[0] });
    }
    if (url.includes("/user/1/")) return jsonResponse({ ...SELF_USER, ...user });
    if (url.includes("/imagetag/")) return jsonResponse({ image_tag: newest?.versions[0] ?? "", git_hash: "abc" });
    if (url.includes("/sitesettings")) return jsonResponse({ ...SITE_SETTINGS, whats_new_enabled: true });
    return jsonResponse({}, 404);
  });
}

describe("WhatsNewPrompt", () => {
  beforeEach(() => {
    useAuthStore.setState({ userId: 1 });
    globalThis.__mockNetworkConnected = true;
  });

  it("shows the releases since the last one seen and remembers the new one on close", async () => {
    const patches: unknown[] = [];
    const user = { show_whats_new: true, last_seen_release: oldest?.versions[0], is_superuser: true };
    const { getByTestId } = renderWithProviders(<WhatsNewPrompt />, client(user, patches));
    await waitFor(() => expect(getByTestId(`whats-new-${newest?.release}`)).toBeTruthy());
    fireEvent.press(getByTestId("whats-new-close"));
    await waitFor(() => expect(patches).toEqual([{ last_seen_release: newest?.versions[0] }]));
  });

  it("shows the releases in the app language when they are translated", async () => {
    await act(async () => {
      await i18n.changeLanguage("de");
    });
    try {
      const user = { show_whats_new: true, last_seen_release: oldest?.versions[0], is_superuser: true };
      const { getByText } = renderWithProviders(<WhatsNewPrompt />, client(user, []));
      await waitFor(() => expect(getByText(newest?.translations?.de?.title ?? "missing")).toBeTruthy());
      expect(getByText(newest?.translations?.de?.title ?? "missing").props.accessibilityLanguage).toBe("de");
    } finally {
      await act(async () => {
        await i18n.changeLanguage("en");
      });
    }
  });

  it("stays quiet when the user turned it off", async () => {
    const patches: unknown[] = [];
    const user = { show_whats_new: false, last_seen_release: oldest?.versions[0] };
    const { queryByTestId } = renderWithProviders(<WhatsNewPrompt />, client(user, patches));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(queryByTestId("whats-new")).toBeNull();
    expect(patches).toEqual([]);
  });
});
