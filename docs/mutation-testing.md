# Mutation testing

Mutation testing changes the code in small ways, one at a time (a `<` into a `<=`, a `+` into a `-`, a condition into `true`), and runs the tests against each changed copy, called a mutant. A mutant the tests fail on is killed; one they still pass on has survived, and is either a hole in the tests or a change that makes no difference.

## Tool

[StrykerJS](https://stryker-mutator.io) 10.2.0 with its Vitest runner, driving the project's own Vitest and its unit tests. The settings are in [`stryker.config.json`](../stryker.config.json).

Stryker is not a dev dependency. It runs on demand, not on every push, so [`scripts/mutation.mjs`](../scripts/mutation.mjs) installs it at that pinned version beside the project's Vitest without touching `package.json` or the lockfile, and `npm ci` removes it again.

## The command

```bash
npm ci
npm run mutation
```

The report is written to `reports/mutation/mutation.html`, with the same data in `mutation.json` beside it. Any Stryker option goes after two dashes. To run one file:

```bash
npm run mutation -- --mutate src/lib/money/fx.ts
```

A run narrowed like this is for looking at those files and is not held to the threshold below, which is for the whole scope: one file's own score may be under it.

[`mutation.yml`](../.github/workflows/mutation.yml) runs the same command on demand, keeps the report as an artifact, and fails when the score falls under 94%, the `break` threshold in `stryker.config.json`.

## Scope

The money arithmetic, the calculations and the statement reader in these three folders, 18 files in all at 1.3.1 (`import/verdict.ts`, which puts the result of the check into words, has come since and is not counted below):

| Folder           | Files                                                                                                                                                                                                                                                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/lib/money`  | `money.ts` (minor-unit arithmetic, reading and printing amounts), `currency.ts`, `fx.ts` (exchange rates), `locale.ts`                                                                                                                                                                           |
| `src/lib/calc`   | `cycle.ts` (the money month and safe to spend), `runway.ts` (the salary and how long savings last), `budgets.ts`, `recurring.ts`, `stats.ts`                                                                                                                                                     |
| `src/lib/import` | `csv.ts`, `file.ts` (kinds of file and encodings), `words.ts` and `detect.ts` (headings and columns), `values.ts` (dates and amounts), `statement.ts` (rows, signs and the check against the running balance), `pdf-layout.ts` (the table rebuilt from a PDF's text), `dedupe.ts`, `importer.ts` |

Left out of those three folders, and why:

- **`calc/insights.ts`** writes the sentences on the Insights page. Its mutants are mostly wording and which sentence comes first, not a figure.
- **`import/categorize.ts` and `import/clean.ts`** guess a category from a table of merchant names and tidy a payee's name. A wrong guess is shown in the review before anything is saved, is corrected with one tap, and never changes an amount or a date.
- **`import/pdf-text.ts` and `import/pdf-browser.ts`** hand a file to pdf.js and collect the text it returns. They hold no calculation.

The first three were part of the first run and were taken out afterwards; the figures below say so. Nothing else is mutated, though some of it works figures out too: not `ledger.ts` (balances and net worth), `dates.ts` (money months), `store/ops.ts` (changes and conversions), `backup.ts` or `quick-add.ts`, and not the screens, the service worker or the browser tests. Those five files have unit tests only.

## Result

The figures are those of version 1.3.1; the code changed since then has not been counted again. The score is the share of mutants that were caught: killed and timed out, over killed, timed out, survived and not covered.

|                              | Mutants | Killed | Timed out | Survived | Not covered | Errors |  Score |
| ---------------------------- | ------: | -----: | --------: | -------: | ----------: | -----: | -----: |
| First run, 21 files          |   5,347 |  3,493 |        17 |    1,681 |         136 |     20 | 65.89% |
| First run, the 18 files kept |   4,144 |  2,905 |        17 |    1,082 |         120 |     20 | 70.85% |
| At 1.3.1, the 18 files       |   4,188 |  3,939 |        16 |      206 |           8 |     19 | 94.87% |

- **Timed out** is a mutant that turns a loop endless. The run stops it, and it counts as caught.
- **Not covered** is a mutant in code no test reaches. It counts as survived.
- **Errors** are mutants that make a file throw as it is loaded, such as an emptied word list, so that no test can start. Stryker reports them apart and counts them on neither side.

Between the two, 397 unit tests were added, in the files named `*.edges.test.ts`, and no existing assertion was changed or removed. Two survivors were real faults and were fixed: a runway without a salary that spent the savings to exactly nothing was reported as lasting, and a money-in heading followed by a currency (`Money in USD`) was not recognised. Reading the survivors of the PDF reader turned up two more: a statement with its amounts left of the date gave no rows, and a stray figure could take the place of an amount. All four are in the [changelog](../CHANGELOG.md). After the last two fixes `pdf-layout.ts` was run again on its own; the other 17 files did not change.

By file:

| File                   | Mutants | Killed | Timed out | Survived | Not covered | Errors |   Score |
| ---------------------- | ------: | -----: | --------: | -------: | ----------: | -----: | ------: |
| `calc/budgets.ts`      |     109 |    104 |         2 |        3 |           0 |      0 |  97.25% |
| `calc/cycle.ts`        |     233 |    227 |         0 |        6 |           0 |      0 |  97.42% |
| `calc/recurring.ts`    |     122 |    107 |         4 |       11 |           0 |      0 |  90.98% |
| `calc/runway.ts`       |     330 |    309 |         2 |       18 |           1 |      0 |  94.24% |
| `calc/stats.ts`        |     135 |    134 |         0 |        1 |           0 |      0 |  99.26% |
| `import/csv.ts`        |     172 |    159 |         3 |       10 |           0 |      0 |  94.19% |
| `import/dedupe.ts`     |      57 |     56 |         0 |        1 |           0 |      0 |  98.25% |
| `import/detect.ts`     |     336 |    315 |         0 |       21 |           0 |      0 |  93.75% |
| `import/file.ts`       |     350 |    338 |         2 |        9 |           1 |      0 |  97.14% |
| `import/importer.ts`   |     126 |    121 |         0 |        5 |           0 |      0 |  96.03% |
| `import/pdf-layout.ts` |     514 |    498 |         0 |       16 |           0 |      0 |  96.89% |
| `import/statement.ts`  |     338 |    321 |         2 |       13 |           1 |      1 |  95.85% |
| `import/values.ts`     |     570 |    509 |         1 |       58 |           2 |      0 |  89.47% |
| `import/words.ts`      |      54 |     43 |         0 |        0 |           0 |     11 | 100.00% |
| `money/currency.ts`    |       9 |      7 |         0 |        0 |           0 |      2 | 100.00% |
| `money/fx.ts`          |     128 |    117 |         0 |        9 |           2 |      0 |  91.41% |
| `money/locale.ts`      |      71 |     64 |         0 |        4 |           0 |      3 |  94.12% |
| `money/money.ts`       |     534 |    510 |         0 |       21 |           1 |      2 |  95.86% |

## The survivors that remain

214 mutants are left: 206 survived and 8 not covered. Each was read. All but three change nothing a test could see; those three are listed last, with what a test for them would have to pin. The number after each entry is how many mutants it accounts for.

### `money/money.ts` (22)

- **Reading a typed number.** The count of commas falls back to an empty list that is only read when a comma is there (1). A comma and a dot are never at the same place, so "after" and "at or after" agree (1). The digit that decides rounding up is looked for past the end of the decimals, where there is none (2). A whole part of nothing and of `0` are the same number (1). The default for a part of the pattern that always matches (1, not covered). An unreadable amount is already refused by the test for "zero or less" (1).
- **Printing.** Any sign option that is not `never` or `always` behaves as `auto`, the default (1). Zero has no sign whichever side of the comparison it falls on (2). 1,000 tenths prints the same in its own tier and the next (2). With no browser languages, an unknown language and none both give the plain notation (1).
- **Division.** A remainder or a divisor of zero never reaches the lines that ask whether it is negative (6). The path for products too large for a plain number gives the same quotient as the short one it replaces (1). Any rounding word that is not `half` or `ceil` floors (1). A step of exactly one: `x - x % 1` is already the whole number (1).

### `money/fx.ts` (11)

- A rate of no digits at all is refused by the zero check that follows (1), and a whole part of nothing reads as `0` (1).
- **Rounding a quotient.** Divisors here are powers of ten and rates, always positive, so the lines that handle a negative divisor, or zero as "negative", change nothing (6), and one is never reached (1, not covered).
- Converting a currency into itself is answered again one step later (1). The fallback for an empty rate is never reached (1, not covered).

### `money/locale.ts` (4)

- Every code in the region table is a currency Ballast knows, which a test keeps true, so the check that it is one never fails (2).
- A language tag the browser refuses gives no region whether the error handler returns or falls through (1), and with no browser languages an unknown one gives the same fallback currency (1).

### `calc/cycle.ts` (6)

- A transaction dated after the money month is also after today, and the daily figures are only read up to today (1).
- Leaving out the filter for recurring entries adds keys that no upcoming entry can match (1).
- Any rounding word that is not `half` or `ceil` floors (2).
- A projected month that ends below zero has run out before its last day, so the check that the day is past the end never fires (2).

### `calc/recurring.ts` (11)

- The jump over years of past occurrences is a shortcut: the loop that follows reaches the same dates without it, only later (9). A range that ends before the entry begins gives nothing from that loop either (1).
- Two entries on one date are ordered by amount before the comparison of dates is asked (1).

### `calc/runway.ts` (19)

- **Events on one date.** Other flows are listed before paydays and the sort keeps equal entries in the order given, so the rule that puts a payday last on its date never has to move anything (7, and 1 not covered).
- An earliest date found with "before" or "at or before" is the same date (1), and the dates compared are already known to differ (1).
- The list of events may start with a stray entry: it has no date and is dropped when the list is cut at the horizon (2).
- Any rounding word that is not `half` or `ceil` floors (2).
- Months short of a target: when the savings never run out, or run out after the target, the count being guarded is already zero (5).

### `calc/budgets.ts` (3) and `calc/stats.ts` (1)

- A budget's first month compared with itself (1). Nothing left gives nothing a day on either side of zero (1). The rounding word (1).
- Payees are grouped by a folded name, and upper case groups them as lower case does (1).

### `import/csv.ts` (10)

- **Line ends.** However a carriage return and a line feed are split, the extra row is blank, and blank rows are dropped (5). The same holds for a last row with nothing in it (2).
- **Choosing the delimiter.** A byte-order mark anywhere in the sample is not a delimiter (1). Any real candidate scores above the starting value on either sign (1). A candidate found on no line scores nothing that can win (1).

### `import/dedupe.ts` (1)

- Every saved transaction carries a fingerprint, so filtering for one removes nothing (1).

### `import/detect.ts` (21)

- **The table of heading words.** No word is listed under two roles, which a test keeps true, so "first one wins" has nothing to decide (2). The set of currency codes is asked only about words that the next check, three letters or fewer, accepts anyway (2).
- **A heading's words.** Brackets replaced by nothing or by a space leave the same words (1), as does splitting on one space or several (1). A heading of no words, or of one, falls through to the same "no role" (2). A lone joining word names no role whether or not it is dropped (2).
- **The rows under the heading.** Blank rows are skipped again by everything that reads a column (2). A column that does not exist reads as empty (1). The list of free columns filtered or not, an unknown column is never chosen (2).
- **Notes kept while mapping** that are never read again: that a value date was promoted, that a date was found (2). A branch that writes to a column that is not there writes nothing (1).
- **Date order and decimal mark with nothing to go on.** A stray word is not a date or an amount, and no date column reads as an empty one (3).

### `import/file.ts` (10)

- A name with no extension gives no match and no extension either way (2).
- Looking for `%PDF` past the end of a short file finds nothing (1).
- A media type holds one slash, so the pattern matches at the start or not at all (1).
- A sample with no characters has no share of anything (1).
- With no browser languages, an unknown one ranks every encoding the same (1).
- **Ranking encodings.** Two that rank the same keep their place in the list whichever way the tie is broken, because the sort keeps equal entries in order (1).
- The Western encoding always decodes, so the fallback after it is never needed (1, and 1 not covered).
- A byte-order mark is white space and is trimmed wherever it sits (1).

### `import/importer.ts` (5)

- The currency pattern's group is always there when the pattern matches (1).
- A line of zero is never kept for review, so which side of zero counts as money out makes no difference (2), and a zero adds nothing to either total (2).

### `import/statement.ts` (14)

- No opening, closing or total phrase holds a character that would need escaping in a pattern (1).
- **Columns that are not there.** Their index reads as an empty cell with or without the check (5), and the fallback for a short row is never reached (1, not covered).
- **Working out the sign from the balance.** The branch for an unsigned amount is followed by one that makes the same assignment (4). A first row is implied by the condition before it (1). An opening balance worked back from a row with no amount subtracts zero (1).
- The order of dates is asked one row past the end, where nothing compares (1).

### `import/values.ts` (60: 57 here, 3 under "Not pinned")

- **Month names.** Danish, Norwegian and Vietnamese add no name that another language on the list does not also give, and `sept` is also what French prints (4). Names are gathered once and kept; gathering them again gives the same table (1). No name has spaces around it or is missing (3, and 1 not covered), a name holding a digit can never be asked for (2), and every language prints a month part (1).
- **Reading a date.** Space around a time is trimmed with it (1). An order that is not `mdy` or `ymd` is read as `dmy`, the default (2). Text with no digit or no letter is refused by the patterns that follow (3). A month that is not one makes no date, checked again when the date is built (3). Spaces are single by the time a dot is followed by one (1).
- **The decimal mark of a column.** The line that counts a value as "dot" is repeated by the catch-all two lines below it (15). The other patterns differ only on text with something before the first group of digits or after the last digit, which is not an amount (5). A value that fits both readings is counted, and only "none" or "some" is asked (1). `1.234` unanchored still needs the three digits at the end (1).
- **Reading an amount.** Spaces are single before the debit or credit mark is looked for (2). An empty cell or a lone dash is refused by the digit pattern too (2). `D` and `S` only ever begin a mark (1), and the letters of a mark are stripped with the currency unit when they are not cut off (1). Brackets, a trailing minus and a trailing plus found anywhere else leave text the digit pattern refuses (4). Indian grouping unanchored still needs its groups to the end (1). A whole part that is never missing (1, not covered). The decimal mark tried second is any mark that is not a comma (1).

### `import/pdf-layout.ts` (16)

- Runs on one line are put in order again when cells are built (1). A doubled space between runs is collapsed afterwards (2), and a blank cell is dropped before it gets there (1).
- **Starting values** that are overwritten before they are read: the heading's row, the last page (2).
- A description column made up after the last date only has to sort after it (2).
- A money heading that ends exactly where the date heading begins, on either side of the comparison: two headings that touch are read as one (2).
- A line's text joined with or without spaces, trimmed or not, reads the same to the footer and balance patterns (2).
- **Without headings.** One row cannot make a pair (1), a stray starting value forms a group of one and is dropped (1), and the date cell is never an amount, so it may be looked at or skipped (2).

### Not pinned (3)

These three do change what Ballast returns, but only for input it cannot read as a statement with or without the change.

- **`values.ts`, date order** (3). The patterns that decide day-first, month-first or year-first are looser in these mutants only for text `parseDate` refuses: a date with words in front of it, a one-digit year, nine or more digits run together. A test would pin the order reported for a column that holds no dates.

## Tests left out of the run

None of the unit tests is left out: all of them run against the untouched code first, and each mutant is then run against the tests that reach it (`coverageAnalysis: perTest`).

The browser tests, the accessibility audits and Lighthouse take no part. They drive a built site in Chromium, which cannot be repeated for four thousand mutants, and the screens they exercise are outside the scope above.

One thing follows from running each mutant only against the tests that reach it. Code that runs once and is kept, such as the table of month names, is reached only by the first test in a file to ask for it. The check of how that table is built is therefore the first test in `values.edges.test.ts`, and has to stay there.
