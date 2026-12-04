import type { ListUser } from "@librephotos/api-client";
import React, { act } from "react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api_client/apiError";
import type { UserUpdate } from "../../api_client/user/hooks";
import i18n from "../../i18n";
import { defined } from "../../util/defined.test-utils";
import { click, renderInMantine, setUpMantineDom } from "../modals/confirmModal.test-utils";
import { testUser } from "../whatsnew/whatsNewFixture.test-utils";
import { MissingEmailCard } from "./MissingEmailCard";

type SaveOptions = { onError?: (error: unknown) => void };

const stubs = vi.hoisted(() => ({
  user: undefined as unknown,
  accounts: undefined as Partial<ListUser>[] | undefined,
  save: vi.fn<(user: UserUpdate, options?: SaveOptions) => void>(),
  updateUserError: vi.fn<(message?: string) => void>(),
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children }: { to: string; children: React.ReactNode }) => <a href={to}>{children}</a>,
}));
vi.mock("../../api_client/user/hooks", () => ({
  useCurrentUserSelfDetailsQuery: () => ({ data: stubs.user }),
  useFetchUserListQuery: () => ({ data: stubs.accounts }),
  useUpdateUserMutation: () => ({ mutate: stubs.save, isPending: false }),
}));
vi.mock("../../service/notifications", () => ({ notification: { updateUserError: stubs.updateUserError } }));

const setInputValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;

async function type(input: HTMLInputElement | null, value: string) {
  const field = defined(input, "the field");
  await act(async () => {
    setInputValue?.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function fillAndSave(container: HTMLElement, email: string, password?: string) {
  await type(container.querySelector('input[autocomplete="email"]'), email);
  if (password !== undefined) await type(container.querySelector('input[type="password"]'), password);
  await click(defined(container.querySelector<HTMLElement>('button[type="submit"]'), "Save address"));
}

beforeAll(async () => {
  setUpMantineDom();
  await i18n.changeLanguage("en");
});

beforeEach(() => {
  document.body.innerHTML = "";
  vi.clearAllMocks();
  stubs.user = testUser({ email: "", has_password: true });
  stubs.accounts = [
    { id: 7, email: "" },
    { id: 8, email: "peter@example.org" },
  ];
});

describe("MissingEmailCard", () => {
  it("asks for the own address and saves it with the current password", async () => {
    const { container } = await renderInMantine(<MissingEmailCard />);
    expect(container.textContent).toContain("Add your own email address");
    expect(container.textContent).toContain(`Without one, "${i18n.t("passwordreset.forgotpassword")}" cannot`);
    expect(container.textContent).toContain("Add it, then send a test email.");
    expect(container.textContent).not.toContain("other account");

    await fillAndSave(container, "ada@example.org", "sample-pass");

    expect(stubs.save).toHaveBeenCalledTimes(1);
    expect(stubs.save.mock.calls[0]?.[0]).toEqual({
      id: 7,
      email: "ada@example.org",
      current_password: "sample-pass",
    });
  });

  it("sends nothing that is not an address", async () => {
    const { container } = await renderInMantine(<MissingEmailCard />);
    await fillAndSave(container, "ada", "sample-pass");
    expect(stubs.save).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Enter an email address, for example anna@example.org.");
  });

  it("points at the profile when the server wants a fresh sign-in", async () => {
    stubs.user = testUser({ email: "", has_password: false });
    stubs.save.mockImplementation((_user, options) =>
      options?.onError?.(new ApiError("Refused", 400, null, "", { errors: [{ code: "reauthentication_required" }] }))
    );
    const { container } = await renderInMantine(<MissingEmailCard />);
    expect(container.querySelector('input[type="password"]')).toBeNull();

    await fillAndSave(container, "ada@example.org");

    expect(stubs.save.mock.calls[0]?.[0]).toEqual({ id: 7, email: "ada@example.org" });
    expect(container.querySelector('[role="alert"] a')?.getAttribute("href")).toBe("/profile");
    expect(stubs.updateUserError).not.toHaveBeenCalled();
  });

  it("counts the other accounts without an address", async () => {
    stubs.user = testUser({ email: "ada@example.org" });
    stubs.accounts = [{ id: 7, email: "ada@example.org" }, { id: 8, email: "" }, { id: 9, email: "" }, { id: 10 }];
    const { container, rerender } = await renderInMantine(<MissingEmailCard />);
    expect(container.textContent).toContain("2 other accounts have no email address.");
    expect(container.querySelector("form")).toBeNull();

    stubs.accounts = [{ id: 7, email: "ada@example.org" }];
    await rerender(<MissingEmailCard key="again" />);
    expect(container.querySelector('[data-testid="missing-email"]')).toBeNull();
  });
});
