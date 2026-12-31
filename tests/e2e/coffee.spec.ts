import { choices, expect, flavour, JESS, mockPlaces, question, rankedNames, stored, test, verdict } from "./helpers";
import type { Page } from "@playwright/test";

test.beforeEach(({ page }) => mockPlaces(page));

/** Older coffees load as the feed is scrolled, so an old one is found on my own page. */
const mine = (page: Page, note: string) => page.getByRole("article").filter({ hasText: note });

test("editing the drink, flavours and note changes the coffee everywhere", async ({ page }) => {
  await page.goto("/");
  await mine(page, "Same as ever, which is the point.").getByRole("link", { name: /^Edit/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Edit coffee" })).toBeVisible();
  await page.getByRole("radio", { name: "Cortado" }).check({ force: true });
  await flavour(page, "Nutty").click();
  await flavour(page, "Berry").click();
  await page.getByRole("textbox", { name: "Note" }).fill("Changed my mind.");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Changes saved" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Tidewheel" })).toBeVisible();
  await page.goto("/");
  await expect(mine(page, "Changed my mind.")).toContainText("Chocolate and berry");
  await expect(mine(page, "Changed my mind.")).toContainText("You had a cortado");
});

test("editing the latest verdict moves the café and offers comparisons", async ({ page }) => {
  await page.goto("/");
  await mine(page, "Same as ever, which is the point.").getByRole("link", { name: /^Edit/ }).click();
  await verdict(page, "once").check({ force: true });
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(question(page)).toBeVisible();
  await expect(choices(page).first()).toContainText("Tidewheel");
  const state = await stored(page);
  expect(state.rankings.filter(({ userId, verdict: said }) => userId === JESS && said === "once")).toHaveLength(4);
});

test("an edit with no flavours is refused", async ({ page }) => {
  await page.goto("/");
  await mine(page, "Get the seat by the radiator.").getByRole("link", { name: /^Edit/ }).click();
  await flavour(page, "Caramel").click();
  await flavour(page, "Nutty").click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("group", { name: "Flavours" })).toContainText("Choose at least one");
});

test("deleting the only coffee at a café asks first, then takes the café off my list", async ({ page }) => {
  await page.goto("/you");
  await page.getByRole("button", { name: "Show older coffees" }).click();
  await mine(page, "Lovely room, sour coffee.").getByRole("link", { name: /^Edit/ }).click();
  await page.getByRole("button", { name: "Delete this coffee" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete this coffee?" });
  await dialog.getByRole("button", { name: "Keep it" }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Delete this coffee" }).click();
  await dialog.getByRole("button", { name: "Delete coffee" }).click();
  await expect(page).toHaveURL("/you");
  await expect(page.getByRole("status").filter({ hasText: "Coffee deleted" })).toBeVisible();
  expect(rankedNames(await stored(page))).not.toContain("Quiet Kettle");
});

test("nobody else’s coffee can be edited by its address", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("article").first()).toBeVisible();
  const theirs = (await stored(page)).coffees.find(({ userId }) => userId !== JESS);
  await page.goto(`/coffee/${theirs?.id}/edit`);
  await expect(page.getByText("There is no coffee of yours here to edit.")).toBeVisible();
});

test("liking counts once and can be taken back", async ({ page }) => {
  await page.goto("/");
  const like = mine(page, "Best espresso in town.").getByRole("button", { name: /^Like/ });
  await expect(like).toHaveAccessibleName(/2 likes$/);
  await like.click();
  await expect(like).toHaveAttribute("aria-pressed", "true");
  await expect(like).toHaveAccessibleName(/3 likes$/);
  await page.reload();
  await expect(like).toHaveAttribute("aria-pressed", "true");
  await like.click();
  await expect(like).toHaveAccessibleName(/2 likes$/);
});

test("commenting, and deleting only my own comment", async ({ page }) => {
  await page.goto("/");
  await mine(page, "Best espresso in town.")
    .getByRole("link", { name: /comments on/ })
    .click();
  await expect(page.getByRole("heading", { name: "2 comments" })).toBeVisible();
  await page.getByRole("textbox", { name: "Add a comment" }).fill("Not today, Tom.");
  await page.getByRole("button", { name: "Post" }).click();
  await expect(page.getByRole("heading", { name: "3 comments" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Add a comment" })).toHaveValue("");

  await page.getByRole("button", { name: "More about Marcin Zielak’s comment" }).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Report" })).toBeVisible();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Delete" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "More about your comment" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("heading", { name: "2 comments" })).toBeVisible();
});

test("an empty comment posts nothing, and one that is too long says by how much", async ({ page }) => {
  await page.goto("/");
  await mine(page, "Best espresso in town.")
    .getByRole("link", { name: /comments on/ })
    .click();
  const box = page.getByRole("textbox", { name: "Add a comment" });
  await box.fill("   ");
  await page.getByRole("button", { name: "Post" }).click();
  await expect(page.getByRole("heading", { name: "2 comments" })).toBeVisible();
  await box.fill("a".repeat(283));
  await expect(page.getByText("3 characters too many")).toBeVisible();
  await page.getByRole("button", { name: "Post" }).click();
  await expect(page.getByRole("heading", { name: "2 comments" })).toBeVisible();
  await expect(box).toHaveValue("a".repeat(283));
});

test("Want to try goes on and off, and logging a coffee there takes the café off", async ({ page }) => {
  await page.goto("/cafe/demo%3Amarrow");
  const want = page.getByRole("button", { name: "Want to try Marrow & Moth" });
  await want.click();
  await expect(want).toHaveAttribute("aria-pressed", "true");
  await page.goto("/map?show=want");
  const rows = page.getByRole("region", { name: "Cafés", exact: true }).getByRole("listitem");
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText("Marrow & Moth");
  await page.goto("/cafe/demo%3Amarrow");
  await want.click();
  await expect(want).toHaveAttribute("aria-pressed", "false");

  await page.goto("/add?cafe=demo%3Apenny-alder");
  await page.getByRole("radio", { name: "Latte" }).check({ force: true });
  await flavour(page, "Creamy").click();
  await verdict(page, "back").check({ force: true });
  await page.getByRole("button", { name: "Save coffee" }).click();
  await expect(question(page)).toBeVisible();
  await page.goto("/map?show=want");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("Gannet Coffee");
});
