# QA

Tested on 30 December 2026 in Chromium, demo mode, against `next dev` on port 3000. Sizes: phone 390x844, desktop 1440x900. Live mode has never been run in a browser, because no Supabase project is connected.

Status: **open**, **claimed fixed** (the owner says so, not retested) or **fixed** (retested here).

## Results

Last run of each spec file, with 2 workers and `E2E_BASE_URL=http://localhost:3000`, both sizes. The tree was still being edited between runs, so this is not one run of one version.

| Command, `npx playwright test ...` | Output |
|---|---|
| `shell rank log attack` | 130 passed, 2 failed (Q10, before its fix) |
| `coffee people map account` | 76 passed, 2 failed (Q9) |
| `log map a11y` and the Q9 test, after the Q7 and Q10 fixes | 150 passed, 18 skipped, 2 failed (Q9) |
| `attack`, after the Q10 fix | 50 passed, 2 failed (the Q10 test: Playwright would not press the disabled button) |
| `attack.spec.ts:118`, with that press forced | 2 passed |
| `account.spec.ts -g forgets` | 2 passed, 2 failed (Q9) |

The 18 skipped are the touch target tests, which only apply to phones.

Mocked, and named as such in the tests: café search, full and blocked storage, map tiles, slow server. Map tiles are mocked in every test, so real tiles were not checked.

## Not tested

- The sign-in form, links by email, sessions, RLS, storage and sync: they need a Supabase project. Only the redirect of /sign-in in demo mode was run.
- Real café search and real map tiles.
- Performance: dev mode gives no useful numbers.
- Safari, Firefox, a real phone and a real screen reader. axe finds only part of what can be wrong.
- 200% zoom was tested as a 640 px window, and also at 320 px, not with the browser's own zoom.

## Defects

| Id | Severity | Owner | Summary | Status |
|---|---|---|---|---|
| Q1 | High | design-1 | A double tap answers two comparisons | fixed (`rank.spec.ts`, both sizes) |
| Q2 | High | design-1 | Leaving the comparisons with Back shows the old order | fixed (`rank.spec.ts`, both sizes) |
| Q3 | High | design-1 | "Add a photo" and "Show N cafés" have no accessible name | fixed (`log.spec.ts` and `map.spec.ts`, both sizes) |
| Q4 | High | design-1 | Two tabs sharing a draft overwrite one coffee | fixed (`attack.spec.ts`, both sizes) |
| Q10 | High | design-1 | Editing the form while a save is still going stores a second coffee | fixed (`attack.spec.ts`, both sizes) |
| Q5 | Medium | design-1 | Back leaves the app after logging from an opened /add | fixed (`attack.spec.ts`, both sizes) |
| Q6 | Medium | design-1, design-2 | Long café names and addresses push pages sideways | fixed (`attack.spec.ts`, both sizes) |
| Q7 | Low | design-1 | Map credit links are 24 px high, not 44 | fixed (`a11y.spec.ts`, phone) |
| Q9 | Low | design-3 | Resetting the demo in Settings keeps a half-written coffee | fixed by the lead, retested |
| Q8 | Low | design-1 | The note field counts emoji twice | fixed (`attack.spec.ts`, both sizes) |

### Q1. A double tap answers two comparisons
- Steps: open /map, press Log, save Marrow & Moth as "I'd go back". On the first question, double tap the upper café.
- Expected: one answer, `answers=b`. Actual: `answers=bb`. The second tap answers a question nobody has read.
- Evidence: `rank.spec.ts`, "a double tap answers one question, not two", failed with `Received string: ...?saved=&answers=bb`.

### Q2. Leaving the comparisons with Back shows the old order
- Steps: as Q1, but press Marrow & Moth twice, go back in the browser, then choose Been.
- Expected: Marrow & Moth first, as stored. Actual: Tidewheel first until a reload.
- Evidence: `rank.spec.ts`, "leaving half way with the browser’s Back button shows the new order straight away", failed with `Received string: "I’d go backNumber 1Tidewheel..."`.

### Q3. Two buttons have no accessible name
- Steps: read Chrome's accessibility tree on /add, and in the filter sheet on /map.
- Expected: "Add a photo" and "Show 1 café". Actual: an empty name, because the text was inside a `role="status"` span.
- Evidence: `Accessibility.getFullAXTree` listed the photo button as `""`. "a photo is shown, saved and appears in the feed" could not find the button. axe did not report this.

### Q4. Two tabs sharing a draft overwrite one coffee
- Steps: in tab A fill in Tidewheel, Espresso, Nutty, "I'd go back". Open /add in tab B, which picks up the draft. Save A. In B choose Latte, add Smoky, save.
- Expected: the Espresso is kept. Actual: only the Latte is stored, and nothing is said.
- Evidence: `attack.spec.ts`, "both save a different coffee from the same draft without losing either", failed with `Expected value: "Espresso"`, `Received array: ["Latte"]`.

### Q5. Back leaves the app after logging from an opened /add
- Steps: type the address of /add into a new tab, save a coffee at Tidewheel, press Back on the café page.
- Expected: the map or feed. Actual: a blank page outside the app.
- Evidence: `attack.spec.ts`, "the Back link after logging from an opened /add stays in the app", failed: no Main navigation.

### Q6. Long café names and addresses push pages sideways
- Steps: at 390 px, give Tidewheel a name or address with no spaces, within the allowed 80 and 200 characters, then open the pages below.
- Expected: the text wraps. Actual, extra width in px:

| Page | 39 letters | 80 letters | 200-letter address |
|---|---|---|---|
| /you | 64 | 1003 | 1587 |
| /u/priya_nair | 64 | 1003 | 1587 |
| /rank/[key] | 155 | 1268 | none |
| /coffee/[id]/edit | none | 1098 | 1458 |

- Cause: no wrapping in `ranked-list.module.css` `.text` (design-2), `rank-screen.module.css` `.choice` and `edit-screen.module.css` `.cafe` (design-1).
- Not affected at the same limits: a 40-letter name, a 60-letter city, a 280-letter note and a 280-letter comment.

### Q7. Map credit links are 24 px high
- Steps: measure "© OpenStreetMap", "OpenFreeMap" and "© OpenMapTiles" on /map at 390 px.
- Expected: 44 px (KICKOFF section 10). Actual: 24 px, which still meets the WCAG 2.2 AA minimum.
- Evidence: `a11y.spec.ts`, "touch targets on map are at least 44 px", failed with `© OpenStreetMap 104x24`.

### Q8. The note field counts emoji twice
- Steps: put 250 emoji in the note, under the limit of 280 characters.
- Expected: all 250 stay. Actual: 190 stay and the rest vanish. Comments and the database count characters.
- Evidence: `attack.spec.ts`, "a note can hold as many emoji as it can letters", failed with `Received length: 190`.

### Q9. Resetting the demo keeps a half-written coffee
- Steps: choose Latte on /add, reset the demo in /settings, open /add again.
- Expected: an empty form, since the dialog says a reset "removes anything you have added". Actual: Latte is still chosen.
- Evidence: `account.spec.ts`, "resetting the demo also forgets a half-written coffee", failed with `Received: checked`.
- The reset under "Demo data" on the feed now clears the draft (read in `shell/demo-label.tsx`, not run). `account/settings-screen.tsx` still does not.

### Q10. Editing the form while a save is still going stores a second coffee
- Steps: slow network. On /add fill in a coffee, press Save, and before the next page appears press another flavour and then Save again. `attack.spec.ts` mocks the slow server by holding the requests for `/rank/**`.
- Expected: one coffee, as only one was drunk. Actual: two, `Expected length: 14, Received length: 15`, at both sizes.
- Cause, from reading `add/log-form.tsx`: `update` sets the save back to idle whenever nothing is missing, including while it is "saving", so Save works again. The first id is already marked as saved, so the second press gets a new one. Either ignore changes while saving, or leave the saving state alone in `update`.

## Final run, by the lead

2026-12-30, on one fixed version with nobody editing, against the production build: 312 passed, 18 skipped (touch target checks, phone only), 0 failed. Q9 is fixed and its test passes. Real café search was tried through `/api/places` and returned Bristol cafés. Map tiles were real in the screenshots and blank in the tests.
