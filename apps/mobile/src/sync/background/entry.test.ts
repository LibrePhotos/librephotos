import { main } from "../../../package.json";

const mockLoaded: string[] = [];

jest.mock("expo-task-manager", () => ({ defineTask: (name: string) => void mockLoaded.push(name) }));
jest.mock("expo-background-task", () => ({}));
jest.mock("expo-router/entry", () => void mockLoaded.push("expo-router/entry"), { virtual: true });
jest.mock("@/db/client", () => ({}));
jest.mock("@/lib/apiClient", () => ({}));
jest.mock("@/stores/settings", () => ({}));
jest.mock("@/features/auth/session", () => ({}));
jest.mock("@/lib/tokenStorage", () => ({}));
jest.mock("../run", () => ({}));

it("defines the background task in the app's entry file, because no screen loads in a background process", () => {
  jest.requireActual(`../../../${main}`);
  expect(mockLoaded).toEqual(["librephotos-background-sync", "expo-router/entry"]);
});
