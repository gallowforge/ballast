# Security policy

## What Ballast holds, and where

Ballast is a static site. It has no server, no account and no database of its own: everything you enter stays in your browser's storage on your device. Every page carries a Content Security Policy with `connect-src 'self'`, so the browser itself refuses a connection to any other site. A statement file is read in the tab and not kept, and a statement's password is used once and never stored.

That makes the things worth reporting:

- a way to make a page load code or send data to another site (a hole in the Content Security Policy, or script injected through an imported statement, a backup file, a payee name or a note);
- a way for a crafted statement or backup to corrupt saved data or lock the app;
- a mistake in the money arithmetic that changes an amount;
- a problem in the published build that is not in this source.

## Supported versions

The latest release is the one that is fixed. The live site always runs it.

## Reporting

Write to **ali@gallowforge.dev**, or open a private report under the repository's **Security** tab ("Report a vulnerability"). Please do not open a public issue for something that can be used against people's data.

Say what you did, what happened and what you expected, with the smallest file or steps that show it. Use made-up data: never send a real statement. You will get an answer, and credit in the release notes if you want it.
