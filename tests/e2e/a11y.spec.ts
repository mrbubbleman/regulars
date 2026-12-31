import AxeBuilder from "@axe-core/playwright";
import { answer, expect, fillCoffee, mockPlaces, NADIA_INVITE, question, test } from "./helpers";
import type { Page } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await mockPlaces(page);
  // Colours are measured, so nothing may be half way through a fade.
  await page.emulateMedia({ reducedMotion: "reduce" });
});

const SCREENS = {
  feed: "/",
  map: "/map",
  "map, been": "/map?show=been&cafe=demo%3Atidewheel",
  "map, for you": "/map?show=for-you",
  "log a coffee": "/add",
  leaderboard: "/leaderboard",
  you: "/you",
  people: "/people",
  "a person I follow": "/u/priya_nair",
  "a public stranger": "/u/femilawal",
  "a private stranger": "/u/gwenmorris",
  "a café": "/cafe/demo%3Atidewheel",
  "a coffee": "/coffee/00000000-0000-4000-8200-000000000001",
  "edit a coffee": "/coffee/00000000-0000-4000-8200-000000000001/edit",
  compare: "/rank/demo%3Atidewheel",
  "a missing café": "/cafe/none",
  settings: "/settings",
  "an invite": `/join/${NADIA_INVITE}`,
} as const;

async function settled(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toBeAttached();
  await expect(page.getByRole("status").filter({ hasText: /^(Getting|Counting|Searching)/ })).toHaveCount(0);
}

async function violations(page: Page) {
  const { violations: found } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .exclude("nextjs-portal")
    .analyze();
  return found.map(
    ({ id, impact, nodes }) => `${impact} ${id}: ${nodes.map(({ target }) => target.join(" ")).join(" | ")}`,
  );
}

for (const [name, path] of Object.entries(SCREENS)) {
  test(`axe finds nothing on ${name}`, async ({ page }) => {
    await page.goto(path);
    await settled(page);
    expect(await violations(page)).toEqual([]);
  });

  test(`touch targets on ${name} are at least 44 px`, async ({ page, isMobile }) => {
    test.skip(!isMobile, "touch is a phone matter");
    await page.goto(path);
    await settled(page);
    const small = await page.evaluate(() => {
      const found: string[] = [];
      for (const element of document.querySelectorAll<HTMLElement>("a[href], button, input, textarea")) {
        // A hidden radio is pressed through its label.
        const target = element.matches("input[type=radio], input[type=checkbox]") ? element.closest("label") : element;
        if (!target || target.closest("nextjs-portal, [aria-hidden=true]") || !target.checkVisibility()) continue;
        const { width, height } = target.getBoundingClientRect();
        // A link inside a sentence is exempt in WCAG 2.5.8.
        const isInline = target.tagName === "A" && getComputedStyle(target).display === "inline";
        if (width === 0 || isInline) continue;
        if (Math.round(width) < 44 || Math.round(height) < 44) {
          found.push(
            `${(target.textContent || target.id).trim().slice(0, 50)} ${Math.round(width)}x${Math.round(height)}`,
          );
        }
      }
      return [...new Set(found)];
    });
    expect(small).toEqual([]);
  });

  // 1280 px wide at 200% leaves 640 CSS px. 320 px is the narrowest that WCAG 1.4.10 asks for.
  test(`${name} fits at 200% zoom and at 320 px`, async ({ page, isMobile }) => {
    for (const viewport of isMobile
      ? [{ width: 320, height: 640 }]
      : [
          { width: 720, height: 450 },
          { width: 640, height: 400 },
        ]) {
      await page.setViewportSize(viewport);
      await page.goto(path);
      await settled(page);
      const over = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(over, `${viewport.width} px`).toBeLessThanOrEqual(0);
    }
  });
}

test("axe finds nothing in the dialogs", async ({ page }) => {
  await page.goto("/map");
  await settled(page);
  await page.getByRole("button", { name: "Filter" }).click();
  expect.soft(await violations(page), "filters").toEqual([]);

  await page.goto("/add");
  await settled(page);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  expect.soft(await violations(page), "choose a café").toEqual([]);
  await page.getByRole("button", { name: "Add it by hand" }).click();
  await expect(page.getByRole("button", { name: "Move the pin up" })).toBeVisible();
  expect.soft(await violations(page), "add by hand").toEqual([]);

  await page.goto("/people");
  await settled(page);
  await page.getByRole("button", { name: "Invite a friend" }).click();
  await expect(page.getByRole("textbox", { name: "Invite link" })).toBeVisible();
  expect.soft(await violations(page), "invite").toEqual([]);
  await page.goto("/u/gwenmorris");
  await settled(page);
  await page.getByRole("button", { name: "More about Gwen Morris" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Report" }).click();
  expect.soft(await violations(page), "report").toEqual([]);
});

test("axe finds nothing on a filled form, its errors and the result of comparing", async ({ page }) => {
  await page.goto("/add");
  await settled(page);
  await page.getByRole("button", { name: "Save coffee" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Still needed" })).toBeVisible();
  expect.soft(await violations(page), "missing fields").toEqual([]);
  await fillCoffee(page, {
    cafe: "Marrow & Moth",
    drink: "Latte",
    flavours: ["Creamy", "Nutty"],
    verdict: "back",
    note: "Fine",
  });
  expect.soft(await violations(page), "filled").toEqual([]);
  await page.getByRole("button", { name: "Save coffee" }).click();
  await expect(question(page)).toBeVisible();
  while (await question(page).isVisible()) await answer(page, "new");
  expect.soft(await violations(page), "result").toEqual([]);
});

test("a dialog keeps focus, closes with Escape and gives focus back", async ({ page }) => {
  await page.goto("/people");
  await settled(page);
  const opener = page.getByRole("button", { name: "Invite a friend" });
  await opener.click();
  const dialog = page.getByRole("dialog");
  await expect(page.getByRole("textbox", { name: "Invite link" })).toBeVisible();
  for (let press = 0; press < 8; press++) {
    await page.keyboard.press("Tab");
    const outside = await page.evaluate(() => {
      const { activeElement } = document;
      return activeElement !== document.body && !activeElement?.closest("dialog, nextjs-portal");
    });
    expect(outside).toBe(false);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test("tabbing through each main screen always shows where focus is", async ({ page }) => {
  for (const path of ["/", "/map", "/add", "/leaderboard", "/you", "/people"]) {
    await page.goto(path);
    await settled(page);
    const trail: string[] = [];
    for (let press = 0; press < 12; press++) {
      await page.keyboard.press("Tab");
      const focus = await page.evaluate(() => {
        const element = document.activeElement;
        if (!(element instanceof HTMLElement) || element === document.body || element.closest("nextjs-portal"))
          return null;
        const shown = element.matches("input[type=radio], input[type=checkbox]")
          ? (element.nextElementSibling ?? element)
          : element;
        // A row draws its ring around all of it, on ::after.
        const isMarked = [getComputedStyle(shown), getComputedStyle(shown, "::after")].some(
          (style) => style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0,
        );
        return {
          name: (element.textContent || element.getAttribute("aria-label") || element.id).trim().slice(0, 40),
          isMarked,
        };
      });
      if (!focus) break;
      trail.push(focus.name);
      expect.soft(focus.isMarked, `${path}: focus is visible on "${focus.name}"`).toBe(true);
    }
    expect(trail.length, `${path}: something takes focus`).toBeGreaterThan(3);
  }
});

test("following a tab moves on without losing the page to a screen reader", async ({ page }) => {
  await page.goto("/");
  await settled(page);
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Leaderboard" }).click();
  await expect(page).toHaveTitle("Leaderboard, Regulars");
  await expect(page.getByRole("main")).toHaveCount(1);
});
