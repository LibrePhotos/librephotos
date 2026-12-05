import { z } from "zod";

export const OWN_COMPUTER_ENTRIES = ["password", "window", "password_first"] as const;

export const OwnComputer = z.object({
  here: z.boolean(),
  entry: z.enum(OWN_COMPUTER_ENTRIES),
  asks: z.boolean(),
});
export type OwnComputer = z.infer<typeof OwnComputer>;

export type OwnWindowPage = "photos" | "password";

export const WINDOW_ANSWERS = ["opened", "not_opened", "cancelled", "unavailable", "busy"] as const;

export const OpenedWindow = z.object({ answer: z.enum(WINDOW_ANSWERS) });
export type OpenedWindow = z.infer<typeof OpenedWindow>;

export const DEVICE_STATES = ["this_computer", "home_network", "given", "server"] as const;

export const OtherDevices = z.object({
  state: z.enum(DEVICE_STATES),
  can_change: z.boolean(),
  address: z.string().nullable(),
  needs_password: z.boolean(),
});
export type OtherDevices = z.infer<typeof OtherDevices>;

export type OtherDevicesRequest = { allow: boolean; password?: string };
