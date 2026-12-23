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
| `/lease-out-your-car/` | `lease-out-your-car/index.html` | For car owners: what we do, what is checked before a car moves, and a form that builds a text message (nothing is sent to a server). Linked from the header (its fourth link, a "For Owners" shortcut on a phone, and the phone menu), the footer and the home page |
| `/guides/` | `guides/index.html` | The list of guides (written by the build) |
| `/guides/<slug>/` | generated | One page per guide, from `tools/guides/<slug>.md` |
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

## Guides and Google
The site is open to Google (no `noindex` since Dec 17 2026, except on `404.html` and the `cars/index.html` template). The build writes `sitemap.xml` (every page, every car, every guide); `robots.txt` points Google to it.

A guide is a Markdown file in `tools/guides/<slug>.md` (the format is at the top of `tools/lib/md.js`): a title, a description, a date and a kicker between `---` lines, then the text. The build turns each one into `/guides/<slug>/`, lists it on `/guides/` and under "More guides", and adds it to the sitemap. Remove the file and the page goes at the next build.
```bash
node tools/guide-lint.js tools/guides/<slug>.md   # wording, prices, links, length; with no file it checks every guide
```
A guide follows the same wording rules as every page (they live in `tools/lib/rules.js`): no dollar amounts, no buyout math, none of the banned words. The full writing brief is kept privately with the drafts.

What a guide page shows besides its text (since Dec 17 2026), each written into the `.md` file:
- `image:` + `alt:`: a photo from `img/` under the title, its thumbnail on the lists, and its link-preview picture.
- `cars:`: "On the board now", a row of live cards from the inventory (`assets/js/guide.js`), the cars whose name has the word first (`urus`, `g63|g550`), the featured cars filling the rest; `all` is the featured cars. Hidden while nothing is listed.
- Boxes: `> ` a pull quote, `:::compare` (what the bank wants, crossed out, against what lease to own asks for, lit), `:::need` (numbered tiles), `:::note Real talk` (a boxed aside), `:::faq` (questions that open on a tap); a numbered list shows as steps. The syntax is at the top of `tools/lib/md.js`; the build and `guide-lint.js` stop on a box written wrong.
- A thin reading line across the top of the window that fills as the guide is read.

## Video clips
A car can have one short vertical clip. Nothing about clips shows on the site until a car has one. Once it does (and while it is not sold), the clip is in the home page's "In motion" row, a Video badge sits on the car's card, and the car's own page has a "Watch video" button over the photos and the clip's cover as the last slide, after its photos; either opens the full-screen viewer.
```bash
node tools/video.js "../photos/2023 BMW M4 CSL/m4csl.mp4" m4csl   # -> vid/m4csl.mp4 + its cover vid/m4csl.jpg
```
Paste the `video:"m4csl.mp4",` line it prints into the car's entry in `assets/js/inventory-data.js`, then build, check and push as for photos. A clip with no sound (its music taken out, say) comes out as `video:"m4csl.mp4", silent:true,`: paste both. `silent:true` makes the viewer hide its Sound button on that clip (a Sound button that does nothing reads as broken), and `node tools/check.js` fails when the flag and the file disagree. Watch the clip start to finish first: no plates, house numbers, street or dealer signs, or phone numbers.

What the tool does: it makes the clip 720 x 1280, upright (a phone video stored on its side is turned), H.264 with AAC sound (or none, when the source has none), set to start playing before it has finished downloading, and strips every piece of hidden data (phones store where a video was filmed and the phone's model). The cover is the frame at 0.7 s; `--poster-at 2` picks another. `--start` and `--duration` cut a longer source down. It uses ffmpeg when that is installed and the Mac's own video tools (`tools/lib/clip.swift`) when it is not. It checks its own output and keeps nothing if the clip fails the spec. `node tools/lib/mp4.js <file>` checks any clip by hand.

The clip spec (`tools/lib/mp4.js` enforces it, and `node tools/check.js` runs it on every clip in `vid/`):
- MP4 file, H.264 video, AAC sound or none. A clip with none carries `silent:true` in its car's entry; a clip with sound does not.
- Vertical 9:16, 720 to 1080 px wide, stored upright.
- 45 seconds at most; 10 to 20 is the sweet spot.
- The index at the front of the file (fast start).
- No location data, no camera or phone make and model.
- 12 MB at most. Above 6 MB is flagged: it is slow on a phone on cellular.
- A cover picture next to it with the same name: JPEG, 720 px wide.

The tool refuses a source that is not vertical 9:16, a clip over 45 s (cut it with `--duration`), and a stem that already has a clip. **A replacement clip gets a new stem** (`m4csl2`), the same rule as photos, so browsers never show the old one. Delete the old files when the entry points at the new ones.

A car's clip comes from its baked entry. If you fill the sheet's `Photos` cell for a car that has a clip, keep the baked entry's first photo first in that cell, or the row no longer matches the entry and the clip (with the pinned slug) drops off. When two unsold rows share one baked entry, only the first row gets the clip.

A run of `tools/video.js` stopped with Ctrl-C keeps nothing. If one is ever killed outright, the next run clears its hidden leftovers, and `node tools/check.js` fails on any hidden file in `vid/` so it is never pushed.

Where clips live and when to move them. The clips sit in this repo and GitHub Pages serves them. Its limits: 100 MB a file, about 1 GB for the whole published site, about 100 GB of traffic a month. The domain is DNS-only at Cloudflare (grey cloud), so Cloudflare does not cache anything and every play is Pages traffic. At 3 to 5 MB a clip that is room for a lot of plays, but the repo keeps every clip ever committed, even after it is deleted. Move clips off the repo at about 60 clips or 300 MB of clips, whichever comes first: put them in Cloudflare R2 behind a media subdomain (for example `media.jtexotics.co`) and point the site's clip address there.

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
`node tools/check.js` fails when: a page carries `noindex` (only `404.html` and the `cars/index.html` template must), `robots.txt` stops naming the sitemap, or `sitemap.xml` leaves out a page or lists one that does not exist; a word the business must not use about itself appears; any phone number but the business line appears; a price is typed into a page instead of coming from the data; any dollar amount or percentage appears on the owner page; a local link or file is missing; a clip is missing, off the spec, or its car's `silent:true` does not match whether it has sound; the local-only `_preview/` data is tracked or referenced; a third-party script is loaded (Cloudflare's visitor-stats beacon is the one exception); a script does not parse; the tests fail; or the build is out of date.
