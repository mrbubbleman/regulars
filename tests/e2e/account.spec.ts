// Invites, settings, first run and deleting the account. The sign-in form only exists in live mode, so it is not here.
import { readFile } from "node:fs/promises";
import { expect, JESS, mockPlaces, NADIA_INVITE, stored, test } from "./helpers";
import type { Page } from "@playwright/test";

test.beforeEach(({ page }) => mockPlaces(page));

const field = (page: Page, name: RegExp) => page.getByRole("textbox", { name });

async function deleteAccount(page: Page) {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Delete my account" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete your account?" });
  await dialog.getByRole("textbox").fill("jessharding");
  await dialog.getByRole("button", { name: "Delete my account" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Who is this cup for?" })).toBeVisible();
}

test("an invite says who sent it, and accepting makes both people follow each other", async ({ page }) => {
  await page.goto(`/join/${NADIA_INVITE}`);
  await expect(page.getByRole("heading", { level: 1, name: "Nadia Rahman invited you" })).toBeVisible();
  const isApproved = ({ from, to, state }: { from: string; to: string; state: string }) =>
    state === "approved" && [from, to].includes(JESS);
  const before = (await stored(page)).follows.filter(isApproved).length;
  await page.getByRole("button", { name: "Follow each other" }).dblclick();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("status").filter({ hasText: "You and Nadia Rahman follow each other" })).toBeVisible();
  expect((await stored(page)).follows.filter(isApproved)).toHaveLength(before + 2);
  await expect(page.getByRole("article").filter({ hasText: "Nadia Rahman had" }).first()).toBeVisible();

  await page.goto(`/join/${NADIA_INVITE}`);
  await expect(page.getByRole("heading", { level: 1, name: "You already follow Nadia Rahman" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Accept|Follow/ })).toHaveCount(0);
});

test("Not now leaves without following", async ({ page }) => {
  await page.goto(`/join/${NADIA_INVITE}`);
  await page.getByRole("link", { name: "Not now" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("article").first()).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("Nadia Rahman had");
});

test("an unknown invite and my own are told apart from a good one", async ({ page }) => {
  await page.goto("/join/ffffffffffffffffffffffffffffffff");
  await expect(page.getByRole("heading", { level: 1, name: "This invite does not work" })).toBeVisible();
  await page.goto("/people");
  await page.getByRole("button", { name: "Invite a friend" }).click();
  const link = await page.getByRole("textbox", { name: "Invite link" }).inputValue();
  await page.goto(link);
  await expect(page.getByRole("heading", { level: 1, name: "This is your own invite" })).toBeVisible();
});

test("an invite survives making an account", async ({ page }) => {
  await deleteAccount(page);
  await page.goto(`/join/${NADIA_INVITE}`);
  await expect(page.getByText("Choose a name, then see who invited you.")).toBeVisible();
  await field(page, /^Name/).fill("Łukasz Ferry");
  await expect(field(page, /^Username/)).not.toHaveValue("");
  await page.getByRole("button", { name: "Make my account" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Nadia Rahman invited you" })).toBeVisible();
  await page.getByRole("button", { name: "Follow each other" }).click();
  await expect(page.getByRole("article").filter({ hasText: "Nadia Rahman had" }).first()).toBeVisible();
  const { people, myId } = await stored(page);
  expect(people.find(({ id }) => id === myId)).toMatchObject({ name: "Łukasz Ferry", visibility: "private" });
});

test("first run refuses a missing name, a bad username and a taken one", async ({ page }) => {
  await deleteAccount(page);
  const submit = page.getByRole("button", { name: "Make my account" });
  await submit.click();
  await expect(field(page, /^Name/)).toBeFocused();
  await expect(page.getByText("Enter your name.")).toBeVisible();
  await field(page, /^Name/).fill("Priya");
  await field(page, /^Username/).fill("ab");
  await submit.click();
  await expect(field(page, /^Username/)).toBeFocused();
  await field(page, /^Username/).fill("Priya_Nair");
  await submit.click();
  await expect(page.getByText("Someone already has that username.")).toBeVisible();
  await expect(field(page, /^Name/)).toHaveValue("Priya");
});

test("deleting the account needs the username, removes everything of mine, and the demo can come back", async ({
  page,
}) => {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Delete my account" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete your account?" });
  await dialog.getByRole("textbox").fill("priya_nair");
  await dialog.getByRole("button", { name: "Delete my account" }).click();
  await expect(dialog).toContainText("Type jessharding to go on.");
  await dialog.getByRole("button", { name: "Keep my account" }).click();
  await deleteAccount(page);
  const state = await stored(page);
  expect(JSON.stringify(state)).not.toContain(JESS);
  await page.getByRole("button", { name: "Go back to the sample data" }).click();
  await expect(page.getByRole("article").filter({ hasText: "Same as ever, which is the point." })).toBeVisible();
});

test("profile changes are saved and show on my page", async ({ page }) => {
  await page.goto("/settings");
  await field(page, /^Name/).fill("Jess H");
  await field(page, /^Username/).fill("jess_h");
  await field(page, /^Home city/).fill("Bath");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Profile saved" })).toBeVisible();
  await page.goto("/you");
  await expect(page.getByRole("heading", { level: 1, name: "Jess H" })).toBeVisible();
  await expect(page.getByRole("main")).toContainText("@jess_h");
  await expect(page.getByRole("main")).toContainText("Bath");
});

test("going public says what becomes visible, and nothing changes until it is confirmed", async ({ page }) => {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Make my account public" }).click();
  const dialog = page.getByRole("dialog", { name: "Make your account public?" });
  await expect(dialog).toContainText("cafés, coffees, notes and photos, a day or two late and without times");
  await dialog.getByRole("button", { name: "Keep it private" }).click();
  await expect(page.getByText("Your account is private.")).toBeVisible();
  await page.getByRole("button", { name: "Make my account public" }).click();
  await dialog.getByRole("button", { name: "Make it public" }).click();
  await expect(page.getByText("Your account is public.")).toBeVisible();
  expect((await stored(page)).people.find(({ id }) => id === JESS)?.visibility).toBe("public");
});

test("blocked people can be unblocked in settings", async ({ page }) => {
  await page.goto("/u/tomellery");
  await page.getByRole("button", { name: "More about Tom Ellery" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Block" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Block", exact: true }).click();
  await expect(page.getByRole("heading", { name: "You blocked Tom Ellery" })).toBeVisible();
  await page.goto("/settings");
  await page.getByRole("button", { name: "Unblock Tom Ellery" }).click();
  await expect(page.getByText("You have not blocked anyone.")).toBeVisible();
});

test("the export downloads my coffees and nobody else’s", async ({ page }) => {
  await page.goto("/settings");
  const waiting = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download my data" }).click();
  const download = await waiting;
  expect(download.suggestedFilename()).toMatch(/^regulars-\d{4}-\d\d-\d\d\.json$/);
  const text = await readFile(await download.path(), "utf8");
  const data = JSON.parse(text) as { coffees: unknown[]; profile: { username: string } };
  expect(data.profile.username).toBe("jessharding");
  expect(data.coffees).toHaveLength(13);
  expect(text).not.toContain("Best espresso in town.");
});

test("deleting the account also forgets a half-written coffee", async ({ page }) => {
  await page.goto("/add");
  await page.getByRole("radio", { name: "Latte" }).check({ force: true });
  await expect.poll(() => page.evaluate(() => JSON.stringify(localStorage).includes("regulars:draft"))).toBe(true);
  await deleteAccount(page);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.includes("draft")))).toEqual([]);
});

test("resetting the demo also forgets a half-written coffee", async ({ page }) => {
  await page.goto("/add");
  await page.getByRole("radio", { name: "Latte" }).check({ force: true });
  await page.goto("/settings");
  await page.getByRole("button", { name: "Reset the demo" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Reset the demo" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Demo reset" })).toBeVisible();
  await page.goto("/add");
  await expect(page.getByRole("button", { name: /^Tidewheel/ })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Latte" })).not.toBeChecked();
});

for (const target of ["//example.com/x", "https://example.com", "/\\example.com", "javascript:alert(1)"]) {
  test(`sign-in does not send anyone to ${target}`, async ({ page, baseURL }) => {
    await page.goto(`/sign-in?returnTo=${encodeURIComponent(target)}`);
    await expect(page.getByRole("article").first()).toBeVisible();
    expect(new URL(page.url()).origin).toBe(new URL(baseURL ?? "").origin);
  });
}
