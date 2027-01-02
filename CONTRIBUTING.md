# Working on your own copy

Ballast is a static web app that pays you a monthly salary from your savings, says what is safe to spend today, and reads bank statements on the device, with every amount exact to the smallest unit.

This project is shared as it is. It takes no issues or pull requests, and there is no support. The licence is MIT, so you are free to copy it and change it.

## What it leaves out on purpose

- **Anything that connects to another site:** an exchange-rate service, sync, accounts, analytics, or fonts and scripts from somewhere else. Every page carries `connect-src 'self'`, and that stays.
- **A profile for a named bank.** One reader takes every statement. A layout it misreads is a case for that reader, not for a branch of its own.
- **Floating-point money.** Amounts are integers of the minor unit, and every division is rounded once from the remainder.
- **Weight in the browser without a strong reason.** App pages may load 70 KB of JavaScript and site pages 12 KB, gzipped, and `npm run budget` fails above that. Whatever is shipped is listed in [THIRD-PARTY.md](THIRD-PARTY.md).
- **Looks or wording that [docs/DESIGN.md](docs/DESIGN.md) rules out.**

## What you need

- **Node 26 and npm 11.** `.nvmrc` names the Node version and CI uses it. The declared minimum is Node 22.23.4, which is what Astro 7 requires, but only Node 26 on Linux x86-64 is run.
- **Chromium, for the browser tests and Lighthouse.** Playwright installs its own copy with `npx playwright install chromium`.
- **qpdf**, only to rebuild the sample statements with `npm run fixtures`.

There is no database, no container and no account. `npm ci`, the Chromium download, Lighthouse and the mutation run fetch packages from the network; nothing else does, and nothing needs root.

## Your first change

```bash
git clone https://github.com/gallowforge/ballast.git
cd ballast
npm ci
npm run dev        # http://localhost:4321
```

Open `http://localhost:4321/home/?demo=1` to see the app holding five months of made-up data. Then run what CI runs first:

```bash
npm run lint       # Prettier, check only (npm run format rewrites)
npm run check      # astro check, strict TypeScript
npm test           # the unit tests
npm run build      # the static site, in dist/
npm run budget     # the JavaScript budget of every built page
```

The browser tests drive the build in `dist/`, so they come after `npm run build`:

```bash
npx playwright install chromium   # once
npm run test:e2e
npm run serve                     # the same build, to look at: http://localhost:4321
```

Now change something. A calculation lives in `src/lib` with its tests in `src/lib/__tests__`: write the test first, watch it fail, then make it pass. `npm run test:watch` reruns the unit tests as you type.

## Where things are

```
src/lib/money/      currencies, exact minor-unit maths, exchange rates, number notation
src/lib/calc/       money month, safe to spend, budgets, recurring, runway, insights
src/lib/import/     CSV, encodings, heading words, dates and amounts, column detection,
                    PDF layout, reconciliation, payee cleanup, categories, duplicates
src/lib/store/      pure operations, IndexedDB persistence, undo
src/lib/__tests__/  the unit tests, named after the module or the subject, and fixtures.ts
src/components/     Preact screens, charts, the add sheet, the launcher
src/pages/          every route
src/sw/             the service worker template
tests/e2e/          Playwright suites
tests/fixtures/     the made-up statements, written by scripts/make-fixtures.mjs
scripts/            post-build step, size budget, Lighthouse run, mutation run, fixtures
docs/               DESIGN.md, mutation-testing.md, and the README pictures
```

Every calculation under `src/lib/money`, `src/lib/calc` and `src/lib/import` is a pure function: no DOM, no storage, no network. Keep it that way, since that is what lets a test pin it to the last unit.

## Tests

| Suite             | Command                                      | Needs                         |
| ----------------- | -------------------------------------------- | ----------------------------- |
| Unit tests        | `npm test` (`npm test -- --coverage` in CI)  | Nothing                       |
| Browser tests     | `npm run test:e2e`                           | A build, Chromium             |
| Accessibility     | `npx playwright test tests/e2e/a11y.spec.ts` | A build, Chromium             |
| Lighthouse        | `npm run lighthouse`                         | A build, Chromium, network    |
| Size budget       | `npm run budget`                             | A build                       |
| Types and format  | `npm run check`, `npm run lint`              | Nothing                       |
| Mutation testing  | `npm run mutation`                           | Network on the first run only |
| All of CI at once | `npm run verify`                             | Chromium, network             |

- **Unit tests** are in `src/lib/__tests__`. A file named after a module or a subject holds its behaviour; a file ending in `.edges.test.ts` holds the boundaries that mutation testing asked about. Coverage must stay above 90% of lines, statements and functions and 80% of branches, or `npm test -- --coverage` fails.
- **Browser tests** run every scenario twice, on a desktop and on a phone screen, against the build served from `dist/`. They start their own server on port 4391, which has to be free. The accessibility audits are among them and fail on any WCAG 2.1 A or AA finding.
- **Mutation testing** changes the code under `src/lib/money`, `src/lib/calc` and `src/lib/import` one small piece at a time and runs the unit tests against each change. It takes far longer than everything else together, so it is not part of `npm run verify`. To try one file: `npm run mutation -- --mutate src/lib/money/fx.ts`. The scope, the score and every survivor that remains are in [docs/mutation-testing.md](docs/mutation-testing.md).

## What CI runs

On every push and pull request, [`ci.yml`](.github/workflows/ci.yml) runs three jobs on Node 26:

1. **Check, test, build:** `npm ci`, `npm run lint`, `npm run check`, `npm test -- --coverage`, `npm run build`, `npm run budget`.
2. **End-to-end:** `npx playwright install --with-deps chromium`, then `npm run test:e2e` against that build, on a desktop and a phone screen.
3. **Lighthouse:** `node scripts/lighthouse.mjs` against that build, asserting 95 on desktop and 90 on a simulated phone.

`npm run verify` is the same, in the same order, on your own machine. On demand, [`mutation.yml`](.github/workflows/mutation.yml) runs `npm run mutation` and fails if the score falls under the threshold in `stryker.config.json`. A push to `main` publishes the site once the checks of the first job have passed in [`deploy-pages.yml`](.github/workflows/deploy-pages.yml) too, and a version tag builds the release.

## Before you keep a change

- **A test that fails without it.** For a calculation, a unit test; for something a person does on a screen, a browser test.
- **CI green**, which is `npm run verify` green.
- **Words kept true.** If the README, the how-it-works page (`src/pages/about.astro`) or [docs/DESIGN.md](docs/DESIGN.md) describes what you changed, change them too. The README states test counts and sizes: update them when they move.
- **A line in [CHANGELOG.md](CHANGELOG.md)** under `Unreleased`, in `Added`, `Fixed` or `Changed`, saying what a person using Ballast will notice.
- **Nothing new in the browser** without a line in [THIRD-PARTY.md](THIRD-PARTY.md), and no real statement or real name in a fixture.

## Licence

Ballast is under the [MIT licence](LICENSE).
