// Trying to break it: leaks, impatience, two tabs, lost pages, bad storage and hostile text.
import {
  answer,
  drink,
  expect,
  fillCoffee,
  flavour,
  JESS,
  mockPlaces,
  question,
  save,
  seed,
  STATE_KEY,
  stored,
  test,
} from "./helpers";
import type { Page } from "@playwright/test";

const NEW = "Marrow & Moth";
const SHED = /Callum's shed|Wells Road|neighbours have been warned/;
const FEMI_YESTERDAY = "Open late, which nobody else manages.";

test.beforeEach(({ page }) => mockPlaces(page));

const mineIn = async (page: Page) => (await stored(page)).coffees.filter(({ userId }) => userId === JESS);

test.describe("privacy", () => {
  async function expectNoLeak(page: Page, path: string, ready: () => Promise<void>) {
    await page.goto(path);
    await ready();
    const more = page.getByRole("button", { name: /^Show (all|older)/ }).first();
    // By key, because the feed also loads more by itself when the button comes near.
    while (await more.isVisible()) await more.press("Enter");
    const html = await page.content();
    expect(html).not.toMatch(SHED);
    expect(html).not.toContain(FEMI_YESTERDAY);
  }
  const visitAll = async (page: Page) => {
    for (const name of ["Callum Reid", "Femi Lawal"]) {
      await expectNoLeak(page, `/u/${name === "Callum Reid" ? "callum_reid" : "femilawal"}`, () =>
        expect(page.getByRole("heading", { name: "Recent coffees" })).toBeVisible(),
      );
    }
    await expectNoLeak(page, "/map", () => expect(page.getByRole("listitem").first()).toBeVisible());
    await expectNoLeak(page, "/", () => expect(page.getByRole("article").first()).toBeVisible());
  };

  test("a stranger’s hand-added café and yesterday’s coffee show nowhere", async ({ page }) => {
    await visitAll(page);
    await page.goto("/u/callum_reid");
    await expect(page.getByRole("region", { name: "Callum’s list" }).getByRole("listitem")).toHaveCount(5);
  });

  test("following a public account does not lift those limits", async ({ page }) => {
    for (const [path, name] of [
      ["/u/callum_reid", "Callum Reid"],
      ["/u/femilawal", "Femi Lawal"],
    ] as const) {
      await page.goto(path);
      await page.getByRole("button", { name: `Follow ${name}` }).click();
      await expect(page.getByRole("button", { name: `Following ${name}` })).toBeVisible();
      await expect
        .poll(async () => (await stored(page)).follows.filter(({ state }) => state === "open").length)
        .toBeGreaterThan(0);
    }
    await visitAll(page);
    await page.goto("/leaderboard");
    await expect(page.getByRole("listitem").filter({ hasText: "Callum Reid" })).toContainText("5 cafés");
  });

  test("the hidden café and coffee cannot be opened by their addresses", async ({ page }) => {
    await page.goto("/you");
    await expect(page.getByRole("heading", { level: 1, name: "Jess Harding" })).toBeVisible();
    const { cafes, coffees } = await stored(page);
    const shed = cafes.find(({ name }) => name === "Callum's shed");
    const late = coffees.find(({ note }) => note === FEMI_YESTERDAY);
    await page.goto(`/cafe/${shed?.id}`);
    await expect(page.getByRole("heading", { level: 1, name: "This café is not on your map" })).toBeVisible();
    await page.goto(`/coffee/${late?.id}`);
    await expect(page.getByRole("heading", { level: 1, name: "This coffee is not here any more" })).toBeVisible();
    await page.goto(`/add?cafe=${shed?.id}`);
    await expect(page.getByText("That café is not on your map")).toBeVisible();
  });

  test("a private person’s city and coffees do not show in search or on their page", async ({ page }) => {
    await page.goto("/people");
    await page.getByRole("searchbox", { name: "Find people by name or username" }).fill("nadia");
    const row = page.getByRole("list", { name: "People found" }).getByRole("listitem");
    await expect(row).toContainText("Nadia Rahman");
    await expect(row).not.toContainText("Bristol");
    await page.goto("/u/nadiarahman");
    await expect(page.getByRole("heading", { name: "This account is private" })).toBeVisible();
    await expect(page.getByRole("main")).not.toContainText(/Bristol|Hatch Number Nine/);
  });

  test("no screen shows a time of day", async ({ page }) => {
    for (const path of ["/", "/you", "/u/priya_nair", "/u/femilawal", "/cafe/demo%3Atidewheel"]) {
      await page.goto(path);
      await expect(page.getByRole("article").first()).toBeVisible();
      await expect(page.getByRole("main")).not.toContainText(/\b\d{1,2}:\d{2}\b/);
      for (const time of await page.getByRole("time").all())
        await expect(time).toHaveAttribute("datetime", /^\d{4}-\d\d-\d\d$/);
    }
  });
});

test.describe("impatience", () => {
  test("a double tap on Save stores one coffee", async ({ page }) => {
    await page.goto("/add");
    await fillCoffee(page, { cafe: NEW, drink: "Filter", flavours: ["Nutty"], verdict: "back" });
    const before = (await mineIn(page)).length;
    await page.getByRole("button", { name: "Save coffee" }).dblclick();
    await expect(question(page)).toBeVisible();
    expect(await mineIn(page)).toHaveLength(before + 1);
    await expect(page).not.toHaveURL(/answers=/);
  });

  test("tapping on while the next page loads stores one coffee, with a slow server mocked", async ({ page }) => {
    await page.goto("/add");
    await fillCoffee(page, { cafe: NEW, drink: "Filter", flavours: ["Nutty"], verdict: "back" });
    const before = (await mineIn(page)).length;
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/rank/**", async (route) => {
      await held;
      await route.continue();
    });
    await save(page);
    await expect.poll(async () => (await mineIn(page)).length).toBe(before + 1);
    await flavour(page, "Berry").click();
    // Forced, because Playwright will not press an aria-disabled button and a finger will.
    await page.getByRole("button", { name: /^(Save coffee|Saving coffee)$/ }).click({ force: true });
    release();
    await expect(page.getByText("Coffee saved")).toBeVisible();
    expect(await mineIn(page)).toHaveLength(before + 1);
  });

  test("a double tap on Like ends where it started, on screen and in storage", async ({ page }) => {
    await page.goto("/");
    const like = page
      .getByRole("article")
      .filter({ hasText: "Best espresso in town." })
      .getByRole("button", { name: /^Like/ });
    await like.dblclick();
    await expect(like).toHaveAttribute("aria-pressed", "false");
    await expect(like).toHaveAccessibleName(/2 likes$/);
    await like.click();
    await like.click();
    await like.click();
    await expect(like).toHaveAccessibleName(/3 likes$/);
    await page.reload();
    await expect(like).toHaveAccessibleName(/3 likes$/);
  });

  test("a double tap on Post posts one comment", async ({ page }) => {
    await page.goto("/");
    await page
      .getByRole("article")
      .filter({ hasText: "Best espresso in town." })
      .getByRole("link", { name: /comments on/ })
      .click();
    await page.getByRole("textbox", { name: "Add a comment" }).fill("Once is plenty.");
    await page.getByRole("button", { name: "Post" }).dblclick();
    await expect(page.getByRole("heading", { name: "3 comments" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: "3 comments" })).toBeVisible();
  });
});

test.describe("two tabs", () => {
  test("both save a different coffee from the same draft without losing either", async ({ page, context }) => {
    await page.goto("/add");
    await fillCoffee(page, { cafe: "Tidewheel", drink: "Espresso", flavours: ["Nutty"], verdict: "back" });
    const before = (await mineIn(page)).length;
    const other = await context.newPage();
    await other.goto("/add");
    await expect(drink(other, "Espresso")).toBeChecked();
    await save(page);
    await expect(page.getByRole("heading", { level: 1, name: "Tidewheel" })).toBeVisible();
    // The second tab is a new coffee as far as the person can tell.
    await drink(other, "Latte").check({ force: true });
    await flavour(other, "Smoky").click();
    await save(other);
    await expect(
      other
        .getByRole("heading", { level: 1, name: "Tidewheel" })
        .or(other.getByRole("alert").filter({ hasText: "Not saved" })),
    ).toBeVisible();
    const drinks = (await mineIn(other)).slice(before).map((coffee) => coffee.drink);
    expect(drinks).toContain("Espresso");
  });

  test("a like in one tab does not undo a comment in the other", async ({ page, context }) => {
    await page.goto("/");
    await expect(page.getByRole("article").first()).toBeVisible();
    const other = await context.newPage();
    await other.goto("/");
    await other
      .getByRole("article")
      .filter({ hasText: "Best espresso in town." })
      .getByRole("link", { name: /comments on/ })
      .click();
    await other.getByRole("textbox", { name: "Add a comment" }).fill("From the other tab.");
    await other.getByRole("button", { name: "Post" }).click();
    await expect(other.getByRole("heading", { name: "3 comments" })).toBeVisible();
    await page
      .getByRole("article")
      .filter({ hasText: "Best espresso in town." })
      .getByRole("button", { name: /^Like/ })
      .click();
    await expect.poll(async () => (await stored(page)).likes.filter(({ userId }) => userId === JESS).length).toBe(5);
    expect((await stored(page)).comments.map(({ text }) => text)).toContain("From the other tab.");
  });

  test("editing a coffee that the other tab deleted says so", async ({ page, context }) => {
    await page.goto("/you");
    await page.getByRole("button", { name: "Show older coffees" }).click();
    await page
      .getByRole("article")
      .filter({ hasText: "Lovely room, sour coffee." })
      .getByRole("link", { name: /^Edit/ })
      .click();
    await expect(page.getByRole("button", { name: "Save changes" })).toBeVisible();
    const other = await context.newPage();
    await other.goto(page.url());
    await other.getByRole("button", { name: "Delete this coffee" }).click();
    await other.getByRole("dialog").getByRole("button", { name: "Delete coffee" }).click();
    await expect(other).toHaveURL("/you");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Nothing has changed." })).toContainText(
      "already been deleted",
    );
  });
});

test.describe("Back and Refresh", () => {
  test("Back after saving does not reopen the form that was sent", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Log a coffee" }).click();
    await fillCoffee(page, { cafe: NEW, drink: "Filter", flavours: ["Nutty"], verdict: "back" });
    const before = (await mineIn(page)).length;
    await save(page);
    await expect(question(page)).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("article").first()).toContainText(`You had a filter coffee at ${NEW}`);
    await page.goForward();
    await expect(question(page)).toBeVisible();
    expect(await mineIn(page)).toHaveLength(before + 1);
  });

  test("the Back link after logging from an opened /add stays in the app", async ({ page }) => {
    await page.goto("/add");
    await page.getByRole("button", { name: /^Tidewheel/ }).click();
    await fillCoffee(page, { flavours: ["Nutty"], verdict: "back" });
    await save(page);
    await expect(page.getByRole("heading", { level: 1, name: "Tidewheel" })).toBeVisible();
    await page.getByRole("link", { name: "Back", exact: true }).click();
    await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
    await expect(page).toHaveURL(/localhost.*\/(map)?$/);
  });

  test("a refresh on the café page does not say Coffee saved again", async ({ page }) => {
    await page.goto("/cafe/demo%3Atidewheel?saved");
    await expect(page.getByRole("status").filter({ hasText: "Coffee saved" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "Tidewheel" })).toBeVisible();
    await expect(page.getByText("Coffee saved")).toHaveCount(0);
  });

  test("a refresh on the result keeps it", async ({ page }) => {
    await page.goto("/rank/demo%3Atidewheel");
    await expect(question(page)).toBeVisible();
    while (await question(page).isVisible()) await answer(page, "old");
    const heading = page.getByRole("heading", { level: 1 });
    await expect(heading).toHaveText("Tidewheel is number 4 of your 8 cafés");
    await page.reload();
    await expect(heading).toHaveText("Tidewheel is number 4 of your 8 cafés");
  });

  test("a nonsense set of answers in the address is harmless", async ({ page }) => {
    await page.goto("/rank/demo%3Atidewheel?answers=zzbwbwbwbwbwbwbw%00%F0");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    for (const path of ["/rank/nothing", "/u/%3Cscript%3E", "/coffee/none", "/map?show=x&drink=y&cafe=z"]) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBeLessThan(500);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeAttached();
    }
  });
});

/** Any large picture will do. */
const LARGE_PICTURE = "docs/screenshots/phase-2/map-after-saving-1440x900.png";

test.describe("storage", () => {
  for (const [what, value] of [
    ["not JSON", "{oops"],
    ["the wrong shape", '{"version":2,"myId":"nobody","people":7}'],
    ["null", "null"],
  ] as const) {
    test(`a stored state that is ${what} is replaced by the samples`, async ({ page }) => {
      await page.goto("/you");
      await expect(page.getByRole("heading", { level: 1, name: "Jess Harding" })).toBeVisible();
      await page.evaluate(([key, text]) => localStorage.setItem(key, text), [STATE_KEY, value] as const);
      await page.reload();
      await expect(page.getByRole("heading", { level: 1, name: "Jess Harding" })).toBeVisible();
    });
  }

  test("one broken row costs only that row", async ({ page }) => {
    await seed(page, (state) => ({
      ...state,
      coffees: state.coffees.map((coffee, index) => (index === 0 ? { ...coffee, verdict: "great" as "back" } : coffee)),
    }));
    await page.goto("/");
    await expect(page.getByRole("article").first()).toBeVisible();
    await expect(page.getByText("Same as ever, which is the point.")).toHaveCount(0);
  });

  test("a storage that is really full refuses the photo and offers to save without it", async ({ page }) => {
    await page.goto("/add");
    await fillCoffee(page, { cafe: NEW, drink: "Filter", flavours: ["Nutty"], verdict: "back" });
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Add a photo" }).click();
    await (await chooser).setFiles(LARGE_PICTURE);
    await expect(page.getByRole("img", { name: "Your coffee" })).toBeVisible();
    await page.evaluate(() => {
      // Leaves room for the coffee and not for the picture.
      for (const size of [500_000, 50_000, 5_000]) {
        try {
          for (let index = 0; ; index++) localStorage.setItem(`filler-${size}-${index}`, "x".repeat(size));
        } catch (error) {
          if (!(error instanceof DOMException)) throw error;
        }
      }
      localStorage.removeItem("filler-5000-0");
      localStorage.removeItem("filler-5000-1");
    });
    await save(page);
    await expect(page.getByRole("alert").filter({ hasText: "Not saved." })).toContainText("no room left");
    await page.getByRole("button", { name: "Save without the photo" }).click();
    await expect(question(page)).toBeVisible();
  });

  test("blocked storage explains itself, with storage mocked as blocked", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, "localStorage", {
        get() {
          throw new DOMException("blocked", "SecurityError");
        },
      });
    });
    await page.goto("/");
    await expect(page.getByRole("main").getByRole("alert")).toContainText("This browser is blocking storage.");
  });
});

test.describe("hostile and extreme text", () => {
  const SCRIPT = `<script>window.pwned=1</script><img src=x onerror="window.pwned=1">`;
  const LONG = "W".repeat(80);

  test("script, emoji and unbroken text show as text and break no layout", async ({ page }) => {
    await seed(page, (state) => ({
      ...state,
      people: state.people.map((person) =>
        person.id === JESS
          ? { ...person, name: "W".repeat(40), homeCity: "W".repeat(60), username: "w".repeat(20) }
          : person.username === "priya_nair"
            ? { ...person, name: "<b>Priya</b> 👩‍🍳☕" }
            : person,
      ),
      cafes: state.cafes.map((cafe) =>
        cafe.name === "Tidewheel"
          ? { ...cafe, name: LONG, address: "A".repeat(200) }
          : cafe.name === "Penny Alder"
            ? { ...cafe, name: SCRIPT }
            : cafe,
      ),
      coffees: state.coffees.map((coffee, index) =>
        index === 0 ? { ...coffee, note: "x".repeat(280) } : index === 14 ? { ...coffee, note: SCRIPT } : coffee,
      ),
      comments: state.comments.map((comment, index) =>
        index === 0 ? { ...comment, text: "y".repeat(280) } : index === 1 ? { ...comment, text: SCRIPT } : comment,
      ),
    }));
    for (const path of [
      "/",
      "/map",
      "/map?show=been",
      "/you",
      "/people",
      "/leaderboard",
      "/u/priya_nair",
      "/cafe/demo%3Atidewheel",
      "/cafe/demo%3Apenny-alder",
      "/add?cafe=demo%3Atidewheel",
      "/rank/demo%3Atidewheel",
      "/coffee/00000000-0000-4000-8200-000000000001",
      "/coffee/00000000-0000-4000-8200-000000000001/edit",
      "/settings",
    ]) {
      await page.goto(path);
      await expect(
        page.getByRole("main").getByRole("listitem").or(page.getByRole("main").getByRole("button")).first(),
      ).toBeVisible();
      const over = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect.soft(over, `sideways overflow on ${path}`).toBeLessThanOrEqual(0);
    }
    expect(await page.evaluate(() => "pwned" in window)).toBe(false);
  });

  test("a comment and note of emoji and script are kept exactly", async ({ page }) => {
    const text = `${SCRIPT} ☕️ 👩‍👩‍👧 Łukasz שלום`;
    await page.goto("/");
    await page
      .getByRole("article")
      .filter({ hasText: "Best espresso in town." })
      .getByRole("link", { name: /comments on/ })
      .click();
    await page.getByRole("textbox", { name: "Add a comment" }).fill(text);
    await page.getByRole("button", { name: "Post" }).click();
    await expect(page.getByRole("listitem").filter({ hasText: "You" }).last()).toContainText(text);
    expect(await page.evaluate(() => "pwned" in window)).toBe(false);
  });

  test("a note can hold as many emoji as it can letters", async ({ page }) => {
    await page.goto("/add");
    await fillCoffee(page, { verdict: "back" });
    await page.getByRole("button", { name: "Add a note" }).click();
    const note = page.getByRole("textbox", { name: "Note" });
    await note.focus();
    await page.keyboard.insertText("☕".repeat(100) + "🥐".repeat(150));
    expect([...(await note.inputValue())]).toHaveLength(250);
  });
});
