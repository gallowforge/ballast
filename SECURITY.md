# Security policy

## What Ballast holds, and where

Ballast is a static site. It has no server, no account and no database of its own: everything you enter stays in your browser's storage on your device. Every page carries a Content Security Policy with `connect-src 'self'`, so the browser itself refuses a connection a page tries to open to any other site. The policy does not cover links you follow, and it allows inline scripts and styles, which the build writes into its pages. A statement file is read in the tab and not kept, and a statement's password is used once and never stored.

What would count as a security problem:

- a way to make a page load code or send data to another site (a hole in the Content Security Policy, or script injected through an imported statement, a backup file, a payee name or a note);
- a way for a crafted statement or backup to corrupt saved data or lock the app;
- a mistake in the money arithmetic that changes an amount;
- a problem in the published build that is not in this source.

## Support

This project is shared as it is, with no support and no promise of a reply or a fix. If you find a flaw, stop using the part it affects, or fix it in your own copy: the licence allows that.
