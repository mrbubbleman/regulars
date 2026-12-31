import {
  answer,
  chooseCafe,
  choices,
  drink,
  expect,
  fillCoffee,
  flavour,
  JESS,
  mockPlaces,
  question,
  rankedNames,
  save,
  seed,
  stored,
  test,
  verdict,
  VERDICTS,
} from "./helpers";

test.beforeEach(({ page }) => mockPlaces(page));

/** Names of cafés already in each list, in the samples. */
const MARROW = "Marrow & Moth";

for (const name of ["back", "fine", "once"] as const) {
  test(`logs a coffee with the verdict "${VERDICTS[name]}"`, async ({ page }) => {
    await page.goto("/add");
    await fillCoffee(page, {
      cafe: MARROW,
      drink: "Cortado",
      flavours: ["Nutty", "Smoky"],
      verdict: name,
      note: "By the door.",
    });
    await save(page);

    await expect(question(page)).toBeVisible();
    await expect(page.getByText("Coffee saved")).toBeVisible();
    const state = await stored(page);
    const coffee = state.coffees.filter(({ userId }) => userId === JESS).at(-1);
    expect(coffee).toMatchObject({
      drink: "Cortado",
      flavours: ["nutty", "smoky"],
      verdict: name,
      note: "By the door.",
    });

    await page.goto("/");
    const entry = page.getByRole("article").filter({ hasText: "By the door." });
    await expect(entry).toContainText(`You had a cortado at ${MARROW}`);
    await expect(entry).toContainText(VERDICTS[name]);
  });
}

test("a second coffee with the same verdict asks nothing and goes to the café", async ({ page }) => {
  await page.goto("/add");
  await page.getByRole("button", { name: /^Tidewheel/ }).click();
  await expect(drink(page, "Flat white")).toBeChecked();
  await fillCoffee(page, { flavours: ["Chocolate"], verdict: "back" });
  await save(page);
  await expect(page.getByRole("heading", { level: 1, name: "Tidewheel" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Coffee saved" })).toBeVisible();
});

test("a café found by search is saved with its place reference, with the search mocked", async ({ page }) => {
  const place = {
    placeRef: "osm:N42",
    name: "Paper Lantern",
    address: "Broad Quay, Bristol",
    lat: 51.452,
    lng: -2.598,
  };
  await mockPlaces(page, [place]);
  await page.goto("/add");
  await fillCoffee(page, { cafe: "Paper Lantern", drink: "Filter", flavours: ["Berry"], verdict: "once" });
  await save(page);
  await expect(question(page)).toBeVisible();
  expect((await stored(page)).cafes).toContainEqual(expect.objectContaining({ ...place, createdBy: JESS }));
});

test("a café can be added by hand and its pin moved with buttons", async ({ page }) => {
  await page.goto("/add");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByRole("searchbox", { name: "Café name" }).fill("Gran’s kitchen");
  await page.getByRole("button", { name: "Add it by hand" }).click();
  const dialog = page.getByRole("dialog", { name: "Add a café by hand" });
  await expect(dialog.getByRole("textbox", { name: "Name", exact: true })).toHaveValue("Gran’s kitchen");
  await dialog.getByRole("button", { name: "Use this café" }).click();
  await expect(dialog).toContainText("Put the pin where the café is.");
  await dialog.getByRole("button", { name: "Move the pin up" }).click();
  await expect(dialog.getByText(/^Pin at /)).toBeAttached();
  await dialog.getByRole("button", { name: "Use this café" }).click();
  await expect(page.getByRole("group", { name: "Café" })).toContainText("Gran’s kitchen");
});

test("saving an empty form lists what is missing and moves focus to the first gap", async ({ page }) => {
  await page.goto("/add");
  await expect(page.getByRole("group", { name: "Drink" })).toBeVisible();
  await save(page);
  await expect(page.getByRole("alert").filter({ hasText: "Still needed" })).toContainText(
    "Still needed: a café, a drink, a flavour and whether you’d go back.",
  );
  await expect(page.getByRole("button", { name: /^Tidewheel/ })).toBeFocused();
});

test("a fifth flavour is refused and the four stay", async ({ page }) => {
  await page.goto("/add");
  await fillCoffee(page, { flavours: ["Nutty", "Berry", "Citrus", "Floral", "Smoky"] });
  await expect(page.getByRole("group", { name: "Flavours" })).toContainText("Four is the most");
  await expect(flavour(page, "Smoky")).toHaveAttribute("aria-pressed", "false");
  await expect(flavour(page, "Floral")).toHaveAttribute("aria-pressed", "true");
});

test("search failure says so, offers a retry and keeps the form, with the search mocked", async ({
  page,
  problems,
}) => {
  let isDown = true;
  await page.route("**/api/places?**", (route) =>
    isDown
      ? route.fulfill({ status: 502, json: {} })
      : route.fulfill({
          json: { places: [{ placeRef: "osm:N7", name: "Paper Lantern", address: null, lat: 51.45, lng: -2.6 }] },
        }),
  );
  await page.goto("/add");
  await fillCoffee(page, { drink: "Latte", flavours: ["Creamy"] });
  await page.getByRole("button", { name: "Search", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Choose a café" });
  await dialog.getByRole("searchbox", { name: "Café name" }).fill("Paper");
  await expect(dialog.getByRole("alert")).toContainText("Café search is not working");
  isDown = false;
  await dialog.getByRole("button", { name: "Try again" }).click();
  await dialog.getByRole("button", { name: "Paper Lantern" }).click();
  await expect(page.getByRole("group", { name: "Café" })).toContainText("Paper Lantern");
  await expect(drink(page, "Latte")).toBeChecked();
  await expect(flavour(page, "Creamy")).toHaveAttribute("aria-pressed", "true");
  problems.splice(0, problems.length, ...problems.filter((text) => !/status of 502/.test(text)));
});

test("location refused still leaves search and cafés on the map", async ({ page, context }) => {
  await context.clearPermissions();
  await page.goto("/add");
  await page.getByRole("button", { name: "Near me" }).click();
  const dialog = page.getByRole("dialog", { name: "Choose a café" });
  await expect(dialog.getByRole("alert")).toContainText("Location is turned off for this site");
  await dialog.getByRole("button", { name: /^Quiet Kettle/ }).click();
  await expect(page.getByRole("group", { name: "Café" })).toContainText("Quiet Kettle");
});

test("near me lists the closest café first, with location and search mocked", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 51.4465, longitude: -2.5993 });
  await page.goto("/add");
  await page.getByRole("button", { name: "Near me" }).click();
  const near = page.getByRole("dialog").getByRole("region").or(page.getByRole("dialog")).getByRole("listitem").first();
  await expect(page.getByRole("heading", { name: "Near you" })).toBeVisible();
  await expect(near).toContainText("Tidewheel");
});

test("a failed save keeps every field, and a retry stores one coffee, with full storage mocked", async ({ page }) => {
  await page.goto("/add");
  await fillCoffee(page, { cafe: MARROW, drink: "Espresso", flavours: ["Earthy"], verdict: "fine", note: "Keep me." });
  const before = (await stored(page)).coffees.length;
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Object.assign(window, { restoreStorage: () => (Storage.prototype.setItem = original) });
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith("regulars:demo:")) throw new DOMException("full", "QuotaExceededError");
      original.call(this, key, value);
    };
  });
  await save(page);
  await expect(page.getByRole("alert").filter({ hasText: "Not saved." })).toContainText("no room left");
  await expect(page.getByRole("group", { name: "Café" })).toContainText(MARROW);
  await expect(drink(page, "Espresso")).toBeChecked();
  await expect(verdict(page, "fine")).toBeChecked();
  await expect(page.getByRole("textbox", { name: "Note" })).toHaveValue("Keep me.");
  expect((await stored(page)).coffees).toHaveLength(before);

  await page.evaluate(() => (window as unknown as { restoreStorage: () => void }).restoreStorage());
  await save(page);
  await expect(question(page)).toBeVisible();
  expect((await stored(page)).coffees).toHaveLength(before + 1);
});

test("a draft survives a refresh and is gone after saving", async ({ page }) => {
  await page.goto("/add");
  await fillCoffee(page, { cafe: MARROW, drink: "Filter", flavours: ["Floral"], verdict: "back", note: "Half done" });
  await page.reload();
  await expect(page.getByRole("group", { name: "Café" })).toContainText(MARROW);
  await expect(drink(page, "Filter")).toBeChecked();
  await expect(flavour(page, "Floral")).toHaveAttribute("aria-pressed", "true");
  await expect(verdict(page, "back")).toBeChecked();
  await expect(page.getByRole("textbox", { name: "Note" })).toHaveValue("Half done");
  await save(page);
  await expect(question(page)).toBeVisible();
  await page.goto("/add");
  await expect(page.getByRole("button", { name: /^Tidewheel/ })).toBeVisible();
  await expect(verdict(page, "back")).not.toBeChecked();
});

for (const [goBack, now] of [
  [true, "back"],
  [false, "once"],
] as const) {
  test(`an old draft with goBack ${goBack} opens as "${VERDICTS[now]}"`, async ({ page }) => {
    await page.goto("/you");
    await expect(page.getByRole("heading", { level: 1, name: "Jess Harding" })).toBeVisible();
    await page.evaluate(
      ([key, answer]) =>
        localStorage.setItem(
          key,
          JSON.stringify({
            id: "11111111-1111-4111-a111-111111111111",
            cafe: null,
            drink: "Latte",
            flavours: ["nutty"],
            goBack: answer,
            note: "Old one",
          }),
        ),
      [`regulars:draft:v1:${JESS}`, goBack] as const,
    );
    await page.goto("/add");
    await expect(verdict(page, now)).toBeChecked();
    await expect(drink(page, "Latte")).toBeChecked();
    await expect(page.getByRole("textbox", { name: "Note" })).toHaveValue("Old one");
  });
}

test("start again clears the draft after asking", async ({ page }) => {
  await page.goto("/add");
  await fillCoffee(page, { drink: "Latte", verdict: "fine" });
  await page.getByRole("button", { name: "Start again" }).click();
  await page.getByRole("dialog", { name: "Start again?" }).getByRole("button", { name: "Clear it" }).click();
  await expect(drink(page, "Latte")).not.toBeChecked();
  await page.reload();
  await expect(verdict(page, "fine")).not.toBeChecked();
});

test("a photo is shown, saved and appears in the feed", async ({ page }) => {
  await page.goto("/add");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add a photo" }).click();
  await (await chooser).setFiles("public/icons/icon-192.png");
  await expect(page.getByRole("img", { name: "Your coffee" })).toBeVisible();
  await fillCoffee(page, { cafe: MARROW, drink: "Cortado", flavours: ["Nutty"], verdict: "back" });
  await save(page);
  await expect(question(page)).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("img", { name: `Cortado at ${MARROW}` })).toBeVisible();
});

test("logging by keyboard only, from the feed to the end of the comparisons", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("article").first()).toBeVisible();
  /** Tab until the wanted control has focus, as a keyboard user would. */
  async function tabTo(target: ReturnType<typeof page.getByRole>) {
    for (let presses = 0; presses < 80; presses++) {
      if (await target.evaluate((element) => element === document.activeElement)) return;
      await page.keyboard.press("Tab");
    }
    await expect(target).toBeFocused();
  }
  await page.getByRole("link", { name: "Log a coffee" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Log a coffee" })).toBeVisible();
  const search = page.getByRole("button", { name: "Search", exact: true });
  await expect(search).toBeVisible();
  await tabTo(search);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("searchbox", { name: "Café name" })).toBeFocused();
  await page.keyboard.type("Marrow");
  await tabTo(page.getByRole("dialog").getByRole("button", { name: /^Marrow & Moth/ }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Change café" })).toBeFocused();
  await tabTo(drink(page, "Espresso"));
  await page.keyboard.press("ArrowRight");
  await expect(drink(page, "Filter")).toBeChecked();
  await tabTo(flavour(page, "Nutty"));
  await page.keyboard.press("Space");
  await tabTo(verdict(page, "back"));
  await page.keyboard.press("Space");
  await tabTo(page.getByRole("button", { name: "Save coffee" }));
  await page.keyboard.press("Enter");
  await expect(question(page)).toBeVisible();
  while (await question(page).isVisible()) {
    await tabTo(choices(page).first());
    await answer(page, "new", "Enter");
  }
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Marrow & Moth is number 1 of your 9 cafés");
  await tabTo(page.getByRole("button", { name: "Done" }));
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/");
});

test("scores unlock at the fifth café", async ({ page }) => {
  await seed(page, (state) => {
    const mine = new Set(rankedNames(state).slice(0, 4));
    const names = new Map(state.cafes.map(({ id, name }) => [id, name]));
    return {
      ...state,
      coffees: state.coffees.filter(({ userId, cafeId }) => userId !== JESS || mine.has(names.get(cafeId) ?? "")),
    };
  });
  await page.goto("/you");
  await expect(page.getByText("Rank 1 more café to see scores.")).toBeVisible();
  const list = page.getByRole("region", { name: "Your list" });
  await expect(list.getByText(/^\d+\.\d$/)).toHaveCount(0);

  await page.goto("/add");
  await fillCoffee(page, { drink: "Espresso", flavours: ["Smoky"], verdict: "once" });
  await chooseCafe(page, MARROW);
  await save(page);
  await expect(page.getByRole("heading", { level: 1, name: MARROW })).toBeVisible();
  await page.goto("/you");
  await expect(list.getByRole("listitem")).toHaveCount(5);
  await expect(list.getByText(/^(Score )?\d+\.\d$/)).toHaveCount(5);
});
