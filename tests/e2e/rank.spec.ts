import { answer, choices, expect, fillCoffee, mockPlaces, question, rankedNames, save, stored, test } from "./helpers";
import type { Page } from "@playwright/test";

const NEW = "Marrow & Moth";

test.beforeEach(({ page }) => mockPlaces(page));

/** Saves a coffee somewhere new that goes under "I’d go back", where the samples hold four cafés. */
async function startRanking(page: Page) {
  await page.goto("/map");
  await expect(page.getByRole("region", { name: "Cafés", exact: true }).getByRole("listitem").first()).toBeVisible();
  await page.getByRole("link", { name: "Log a coffee" }).click();
  await fillCoffee(page, { cafe: NEW, drink: "Cortado", flavours: ["Creamy"], verdict: "back" });
  await save(page);
  await expect(question(page)).toBeVisible();
}

test("always preferring the new café puts it first", async ({ page }) => {
  await startRanking(page);
  while (await question(page).isVisible()) await answer(page, "new");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`${NEW} is number 1 of your 9 cafés`);
  expect(rankedNames(await stored(page))[0]).toBe(NEW);
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page).toHaveURL("/");
});

test("always preferring the others puts it last of its verdict", async ({ page }) => {
  await startRanking(page);
  while (await question(page).isVisible()) await answer(page, "old");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`${NEW} is number 5 of your 9 cafés`);
  expect(rankedNames(await stored(page)).slice(0, 5)).toEqual([
    "Tidewheel",
    "The Upstairs Room at Mabel Finch's Place",
    "Lamplight & Rye",
    "Fourpenny Bun",
    NEW,
  ]);
});

test("Back takes an answer away and asks the same question again", async ({ page }) => {
  await startRanking(page);
  const back = page.getByRole("button", { name: "Back" });
  await expect(back).toBeDisabled();
  const first = await choices(page).nth(1).innerText();
  await answer(page, "new");
  await expect(choices(page).nth(1)).not.toHaveText(first, { useInnerText: true });
  // Presses straight after an answer are ignored, whichever button they land on.
  await expect(async () => {
    if (await back.isEnabled()) await back.click();
    await expect(choices(page).nth(1)).toHaveText(first, { useInnerText: true, timeout: 300 });
  }).toPass();
  await expect(back).toBeDisabled();
});

test("Back works from the result as well", async ({ page }) => {
  await startRanking(page);
  while (await question(page).isVisible()) await answer(page, "new");
  await expect(async () => {
    if (!(await question(page).isVisible())) await page.getByRole("button", { name: "Back" }).click();
    await expect(question(page)).toBeVisible({ timeout: 300 });
  }).toPass();
  await expect(page.getByText("Last question")).toBeVisible();
});

test("Skip at once leaves the café in the middle of its list", async ({ page }) => {
  await startRanking(page);
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(page.getByRole("heading", { level: 1, name: NEW })).toBeVisible();
  expect(rankedNames(await stored(page)).indexOf(NEW)).toBe(2);
});

test("Skip after an answer uses the middle of what is left", async ({ page }) => {
  await startRanking(page);
  await answer(page, "old");
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(page.getByRole("heading", { level: 1, name: NEW })).toBeVisible();
  // Four others, third place lost against: places 3 and 4 are left, so the middle is place 4.
  expect(rankedNames(await stored(page)).indexOf(NEW)).toBeGreaterThanOrEqual(3);
});

test("leaving half way keeps the coffee and the answers so far", async ({ page }) => {
  await startRanking(page);
  await answer(page, "new");
  const kept = rankedNames(await stored(page)).indexOf(NEW);
  await page.goto("/you");
  await expect(page.getByRole("region", { name: "Your list" }).getByRole("listitem").nth(kept)).toContainText(NEW);
});

test("a refresh half way carries on from the same question", async ({ page }) => {
  await startRanking(page);
  await answer(page, "old");
  const asked = await choices(page).nth(1).innerText();
  await page.reload();
  await expect(question(page)).toBeVisible();
  await expect(choices(page).nth(1)).toHaveText(asked, { useInnerText: true });
});

test("leaving half way with the browser’s Back button shows the new order straight away", async ({ page }) => {
  await startRanking(page);
  await answer(page, "new");
  await answer(page, "new");
  expect(rankedNames(await stored(page))[0]).toBe(NEW);
  await page.goBack();
  await expect(page).toHaveURL(/\/map/);
  await page.getByRole("radio", { name: "Been" }).check({ force: true });
  await expect(page.getByRole("region", { name: "Cafés", exact: true }).getByRole("listitem").first()).toContainText(
    NEW,
  );
});

test("a double tap answers one question, not two", async ({ page }) => {
  await startRanking(page);
  await choices(page).first().dblclick();
  await expect(page).toHaveURL(/answers=b$/);
});
