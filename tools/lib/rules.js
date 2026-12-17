/* The wording rules every served word follows. tools/check.js runs them over the built site; tools/guide-lint.js runs
 * them over a guide before it is published (a draft, or a file in tools/guides/). One list, so the two never drift. */
'use strict';

/* Words the business must not use about itself (compliance: no "licensed", "authorized", "guaranteed approval", and
 * nothing that reads as lending). */
const BANNED = [/\blicensed\b/i, /\bauthori[sz]ed\b/i, /\bguaranteed\b/i, /\bapproved\b/i, /\bdealerships?\b/i, /\bdealers?\b/i,
  /\bfinanc/i, /\blenders?\b/i, /\bloans?\b/i];
/* The sentences where a banned word is about someone else, not JT Exotics (Revision 1, How It Works):
 * "Who it's not for" (a dealership) and option 3 (no loan to pay off). */
const NOT_US = [/a dealership will give you/gi, /No loan to pay off/g];

/* The only phone number the site may show: the business line. */
const OURS = '8329956761';
const PHONE = /(?:\+?1[\s.-]?)?(?:\(\d{3}\)\s?|\b\d{3}[\s.-])\d{3}[\s.-]\d{4}\b|\+1\d{10}\b|(?:tel|sms):\+?\d{7,}/g;

/* A typed dollar amount. Prices only ever come from the inventory data. */
const MONEY = /\$\s?\d[\d,.]*\s?[kK]?/;

module.exports = { BANNED, NOT_US, OURS, PHONE, MONEY };
