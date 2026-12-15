# jtexotics.co

The public website for JT Exotics, an independent vehicle-leasing intermediary. Static files on GitHub Pages (branch `main`, custom domain through Cloudflare). No framework, no bundler, nothing to install.

**This repo is public.** Never commit an owner's name, an owner's price, a markup, a client's details, a contract, or any phone number other than the business line (832-995-6761).

## Pages
| Address | File | What it is |
|---|---|---|
| `/` | `index.html` | Home |
| `/inventory/` | `inventory/index.html` | Every car, with tabs, sliders, search and sort |
| `/cars/<slug>/` | generated | One page per car, with its own link preview |
| `/cars/?c=<slug>` | `cars/index.html` | The same page for a car that is in the sheet but not built yet |
| `/how-it-works/` | `how-it-works/index.html` | How lease-to-own works, and the questions people ask |
| `/request/` | `request/index.html` | Request a vehicle (builds a text message; nothing is sent to a server) |
| any other address | `404.html` | Not found (also forwards old car links) |

## Where the cars come from
1. **The Google Sheet** "JT Exotics Inventory v8" is the truth for status, prices, term, miles, city and notes. The site reads it on every visit. Changing a Status cell changes the site within a few minutes, with no code.
2. **`assets/js/inventory-data.js`** (the baked list) is the only place photo filenames live, and the fallback if the sheet cannot be reached. A car's name here must match the sheet's Car cell.

A reachable sheet with no rows means an empty showroom. The rules that turn a sheet row into a car (tabs, sliders, sort, wording of the pre-typed texts) live in `assets/js/jt.js` and are covered by `node tools/test.js`.

## Add a car
```bash
node tools/photos.js "../photos/2023 BMW M4 CSL" m4csl --first 3   # photos -> img/m4csl-1.jpg ... (upright, max 1600px, hidden data removed)
```
It also cuts off a border baked into a picture (the sliver of app background a cropped screenshot keeps down one side, or letterbox bars) and lists every cut it made. Look at those photos; if a cut took part of a picture, run it again with `--no-trim` and a new stem.

Paste the `photos:[...]` line it prints into a new entry in `assets/js/inventory-data.js` (the entry shapes are documented at the top of that file), add the matching row to the sheet, then:
```bash
node tools/build.js      # card photos, the car's own page, its link-preview card, fresh ?v= stamps
```
```bash
node tools/check.js      # must pass before every push
```
Commit and push. Pages publishes in about a minute. The car's link is `https://jtexotics.co/cars/<slug>/` (the build prints it).

Remove a car for good: delete its entry and its photos, then build, check, push. Mark it sold: set the sheet's Status cell to `SOLD`; no code. A sold car keeps showing under Sold for as long as it has photos; a sold row with no photos is left off the site entirely (that is how the old board, parked as `SOLD` in the sheet, stays invisible).

## Change the site
- Shared header, footer and `<head>`: `tools/partials/*.html`, stamped into every page by the build. Never edit them inside a page.
- Design system and shared components: `assets/css/site.css`, `assets/js/ui.js`. How to use them: `docs/CONTRACT.md`.
- Page-specific styles and scripts: `assets/css/<page>.css`, `assets/js/<page>.js`.
- Run `node tools/build.js` after any change (it re-stamps the `?v=` hashes so browsers never mix old and new files), then `node tools/check.js`.
- While no car is built in, the build marks every page (`data-floor="clear"` on `<html>`), and the home page and the inventory open as the empty floor from their first paint. The first car added to `inventory-data.js` takes the mark off at the next build.

## Preview on this computer
```bash
node tools/serve.js      # http://127.0.0.1:8765/, this computer only
```
It answers the way GitHub Pages does: an unknown address gets `404.html` at any depth, and nothing is cached. (Any static server shows the pages, but most answer a missing address with their own error page, so old car links and the 404 page cannot be tried there.) On localhost only, a small ribbon switches the data: **Sample cars** (`?preview=demo`, needs the git-ignored `_preview/` folder), **No photos** (`?preview=bare`, the sample cars with their photos taken away), **Empty** (`?preview=empty`), **New cars** (`?preview=baked`, only what is in `inventory-data.js`), **Live sheet** (`?preview=live`, exactly what the public site does). None of that code runs on the real domain.

## Rules the checker enforces
`node tools/check.js` fails when: a page loses its `noindex` tag (it stays until the lease-facilitator licence is filed); a word the business must not use about itself appears; any phone number but the business line appears; a price is typed into a page instead of coming from the data; a local link or file is missing; the local-only `_preview/` data is tracked or referenced; a third-party script is loaded; a script does not parse; the tests fail; or the build is out of date.
