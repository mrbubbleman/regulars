import { expect, mockPlaces, stored, test } from "./helpers";
import type { Page } from "@playwright/test";

test.beforeEach(({ page }) => mockPlaces(page));

const panel = (page: Page) => page.getByRole("region", { name: "Cafés", exact: true });
const rows = (page: Page) => panel(page).getByRole("listitem");
const show = (page: Page, name: string) => panel(page).getByRole("radio", { name }).check({ force: true });

test("the four lists show the right cafés in the right order", async ({ page }) => {
  await page.goto("/map");
  await expect(rows(page)).toHaveCount(15);
  await show(page, "Been");
  await expect(rows(page)).toHaveCount(8);
  await expect(rows(page).first()).toContainText("Tidewheel");
  await expect(rows(page).last()).toContainText("Blue Ledger");
  await show(page, "Want to try");
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first()).toContainText("Penny Alder");
  await show(page, "For you");
  await expect(rows(page).first()).toContainText(/would go back/);
  await expect(panel(page)).not.toContainText("Tidewheel");
  await expect(page).toHaveURL(/show=for-you/);
});

test("drink, flavour and verdict filters combine, survive a refresh and clear", async ({ page }) => {
  await page.goto("/map");
  await page.getByRole("button", { name: "Filter" }).click();
  const sheet = page.getByRole("dialog", { name: /^Filters/ });
  await sheet.getByRole("checkbox", { name: "Espresso" }).check({ force: true });
  await expect(sheet).toHaveAccessibleName("Filters, 1 on");
  await sheet.getByRole("checkbox", { name: "Smoky" }).check({ force: true });
  await sheet.getByRole("button", { name: "Show 1 café" }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText("Blue Ledger");
  await page.reload();
  await expect(rows(page)).toHaveCount(1);
  await page.getByRole("button", { name: /^Filter/ }).click();
  await sheet.getByRole("checkbox", { name: "It was all right" }).check({ force: true });
  await sheet.getByRole("button", { name: "Show 0 cafés" }).click();
  await expect(panel(page)).toContainText("No café here matches your filters.");
  await panel(page).getByRole("button", { name: "Clear filters" }).click();
  await expect(rows(page)).toHaveCount(15);
});

test("choosing a café on the list presses its pin, and choosing a pin opens its row", async ({ page }) => {
  await page.goto("/map?show=been&cafe=demo%3Aquiet-kettle");
  const map = page.getByRole("region", { name: "Map", exact: true });
  await expect(map.getByRole("button", { name: "Quiet Kettle" })).toHaveAttribute("aria-pressed", "true");
  await rows(page)
    .getByRole("button", { name: /Lamplight & Rye/ })
    .click();
  const pin = map.getByRole("button", { name: "Lamplight & Rye" });
  await expect(pin).toHaveAttribute("aria-pressed", "true");
  await rows(page)
    .getByRole("button", { name: /Lamplight & Rye/ })
    .click();
  await expect(rows(page).getByRole("button", { name: /Lamplight & Rye/ })).toHaveAttribute("aria-expanded", "false");
});

test("choosing any café on a phone scrolls only the list", async ({ page }) => {
  await page.goto("/map");
  await expect(rows(page)).toHaveCount(15);
  const names = (await rows(page).getByRole("button").all()).length;
  for (let index = 0; index < names; index++) {
    await rows(page).nth(index).getByRole("button").first().click();
    await expect(rows(page).nth(index).getByRole("button").first()).toHaveAttribute("aria-expanded", "true");
    const moved = await page.evaluate(() => {
      const boxes: string[] = [];
      for (const element of document.querySelectorAll("body, main, main *")) {
        if (element.tagName !== "UL" && element.scrollTop > 0) boxes.push(element.className || element.tagName);
      }
      return { page: window.scrollY, boxes };
    });
    expect(moved).toEqual({ page: 0, boxes: [] });
  }
});

test("when the map tiles fail the list still works and says so, with the tiles mocked", async ({ page, problems }) => {
  await page.route("https://tiles.openfreemap.org/**", (route) => route.abort());
  await page.goto("/map");
  await expect(panel(page).getByRole("alert")).toContainText("The map background did not load.");
  await expect(rows(page)).toHaveCount(15);
  problems.splice(
    0,
    problems.length,
    ...problems.filter((text) => !/ERR_FAILED|Failed to fetch|openfreemap/.test(text)),
  );
});

test("resetting the demo puts the samples back", async ({ page }) => {
  await page.goto("/cafe/demo%3Amarrow");
  await page.getByRole("button", { name: "Want to try Marrow & Moth" }).click();
  await expect.poll(async () => (await stored(page)).wants.length).toBe(3);
  await page.goto("/you");
  await page
    .getByRole("main")
    .getByRole("button", { name: "Demo data" })
    .or(page.getByRole("navigation").getByRole("button", { name: "Demo data" }))
    .first()
    .click();
  await page
    .getByRole("dialog", { name: "This is sample data" })
    .getByRole("button", { name: "Reset the demo" })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect((await stored(page)).wants).toHaveLength(2);
  await expect(page.getByRole("link", { name: /^Want to try/ })).toContainText("2");
});
