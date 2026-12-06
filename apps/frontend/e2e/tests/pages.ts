import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";

export class LoginPage {
  readonly username: Locator;

  readonly password: Locator;

  readonly submit: Locator;

  constructor(readonly page: Page) {
    this.username = page.getByRole("textbox", { name: "Name or username", exact: true });
    this.password = page.getByRole("textbox", { name: "Password", exact: true });
    this.submit = page.getByRole("button", { name: "Sign in", exact: true });
  }

  async goto() {
    await this.page.goto("/login");
    await expect(this.page.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
    await expect(this.username, "the sign-in form has no name field").toBeVisible();
    await expect(this.password, "the sign-in form has no Password field").toBeVisible();
  }

  async login(username: string, password: string) {
    await this.goto();
    await this.username.fill(username);
    await this.password.fill(password);
    await this.submit.click();
  }
}

export class TimelinePage {
  readonly heading: Locator;

  /**
   * One button per loaded photo in the justified grid. The grid first lays out a placeholder per
   * photo the day list counts, labelled just "Photo", and swaps in the photos when their page
   * arrives; a placeholder opens nothing, so a test that clicks one races that page.
   */
  readonly photos: Locator;

  constructor(readonly page: Page) {
    this.heading = page.getByRole("main").getByRole("heading", { name: "Photos", level: 1 });
    this.photos = page.getByRole("main").getByRole("button", { name: /^Photo taken / });
  }

  async goto() {
    await this.page.goto("/");
    await expect(this.heading).toBeVisible();
  }

  dayHeader(day: string) {
    return this.page.getByRole("main").getByText(day, { exact: true });
  }
}

export class Lightbox {
  readonly dialog: Locator;

  readonly image: Locator;

  readonly favoriteButton: Locator;

  constructor(readonly page: Page) {
    this.dialog = page.getByRole("dialog");
    this.image = this.dialog.locator("img[src*='/media/thumbnails_big/'], img[src*='/media/photos/']").first();
    this.favoriteButton = this.dialog.getByRole("button", { name: /^(Add to|Remove from) favorites/ });
  }
}

export class Header {
  readonly profileButton: Locator;

  constructor(readonly page: Page) {
    this.profileButton = page.getByRole("banner").getByRole("button", { name: "Account menu" });
  }

  async logout() {
    await this.profileButton.click();
    await this.page.getByRole("menuitem", { name: "Log out" }).click();
  }
}

/** Whether an <img> finished loading real pixels (not a broken or empty image). */
export async function isImageLoaded(image: Locator) {
  return image.evaluate(el => el instanceof HTMLImageElement && el.complete && el.naturalWidth > 0);
}
