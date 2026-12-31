# Design

One idea: enamel cups on a cool steel counter. The cup is the only loud thing. Everything around it is flat, pale and typographic.
KICKOFF section 7 fixes the palette, and docs/SPEC-V2.md the typeface. This file says how they are used. Values live in `src/styles/tokens.css`.

## Principles
1. **The cup carries the data.** Its crema is what the coffee tasted of. Its rim is the verdict. Nothing else on screen is decorative.
2. **One colour, one meaning.** Cobalt is something you can press. Cherry is "I'd go back". Ink is what you have chosen. An error never borrows cherry; it is an ink outline with a mark and words.
3. **Rows and rules, not cards.** Lists are separated by hairlines and space. Only things that float over the map have a shadow.
4. **The thumb decides.** On a phone the tabs, the main button and both answers to a comparison sit in the lower half.

## Colour
| Token | Value | Use |
|---|---|---|
| `--milk` | `#F4F7FA` | page |
| `--glaze` | `#DCE6EE` | wells, map water, enamel in shade |
| `--white` | `#FFFFFF` | fields, the list panel, enamel in light |
| `--ink` | `#16213F` | text, chosen options, errors |
| `--cobalt` | `#2B46D1` | actions, links, focus |
| `--cherry` | `#C8203C` | "I'd go back", and nothing else |
| `--ink-soft` | `#4B5A78` | secondary text. 5.5:1 or better on every surface |
| `--steel` | `#6E839E` | control borders, an undecided rim. 3:1 or better on milk and white |
| `--line` | `#C9D6E2` | hairlines between rows |
| `--cobalt-deep` | `#2036A8` | cobalt when pressed or hovered |

The last four are ink and cobalt mixed with glaze or black; they add no hue. All other colour comes from `src/lib/flavours.ts`.

## Type
Inter for everything, self-hosted, with its optical size axis, so text of 24 px and up uses the tighter display shapes by itself. With one family, hierarchy comes from size, weight and space. The cup carries the character, so it stands beside the name in `shell/wordmark.tsx` and at the head of a café.

| Token | Size | Weight | Use |
|---|---|---|---|
| `--text-caption` | 12 | 400, 500 | tab labels, captions under a score |
| `--text-small` | 13 | 400, 500 | addresses, verdict lines, dense options |
| `--text-body` | 15 | 400 | default |
| `--text-input` | 16 | 400 | every field, or iOS zooms in |
| `--type-title` | 18 | 600 | section headings, dialog titles, with `--track-title` |
| `--type-score` | 22 | 700 | scores, always with tabular figures |
| `--type-heading` | 26 | 700 | page headings and wordmark, with `--track-large` |
| `--text-display` | 36 | 700 | page headings from 960 px |

Weights: 400 body, 500 labels, 600 names and buttons, 700 headings and scores. Use the `--type` tokens with `font:` so that size, weight and line height travel together. Page headings get a little word spacing, because tight tracking also closes the gaps between words. Scores, counts and positions use tabular figures.

## Space, shape, depth, motion
- Space: 4, 8, 12, 16, 24, 32, 48. Page gutter 16 on phones, 32 on desktop. Touch target 44, main button 56.
- Radius: 6 for thumbnails, 10 for controls and trays, 20 for the panel and dialogs, full for cups and swatches.
- Depth: `--lift-pin` for zoom buttons and notices over the map, `--lift-panel` for the panel and dialogs. Nothing on the page itself casts a shadow. Cups have a hard contact shadow, drawn in the cup.
- Motion: `--quick` 120 ms for a press, `--move` 220 ms for the cup filling and the panel moving. Transform and opacity only. All durations are 0 under `prefers-reduced-motion`.

## The cup
Drawn in `src/components/cup/cup.tsx` on a 100 by 100 grid, body centred at 50, 50 so a pin is anchored by its middle. Light comes from the top left.

1. Contact shadow: the silhouette in ink at 16%, moved 2 right and 3 down. No blur.
2. Handle: a stubby enamel loop at four o'clock, where a right hand would find it.
3. Rolled rim, radius 40. How much of it is painted says the verdict, so it never rests on colour: all cherry is "I'd go back", half ink is "It was all right", a thin ink line is "Once was enough", and all steel is no verdict. Thicker at small sizes.
4. Enamel wall, white, with a glaze crescent at the top left where the wall shades itself.
5. Coffee: a dark disc, then the crema on top, a little smaller. The dark edge that remains is what makes creamy and citrus read as coffee.
6. Crema: one spiral arm per flavour, sized by weight, blurred together. Up to three flavours go round twice, so two do not read as a yin and yang. A pale thread runs along each join, so four dark flavours still look like four. Darker marbling follows the same arms in every cup, so a single flavour is not a flat disc.
7. One highlight on the rim.

Rules: an empty cup shows a clean enamel base. While logging, one flavour half fills the cup and four fill it; the coffee widens because the walls lean out. Finished cups are always full. A café or person shows at most five flavours, strongest first. The rim is never the only sign of a verdict: words always say it too. The cup is `aria-hidden` wherever text says the same.

Whose verdict: mine on a café, the drinker's on a coffee. A person's own cup is always steel. **Cup key**, beside Filter on the map, explains this where the rims have no words of their own. Everywhere else the words stand beside the cup.

The verdict marks for text repeat the same idea: a cherry on its stem, a half-filled disc and an open ring.

## Shell
Under 640 px, five tabs along the bottom with Log raised in the middle as a cobalt cup. From 640 px a rail down the side, and from 960 px the rail has words. The open tab has a bar, a solid icon and heavier type. /add and /rank have no tabs, and /coffee has none on a phone, because each has its own control on the bottom edge.

## Feed
One column of rows, 38rem wide, with For you beside it from 1152 px. An entry reads: who had what and where; address and day; verdict and flavours; note; photo; actions. The day is always a day, never a time. Liking happens in place. Comments open on a page of their own, because the keyboard and the thumb both need the bottom edge. Fifteen entries at a time, and the browser skips drawing the ones off screen.

## Log a coffee
Order: photo, café, drink, flavours, verdict, note, Save. All left aligned. At 390 by 844, once a café is chosen, everything up to the verdict is in view above Save.
```
| < Back   Log a coffee  Start again |
| [camera] Add a photo               |
| Café                               |
|  Tidewheel, Gaol Ferry St   Change |
| Drink                              |
|  [Espresso|Filter |Flat w.|Latte ] |   one steel tray, eight cells
|  [Cappucc.|Cortado|Cold br|Else  ] |
| Flavours                 up to four|
|  o Chocolate .--------. o Stone fr.|
|  o Nutty    ( the cup  ) o Floral  |
|  o Caramel   '--------'\ o Tea-like|
| Would you go back?                 |
| [I'd go back][All right][Once     ]|
|====================================|
| [          Save coffee           ] |   sticky, above keyboard and safe area
```
The left flavour column used to be right aligned, to hug the cup. Its names had no common starting edge, so finding one meant reading each. Both columns now read swatch then name, like a plain grid, and the cup still fills in the middle.

If Save is pressed early, the message sits in the bar and the page scrolls by as much as that bar covers, so the first missing choice is always in view.

1440 wide: two columns, 1040 in total. Photo, café and drink on the left; flavours round a larger cup, verdict, note and Save on the right.

## Compare
One question, two targets stacked in the lower half, the café just logged always first. Not side by side: names of 40 characters need the width, and one thumb reaches both. Every answer is saved as it is given and kept in the address, so leaving, reloading or Back loses nothing. A second tap within 400 ms is ignored, because it would answer a question nobody has read. It ends on the café's place among its neighbours, with its score.

## Map
On a phone the map fills the screen and the list is a panel over it with three heights, moved by a button or a drag. From 960 px the panel is a 432 px column at full height. Everyone, Been, Want to try and For you share one row; what the order is, the cup key and the filter share the next. Been is numbered, with a line where each verdict begins.

Filters: any choice within a group, every group at once, all on the same coffee. They apply behind the sheet as they are pressed, and the button says how many cafés are left.

The map is OpenFreeMap Positron with our colours (`--map-*` tokens), sentence case labels and no road shields. Only pins that overlap are grouped. Trouble with the map is reported in the panel, so it never covers a pin.

## Café
Name with its cup, then three figures on one tray: You, People you follow, Predicted for you. Each says how many people it comes from, or why it is missing. Then who has been, and the coffees. On a phone "Log a coffee here" waits above the tabs; on a wide screen it stands with the other buttons.

## Checked against the banned list
- Gradients appear only as the blurred crema inside a cup. No glass, glow or blobs.
- No cards: rows, trays and one panel. The two answers in a comparison are buttons. Two shadows, each for a thing that floats.
- No capitals for labels, no middle dots, no arrows on buttons, no accented word in a heading, no emoji.
- Icons are a small hand-drawn set used only where a word would not fit or where they mark a state.
- Nothing moves on load.

## Changed after a first pass
- The first plan put a 160 px cup in a banner at the top with chips below. The cup was off screen while flavours were being tapped, and it looked like any form with a hero. Moving it between the flavours fixed both.
- Drinks were pills. They wrapped raggedly and used three rows. A tray of eight cells is shorter and keeps every drink in one place.
- Map labels were in capitals, as Positron ships them. They now follow our own rule.
- The message for missing tiles sat on the map and hid a pin. It moved into the panel.
- Errors were red. Red is cherry, and cherry is a compliment here.
- The day of a coffee had a line to itself under the actions, which cost one entry in four on a phone. It follows the address.
- The map's key was a button on the map and covered pins. It moved into the panel.
- Bagel Fat One carried the headings until the owner chose Inter. The heading sizes grew apart and the cup joined the wordmark to replace the character it gave.
