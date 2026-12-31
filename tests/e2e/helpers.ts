// Shared by every end-to-end test. Pages are driven by role and name. Nothing waits for a fixed time.
import { expect, test as base, type Locator, type Page } from "@playwright/test";
import type { State } from "@/lib/demo-store";

export { expect };

export const STATE_KEY = "regulars:demo:v2";
export const JESS = "00000000-0000-4000-8000-000000000001";
export const NADIA_INVITE = "7d41c0a9e25b4f3682d9b16ea0c35f78";

/** A blank style, so the map draws its pins without asking OpenFreeMap for anything. */
const BLANK_STYLE = { version: 8, sources: {}, layers: [] };

interface Fixtures {
  /** Console errors, hydration warnings and uncaught exceptions. Checked after every test. */
  problems: string[];
}

export const test = base.extend<Fixtures>({
  problems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on("console", (message) => {
        const isWarning = message.type() === "warning" && /hydrat|did not match|unique "key"/i.test(message.text());
        if (message.type() === "error" || isWarning) problems.push(message.text());
      });
      page.on("pageerror", (error) => problems.push(error.message));
      await page.route("https://tiles.openfreemap.org/**", (route) => route.fulfill({ json: BLANK_STYLE }));
      // The dev server's own button sits on top of the Feed tab. Real builds do not have it, and their security policy
      // blocks added style tags, so this uses a constructed sheet, which it allows.
      await page.addInitScript(() => {
        addEventListener("DOMContentLoaded", () => {
          const sheet = new CSSStyleSheet();
          sheet.replaceSync("nextjs-portal { pointer-events: none }");
          document.adoptedStyleSheets.push(sheet);
        });
      });
      await use(problems);
      expect(problems, "console errors, hydration warnings and exceptions").toEqual([]);
    },
    { auto: true },
  ],
});

export async function mockPlaces(page: Page, places: readonly object[] = []) {
  await page.route("**/api/places?**", (route) => route.fulfill({ json: { places } }));
}

/** What the demo has stored. Read to check what was really saved, not only what is on screen. */
export async function stored(page: Page): Promise<State> {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "null") as State, STATE_KEY);
}

/** Starts from edited sample data, for situations the samples do not contain. */
export async function seed(page: Page, change: (state: State) => State) {
  await page.goto("/you");
  await expect(page.getByRole("heading", { level: 1, name: "Jess Harding" })).toBeVisible();
  const next = change(await stored(page));
  await page.evaluate(([key, json]) => localStorage.setItem(key, json), [STATE_KEY, JSON.stringify(next)] as const);
}

export const VERDICTS = { back: "I’d go back", fine: "It was all right", once: "Once was enough" } as const;

export interface Entry {
  /** One of the cafés offered on the empty form, or any café on the map through the dialog. */
  cafe?: string;
  drink?: string;
  flavours?: readonly string[];
  verdict?: keyof typeof VERDICTS;
  note?: string;
}

export async function chooseCafe(page: Page, name: string) {
  await page.getByRole("button", { name: "Search", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Choose a café" });
  await dialog.getByRole("searchbox", { name: "Café name" }).fill(name);
  await dialog.getByRole("button", { name }).first().click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("group", { name: "Café" })).toContainText(name);
}

export function drink(page: Page, name: string): Locator {
  return page.getByRole("group", { name: "Drink" }).getByRole("radio", { name, exact: true });
}

export function verdict(page: Page, name: keyof typeof VERDICTS): Locator {
  return page.getByRole("group", { name: "Would you go back?" }).getByRole("radio", { name: VERDICTS[name] });
}

export function flavour(page: Page, name: string): Locator {
  return page.getByRole("group", { name: "Flavours" }).getByRole("button", { name, exact: true });
}

/** The radios are hidden inside their labels, so people press the words. */
async function pick(radio: Locator) {
  await radio.check({ force: true });
  await expect(radio).toBeChecked();
}

export async function fillCoffee(page: Page, entry: Entry) {
  await expect(page.getByRole("group", { name: "Drink" })).toBeVisible();
  if (entry.cafe) await chooseCafe(page, entry.cafe);
  if (entry.drink) await pick(drink(page, entry.drink));
  for (const name of entry.flavours ?? []) await flavour(page, name).click();
  if (entry.verdict) await pick(verdict(page, entry.verdict));
  if (entry.note) {
    await page.getByRole("button", { name: "Add a note" }).click();
    await page.getByRole("textbox", { name: "Note" }).fill(entry.note);
  }
}

export async function save(page: Page) {
  await page.getByRole("button", { name: "Save coffee" }).click();
}

export const question = (page: Page) => page.getByRole("heading", { name: "Which would you rather go back to?" });

/** The two cafés being compared, the one being placed first. */
export const choices = (page: Page) =>
  page
    .getByRole("main")
    .getByRole("button")
    .filter({ hasNotText: /^(Back|Skip|Dismiss|Done|Try again)$/ });

/** Names of my cafés in their stored order, best first. */
export function rankedNames(state: State, userId = JESS): string[] {
  const order = ["back", "fine", "once"];
  const names = new Map(state.cafes.map(({ id, name }) => [id, name]));
  return state.rankings
    .filter((row) => row.userId === userId)
    .toSorted((a, b) => order.indexOf(a.verdict) - order.indexOf(b.verdict) || a.position - b.position)
    .map(({ cafeId }) => names.get(cafeId) ?? cafeId);
}

/** Answers one comparison. The app ignores presses straight after an answer, so an ignored one is made again. */
export async function answer(page: Page, which: "new" | "old", press: "click" | "Enter" = "click") {
  const before = page.url();
  const target = choices(page).nth(which === "new" ? 0 : 1);
  await expect(async () => {
    if (page.url() === before) await (press === "click" ? target.click() : target.press("Enter"));
    await expect(page).not.toHaveURL(before, { timeout: 300 });
  }).toPass();
}
