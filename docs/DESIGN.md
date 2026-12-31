# Design

One idea: enamel cups on a cool steel counter. The cup is the only loud thing. Everything around it is flat, pale and typographic.
KICKOFF section 7 fixes the palette and the typefaces. This file says how they are used. Values live in `src/styles/tokens.css`.

## Principles
1. **The cup carries the data.** Its crema is what the coffee tasted of. Its rim is the verdict. Nothing else on screen is decorative.
2. **One colour, one meaning.** Cobalt is something you can press. Cherry is "I'd go back". Ink is what you have chosen. An error never borrows cherry; it is an ink outline with a mark and words.
3. **Rows and rules, not cards.** Lists are separated by hairlines and space. Only things that float over the map have a shadow.
4. **The thumb decides.** The main action sits at the bottom centre on both screens, in the same place and the same size.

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
Bagel Fat One for the wordmark and headings of 24 px and up. Instrument Sans for everything else. Sizes are in rem, so they follow the reader's setting.

| Token | Size / line | Use |
|---|---|---|
| `--text-caption` | 13 / 18 | map credit, field hints |
| `--text-small` | 14 / 20 | secondary lines, dense options |
| `--text-body` | 16 / 24 | default, and every input so iOS does not zoom |
| `--text-title` | 18 / 24 | café names, dialog titles |
| `--text-heading` | 26 / 30 | Bagel: page headings, wordmark on phones |
| `--text-wordmark` | 44 / 44 | Bagel: wordmark on desktop |

Weights: 400, 550 for labels and options, 650 for names and buttons.

## Space, shape, depth, motion
- Space: 4, 8, 12, 16, 24, 32, 48. Page gutter 16 on phones, 32 on desktop. Touch target 44, main button 56.
- Radius: 6 for thumbnails, 10 for controls and trays, 20 for the panel and dialogs, full for cups and swatches.
- Depth: `--lift-pin` for zoom buttons and notices over the map, `--lift-panel` for the panel and dialogs. Nothing on the page itself casts a shadow. Cups have a hard contact shadow, drawn in the cup.
- Motion: `--quick` 120 ms for a press, `--move` 220 ms for the cup filling and the panel moving. Transform and opacity only. All durations are 0 under `prefers-reduced-motion`.

## The cup
Drawn in `src/components/cup/cup.tsx` on a 100 by 100 grid, body centred at 50, 50 so a pin is anchored by its middle. Light comes from the top left.

1. Contact shadow: the silhouette in ink at 16%, moved 2 right and 3 down. No blur.
2. Handle: a stubby enamel loop at four o'clock, where a right hand would find it.
3. Rolled rim, radius 40. Cherry when the verdict is "I'd go back", ink when once was enough, steel while undecided or when opinion is tied. Thicker at small sizes.
4. Enamel wall, white, with a glaze crescent at the top left where the wall shades itself.
5. Coffee: a dark disc, then the crema on top, a little smaller. The dark edge that remains is what makes creamy and citrus read as coffee.
6. Crema: one spiral arm per flavour, sized by weight, blurred together. Up to three flavours go round twice, so two do not read as a yin and yang. A pale thread runs along each join, so four dark flavours still look like four. Darker marbling follows the same arms in every cup, so a single flavour is not a flat disc.
7. One highlight on the rim.

Rules: an empty cup shows a clean enamel base. While logging, one flavour half fills the cup and four fill it; the coffee widens because the walls lean out. Finished cups are always full. A café or person shows at most five flavours, strongest first. The rim is never the only sign of a verdict: words always say it too. The cup is `aria-hidden` wherever text says the same.

The verdict mark for text is a solid cherry on its stem, or an open ring like the mark a cup leaves. The shapes differ, not only the colours.

## Log a coffee
Order: photo, café, drink, flavours, verdict, note, Save. All left aligned.

390 wide. The flavours stand in two columns with the cup between them, so it fills where you are looking and tapping.
```
| < Map   Log a coffee   Start again |
| [camera] Add a photo               |
| Café                               |
|  Tidewheel, Gaol Ferry St   Change |
| Drink                              |
|  [Espresso|Filter |Flat w.|Latte ] |   one steel tray, eight cells
|  [Cappucc.|Cortado|Cold br|Else  ] |
| Flavours                 up to four|
|  Chocolate o  .--------.  o Floral |
|  Nutty     o ( the cup  ) o Tea    |
|  Caramel   o  '--------'\ o Spicy  |
|  ...                          ...  |
| [ I'd go back  ][ Once was enough ]|
| Add a note                         |
|====================================|
| [          Save coffee           ] |   sticky, above keyboard and safe area
```
1440 wide. Two columns, 1040 in total. Photo, café and drink on the left; flavours around a larger cup, verdict, note and Save on the right. Tab order is the same as on a phone.

The verdict has no visible label until it is missing, because the two options say it. Flavour names sit against their swatch. Verdict and Save are 48 and 56 px tall. The Save bar never covers the control that has the focus.
```
| < Map                                                  |
| Log a coffee                               Start again |
| photo, large            |  Flavours                    |
| Café                    |   o  o     ( cup )    o  o   |
| Drink                   |  verdict, note               |
|                         |  [ Save coffee ]             |
```

## Map
390 wide. The map fills the screen. The list is a panel over it with three heights, moved by a button or a drag. The credit rides on the top edge of the panel, so it is never covered. If there is no map to show, the panel takes the whole height.
```
| Regulars                 Demo data |
|                                [+] |
|     (cup)      (cup)           [-] |
|  (cup)    (cup)                    |
|                    © OpenStreetMap |
|----------------==------------------|
| [ Everyone | Just me | New to me ] |
| (cup) Tidewheel                    |
|       You, Priya and 3 more ...    |
|------------------------------------|
| [         Log a coffee           ] |
```
1440 wide. A 432 px panel on the left at full height, with the wordmark at the top and Log a coffee at the bottom. The map takes the rest.

Selecting a café opens its row in place: address, Log a coffee here, then the latest coffees with their notes. The list scrolls so the name is in view and nothing else moves. The pin grows and gains its name.

The map is OpenFreeMap Positron with our colours (`--map-*` tokens), sentence case labels and no road shields. Cups are the only strong colour on it. Only pins that overlap are grouped: the leading cup in front, one behind, and a count. A group zooms in when pressed.

Trouble with the map is reported in the list panel, so it never covers a pin.

## Checked against the banned list
- Gradients appear only as the blurred crema inside a cup. No glass, glow or blobs.
- No cards: rows, one tray and one panel. Two shadows, each for a thing that floats.
- No capitals for labels, no middle dots, no arrows on buttons, no accented word in a heading, no emoji.
- Icons are a small hand-drawn set used only where a word would not fit or where they mark a state.
- Nothing moves on load.

## Changed after a first pass
- The first plan put a 160 px cup in a banner at the top with chips below. The cup was off screen while flavours were being tapped, and it looked like any form with a hero. Moving it between the flavours fixed both.
- Drinks were pills. They wrapped raggedly and used three rows. A tray of eight cells is shorter and keeps every drink in one place.
- Map labels were in capitals, as Positron ships them. They now follow our own rule.
- The message for missing tiles sat on the map and hid a pin. It moved into the panel.
- Errors were red. Red is cherry, and cherry is a compliment here.
