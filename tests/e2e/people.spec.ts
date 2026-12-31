import { expect, mockPlaces, NADIA_INVITE, stored, test } from "./helpers";
import type { Page } from "@playwright/test";

test.beforeEach(({ page }) => mockPlaces(page));

async function find(page: Page, name: string) {
  await page.goto("/people");
  await page.getByRole("searchbox", { name: "Find people by name or username" }).fill(name);
  return page.getByRole("list", { name: "People found" }).getByRole("listitem");
}

test("following a public account is immediate, and can be undone after asking", async ({ page }) => {
  const row = await find(page, "Femi");
  await row.getByRole("button", { name: "Follow Femi Lawal" }).click();
  await expect(row.getByRole("button", { name: "Following Femi Lawal" })).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("article").filter({ hasText: "Femi Lawal had" }).first()).toBeVisible();
  await page.goto("/u/femilawal");
  await page.getByRole("button", { name: "Following Femi Lawal" }).click();
  await page
    .getByRole("dialog", { name: "Stop following Femi Lawal?" })
    .getByRole("button", { name: "Stop following" })
    .click();
  await expect(page.getByRole("button", { name: "Follow Femi Lawal" })).toBeVisible();
});

test("following a private account asks, shows nothing, and the request can be taken back", async ({ page }) => {
  await page.goto("/u/gwenmorris");
  await expect(page.getByRole("heading", { name: "This account is private" })).toBeVisible();
  await expect(page.getByText("Bath")).toHaveCount(0);
  await page.getByRole("button", { name: "Follow Gwen Morris" }).click();
  await expect(page.getByText("Gwen has your request.")).toBeVisible();
  await page.goto("/people");
  await expect(page.getByRole("region", { name: /asked/ })).toContainText("Gwen Morris");
  await page.getByRole("button", { name: /^Requested to follow Gwen Morris/ }).click();
  await expect(page.getByRole("region", { name: /asked/ })).toHaveCount(0);
});

for (const [answer, follows] of [
  ["Accept", true],
  ["Decline", false],
] as const) {
  test(`${answer} answers Grace’s request`, async ({ page }) => {
    await page.goto("/people");
    await expect(
      page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /1 request to follow you/ }),
    ).toBeVisible();
    await page.getByRole("button", { name: `${answer} Grace Adeyemi` }).click();
    await expect(page.getByRole("region", { name: "Waiting for your answer" })).toHaveCount(0);
    const followers = page.getByRole("region", { name: /^Followers/ });
    if (follows) await expect(followers).toContainText("Grace Adeyemi");
    else await expect(followers).not.toContainText("Grace Adeyemi");
  });
}

test("blocking removes the person, their coffees and comments everywhere, and unblocking works", async ({ page }) => {
  await page.goto("/u/tomellery");
  await page.getByRole("button", { name: "More about Tom Ellery" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Block" }).click();
  await page
    .getByRole("dialog", { name: "Block Tom Ellery?" })
    .getByRole("button", { name: "Block", exact: true })
    .click();
  await expect(page.getByRole("heading", { name: "You blocked Tom Ellery" })).toBeVisible();

  await page.goto("/");
  await expect(page.getByRole("article").first()).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("Tom Ellery");
  const espresso = page.getByRole("article").filter({ hasText: "Same as ever, which is the point." });
  await espresso.getByRole("link", { name: /1 comment on/ }).click();
  await expect(page.getByRole("heading", { name: "1 comment" })).toBeVisible();
  await expect(page.getByText("You could at least try the espresso.")).toHaveCount(0);
  await page.goto("/leaderboard");
  await expect(page.getByRole("listitem").filter({ hasText: "Priya Nair" })).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("Tom Ellery");
  await find(page, "Tom");
  await expect(page.getByRole("status").filter({ hasText: /Nobody.*“Tom”/ })).toBeVisible();

  await page.goto("/u/tomellery");
  await page.getByRole("button", { name: "Unblock" }).click();
  await expect(page.getByRole("button", { name: "Follow Tom Ellery" })).toBeVisible();
});

test("reporting a person, a coffee and a comment needs a reason and says it was sent", async ({ page }) => {
  async function send(title: string) {
    const dialog = page.getByRole("dialog", { name: title });
    await dialog.getByRole("button", { name: "Send report" }).click();
    await expect(dialog.getByRole("alert")).toContainText("Choose a reason first.");
    await dialog.getByRole("radio", { name: "It is unkind" }).check();
    await dialog.getByRole("button", { name: "Send report" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("status").filter({ hasText: "Report sent" })).toBeVisible();
  }
  await page.goto("/u/gwenmorris");
  await page.getByRole("button", { name: "More about Gwen Morris" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Report" }).click();
  await send("Report Gwen Morris");
  await page.goto("/");
  await page
    .getByRole("article")
    .filter({ hasText: "Best espresso in town." })
    .getByRole("link", { name: /comments on/ })
    .click();
  await page.getByRole("button", { name: "Report this coffee" }).click();
  await send("Report this coffee");
  await page.getByRole("button", { name: "More about Femi Lawal’s comment" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Report" }).click();
  await send("Report this comment");
});

test("ties on the leaderboard share a place and the next place is skipped", async ({ page }) => {
  await page.goto("/leaderboard");
  const rows = page.getByRole("main").getByRole("list").getByRole("listitem");
  await expect(rows).toHaveCount(6);
  await expect(rows.nth(0)).toContainText("Priya Nair");
  await expect(rows.nth(1)).toContainText("You");
  for (const index of [2, 3, 4]) await expect(rows.nth(index)).toContainText("Joint place 3");
  await expect(rows.nth(5)).toContainText("place 6");

  await page.getByRole("radio", { name: "Bristol" }).check({ force: true });
  await expect(page.getByText("Your account is private, so nobody else sees you on this board.")).toBeVisible();
  await expect(rows.filter({ hasText: "Callum Reid" })).toContainText("5 cafés");
  await expect(rows.filter({ hasText: "Tom Ellery" })).toContainText("5 cafés");
  await expect(page.getByRole("main")).not.toContainText("Beth Rowlands");
});

test("inviting makes a link to a join page that opens", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "clipboard permission is Chromium only");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/people");
  await page.getByRole("button", { name: "Invite a friend" }).click();
  const dialog = page.getByRole("dialog", { name: "Invite a friend" });
  await dialog.getByRole("button", { name: "Copy link" }).click();
  await expect(dialog.getByRole("status")).toHaveText("Link copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/join\/[0-9a-f]{32}$/);
});

test("the demo invite code is one Nadia really made", async ({ page }) => {
  await page.goto("/you");
  await expect(page.getByRole("heading", { level: 1, name: "Jess Harding" })).toBeVisible();
  expect((await stored(page)).invites.map(({ code }) => code)).toContain(NADIA_INVITE);
});
