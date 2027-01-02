# Changelog

Every release of Ballast, newest first. Versions follow [semantic versioning](https://semver.org): a fix is a patch, something you can see or use is a minor.

## 1.5.0 (2027-01-02)

### Added

- **Undo that stays.** The quick launcher (`Ctrl K`, `⌘K` or Search) has an "Undo" entry that names the newest change, for up to the last twenty changes of a visit, after the message with its button has gone.

### Changed

- Saving a salary, and importing a statement into a new account, each count as one change, so one step takes all of it back.
- A single amount can be at most a hundred billion units of a currency with cents (ten billion with three decimals, ten trillion with none). A larger one is not taken in a field, is listed as unread in a statement, and is skipped and counted in a backup. One that passes the limit only once it is converted counts for nothing, like one without a rate. That leaves room for the sums, which stay exact.
- A backup whose format is not a number is refused, and a transfer that brings in less than nothing, a negative salary and a second transaction with the same id are skipped and counted.
- After an export the message says that the backup was sent to your downloads, which is all a page can know.
- The change from the period before, on Insights, is worked out with the other calculations and rounded like them, half away from zero.
- README and the privacy page say that browser storage is shared by every page on the same domain.
- The site is published only after the format, type, unit and size checks have passed, and the workflows that publish name the actions they use by commit.
- `npm run serve` answers this machine only, and a malformed address no longer stops it. The picture script leaves no server running when the browser does not start, and Lighthouse keeps Chrome's sandbox on outside CI.
- The browser tests run on one fixed day and time zone, and the coverage figure now counts the code that saves.

### Fixed

- **Undo took back the newest change, not the one its message named.** Delete two transactions, press Undo on the first message, and the second came back. The button now takes back its own change only, and says so when something newer has come after it. A change made since without a message of its own, such as your name or a salary that fell due, is no longer thrown away with it.
- **Data that could not be read looked like a first visit.** When the browser's database did not answer, Ballast opened empty, and what was entered then was ignored on the next visit. It now says that your data could not be read and asks you to reload, and nothing can be changed until it has been. A browser that has a database but never lets this site use it gets the same message on a first visit, because the two cannot be told apart.
- **"Everything was deleted" was said even when the browser had refused.** Settings now says that the data could not be deleted and is still on this device.
- **Another tab could replace a change that had not been saved.** A tab whose last save failed now keeps what it holds, which is what its message asks you to export.
- **Accounts, a salary or a budget without a transaction yet were not counted as your data** when you deleted everything or restored a backup. Both now say what would be lost, and a restore offers to add the backup to what is here.
- **Undoing an import had no way back.** Its message now has an Undo of its own.
- **A statement password stayed in its box after "Choose another file".** The password and the locked file are now let go at once.
- **The add sheet could open before your data had been read**, and what was saved in it then was lost. It now waits.
- **An amount with a unit that ends in a dot was read a hundred times too large.** `49,90 kr.` came in as 4,990.00, because the dot of `kr.` hid the decimal comma. The same held for `Dr.` and the like.
- **A balance carried over from one page to the next was taken for the opening one**, and the first transaction could then come in with the wrong sign. Only the lines before the first transaction or after the last one now state the balances of the statement.
- A number with a letter inside (`5O.00`) is listed as unread instead of losing the letter.
- An address in Settings that ended in something other than a section's name could raise an error in the background.

## 1.4.0 (2027-01-02)

### Changed

- **No day to run out on in the first week of a month.** One day's shopping spread over the whole month made Home open on an alarm. The day is named once a week has passed.
- The browser tests use a port of their own (4391) and never a server that is already running, which could have been the development one.
- The landing page shows Alex's books on one example day and says so, instead of the day the site happened to be built.
- README, the landing, privacy and import pages and SECURITY.md say what the Content Security Policy covers: connections a page tries to open, not links you follow. They also say that Ballast works offline once you have opened the app, not from a visit to the landing page.
- The mutation run on GitHub starts by hand only, not every week, and CONTRIBUTING.md describes building and testing a copy of your own: the project takes no issues, pull requests or support.
- THIRD-PARTY.md lists Tailwind CSS, whose rules are in every page's stylesheet, and carries the copyright lines of Preact, Astro, Tailwind CSS and pdf.js.
- The demo's data is fetched when the demo is opened, not with every page, which makes room for the new checks within the same size limit.

### Fixed

- **Amounts in a field, where the comma is the decimal mark.** A saved amount was put back into its field with a dot, so in a three-decimal currency opening and saving an entry could multiply it by a thousand. A field now shows an amount the way it is typed.
- **A typed exchange rate with three decimals** (`1,085`) was stored as 1085 where the comma is the decimal mark. Rates are now read like typed amounts.
- **A transaction whose text held an opening or closing phrase** (`CREDIT REPORT`, `Übertrag auf Sparkonto`, `Refund of closing balance`) was taken for the line that states a balance and left out of the import without a word. Such a line now has to move no money, or to begin with the phrase and only repeat its balance.
- **Statements that mark only credits.** With `CR` on payments and nothing on purchases, as card statements print them, every row came out as money in. Unmarked amounts are now read as the opposite of the marked ones, and the running balance still has the last word.
- **A statement whose lines are not in strict order** was said to run from its first line's date to its last one's, not from the earliest day to the latest. A dated line with a balance and no amount was also dropped without being listed.
- **The import review said that all rows match after lines had been left out.** A line with an amount or a balance but no readable date was dropped in silence. The review now lists every line it leaves out and why (in a PDF, every one that stands right under the transactions), compares the stated closing balance with where the rows end, and says when a direction is a guess. It confirms a statement, and the last page says "checked", only when none of that is open.
- **Quick add took words apart.** `6 fries` was dated last Friday, `40 dinner in town` and `12 income tax` were money in, `15 try the new place` was in Turkish lira. Only real day names count, at either end; "income" counts at either end and "in" no longer does; a currency is read right after the amount.
- **Editing the name or category of a transaction in a foreign currency revalued it** at today's exchange rate, and a transfer's received amount with it. Only a changed amount or account does that now.
- **The offer to remember a category counted the transaction just corrected**, so it said "1 more" when there was none. It now counts the others, and asks about future imports when there are none. README, About and Settings say that a rule is offered, not made on its own.
- **A rule learned from a very short or masked name matched almost everything.** "O2" became the rule `O`. Rules now match whole words (anywhere in scripts written without spaces), and a single letter or a masked card number makes no rule.
- **Merchants were found inside other words.** A transfer to Fernando was Eating out, anything in the United Arab Emirates was Travel, every shop paid through Google Pay a subscription. The names now stand on their own.
- **Card numbers printed in groups** (`4111 XXXX XXXX 1234`) and terminal codes (`TERMINAL 00123`) stayed in the payee.
- **Payees in scripts other than Latin.** Two different ones with the same date and amount were taken for the same statement line, and the second was left out as "imported before". Their repeating payments, and those of a name like "O2", were never noticed. Statements imported with an earlier version are still recognised.
- **Repeating payments were found too easily.** Visits three to eleven days apart passed for a weekly payment, and one charge fifty times the usual for its new price. Every gap now has to be within 15%, and a new price within half of the old one.
- **The largest salary that reaches your date could run out long before it.** The check added up everything until the date, so a large sum arriving late paid for salaries before it, and the verdict said "reaches". Every payday and every cost is now checked on the way, and a cost that cannot be met ends the road.
- **A first month that began halfway counted as a full one** in the average month, so twelve days of spending could pass for a month of it. It now counts only when your entries begin in its first week.
- **Home said "Your savings keep up with you" with no savings account**, as soon as more came in than went out, which is what importing the sample statement looks like. It now asks for your savings instead.
- **A recurring bill brought in by a statement counted as everyday spending**, and as still to come, until Ballast had posted it itself. The same account and amount within three days of the due date is now the bill.
- **Money in a currency without a rate was added up at face value.** 50,000 yen with no rate for the yen counted as 50,000 of your main currency in every total. It now counts as nothing until a rate is added in Settings, which the entry and import screens say, and the first rate fills in what was recorded before it.
- **A statement's currency column was read and then ignored.** Rows in euros and dollars came in as amounts of one account. A column that names one currency on most lines now sets the statement's. Rows in another currency than the account's are marked and left unticked, unless one running balance holds across them. An "Account currency" after another "currency" on the page is found too.
- **A newer copy could lose to an older one.** When the browser's database failed for a while, changes went to local storage, and the next visit read the older database without looking there. Both are now read and the newest wins, a lost connection is opened again, and a visit that could not read the database never writes over it.
- **A save that failed was silent.** A message now says that the last changes are not on this device, offers a backup, and goes away when a save succeeds.
- **A backup kept in another main currency could be added to what was here**, and its euros were then counted as dollars. Such a backup can now only replace.
- **Text in the CSV export** that begins with `=`, `+`, `-` or `@` now starts with an apostrophe, so a spreadsheet keeps it as text. Amounts are as before.
- **Undoing an import after an earlier month had been imported** put back a starting balance from before both, while the earlier month stayed. The starting balance now goes back only while it is the one that import gave.
- **The demo link replaced a fresh setup.** Accounts, salary and target entered without a transaction yet were swapped for the demo, with no way back. The demo now opens only where nothing has been set up; otherwise a message says that your own data stays. "Load demo data" in Settings follows the same rule.
- **A statement with more than about 125,000 rows** ended in "could not be read": its columns were counted in a way that ran out of stack.
- **Many Chinese, Japanese and Korean PDFs lost their text.** They name a standard character map in place of carrying one, and the PDF reader had none. The maps are now part of the build, fetched from the site only when a PDF asks for one and kept from then on.

## 1.3.1 (2026-12-24)

### Added

- [CONTRIBUTING.md](CONTRIBUTING.md): what is welcome, how to build and test, what CI runs and what a change needs before it is merged.
- **Mutation testing of the arithmetic and the statement reader.** `npm run mutation` changes that code one small piece at a time and runs the unit tests against each change; a workflow repeats it every week and fails if the score falls. The scope, the score and every survivor that remains are in [docs/mutation-testing.md](docs/mutation-testing.md). It asked for 397 more unit tests, and led to the four faults below.

### Fixed

- **Runway without a salary.** When an average month spent the savings down to exactly nothing, Runway and Home said "Your savings keep up with you". They now name the month that can no longer be paid.
- **A money-in heading followed by a currency** (`Money in USD`, `Paid in GBP`) was not recognised, so that column had to be matched by hand.
- **A PDF statement with its amounts left of the date** gave no rows. That is how right-to-left statements are printed. Money columns are now read on either side of the date.
- **A stray figure in a PDF line**, such as an exchange rate in the description, could take the place of the amount. A column now keeps the figure nearest to it, and the other stays in the description.

## 1.3.0 (2026-12-24)

Ballast for someone anywhere: it reads statements the way their bank writes them and shows amounts the way they write them. The money engine was reviewed line by line and every division made exact.

### Added

- **Statements in other languages and layouts.** Headings for date, description, money out and in, amount, balance, currency and reference are recognised in some twenty languages, among them German, French, Spanish, Portuguese, Italian, Dutch, Turkish, Polish, Russian, Arabic, Hebrew, Chinese, Japanese, Korean, Hindi, Thai, Vietnamese and Indonesian. Opening, closing and total lines are recognised in the same languages. A heading in any other language still imports: the columns are worked out from their values.
- **Dates as they are written elsewhere:** `20261108`, `2026. 11. 8.`, `2026年11月8日`, ISO dates with a time zone, digits of any script, and month names in 37 languages taken from the browser's own language data.
- **Amounts as they are written elsewhere:** dots, spaces or apostrophes between thousands, Indian grouping, any currency symbol or short unit beside the figure, the German `S` and `H`, a trailing plus, and digits of any script.
- **Older file encodings.** An export that is not UTF-8 is decoded as Western, Central European, Cyrillic, Greek, Turkish, Hebrew, Arabic, Baltic, Vietnamese, Thai, Japanese, Chinese or Korean, whichever makes its heading row read as a statement. UTF-16 without a byte-order mark is read too.
- **Amounts in your own notation.** `1,234.50`, `1.234,50`, `1 234,50`, `1'234.50` or `12,34,567.50`, following the browser's language, on every screen and chart. A typed amount is read the same way.
- **Your own week.** The calendar and the weekday chart start on Monday, Sunday or Saturday, following the browser's language.
- **Right-to-left names.** A payee, account, category or note typed in Arabic or Hebrew keeps its direction in fields and rows.
- **Rules for any script.** A category rule can be made for a payee that is not in Latin letters.
- A release workflow: a version tag builds the site, attaches it as an archive with SHA-256 checksums and a build attestation, and publishes the notes from this file.
- `npm run verify` runs everything CI runs, Lighthouse included.

### Fixed

- **Exchange rates.** A transfer or a statement line into an account in another currency divided by a rate that had been inverted as a floating-point number first. Ten million yen at 155.32 came to 64,383.20 dollars, not 64,383.21. A conversion between two foreign currencies went through the main currency and was rounded twice. Both are now one exact step.
- **A rate typed with a decimal comma** (`0,92`) was stored as 92.
- **Quick add** read `1.005` as 1.00, where the amount field and statements read 1.01.
- **A negative zero** could come out of an amount typed as `-0` or printed as `(0.00)`.
- **Large figures on chart axes** read `1000k` just below a million.
- **Averages, shares and pace** were rounded through floating-point division. They are now rounded from the remainder, which is exact for every amount the app can hold.
- **A statement with a "type" column** that names the kind of transaction (`Card`, `Transfer`) had every amount turned into money in. Only a column that says debit or credit decides the direction now.
- **A statement with two text columns** (`Details` and `Description`) took the first one as the description, even when it only said `DEBIT` or `CREDIT`.
- **A statement in a currency with no decimals** that groups thousands with dots (`1.234.567`) could not be read at all.
- **The N key and Escape.** A sheet opened from the keyboard sometimes ignored an Escape pressed straight after: it began listening a frame after it appeared.
- The 404 and offline pages named a canonical address that does not exist.
- **The launcher hint** showed `⌘K` on every keyboard. Away from Apple keyboards it now reads `Ctrl K`, the key that was always answered there.

### Changed

- The demo and the sample statement use invented names only. Amounts and dates are as before, so every figure is unchanged.
- The app's JavaScript budget is 70 KB a page (it was 65): the import page carries the word lists and comes to 67.7 KB, Home to 65.0 KB. Site pages stay under 12 KB.
- The README's pictures and the share image are straight captures of the running app, made by `npm run shots`. The rendered scenes and their generator are gone.
- The accessibility tests fail on any WCAG 2.1 A or AA finding from axe, whatever its weight. They used to fail on serious and critical ones only.
- Category rules compare names without accents. A rule made before this version for a name with an accented letter needs making again.
- Development runs on Node 26; Astro 7 needs 22.23.4 or later.
- Dependencies were updated within their declared ranges, which moves Vite past a critical advisory in its development server.

## 1.2.3 (2026-11-11)

- The importer no longer recognises a bank by name: every statement is read the same way. A statement's currency is the one it states, and your main currency when it states none.
- A line that opens with a national card network is cleaned the way Visa and Mastercard lines are, and a company's legal form is dropped in its national spellings.
- Known merchants found in one place only are no longer matched.
- Quick add names a currency by symbol or three-letter code only.

## 1.2.2 (2026-11-11)

- The label of the target date's flag no longer runs across the road or past the edge of the picture: where one line does not fit beside the flag it goes above it on two.
- With a sheet open in a desktop browser that keeps a scrollbar gutter, the gutter dims with the page.

## 1.2.1 (2026-11-10)

- Setup asks for what you have saved before moving on, and plans toward a date only when you switch that on.
- With nothing saved, or no salary and no full month of history, Home and Runway say what the road still needs.
- Import tells a statement from any other file before reading it, and says in plain words what is wrong with an image, a spreadsheet, an empty file or a damaged PDF. UTF-16 and older Windows-encoded exports are read.
- The add buttons wait for the first account, and the floating + steps aside while you scroll.
- Sheets keep a full 44 px close button.

## 1.2.0 (2026-11-10)

- For anyone living on savings, in their own currency: a new user's main currency comes from the region of the browser's language, with a picker in setup. 40 currencies, exact to the smallest unit.
- The demo is Alex, taking time out between jobs, in US dollars with a euro wallet.
- Sample statements from a made-up Example Bank.
- Currency symbols and currencies written into headings are read; a statement without a currency is taken to be in yours.
- Fixed: the rate form could not save with US dollars as the main currency; budget suggestions round to a whole unit of your currency.

## 1.1.0 (2026-11-10)

- Ledger is now Ballast. Nothing saved is lost: data, the chosen theme and old backups are found as before.
- The Insights calendar uses four shades with readable day numbers.

## 1.0.0 (2026-11-09)

- The first release, as Ledger: a salary from savings, safe to spend today, the runway and the largest salary that reaches a date, budgets, recurring items, insights, statement import from PDF and CSV with a row-by-row balance check, backups, and offline use with no account and no server.
