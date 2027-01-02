# Ballast

Turns your savings into a monthly salary that lasts, and tells you what is safe to spend today.

[![CI](https://img.shields.io/github/actions/workflow/status/gallowforge/ballast/ci.yml?branch=main&label=CI)](https://github.com/gallowforge/ballast/actions/workflows/ci.yml) [![Latest release](https://img.shields.io/github/v/release/gallowforge/ballast)](https://github.com/gallowforge/ballast/releases/latest) [![Licence](https://img.shields.io/github/license/gallowforge/ballast)](LICENSE)

<a href="https://gallowforge.dev/ballast/home/?demo=1"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/home-dark.webp"><img src="docs/readme/home-light.webp" alt="The Home screen with the demo data: 73.99 USD is safe to spend today, payday is in 13 days, and the month's salary, spending, bills still to come and money free to spend are listed beside it." width="840"></picture></a>

**[Live demo](https://gallowforge.dev/ballast/home/?demo=1)** · [Open the app](https://gallowforge.dev/ballast/) · [Quickstart](#quickstart) · [How it works](#how-it-works) · [Design notes](docs/DESIGN.md) · [Changelog](CHANGELOG.md)

Living on savings is a guessing game. A banking app shows a balance, a budgeting app assumes a paycheck, and neither says how much you can spend today or whether the money lasts until the date you need it to.

Ballast pays you a fixed salary from your savings, keeps the bills still to come aside, and gives you one number for today. It shows the month your savings would run out, years ahead, and the largest salary that still reaches your date. It runs in the browser with no account and no server, works offline, and keeps every amount exact to the smallest unit in any of 40 currencies.

## See how long your savings last

<a href="https://gallowforge.dev/ballast/runway/?demo=1"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/runway-dark.webp"><img src="docs/readme/runway-light.webp" alt="The Runway screen: your savings carry you to September 2028, 22 salaries of 3,100.00 USD from 59,322.40 USD in savings, drawn as a road that ends at the last salary, with a flag at the Back to work date." width="840"></picture></a>

- **Salaries left, and the month they stop.** Every known income and yearly cost, payday by payday, counted in full paydays that keep you above a floor you choose. The exact staircase of figures sits under the road.
- **A date to reach.** A new job, a launch, the month income starts again. Ballast says whether you get there and with how much to spare, or how many paydays short you fall.
- **The salary that gets you there.** The largest monthly amount that still reaches your date, and one tap to try it. Drag the salary and the road grows or shrinks while your flag stays put; nothing changes until you choose.

## Know what is safe to spend today

- **One number.** Your salary, plus money that came in from outside, minus what you spent and the bills still due before payday, divided by the days left.
- **A month that follows your payday.** Pick any day from the 1st to the 28th. The salary moves from savings to spending on that day, and the month runs to the day before the next one.
- **Pace without the panic.** A burn-down line shows what is left against an even month, and a projection says how the month ends at your current pace; it takes a week of the month before it names a day the money would run out. Recurring bills land on their own dates, whether Ballast records them or a statement brings them in, so a gym membership on the 3rd never reads as overspending.
- **Budgets that show the line.** Each bar marks where an even pace would be today, flags "ahead of pace" early, and can roll unspent money into next month. A new budget suggests the average of your last three months.
- **The same on a phone.** Install it from the browser and it opens in its own window, online or not.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/phone-dark.webp"><img src="docs/readme/phone-light.webp" alt="The Plan screen on a phone: a salary of 3,100.00 USD on the 1st of every month, split into 1,580.97 of fixed costs, 1,260.00 of budgets and 259.03 left unplanned." width="320"></picture></p>

## Import a statement and have it checked to the cent

<a href="https://gallowforge.dev/ballast/import/?demo=1"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/import-dark.webp"><img src="docs/readme/import-light.webp" alt="The import review of the sample statement: all 35 rows match the statement's running balance to the last cent, with 2,547.38 USD out and 3,629.47 USD in, and the first row ready to import." width="840"></picture></a>

- **Every row checked.** Each line's balance must equal the one before plus its amount. When they all agree and no line was left out, every amount was read correctly, and Ballast says so; when a line does not follow, or could not be read, it is listed. Without signs on the amounts, the balance decides which way the money went.
- **Any bank, no bank in particular.** There are no profiles for named banks. One reader takes a PDF or CSV from anywhere: it recognises column headings in about twenty languages, works the columns out from their values when it does not know the headings, and lets you match them by hand before anything is imported.
- **Written the way your bank writes.** `08/11/2026`, `11/08/2026`, `2026-11-08`, `20261108`, `2026年11月8日` or `8 nov. 2026`; `1,234.56`, `1.234,56`, `1 234,56`, `1'234.56` or `12,34,567.50`; a minus in front or behind, brackets, `DR` and `CR`; digits of any script; and files saved in older encodings than UTF-8.
- **Never twice.** Overlapping statements add only what is new, and a line that matches something you entered by hand, or the salary Ballast moved itself, is left out. Every import undoes in one tap.
- **Tidy without effort.** Card numbers and terminal codes are stripped, and when you correct the category of an imported transaction, Ballast offers to remember it for the next statement.

## See where the money went

<a href="https://gallowforge.dev/ballast/insights/?demo=1"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/insights-dark.webp"><img src="docs/readme/insights-light.webp" alt="The Insights screen: 2,135.02 USD spent this month so far, 6% more than the period before, over a strip of category colours led by Rent and home at 1,414.00." width="840"></picture></a>

- **One page.** The month, or the last three, six or twelve: one strip of categories with the change from before, money in and out month by month, a calendar of every day's spending, the places you spend most, and the most expensive day of the week.
- **Plain observations.** Spending against the same point last month, the category that rose most, a purchase much bigger than usual, how much of last month's income you kept. Each needs enough data to be fair.
- **Subscriptions it notices.** Payments that repeat at a steady amount and interval are spotted in your history, with price rises called out. Print the page, or save it as a PDF.

## Yours alone, wherever you are

- **Nothing to connect to.** Every page carries a Content Security Policy with `connect-src 'self'`, so the browser refuses any connection a page tries to open to another site. Only a link you follow, like the one to this repository, leaves it. There is no exchange-rate service either: rates are what you enter.
- **Offline once you have opened it.** The first time you open the app, a service worker caches every built file, including the PDF reader, so even statement import works with no connection. The one exception is the character maps some Chinese, Japanese and Korean PDFs need: each is fetched from the site the first time a PDF asks for it, and kept.
- **Export, restore, delete.** A full backup as one JSON file, transactions as CSV, restore by replacing or merging, and one button that deletes everything from the device.
- **Your notation.** Amounts are shown and read the way your browser's language writes them, the week starts on your first day, and a name typed in Arabic or Hebrew keeps its direction.

After `npm run build`, you can check the first point on your own copy:

```console
$ grep -o "connect-src[^;]*" dist/home/index.html
connect-src 'self'
```

## Why it is different

|                   | Ballast                                 | Typical money apps                   |
| ----------------- | --------------------------------------- | ------------------------------------ |
| Account           | None                                    | Required                             |
| Your data         | On your device only                     | On their servers                     |
| Bank statements   | Read on the device, checked row by row  | A bank login handed to a third party |
| Living on savings | A salary, a runway and a target date    | Not modelled                         |
| Money maths       | Exact to the smallest unit, in integers | Often floats, often two decimals     |
| Offline           | Everything, including statement import  | Read-only, or nothing                |
| Price             | Free and open source                    | A subscription                       |

## Quickstart

**Use it.** Open [gallowforge.dev/ballast](https://gallowforge.dev/ballast/). Start with two balances, a salary and a date, import a statement, or look around five months of made-up demo data first. To install it, use the browser's own install or "Add to Home Screen" command; it then opens in its own window and works offline.

**Run it.** You need Node 22.23.4 or newer and npm; nothing else.

```bash
git clone https://github.com/gallowforge/ballast.git
cd ballast
npm install
npm run dev        # http://localhost:4321
```

**Host it.** `npm run build` writes a static site to `dist/` that any web server can serve. Set `SITE_URL` to your address, and `BASE_PATH` when the site is not at the root of the domain (`BASE_PATH=/ballast/`). From 1.3.0, each [release](https://github.com/gallowforge/ballast/releases) carries the built site as an archive with SHA-256 checksums; that one is built for `https://gallowforge.dev/ballast/`, so it works only under the path `/ballast/`. For any other path, build it yourself.

## How it works

Every calculation is a pure function in [`src/lib`](src/lib) with tests beside it, and the [how-it-works page](https://gallowforge.dev/ballast/about/) explains each in plain words.

| Question            | Method                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Money               | Integers of the minor unit (whole yen, cents, or thousandths for three-decimal currencies) from ISO 4217 exponents. Every division is done on integers and rounded once from the remainder, half away from zero. Exchange rates are kept as decimal strings and applied as exact fractions with BigInt.                                                                                                                                                 |
| Currencies          | Accounts in any of 40 currencies; the main one is suggested from the region of the browser's language, else US dollars. A purchase can record the foreign amount next to what the bank charged. Rates are entered in Settings and never fetched, and each transaction keeps its value in your main currency at the time, so old entries are not revalued. Until a currency has a rate, its money is left out of the totals; the first rate fills it in. |
| Your month          | Runs from your payday (1st to 28th) to the day before the next one, with short months clamped.                                                                                                                                                                                                                                                                                                                                                          |
| Safe to spend       | (Salary + money in − spent − recurring bills still due this month) ÷ days left, on your spending accounts. Money moved between your own accounts is not money in.                                                                                                                                                                                                                                                                                       |
| Pace and projection | Everyday spending against an even spread of the month's flexible money; recurring bills excluded on both sides. A payment from a statement counts as the bill when account and amount are the same and it is within three days of the due date. The projection runs your everyday average to month end; the day the money would run out is named once a week of the month has passed.                                                                   |
| Runway              | Savings balance, minus the salary on each payday, plus recurring income into savings, minus recurring costs from savings, stopping at zero. The road ends at the first payday or cost that cannot be met above your floor. Without a salary: the average net outflow of the last three full months; the month your entries begin in counts when they begin in its first week.                                                                           |
| Largest salary      | At every payday and every cost until the date: (savings − floor + income so far − costs so far) ÷ paydays so far. The smallest of these, floored to the smallest unit, so the money never runs out on the way.                                                                                                                                                                                                                                          |
| Budgets             | Spent in the category this month against the amount plus any rollover; "ahead of pace" past 110% of an even month once a tenth is used.                                                                                                                                                                                                                                                                                                                 |
| Subscriptions       | The same payee three or more times, about a week, a month or a year apart with every gap within 15% of the usual one, and recent amounts within 10%. The newest may differ by up to half, and is then shown as a new price. Still active, and not already tracked.                                                                                                                                                                                      |
| Statement tables    | pdf.js text runs grouped into lines by position; cells placed under headings by right edge for amounts and by order for dates; wrapped descriptions joined to the line above; without headings, number columns found by clustering right edges.                                                                                                                                                                                                         |
| Columns             | Heading words in about twenty languages, compared without case, accents or punctuation and with any currency in the heading ignored; otherwise the columns are worked out from what they hold. A currency column sets the statement's currency; rows in another one than the account's are left unticked.                                                                                                                                               |
| Dates and amounts   | The order of a numeric date is settled from the whole column; month names come from the browser's own language data. The decimal mark is settled from the whole column and the currency's decimals, so `1.234` is one thousand two hundred and thirty-four yen and 1.234 dinars.                                                                                                                                                                        |
| File encodings      | UTF-8 and UTF-16 are read directly. Anything else is decoded in each of fourteen older encodings, and the one whose heading row reads as a statement wins.                                                                                                                                                                                                                                                                                              |
| Reconciliation      | Each row's balance equals the previous balance plus its amount, checked oldest first even for newest-first statements. Unsigned amounts take their sign from the balance.                                                                                                                                                                                                                                                                               |
| Duplicates          | Fingerprint of account, date, signed amount and description, numbered within a statement; entries without one matched by amount within three days, each claimed once.                                                                                                                                                                                                                                                                                   |

<details>
<summary><b>The flow, as a diagram</b></summary>
<br>

```mermaid
flowchart LR
  S[Statement PDF or CSV] --> T[Table rebuilt<br/>columns detected]
  T --> R{Running balance<br/>check per row}
  R --> D[Duplicates and<br/>salary matches removed]
  D --> L[(Your data<br/>IndexedDB on device)]
  M[Manual entries<br/>and recurring] --> L
  L --> C[This month<br/>safe to spend · pace]
  L --> W[Runway<br/>paydays · income · costs]
  W --> X[Largest salary<br/>that reaches the date]
  L --> I[Insights<br/>and spotted subscriptions]
```

</details>

<details>
<summary><b>Privacy, by construction</b></summary>
<br>

Ballast is static HTML and JavaScript with no backend. Your data lives in this site's IndexedDB storage in your browser, and Ballast asks the browser to keep it even when space runs low. If the page closes while a save is still in flight, or the database does not take it, a copy is kept in local storage and moved into the database on the next visit. If neither takes a change, Ballast says so and offers a backup. If what is stored cannot be read, it says that and shows nothing in its place. Browser storage belongs to a whole domain, so every page served from the same one shares it; a copy of Ballast on a host name of its own has storage of its own. The Content Security Policy lets a page load from and connect to the site itself only. It does not cover links you follow, and it allows inline scripts, which the build writes into its pages. There are no cookies, analytics, third-party fonts or scripts. Statement files are read in the tab and not kept; a statement password is used once and never stored. Settings exports, restores and deletes everything.

</details>

<details>
<summary><b>Stack and architecture</b></summary>
<br>

[Astro](https://astro.build) static output with page transitions, [Preact](https://preactjs.com) islands, [Tailwind CSS v4](https://tailwindcss.com), strict TypeScript, [pdf.js](https://mozilla.github.io/pdf.js/) for statements, Vitest, Playwright with axe, and Lighthouse CI. Newsreader (figures and headings) and Atkinson Hyperlegible Next (words) are self-hosted, Latin only. A post-build step adds `modulepreload` links so each page fetches its scripts in parallel, and writes the service worker with a content-hashed version and the full precache list.

```
src/
  lib/money/      currencies, exact minor-unit maths, exchange rates, number notation
  lib/calc/       money month, salary and safe-to-spend, budgets, recurring, runway,
                  insights and subscription detection, statistics (all with tests)
  lib/import/     CSV, encodings, heading words, dates and amounts, column detection,
                  PDF layout, reconciliation, payee cleanup, categories, duplicates
  lib/store/      pure operations, IndexedDB persistence, undo
  lib/            dates, backups, demo data, quick add, icons
  components/     Preact screens, charts (the road, runway staircase, burn-down,
                  cash flow, calendar), the add sheet, launcher and toasts
  pages/          every route
  sw/             service worker template
tests/e2e/        Playwright suites; tests/fixtures holds the made-up statements
scripts/          post-build step, size budget, Lighthouse run, fixtures, icons
docs/DESIGN.md    the identity: one idea, voice, type, colour, motifs, what is banned
docs/readme/      this page's pictures, and the script that captures them
```

</details>

<details>
<summary><b>The look, and why</b></summary>
<br>

One idea runs through every screen: a calm runway, with your money laid out as a road that ends on a date. The ground it crosses is ruled like ledger paper, because the other half of the idea is an honest column of figures, exact to the last digit.

- **Colour, 60/30/10.** Warm paper, ink green, and brass spent like money: today's marker, the target flag, the sun on the horizon. Leaf green is kept for money coming in and clay for going over a line; spending is ink, never alarm red. A night ledger theme follows the system.
- **Two typefaces, each with a job.** Newsreader sets every figure and heading, with tabular lining numerals so money lines up on the decimal point and the decimals a step lighter than the whole units. Atkinson Hyperlegible Next, designed for readers with low vision, sets the words.
- **Account-book habits.** Lists sit on hairline rules, totals get the accountant's double rule, and labels are small capitals like a ledger's column heads.
- **A calm, kind voice.** It says what is true, then what to do, without blame or exclamation marks. An empty list is "A clean page", not an error.

The full identity is in [docs/DESIGN.md](docs/DESIGN.md).

</details>

<details>
<summary><b>Keyboard shortcuts</b></summary>
<br>

| Key              | Does                                                  |
| ---------------- | ----------------------------------------------------- |
| `N`              | Add a transaction                                     |
| `Ctrl K` or `⌘K` | Quick launcher: pages, actions, transactions and undo |
| `/`              | Search (on Activity)                                  |
| `←` / `→`        | Step through the runway chart when it has focus       |
| `Esc`            | Close a sheet                                         |

</details>

<details>
<summary><b>Questions people ask</b></summary>
<br>

**Is it really free?** Yes. There is no account, paywall or premium tier. It is a static site, which costs nothing to run.

**Where does my data go?** Nowhere. It stays in your browser on your device. Clearing the site's data removes it, so export a backup from Settings now and then.

**Can I use it on my phone and my computer?** Yes, but the two do not sync, since nothing goes through a server. Export a backup on one and restore it on the other, choosing to replace or to add what is new.

**Is this financial advice?** No. Ballast is arithmetic on the numbers you give it. It does not know your circumstances, and its projections are only as good as the figures entered.

**Why is it called Ballast?** Ballast is the weight low in a ship's hull that keeps it upright in rough water. Savings paid out as a steady salary do the same for a life between incomes. Until version 1.1 it was called Ledger; old backups restore as before.

</details>

## How it is tested

One command runs everything below, in the order CI runs it:

```bash
npx playwright install chromium   # once: the browser the last two suites drive
npm run verify
```

| Suite             | What it checks                                                                                                                                                                                                                                                             | Count today                                                                                                                                                        | Command                                      |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------- |
| Unit tests        | The money engine, currencies and exchange rates, dates and money months, safe-to-spend, budgets, runway, insights, CSV and PDF reading, statements in the shapes of seventeen regions, dates, amounts, headings and encodings from around the world, the store and backups | 1,313 tests in 37 files, all passing; 96.7% of lines covered in `src/lib`, not counting the thin layer over pdf.js                                                 | `npm test`                                   |
| Browser tests     | The built site in Chromium, as a person uses it: first run, adding, editing and undoing, transfers, search, budgets, the runway what-if, PDF, CSV and password-protected imports, a browser set to German, an Arabic payee, backup and restore, and use with no connection | 82 scenarios, each on a desktop and a phone screen: 161 passing, 3 skipped by design (two keyboard shortcuts are desktop only, the floating add button phone only) | `npm run test:e2e`                           |
| Accessibility     | Every WCAG 2.1 A and AA rule axe knows, on all ten pages (the seven app pages holding data), the first-run screen and the add sheet, in light and dark, on both screen sizes. Any violation of any weight fails                                                            | 44 audits, 0 violations (they are 44 of the 161 above)                                                                                                             | `npx playwright test tests/e2e/a11y.spec.ts` |
| Lighthouse        | Ten pages on desktop and four on a simulated phone on slow 4G, asserted at 95 and 90                                                                                                                                                                                       | Desktop: 100 for performance, accessibility, best practices and SEO on all ten pages. Phone: performance 92 to 96; the other three 100                             | `npm run lighthouse`                         |
| JavaScript budget | Every page's scripts followed through their imports and summed gzipped. The PDF reader loads only when a PDF is chosen, the demo's data only when the demo is opened                                                                                                       | Site pages 6.5 to 7.1 KB of 12; app pages 53.2 to 69.8 KB of 70                                                                                                    | `npm run budget`                             |
| Types and format  | `astro check` in strict mode, and Prettier across the tree                                                                                                                                                                                                                 | 0 errors                                                                                                                                                           | `npm run check`, `npm run lint`              |

CI runs the same on every push and pull request, and a version tag builds the release. The arithmetic and the statement reader are also mutation tested, on demand: the score at 1.3.1 and every mutant that survived are in [docs/mutation-testing.md](docs/mutation-testing.md). The sample statements in `tests/fixtures`, and behind the "Try a sample" buttons, are made up and come from `npm run fixtures`. The pictures on this page are straight captures of the built app holding its demo data, made by `npm run shots`.

## Limits

What Ballast does not do, and what has and has not been proven.

- **The interface is in English**, and laid out left to right. Amounts follow your browser's notation and names keep their own direction, but menus, dates (`18 Nov 2026`) and messages are English.
- **Statements must contain text.** A scanned PDF is a picture, cannot be read, and Ballast says so. There is no profile for any named bank: the one reader either recognises the headings, works the columns out, or asks you to match them.
- **A date like `03/04/2026`** is settled from the rest of the column. When no row decides it, Ballast reads day first, and the order can be changed before importing.
- **Categories are guessed from English words** and from common ones in German, French, Spanish, Portuguese, Italian, Dutch and Turkish. In other languages the first import arrives uncategorised; as you sort its transactions in Activity, one at a time, Ballast offers to make a rule of each.
- **Month names in statements** come from the browser's language data, so a browser with fewer languages built in recognises fewer.
- **Forty currencies**, with zero, two or three decimals. Others cannot be chosen. No rates are fetched: you enter them.
- **No sync.** Moving between devices is an exported backup, restored on the other.
- **The bundled typefaces are Latin only.** Text in other scripts is drawn in the device's own font.
- **Phone performance is not 100.** Lighthouse on a simulated phone on slow 4G gives 92 to 96 for performance, because the two self-hosted typefaces arrive before the largest text is counted as painted. Accessibility, best practices and SEO are 100 there, and all four are 100 on desktop.
- **Proven in Chromium only.** Every browser test runs in Chromium 158, at a desktop size and with a phone's screen, touch and user agent, on Linux x86-64. Safari, Firefox and real phones were not tested for this release; the code uses only standard web platform features (IndexedDB, service workers, `Intl`, BigInt) and needs a browser from the last few years.
- **Development is proven on Linux x86-64 with Node 26.** The declared minimum is Node 22.23.4, which is what Astro 7 requires; Node 22 and 24, macOS and Windows were not run for this release. The scripts are plain Node and npm, with no shell-specific steps.
- **It is not financial advice.** It is arithmetic on the numbers you give it.

## Security, changes and licence

- Security: [SECURITY.md](SECURITY.md) says how your data is kept safe.
- Changes: every release is in [CHANGELOG.md](CHANGELOG.md).
- This project is shared as it is. It takes no issues or pull requests, and there is no support. The licence is MIT, so you are free to copy it and change it. [CONTRIBUTING.md](CONTRIBUTING.md) says how to build and test your own copy.
- Licence: [MIT](LICENSE). Third-party components and their licences are listed in [THIRD-PARTY.md](THIRD-PARTY.md).

Made by [Ali Husain](https://gallowforge.dev).
