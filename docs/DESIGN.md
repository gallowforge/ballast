# Ballast: identity

**The idea, in one sentence:** a calm runway: your money laid out as a road that ends on a date.

**The name.** Ballast is the weight low in a ship's hull that keeps it upright in rough water. Savings paid out as a steady salary do the same for a life between incomes. Until version 1.1 the app was called Ledger; the look keeps the account book it was born with.

Everything on screen serves that sentence. Savings are a road receding to a horizon; each payday is a stretch of it; your target date is a brass flag at the roadside; the place the money runs out is where the road stops. The ground the road crosses is ruled like ledger paper, because the ledger is the other half of the idea: honest columns of figures, exact to the last digit.

## Voice

Calm, kind, honest. Ballast talks like a friend who is good with money and never makes you feel bad about it.

- Say what is true, then what to do: "Eating out went 42.50 USD past its line. Next week can be lighter."
- No alarm words, no exclamation marks, no blame. Spending is ink, not red; red-brown is kept for going over.
- Name the person's situation, not the feature: "Your savings carry you to November 2028", not "Runway: 24 periods".
- Empty states are a clean page, not an error: "A clean page. Add what you spend, or bring in a statement."

## Type

Two families, each with a job.

- **Newsreader** (variable, optical sizes) for every figure and every heading. A book-and-newspaper serif: warm at display sizes, crisp at text sizes, with tabular lining figures so columns of money align on the decimal point.
- **Atkinson Hyperlegible Next** for words in the interface. Designed for readers with low vision, which is the kindest thing a money app can do with its labels.

Rules: money is always set in Newsreader with tabular figures; the decimals are the same size as the whole units and one step lighter; labels above numbers are small capitals with letter-spacing; headings are sentence case and left-aligned; size jumps are 1:3 or more between a hero figure and its caption.

## Colour (60 / 30 / 10)

| Role       | Light (paper)                    | Dark (night ledger)              | Use                                                                                        |
| ---------- | -------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------ |
| Field, 60% | Paper `#F2ECDF`, sheet `#FAF7F0` | Night `#121D18`, sheet `#18261F` | Every surface                                                                              |
| Ink, 30%   | Ink green `#1D3A2E`              | Paper `#EDE6D6`                  | Text, rules, the road, primary buttons                                                     |
| Brass, 10% | Brass `#B8892F` (text `#805A15`) | Brass `#D2A955`                  | Spent like money: today's marker, the target flag, the sun on the horizon, the margin line |
| Money in   | Leaf `#23704A`                   | `#82C99C`                        | Income only                                                                                |
| Over       | Clay `#A13F1D`                   | `#E8957A`                        | Going over a line, the end of the road                                                     |

## Motifs

- **Ruled lines.** Lists are ledger rows sitting on hairline rules; totals get the accountant's double rule.
- **The brass margin.** Sheets carry a thin brass margin line on the left, like ledger paper.
- **The road and the horizon.** The mark is a road meeting the horizon under a brass sun. The Runway screen draws the real projection as that road.
- **Small capitals** for dates and labels, like a ledger's column heads.

## The signature interaction

On Runway, drag the salary and the road grows or shrinks toward the horizon while the brass flag of your target date stays put. The sentence above it rewrites itself: "Your savings carry you to March 2029." It is the whole product in one gesture.

## Banned here

Dark cards with corner glows, dot grids, glassmorphism, rows of pill chips, sparkle icons, emoji, centred everything, a uniform big radius on every surface, and colour used as decoration.

## README images

The pictures on the README are the product, shown straight: real screens of the built app holding its demo data, with nothing added.

- **Straight captures only.** No frame, no tilt, no glass, no drawn device, no text laid over a screen. What a picture shows is what the app drew.
- **One script makes all of them.** `npm run build && npm run shots` runs [`docs/readme/src/shots.mjs`](readme/src/shots.mjs), which opens the build in Chromium with the clock fixed, loads the demo, and captures each screen in the light theme and the night one. The figures are the same on every run.
- **Sizes.** Desktop screens are 1120 CSS pixels wide at twice the density; the phone is 390 by 844 at three times. The bottom edge of each is set to fall in white space, not through a line of text.
- **Finish.** Corners rounded by 10 CSS pixels on desktop and 28 on the phone, a one-pixel hairline in GitHub's own border colour (`#d0d7de` light, `#30363d` dark), and transparency outside it, so a picture sits on GitHub's page in either theme. Lossless WebP.
- **Which screens.** Home is the hero. Runway, the import review and Insights each head the section that explains them, and Plan is the one phone picture. Five pictures; the folder stays under 3 MB.
- **Markup.** Each is a `<picture>` whose dark source answers `prefers-color-scheme`, shown 840 pixels wide (the phone 320), with an alternative text that says what is on the screen, figures included.
- **The share image** (`docs/readme/social.png`, copied to `public/og.png`) is 1280 by 640: the paper colour, the name and the promise in Newsreader, and the same Home capture running off the right and bottom edges.
- **When a screen changes,** run the script again and look at every picture in both themes before committing. A picture that no longer matches the app is a defect.
