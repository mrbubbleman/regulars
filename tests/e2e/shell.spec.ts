import { expect, test } from "./helpers";

const SCREENS = [
  { path: "/map", heading: "Map", title: "Map, Regulars" },
  { path: "/add", heading: "Log a coffee", title: "Log a coffee, Regulars" },
  { path: "/leaderboard", heading: "Leaderboard", title: "Leaderboard, Regulars" },
  { path: "/you", heading: "Jess Harding", title: "You, Regulars" },
  { path: "/people", heading: "People", title: "People, Regulars" },
  { path: "/u/priya_nair", heading: "Priya Nair", title: "@priya_nair, Regulars" },
  { path: "/cafe/demo%3Atidewheel", heading: "Tidewheel", title: "Café, Regulars" },
  { path: "/rank/demo%3Atidewheel", heading: "Which would you rather go back to?", title: "Compare cafés, Regulars" },
] as const;

test("/ opens with the wordmark on phones, Feed on desktop, and no console errors", async ({ page }, { project }) => {
  await page.goto("/");
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveAccessibleName(project.name === "phone" ? "Regulars" : "Feed");
  await expect(page).toHaveTitle("Regulars");
});

for (const { path, heading, title } of SCREENS) {
  test(`${path} opens with its heading, its title and no console errors`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeAttached();
    await expect(page).toHaveTitle(title);
  });
}

test("the tabs reach every main screen and mark where I am", async ({ page }) => {
  await page.goto("/");
  const tabs = page.getByRole("navigation", { name: "Main" });
  for (const [name, path] of [
    ["Map", "/map"],
    ["Leaderboard", "/leaderboard"],
    ["You", "/you"],
    ["Feed", "/"],
  ] as const) {
    await tabs.getByRole("link", { name: new RegExp(`^${name}`) }).click();
    await expect(page).toHaveURL(path);
    await expect(tabs.getByRole("link", { name: new RegExp(`^${name}`) })).toHaveAttribute("aria-current", "page");
  }
  await tabs.getByRole("link", { name: "Log a coffee" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Log a coffee" })).toBeVisible();
});

test("an address that does not exist says so", async ({ page, problems }) => {
  await page.goto("/nowhere");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("main").getByRole("link").first()).toBeVisible();
  // The browser reports the 404 itself. Anything else is ours.
  problems.splice(0, problems.length, ...problems.filter((text) => !/status of 404/.test(text)));
});
