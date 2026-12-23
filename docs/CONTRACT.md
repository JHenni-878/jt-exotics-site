# JT Exotics design system: the contract

How to build a page with `assets/css/site.css`, the three partials, and `JT.ui` (`assets/js/ui.js`).
The look is a showroom at night: a near-black room, silver type, one brushed-metal accent, and light used as the status language.

- **See everything rendered:** `http://127.0.0.1:8765/_preview/styleguide.html` (local only). Every component, every state, real photos. When this file and the style guide disagree, the style guide's markup is what the CSS was checked against.
- **Files:** `assets/css/site.css` (all shared styles), `tools/partials/head.html`, `header.html`, `footer.html` (stamped into every page by `node tools/build.js`), `assets/js/ui.js` (behaviour, section 8).
- **Classes are for style, `data-*` attributes are for behaviour, ARIA attributes carry state.** The CSS reads state from ARIA wherever an attribute exists for it; the handful of state classes the script switches are listed in section 7.1.

## 1. Decisions that shape everything

| Decision | What it means for you |
|---|---|
| **Overlays are native `<dialog>` elements.** The menu, the text sheet, the garage drawer and the lightbox live in the partials and are opened with `dialog.showModal()` and closed with `dialog.close()`. | Focus trap, Escape, focus return and the inert page come from the browser. Do not build your own. No class toggles an overlay. ui.js adds `has-modal` to `<html>` while any is open (stops background scroll; the scrollbar's gutter is kept, so the page does not shift). The dialog classes never set `display`, so a closed dialog stays hidden by the browser's own rule; `dialog:not([open]) { display: none }` in site.css says the same to a browser too old to know `<dialog>`. |
| **Photos are never cropped sideways.** A photo stands on the floor line of its bay at its own shape. A photo taller than its bay gives up 5% of its top at most, then simply stands narrower, whole. The CSS works this out; there are no modes to pick. | Always pass the photo's real ratio (`--ar`), and make sure the bay says how tall it is (`--frame` or `--bay-h`, section 6.4). Never set `object-fit`, a width or a height on a car photo yourself. |
| **The grid is orientation-aware and packed in JavaScript.** A landscape first photo takes a double bay (`.card--wide`). | The DOM order is the visual order. Never use `grid-auto-flow: dense`, `order`, or a masonry trick. |
| **Brushed metal is the only bright surface.** `.btn--primary`, `.slab`, the range thumb. | One slab per page. Never paint a panel, card or badge in metal. Never put a second accent colour on a page. |
| **Green is the Available dot and nothing else.** One size (8px), and it only ever comes from `.badge--available`. | One badge per car on screen. On the car page that means one in total: not again in the fact list, the sticky bar or a caption. The slab, buttons and photos never carry the dot. Do not colour text, borders or icons green. |
| **Michroma** is for display headings, decorative kickers and numerals. **Instrument Sans** is everything else. | Car names are never in Michroma (`.title`, `.card__name`). Button labels are Instrument Sans 600, sentence case. |
| **Motion is an extra.** Every animation sits inside `@media (prefers-reduced-motion: no-preference)` and only moves `transform` and `opacity`. | Nothing may wait for an animation to become usable. No `filter: blur`, no `backdrop-filter`, anywhere. |

Breakpoints (min-width): **360** (22.5em) the phone header's "For Owners" shortcut appears · **480** header "Call or text" appears · **600** wider gutters · **768** four-column grid, inline nav, phone text bar and menu go away, sheets become centred dialogs · **900** roomier nav · **960** (60em) the header's owner link reads "Lease Out Your Car" ("For Owners" below that) · **1024** "Garage" label · **1100** widest gutters · **1240** (77.5em) the header wordmark moves beside the mark. The price block switches layout on its own width (280px), not the screen's.

## 2. Tokens

All are custom properties on `:root`. Use them in page CSS; never hard-code a colour or a z-index.

| Group | Tokens |
|---|---|
| Room | `--c-void` #020203 (header, bars) · `--c-room` #060607 (page) · `--c-wall` #0b0b0d (bay wall) · `--c-raised` #141417 (inputs, sheets) · `--c-room-rgb`, `--c-wall-rgb` (for `rgba()`) · `--c-line` (hairline) · `--c-line-strong` (button outline, frames) · `--c-line-field` (form field and option edge, 3.7:1 or more) |
| Silver | `--c-silver-1` #eef0f2 headings and values · `--c-silver-2` #c6c9ce body · `--c-silver-3` #9a9da4 labels, the dimmest allowed for text · `--c-silver-4` #6a6d74 off lamps and disabled marks only, **never text** · `--c-silver-5` #2b2d31 rails |
| Ink and light | `--c-ink` #08080a and `--c-ink-2` #202227 (text on metal) · `--c-focus` #fff · `--c-live` #4fe89a (Available dot only) · `--c-warm` #f3c58b (deposit-pending lamp, field errors) |
| Metal | `--metal` (gradient) · `--brushed` (streak texture; use as `background: var(--brushed) 0 0 / 480px 96px, var(--metal)`) · `--metal-text` (display heading gradient) · `--shadow-metal` · `--shadow-glow` · `--shadow-pop` · `--floor-line` |
| Type | `--font-display` · `--font-text` · `--fs-d1` clamp(26px, 7.4vw, 64px) · `--fs-d2` clamp(20px, 5.6vw, 40px) · `--fs-d3` clamp(15px, 4.2vw, 22px) · `--fs-lede` · `--fs-body` 16 · `--fs-sm` 14 · `--fs-xs` 13 · `--fs-label` 12 · `--fs-kicker` 11 · `--lh-tight` · `--lh-snug` · `--lh-body` |
| Space | `--s-1` 4 · `--s-2` 8 · `--s-3` 12 · `--s-4` 16 · `--s-5` 24 · `--s-6` 32 · `--s-7` 48 · `--s-8` 72 · `--s-9` 96 · `--pad` (page gutter: 16 / 24 / 40) · `--maxw` 1320 · `--section-y` clamp(40px, 6vw, 80px) · `--header-h` 56 / 68 · `--tap` 44 · `--card-gap` 10 / 16 / 20 |
| Shape and layers | `--r-1` 2px · `--r-pill` · `--z-sticky` 20 · `--z-header` 30 · `--z-textbar` 40 · `--z-ribbon` 45 · `--z-toast` 50 (dialogs are in the browser's top layer, above all of these) |
| Motion | `--dur-fast` .15s · `--dur` .28s · `--dur-slow` .6s · `--dur-slower` 1.1s · `--ease-out` |
| Safe areas | `--safe-t` `--safe-r` `--safe-b` `--safe-l` |

Properties the script writes:

| Property | Set on | Meaning |
|---|---|---|
| `--textbar-h` | `<html>` | Height the phone text bar covers at the bottom, in px: the bar's own height plus the 1px line above it (73px without a safe area). CSS has the same figure as an estimate on phones until the script measures. `0px` when the bar is hidden or the screen is 768px or wider. The footer's bottom padding, the toast, the ribbon and `scroll-padding-bottom` on `<html>` all read it. |
| `--textbar-lift` | `<html>` | Extra bottom padding inside the bar, so its buttons clear an in-app browser's own toolbar. Default 0. The script sets `50px` in Instagram's and Facebook's browsers on iPhone and nowhere else. |
| `--ar` | `.bay__plate` | The photo's width / height as a decimal number (`1.5`, `0.75`). |
| `--frame` or `--bay-h` | `.bay` (page CSS, for any bay that is not a card's) | How tall the bay is: `--frame` is its width / height as a number; `--bay-h` is its height as a length. One of the two. |
| `--fill` | `.range__input` | 0 to 1: how far along the rail the thumb is. |
| `--i` | `.reveal`, `[data-reveal]` (page markup) | Optional stagger index (0, 1, 2…). |
| `--ar`, `--w` | `.lightbox__img--sized` | A lightbox photo's width / height and its real pixel width, so its box is right before it loads and it is never enlarged. |
| `--i` | `.lightbox__slide` | Where the slide sits in the strip: `-1`, `0` (the photo on show) or `1`. |

Read by the script: `--card-cols` on `.card-grid` (2 on phones, 4 from 768px). A `.card-grid--short` has its own count (2 on phones, 3 from 768px, 6 from 1280px) and is never passed to `mountCards`.

## 3. Page recipe

1. Copy an existing shell (`how-it-works/index.html`). Keep the `<!-- jt:head -->`, `<!-- jt:meta -->`, `<!-- jt:header -->`, `<!-- jt:footer -->` blocks exactly; the build fills them. Never edit header or footer markup in a page.
2. `<body data-page="home|inventory|car|how|request|owners|notfound">`, then `<main id="main">` (the skip link targets it).
3. One `<h1>` in the static HTML. Page CSS in `assets/css/<page>.css`, page script in `assets/js/<page>.js` with `defer` (a page with nothing to script, such as How It Works, has none). No inline `<script>`, `<style>` or `on*=`.
4. Build the page from sections:

```html
<main id="main">
  <section class="section section--top">
    <div class="container">
      <header class="section-head">
        <p class="kicker">The showroom</p>
        <h1 class="display display--1">Inventory</h1>
      </header>
      …
    </div>
  </section>
  <section class="section section--line">
    <div class="container"> … </div>
  </section>
</main>
```

5. Lists of cars: `JT.ui.skeletonCards(grid, n)` on a `.card-grid`, then `await JT.ready`, then `JT.ui.mountCards(...)`, and again on `JT.onChange`.
6. Every text control ("Text us", "Inquire about this vehicle") is a real `<a>` with a `data-text…` attribute (section 7). Written in static HTML it carries the general message in full, so it works before the script runs; the script then sets the right one (a `<button>` with the same attributes also works, but only once the script runs, so prefer the link):
   `href="sms:+18329956761?&amp;body=Yo%20Jude!%20Came%20from%20your%20site%2C%20looking%20at%20the%20inventory."`
   In script, never build an `sms:` address by hand (`JT.sms(JT.msg…)` does it), and never put a price into a text.
7. Anything page-specific (the hero composition, the gallery, the filter layout) goes in the page's CSS using the tokens. If a shared component needs a variant, ask for it; do not restyle it from a page file.
8. A `<ul>` or `<ol>` with a class starts with no bullets and no padding (one without a class keeps its bullets). That reset has no specificity, so a single class in page CSS can give a list padding.

What each page part is built from (the arrangement is the page's CSS; the pieces are shared):

| Page part | Pieces |
|---|---|
| Home hero | `.kicker`, `.display.display--1`, `.lede`; the High-demand inventory carousel (a `.kicker` label, a row of `.home-slide`s, each a `.bay` stage sized in `svh`, the middle one `--slide-w` wide: its share of the row, narrower when the first screen is short so that the bay keeps a landscape photo's shape; + `.floor` with the caption: `.title` or body text, one `.badge`, the numbers; `.segments` under it); `.slab`, `.btn--secondary.btn--block.btn--split` |
| Credit check / Bank / Approval rows | `.facts` |
| Places line (fixed text since Revision 1), proof strip, count lines | `.label` (in a `.cluster` for a strip) |
| In motion (the clips row, between the proof strip and On the floor; `hidden` until a car has a clip) | `.section-head`, then a row of clip tiles drawn by `JT.watch.rail` (8.11) |
| On the floor, More on the floor | `.section-head` + `.card-grid` (`.card-grid--rail` for a short row) |
| Is this legit? | `.section-head` + `.steps.steps--cols` for the four questions, then a `.cluster` of `.badge` for the status ledger |
| Already gone | `.section-head` + `.card-grid.card-grid--rail`, cards built with `placard: true, save: false, count: false`. The Sold placard is the status there, so those cards carry no badge under the bay. |
| How it works, What happens next | `.steps` |
| How It Works: What lease to own means, the three options | `.section-head`, `.bay` (the "Your three numbers" panel: words only, no dollar amounts), `.label`, `.num`; arranged by page CSS `.how-mean`, `.how-example`, `.how-block`, `.how-options` |
| Empty floor | the stage as `.bay.bay--open` with a `.bay__placard`, then `.card-grid.card-grid--short` of prompts (the home page's featured grid shows the same six prompts when its one car is already on the stage) |
| Inventory filters | `.sticky-bar` > `.tabs`; `.range` twice; `.search`; a `.select.input--sm` for the sort; the count line as `.label` |
| Filter or tab comes up empty | `.bay.empty` |
| Car page | the `h1.title` with the year over the name (`.title__year`); a `.bay` stage + `.floor` (a car with a clip has the clip's slide last, 8.11); `.segments` and a `.num` counter; `.price--lg` in a `.price-box`; `.fine`; `.facts`; the car button `.btn--primary.btn--block`; `.steps`; `.card-grid--rail` |
| Request form, ready message | `.slip` with `.field`s inside |
| A closing call, a page that is only a message (404, a car that is off the board) | `.bay.bay--open.bay--sign` > `.sign` (6.10) |

## 4. Layout primitives

| Class | Use |
|---|---|
| `.container` | Centred column, max 1320px, page gutters, safe-area aware. |
| `.section` | Vertical rhythm (`--section-y` top and bottom; two sections never add up to more than 96px of gap on a phone). `.section--top` for the first section under the header. `.section--line` draws a hairline above. |
| `.cluster` | Wrapping row, centred, 12px gap. `.cluster--fill` on a row of buttons: below 480px they share the row or stack, at full width either way. |
| `.card-grid` | The car grid (section 6.5). |
| `.sticky-bar` | Sticks under the header on an opaque background (the inventory tab row). |
| `.visually-hidden` | Screen-reader-only text. |
| `[hidden]` | Always wins (`display: none !important`). Use the attribute, not a class, to hide things. |

## 5. Type

| Class | Use | Notes |
|---|---|---|
| `.display` | Section headings (`--fs-d2`), Michroma, uppercase, silver gradient. | `.display--1` hero and page titles. `.display--3` small headings inside dialogs, placards (flat silver). |
| `.title` | A car's name as a heading (car page `h1`, hero caption). Instrument Sans 600. | Year over name: `<h1 class="title"><span class="title__year">2022</span> BMW M4 CSL</h1>`. The longest name on the board takes two lines at 360px. |
| `.kicker` | The short decorative line above a heading. Michroma 11px, tracked. | Decorative only. Never for information a visitor needs. |
| `.label` | Small uppercase labels that carry information: field names, DOWN / MONTHLY, counts. Instrument Sans 600, 12px. | Never smaller than 12px. |
| `.lede` | The one or two sentences under a heading. | Max 30.5em wide (about 46 characters). Measures are set in em, never in ch: a ch is the width of the face's zero, so a measure in ch moves, and the lines with it, when the web font lands. |
| `.fine` | Small print, 13px. | |
| `.num` | Numerals in Michroma: phone number, counters, prices outside a price block. | No wrapping. The phone number is always `.num`. Inside a line of words (a sentence, a button's label) add `.num--inline`, which brings the wide face down to the height of the words around it: `<a class="link link--tap num num--inline" …>832-995-6761</a>`. |
| `.link` | Inline text link. Add `.link--tap` to an inline phone or Instagram link: it gets a 44px-tall touch area and never breaks across lines, and the sentence keeps its line height. A link that stands on its own line (the `Link:` lines in COPY.md, such as `How it works, start to finish`) is not a `.link`: write it as `.btn.btn--quiet`, which is 44px tall. | |

**Heading rules.** Bind the last two words of every display heading with `&nbsp;` (`On the&nbsp;floor`) so it can never end on a one-word line. A heading made of two sentences takes a `<br>` between them (`Lease to own.<br>No&nbsp;bank.`). Bound words cannot break apart, so a two-word heading must fit on one line at 360px: at the hero size (`display--1`) that is about 12 characters. Every heading in COPY.md was checked at 360 and 390 wide. Never add `white-space: nowrap` to a heading.

## 6. Components

Icons are inline SVG: `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="…"/></svg>` (20px, 1.5px stroke, `currentColor`). `JT.ui.icon(name)` returns one. Paths:

| name | d |
|---|---|
| `arrow` | `M4 12h15M13 6l6 6-6 6` |
| `back` | `M20 12H5M11 6l-6 6 6 6` |
| `prev` / `next` | `M15 5l-7 7 7 7` / `M9 5l7 7-7 7` |
| `close` | `M5 5l14 14M19 5L5 19` |
| `text` | `M4 5h16v11H10l-4 3.5V16H4z` |
| `call` | `M6 3h3l1.5 5-2 1.5a12 12 0 0 0 6 6l1.5-2 5 1.5v3a2 2 0 0 1-2 2A16 16 0 0 1 4 5a2 2 0 0 1 2-2z` |
| `save` | `M6.5 4h11v16.5L12 16.6l-5.5 3.9z` |
| `menu` | `M3 8.5h18M8 15.5h13` |
| `search` | `M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5L20 20` |
| `share` | `M12 15V4M8 7.5L12 4l4 3.5M5 12v8h14v-8` |

### 6.1 Buttons

```html
<a class="btn btn--primary" href="…" data-text="general">{icon text} Text us</a>
<a class="btn btn--secondary" href="/request/">Request a Vehicle</a>
<a class="btn btn--quiet" href="/inventory/">View all 7 available {icon arrow}</a>
<button class="btn btn--secondary btn--sm" type="button">{icon share} Share this car</button>
<a class="btn btn--secondary btn--block btn--split" href="…" data-text="general">{icon text} Text us <span class="btn__meta">832-995-6761</span></a>
```

- `.btn--primary` brushed metal · `.btn--secondary` hairline outline · `.btn--quiet` underlined text link, 44px tall.
- Sizes: default 52px · `.btn--sm` 44px · `.btn--block` full width · `.btn--split` label left, `.btn__meta` right (the hero's second button).
- States: `:hover` (pointer devices only), `:active`, `:focus-visible`, disabled (`disabled` on a `<button>`, `aria-disabled="true"` on an `<a>`), and switched on (`aria-pressed="true"` on a toggle such as Save to garage: a bright edge and a filled icon).
- Works on `<a>` and `<button>`. Always `type="button"` on buttons that do not submit.
- The car button is `.btn--primary.btn--block` with the labels from COPY.md, the same on phone and desktop. Under it: `<p class="fine">Opens a text with this car already typed in.</p>`
- **Icon button:** `<button class="icon-btn" type="button" aria-label="Next photo">{icon next}</button>`, a 44px square with an icon and a hover tint. Always give it an `aria-label`. A count bubble inside it is `<span class="icon-btn__count">3</span>`, hidden while the button carries `data-count="0"`. One that opens something on the page carries `aria-expanded`, and is lit along its bottom edge while that is `true`.

### 6.2 The slab (the hero button)

```html
<a class="slab" href="/inventory/">
  <span class="slab__text">
    <span class="slab__label">View Available Inventory</span>
    <span class="slab__sub">7 cars on the floor now</span>
  </span>
  <span class="slab__go" aria-hidden="true">{icon arrow}</span>
</a>
```

- The live count line goes in `.slab__sub`; hide the span (`hidden`) until the count is known.
- **Empty floor:** the slab becomes the text: label `Tell us what you're hunting`, sub `<span class="num">832-995-6761</span>`, `{icon text}` in `.slab__go`, `data-text="hunt"`. View Available Inventory drops to a small split button: `<a class="btn btn--secondary btn--sm btn--block btn--split" href="/inventory/">View Available Inventory <span class="btn__meta">Restocking</span></a>`.
- A light sweeps across it once after load (motion allowed only). It does not loop.

### 6.3 Status badge

```html
<span class="badge badge--available">Available</span>
```

Tone class from `JT.statusTone(car)`: `badge--available` (green dot) · `badge--pending` (warm dot) · `badge--soon` (ring) · `badge--sold` (dark dot, dim text) · `badge--other` (silver dot, no rule needed). Text from `JT.statusLabel(car)`. `.badge--chip` adds a dark plate for a badge sitting on a photo. In a status ledger put the number first: `<span class="badge badge--available"><span class="num">7</span> Available</span>`.

### 6.4 The bay: the photo rules

A bay is one lit space: lamp at the top, wall, floor line at the bottom. It is the frame for every car photo, at any size.

```html
<div class="bay bay--{tone}">
  <span class="bay__plate" style="--ar:1.5">
    <span class="bay__ph" aria-hidden="true">{car}</span>
    <img class="bay__img" src="{thumb}" width="{tw}" height="{th}" alt="" loading="lazy" decoding="async">
  </span>
</div>
```

- **The bay has a size and says so.** Card bays are done (`.card__bay`). For any other bay, page CSS gives it a shape and declares it, one of:
  - `aspect-ratio: 3 / 2; --frame: 1.5;` (`--frame` = width / height, as a number), or
  - `height: 34svh; --bay-h: 34svh;` (`--bay-h` = the same length as its height, or as its `max-height` when the height is capped).

  A bay that declares neither shows its photo whole but small: that is the sign that the declaration is missing.
- **The plate is the photo's box.** It stands on the bay's bottom edge, centred, at the photo's own ratio (`--ar`), as wide as the bay allows. A photo wider than the bay leaves wall above it, with the lamp. A photo taller than the bay loses up to 5% from its top, then stands narrower with wall at its sides. Nothing is ever cropped sideways. The plate states its width twice (`width` and `min-width`, both `--plate-w`): without the second, Safari makes a plate that `max-height` cut short narrower than Chrome does.
- Until the photo paints, the plate's tone and `.bay__ph` (the car's name) show, so a card that is still loading never looks like an open bay. The top 12% of every photo is feathered into the wall.
- With `p = JT.photo(file)`: cards and rails use the card photo (`p.thumb` with `p.tw` / `p.th`), or the full photo when `p.thumb` is null; a stage uses the full photo (`p.src` with `p.w` / `p.h`). `--ar` is `p.w / p.h` either way, written with four decimals.
- For a car's first photo, when it is measured and `car.focus` matches `/^\d{1,3}% \d{1,3}%$/`, put the focus on the image: `style="object-position:{focus}"`. It decides which edge gives up those few percent. It cannot cause a sideways crop.
- In a card the image's `alt` is empty, because the car's name is the link right under it. On a stage, give it the car's name.
- **Lamp = status.** `bay--available` (and any tone without a rule) lit · `bay--pending` warm lamp · `bay--soon` lamp low, photo dimmed · `bay--sold` lamp off, photo greyscale and dimmed. Always emit `bay--{tone}`.

Two cases need different markup:

| Case | Markup | What happens |
|---|---|---|
| No photo (`car.photos` is empty) | In place of the plate: `<span class="bay__blank"><span class="label">Photos coming</span></span>` | The JT mark on the wall and one plain line. |
| Photo not measured (`JT.photo(file).w` is null) | Add `bay--unsized` to the bay. Plate without `--ar`. `src` = the full photo. No `width` / `height`. | Shown whole, standing on the floor, in a box inset 6%. |

If an image fails to load, its plate gives way to the no-photo markup. ui.js does this for every `.bay__img` on the page, whoever wrote it (and takes `bay--unsized` off the bay); a `.floor__mirror` or a garage thumb that fails is simply removed. A page does not handle `error` itself.

Other bay pieces:

- `.bay--open`: a lit, empty bay with floor marks (the request tile, the empty-floor prompts, the empty home stage). No plate inside.
- `.bay__placard`: centred content inside a bay. In an open bay: `<div class="bay__placard"><p class="kicker">Restocking</p><p class="display display--3">The floor is&nbsp;clear.<br>New&nbsp;cars are&nbsp;landing.</p></div>` (one sentence a line; it fits two lines from 360px up). In a sold bay ("Already gone"), after the plate: `<span class="bay__placard"><span class="display display--3">Sold</span></span>`, which becomes a small plate over the photo. A card whose bay carries the Sold placard has an empty status row (`<p class="card__status"></p>`): the word Sold is on the card once.
- `.floor`: the strip under a large bay (home hero, car page stage) that carries the floor line and its glow. Put the caption inside it.
- `.floor--mirror` + `<img class="floor__mirror" src="{same photo}" alt="" aria-hidden="true">` as the floor's first child: a faint reflection. **Home hero and car page stage only, and only when `JT.ui.isDarkPhoto()` says the photo is dark.** A bright photo gets the plain `.floor`. Grid cards never have a mirror, and neither does the car page's video slide (8.11): it has no photo.

```html
<div class="bay bay--available home-stage"> …plate… </div>
<div class="floor floor--mirror">
  <img class="floor__mirror" src="{src}" width="{w}" height="{h}" alt="" aria-hidden="true" decoding="async">
  <p class="title">{car}</p> …
</div>
```

### 6.5 Car card and grid

```html
<div class="card-grid">
  <article class="card card--{tone} card--wide">
    <div class="bay card__bay bay--{tone}"> …plate (6.4)… </div>
    <p class="card__status"><span class="badge badge--{tone}">{status}</span></p>
    <h3 class="card__name"><a class="card__link" href="{JT.carUrl(car)}">{car}[ Video badge, 8.11]</a></h3>
    <p class="card__meta">{city} · {miles} miles</p>
    <div class="card__price price-box"> …price block (6.6)… </div>
    <span class="card__count">9 photos</span>
    <button class="card__save" type="button" data-garage-toggle="{slug}" aria-pressed="false" aria-label="Save {car} to your garage">{icon save}</button>
  </article>
</div>
```

- **Keep the five rows in this order** (bay, status, name, meta, price). Rows are shared across a grid row through subgrid, so names and prices line up; leave a row's element in place even when it is empty. `.card__count` and `.card__save` are positioned over the bay and come last.
- **A card bay's shape lives on the card, not on the bay.** Where the browser has subgrid, `.card::before` is an unseen sizer standing in the bay's cell: it gives the first row its height from the card's width (2:3; 11:8 for `.card--wide` and in the phone rail; 4:3 in `.card-grid--short`), and the bay stretches over it. A stretched grid item that carries its own `aspect-ratio` comes out 0 × 0 in Safari, which is how every card photo vanished on iPhones on Dec 15 2026. A new bay shape needs a sizer line beside it at the end of section 9 in `site.css`. Without subgrid (iOS 15) the card is a flex column and the bay keeps its own ratio.
- `.card--wide`: a double bay (two columns, 11:8). Use it when the first photo is measured and `w / h >= 1.2`. Everything else (portrait, near-square, not measured, no photo) is a single bay (2:3).
- `.card--span3`: the Open bay tile across three columns, only where it closes a four-column grid after one single bay. Its bay has no ratio of its own and takes the row's height.
- The whole card is clickable through `.card__link` (a stretched link). The save button sits above it and does not navigate.
- States: saved = `aria-pressed="true"` on `.card__save` (the label stays `Save {car} to your garage`; the pressed state is what changes, so a screen reader hears "pressed" rather than a second name) · `card--sold` dims the name and numbers (always emit `card--{tone}`; sold is the only one with a rule today) · deposit pending and coming soon show through the bay and badge tones · long names clamp at three lines.
- `.card__count`: `{n} photos` (`1 photo`); leave it out when there are none. Never a lot, bay or stock number.
- `.card__video`: the Video badge, only on a car that has a clip and is not sold, written by `mountCards` as the last thing inside `.card__link`: `<span class="card__video" aria-hidden="true"><svg class="icon" viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg>Video</span>`. It is positioned over the bay under `.card__count` (left 8px, top 36px; 12px / 40px from 768px), takes no taps and moves nothing. A card without a clip has exactly the markup it had before clips existed. Its style is in `site.css`, so it never waits for `watch.css`.
- `.card__meta`: city and miles joined with ` · `; when both are blank, `Shipping available`. The sheet's miles value gets ` miles` added only when it starts with a digit and does not already say "mi" (`19,147` becomes `19,147 miles`; `30k+ miles` and `Delivery miles` stay as typed).
- Name element: `h3` under a section `h2`; pass `heading: 'h2'` where the grid follows the page `h1` directly.

**The request tile and the empty-floor prompts** are cards too, a single `<a>`:

```html
<a class="card" href="/request/">
  <div class="bay card__bay bay--open"></div>
  <p class="card__status"><span class="kicker">Open bay</span></p>
  <h3 class="card__name">Don't see it?</h3>
  <p class="card__meta">Tell us what you're hunting.</p>
  <span class="card__price card__cta">Request a Vehicle {icon arrow}</span>
</a>
```

A prompt is the same markup with `data-text="hunt" data-hunt="a G-Wagon"` (the script sets the `href`), name `Hunting a G-Wagon?`, an empty meta row (`<p class="card__meta"></p>`) and CTA `Text us`. The last prompt, `Hunting something else?`, is a plain link to `/request/` with an empty meta row and CTA `Request a Vehicle`. Six tiles in a row say one thing each: the question and the action.

**Skeleton** (while `JT.ready` is pending): the lamp is low, the rows are kept.

```html
<div class="card card--skeleton" aria-hidden="true">
  <div class="bay card__bay skeleton"></div>
  <p class="card__status"><span class="skeleton skeleton--line skeleton--short"></span></p>
  <p class="card__name"><span class="skeleton skeleton--line"></span></p>
  <p class="card__meta"><span class="skeleton skeleton--line skeleton--short"></span></p>
  <div class="card__price price-box"><span class="skeleton"></span></div>
</div>
```

Grid variants: `.card-grid--short` (4:3 bays, for the six empty-floor prompts and nothing else: two columns on a phone, three from 768px, all six in one row from 1280px, so no row is left part-filled; write the six tiles out yourself, this grid is not packed) · `.card-grid--rail` (one swipeable row on a phone, the normal grid from 768px; for "More on the floor" and "Already gone"). In the row every card takes the double bay, and a tall photo stands in it at a single bay's size, so all its cards share one price layout. While it is a row, `mountCards` keeps the list's own order and adds no tile; from 768px it packs it like any grid, so pass `tile: false` when a rail should never end in the request tile.

### 6.6 Price block

Always inside a `.price-box` (it is the size container: cells stack under 280px of width and sit side by side above it; the numerals scale so the widest price fits a 159px card).

```html
<div class="price-box">
  <dl class="price">
    <div class="price__cell"><dt>Down</dt><dd>{JT.money(car.down)}</dd></div>
    <div class="price__cell"><dt>Monthly</dt><dd>{JT.money(car.monthly)}<small>/mo</small></dd></div>
    <div class="price__cell price__cell--wide"><dt>Or buy it</dt><dd>{JT.money(car.salePrice)}</dd></div>
  </dl>
</div>
```

Which cells, tested in this order (sold cars follow the same rules; `card--sold` dims them):

| When | Cells |
|---|---|
| `car.downNum === null && car.moNum === null` (numbers not posted) | No `dl`. `<p class="price price--ask"><b>Numbers coming</b><span>Ask us</span></p>`: a box the height of a priced card's price area, so the grid does not jump. |
| `car.sale` (for sale only) | One `--wide` cell: `For sale`, `JT.money(car.down)`. |
| otherwise | `Down` and `Monthly`. Add a `--wide` cell `Or buy it`, `JT.money(car.salePrice)`, when `car.saleNum !== null`. |

Leave out the `<small>/mo</small>` when `car.moNum` is null. `.price--lg` on the `dl` is the car page's size, with labels `Down`, `Monthly`, `Or buy it outright`, and for a sale-only car a single `--wide` cell `Asking price` (set large automatically). Its ask box reads `Numbers coming` / `Text us and we'll get them`. Directly under the car page's block: `<p class="fine">No credit check. Your down payment is your approval.</p>`

### 6.7 Fact list

```html
<dl class="facts">
  <div><dt>Term</dt><dd>{term}</dd></div>
  <div><dt>Miles</dt><dd>{miles}</dd></div>
</dl>
```

Hairline rows, label left, value right. Also used for the home page's three rows (Credit check → None · Bank → None · Approval → Your down payment).

### 6.8 Form controls

```html
<div class="field">
  <label class="field__label" for="rq-name">Name</label>
  <input class="input" id="rq-name" type="text" autocomplete="given-name" aria-describedby="rq-name-err">
  <p class="field__error" id="rq-name-err" hidden>Add your name so we know who's texting.</p>
</div>
<div class="field">
  <label class="field__label" for="rq-want">What are you looking for?</label>
  <textarea class="textarea" id="rq-want"></textarea>
</div>
```

The request page's two budget groups are tap-to-pick radio rows (`<fieldset id="rq-down">` and `<fieldset id="rq-monthly">`, choices from `JT.BUDGETS`, page CSS `.rq__opt`). Nothing is picked at first; both are required and show the same inline error as the Name field. `.select` is still the shared select (the inventory sort uses it).

The owner page (`/lease-out-your-car/`, `data-page="owners"`) is the same slip for the other side of a deal. It loads `request.css` before its own `owners.css` and uses the `.rq…` classes as they are, so a change to `.rq…` is checked on both pages. Three things differ here and are set in `owners.css`: the text's stage is shorter on a phone (`[data-ow] .rq__bay.bay--open`, 204px), the answer plates have 4px of side padding (`[data-ow] .rq__opt > span`), and the five reasons stand three over two (`.own-why`). Miles and City share a row (`.own-pair`) once the form is 280px wide. Its script is its own (`owners.js`; hooks `data-ow…`, ids `ow-…`, `sessionStorage` key `jt.owner.v1`) and never touches the request form. Its three pick groups are `JT.OWNER` (`owe` is required and starts empty; `buyout` starts on "Not sure yet"; `why` is optional), its text is `JT.msg.owner`, and `tools/test.js` fails if the page offers an answer the text does not know. On that page every general text link outside the form, and the phone's text bar, opens with the owner's line (`JT.msg.owner({})`) instead of the buyer's. The page is linked from the header (the nav's fourth link, a phone shortcut and the phone menu: section 7), the footer and the home page's owner band.

Above the form the owner page is its own set of pieces (`owners.css`), built to be read in half a minute and on purpose unlike How It Works: a few words to a screen and something to look at in place of each paragraph. `.own-flow` is the three-part picture (key, JT mark, steering wheel, joined by two arrows); `.own-you__list` and `.own-we__list` are the owner's three numbered lines and our six marks; `.own-gate` is the page's one change of ground, a lighter band holding four lamps (`.own-lights`) and the truck (`.own-ships`); `.own-sheet` is the only lit `.bay` above the form, cut and folded like a sheet of paper, with the three rights and two signature lines; `.own-faq` is a list of `<details>` that stay shut until tapped. There is no `.section--line` and no kicker below the first screen: space and the band separate the parts. The icons are inline SVG paths drawn for this page (`viewBox="0 0 24 24"`, stroke only, `class="icon …"`, `aria-hidden`). Two-column layouts start at 1240px (the title's row at 900px); below that everything stacks, because a heading at full size needs more than half a tablet. A new fact goes into a question, not into a new paragraph.

- States: hover, `:focus`, `aria-invalid="true"` (warm outline; show the `.field__error`), `:disabled`. All controls are 16px so iOS does not zoom.
- `.input--sm` on an `.input` or `.select` makes it 44px tall for a toolbar.

Search:

```html
<div class="search">
  <svg class="icon search__icon" …>{search path}</svg>
  <input class="input search__input" type="search" placeholder="Search make or model" aria-label="Search make or model">
  <button class="search__clear" type="button" aria-label="Clear search" hidden>{icon close}</button>
</div>
```

Range slider (the script sets `--fill` on every `input` event, and the text of the `<output>`):

```html
<div class="range">
  <div class="range__head">
    <label class="label" for="f-down">Max down</label>
    <output class="range__out" for="f-down">Any</output>
  </div>
  <input class="range__input" id="f-down" type="range" min="0" max="100" step="1" value="100">
</div>
```

`--fill` = (value − min) / (max − min). The thumb is 44px to the touch. `disabled` dims it. Where two sliders stand side by side on a phone, add `.range__head--stack` to each head: under 600px the readout goes under its label.

### 6.9 Tabs

```html
<div class="sticky-bar">
  <div class="tabs">
    <div class="tabs__list" role="tablist" aria-label="Inventory filter">
      <button class="tab" type="button" role="tab" aria-selected="true" data-tab="all">All <span class="tab__n">7</span></button>
      <button class="tab" type="button" role="tab" aria-selected="false" data-tab="both" tabindex="-1">Lease &amp; Buy <span class="tab__n">2</span></button>
    </div>
  </div>
</div>
```

- The active tab is `aria-selected="true"` (lit underline). Counts in `.tab__n`.
- On a phone the row runs off the right edge under a fade and scrolls sideways with snap; no scrollbar. After a change the script calls `tab.scrollIntoView({ inline: 'center', block: 'nearest' })`.
- Put `.tabs` directly inside a `.container` (it bleeds to the screen edge on phones by the gutter width).
- Arrow keys move between tabs (roving `tabindex`): the page script's job, as is `data-tab`, its own hook.

### 6.10 Section header, steps, empty state

```html
<header class="section-head">
  <p class="kicker">Lit right now</p>
  <h2 class="display">On the&nbsp;floor</h2>
  <p class="lede">…optional…</p>
  <a class="btn btn--quiet section-head__link" href="/inventory/">View all 7 available {icon arrow}</a>
</header>

<ol class="steps steps--cols">
  <li><h3 class="steps__title">Pick your car.</h3><p>Browse what's available, or tell us what you're hunting.</p></li>
</ol>

<div class="bay empty">
  <p class="kicker">Nothing matches</p>
  <h2 class="display">Nothing in that range&nbsp;yet.</h2>
  <p class="lede">Widen the sliders, or tell us your numbers and we'll find the car.</p>
  <div class="cluster cluster--fill"><button class="btn btn--secondary" type="button">Reset filters</button><a class="btn btn--primary" data-text="hunt" href="…">{icon text} Text us</a></div>
</div>

<div class="bay bay--open bay--sign">
  <div class="sign">
    <div class="sign__words">
      <p class="kicker">Step one</p>
      <h2 class="display">Ready when you&nbsp;are.</h2>
      <p class="lede">Text us and we'll tell you what's available&nbsp;today.</p>
    </div>
    <div class="cluster cluster--fill"><a class="btn btn--secondary" href="/inventory/">View Available Inventory</a><a class="btn btn--primary" data-text="general" href="…">{icon text} Text us</a></div>
  </div>
</div>
```

- `.section-head`: a short light bar, kicker, heading, optional lede. `.section-head__link` sits under the heading on a phone and at the right from 768px, on the heading's last line; it is the head's last child, and a link that turns up later moves nothing. `.section-head--tight` is the head of a page whose list should start as high as it can (the inventory): closer to what it heads, and on a phone closer all round. The light bar is the token `--lamp-mark`.
- `.steps`: numbered automatically (01, 02…). `.steps--cols` lays them in columns from 768px. Use it for "how it works" and for the four "Is this legit?" questions.
- `.empty`: add `.bay` and it is a lit empty bay. For filter and tab empties. Put its buttons in one `.cluster.cluster--fill`: below 480px they share the row or stack, at full width either way. The whole-floor-empty state uses the open-bay stage and prompts (6.4, 6.5).
- `.sign`: words hung in an open bay, centred, over the empty marked floor. The bay is `.bay.bay--open.bay--sign`: the floor marks fill the bottom 30% of an open bay, and `.bay--sign`'s two rows keep that share clear of the words however tall they run (the request page's bay uses the same modifier for its text). `.bay--sign-page` makes the bay most of the first screen, for a page that is nothing but its sign (404, a car that is off the board). A title too long for a phone's bay at the hero size takes `.sign__title--long` and gives way just enough to stand in two lines. Add `.bay--sold` and the lamp is off.

### 6.11 The slip (the text message, framed)

```html
<div class="slip">
  <p class="slip__head"><span class="label">To</span> JT Exotics <span class="num">832-995-6761</span></p>
  <div class="slip__body"> …the form's fields and its button… </div>
  <p class="slip__foot fine">Nothing is sent until you hit send in your own messages app.</p>
</div>
```

For a finished message use `<p class="slip__body slip__msg">{message}</p>` in place of the form. The text sheet uses the same slip.

### 6.12 Segments, skeleton, toast

- **Segments** (story-style progress, one per photo): `<div class="segments" aria-hidden="true"><i class="is-on"></i><i></i>…</div>`. Segments up to and including the current photo get `is-on`. Use beside the `1 / 8` counter (`<p class="num">`).
- **Skeleton:** `.skeleton` on any box gives the tone and shimmer; `.skeleton--line` is a 12px text line, `.skeleton--short` shortens it.
- **Toast:** one element in the footer partial, `<div class="toast" data-toast role="status" aria-live="polite">`. `is-on` shows it. It sits above the phone text bar. Call `JT.ui.toast(message)`; never make another.

### 6.13 Reveal on scroll and page transitions

- Add `data-reveal` (or the class `reveal`) to a block that should fade up as it scrolls in (optionally `style="--i:1"` to stagger a group, 70ms a step). The script adds `reveal` and `is-waiting` only to blocks that start below the fold, only when motion is allowed, and takes `is-waiting` off once when the block enters the screen. Without the script, or with reduced motion, nothing is ever hidden.
- Page-to-page transitions are on automatically where the browser supports them. `.vt-photo` names the one element that morphs between pages: the script puts it on the tapped card's `.bay__plate`, and the car page puts it on its stage plate. Only one element per page may carry it at a time.

## 7. What is in the partials, and the hooks

`head.html`: meta, icons, the font link (Michroma 400, Instrument Sans 400 to 600, `display=swap`), `site.css`, then `inventory-data.js`, `photo-meta.js`, `jt.js`, `qr.js`, `ui.js` (all `defer`). The font stylesheet is a `rel="preload"` link marked `data-fonts`; `ui.js` applies it when it boots (a `<noscript>` copy covers scripting off). It must never go back to a plain stylesheet link in the head: a font host that is slow to answer would then hold the whole page blank, scripts included, for as long as the request hangs.
`header.html`: skip link, `<header class="site-header">`, the menu dialog.
`footer.html`: `<footer class="site-footer">`, the phone text bar, the text sheet, the garage drawer, the lightbox, the toast.

**Wording in the partials and helpers (Revision 1).** Labels never carry the owner's name; the pre-typed messages (`JT.msg.*`) still open "Yo Jude!". Header button `Call or text` · menu and sheet text button `Text us`, call button `Call` · phone text bar `Text us` (group label `Call or text`, call icon `Call`) · sheet title `Text JT Exotics`, slip `To JT Exotics`, QR line `Scan to text us from your phone.` · garage `Save the cars you like, then text us the whole list.` and `Text my list` · footer place line `Delivery available anywhere in the United States.` (the Instagram link stays). Helpers: `JT.ui.carCta(car).label` (car button and phone text bar), `JT.ui.priceHTML(car)` ask box (`Ask us` / `Text us and we'll get them`), `JT.ui.openBayHTML(o)` (`Tell us what you're hunting.` / CTA `Text us`). The request form's budget choices are `JT.BUDGETS.down` and `JT.BUDGETS.monthly`.

Everything below works as plain HTML before the script runs (links go where they say, the text links open a general text). The script upgrades it.

The classes inside the partials (`.skip-link`, `.site-header…`, `.menu…`, `.site-footer…`, `.textbar…`, `.sheet…`, `.drawer…`, `.lightbox…`) belong to those elements only. Do not reuse them in a page and do not restyle them. The script finds everything in the partials through the `data-*` hooks below, never through a class.

The header draws the ceiling light for every page: a hairline of light under it and a soft wash over the top of the screen (at most 340px), above the page and the sticky bar. It never takes a tap. A page does not draw a ceiling light of its own.

| Hook | Where | What the script does |
|---|---|---|
| `data-nav="/inventory/"` | Header nav links, the phone header's two shortcuts (Inventory, For Owners), menu links | Sets `aria-current="page"` on the links for the current section: exact match for `/`, prefix match otherwise, `/cars/…` counts as `/inventory/`, and a trailing `index.html` is ignored. A path under no section (the 404 page) marks nothing. |
| `data-menu-toggle` | Header menu button | Opens `#jt-menu` with `showModal()`. Its `aria-expanded` is `true` while the menu is open and `false` again however it closes. |
| `data-menu` | `<dialog class="menu" id="jt-menu">` | Closes when a link inside is followed, when a text control inside opens the text sheet, and when the screen reaches 768px. The menu covers the whole screen, so there is no backdrop to tap: its close button and Escape close it. |
| `data-close` | A button inside each dialog | Closes the dialog it is in. |
| `data-garage-open`, `data-count` | Header garage button | Opens `#jt-garage`. Keeps `data-count="{n}"` on the button current: at `0` the count bubble hides, and on phones the whole button hides. Sets its `aria-label` to `Garage, {n} saved`. `n` is the number of saved cars that are on the board (before `JT.ready`: the number of saved slugs). |
| `data-garage-count` | The bubble inside it | Text = the number. |
| `data-text="general"` | Any link or button | `JT.msg.general()`, then the text-link behaviour (8.4). |
| `data-text="hunt"` | Any link or button | With `data-hunt="a G-Wagon"`: `JT.msg.hunt('a G-Wagon')`. Without: the empty-inventory message (`JT.msg.hunt('')`). |
| `data-text-car="{slug}"` | Any link or button | `JT.msg.car(JT.bySlug(slug))`. The general message until the car is known (before `JT.ready`, or a slug that is not on the board). |
| `data-text-body="{message}"` | Any link or button | Exactly this message; it wins over the three above. `JT.ui.textLink(el, body)` writes it. Fill it from script with a `JT.msg.*` result; never type a message into HTML. |
| `data-text-sheet` | With any of the four above | Always open the text sheet, on touch devices too. For controls labelled "Call or text" (header button, footer number). |
| `data-garage-toggle="{slug}"` | Save buttons (cards, car page), anywhere | A click toggles `JT.garage` and shows a toast. `aria-pressed` is kept current on every button for that slug at once, wherever it is. An optional child `[data-garage-label]` gets the text `Save to garage` / `Saved`. The `aria-label` is left as written. |
| `data-garage-remove="{slug}"` | The Remove button of each row in the garage drawer (written by the script) | Takes that car out of the garage and moves focus to the next row (8.7). |
| `data-copy="message\|number"` | The two copy buttons in the text sheet; a page may use them too | Copies the message beside it, or the phone number, and says so in place (8.4). |
| `data-textbar`, `data-textbar-link`, `data-textbar-label`, `data-textbar-sub` | The phone text bar | See `setTextBar` (8.5). |
| `data-textbar-yield` | Any element inside `<main>` | While at least half of it is on screen, the phone text bar stays away (8.5). |
| `data-reveal` | Any block | Fades up once as it scrolls in (6.13). |
| `data-text-dialog`, `data-text-message`, `data-text-send`, `data-text-status`, `data-text-qr`, `data-text-qr-code` | `<dialog class="sheet" id="jt-text">` | See `openText` (8.4). |
| `data-garage`, `data-garage-list`, `data-garage-empty`, `data-garage-foot`, `data-garage-text` | `<dialog class="drawer" id="jt-garage">` | See the garage (8.7). |
| `data-lightbox`, `data-lightbox-segments`, `data-lightbox-count`, `data-lightbox-stage`, `data-lightbox-prev`, `data-lightbox-next` | `<dialog class="lightbox" id="jt-lightbox">` | See the lightbox (8.6). |
| `data-toast` | The toast | See `toast` (8.8). |
| `data-watch-rail`, `data-watch-row` | Home: the In motion `<section>` (shipped `hidden`) and its `<ul>` | `home.js` asks `JT.watchList`; with cars it loads the clips (8.11) and `JT.watch.rail` fills the row and un-hides the section. With none the section stays hidden and nothing is fetched. |
| `data-watch-open="{slug}"` | Any button: the row's tiles, the car page's Watch video button | A click opens the clips viewer at that car (8.11). Only works once `watch.js` is loaded, so only `watch.js` writes it. |
| `data-watch-car` | The car page's Watch video button (written by `watch.js` into `[data-car-gallery]`) | Marks the one button `JT.watch.button` keeps. |
| `data-watch`, `data-watch-track`, `data-watch-pause`, `data-watch-sound`, `data-watch-status`, `data-watch-prev`, `data-watch-next` | `<dialog class="watch">`, built by `watch.js` the first time the viewer opens (not in a partial) | See the viewer (8.11). |
| `data-preview-ribbon` | A `<details>` the script appends to `<body>`, local preview only | See the ribbon (8.10). |

Every hook is found wherever it is on the page and whenever it arrives: clicks are handled by one listener on the document, and HTML added later is wired on the next tick (8.3). A page never adds its own listener for any of them.

### 7.1 State reference

Every state the CSS or a screen reader picks up, and how it is switched on. Nothing else toggles a look.

| State | How it is set | Set by |
|---|---|---|
| Current nav item | `aria-current="page"` on the matching `[data-nav]` links | ui.js, on load |
| Menu open | `#jt-menu` is open (`showModal()`); `aria-expanded="true"` on `[data-menu-toggle]` | ui.js |
| Any overlay open | `has-modal` on `<html>` | ui.js |
| Garage holds cars | `data-count="{n}"` on `[data-garage-open]`; the number in `[data-garage-count]` | ui.js |
| Car is saved | `aria-pressed="true"` on its `[data-garage-toggle]` buttons; `Saved` in their `[data-garage-label]` | ui.js |
| Tab selected | `aria-selected="true"` on the `.tab` | page script |
| Field invalid | `aria-invalid="true"` on the control, and its `.field__error` un-hidden | page script |
| Button off | `disabled` on a `<button>`, `aria-disabled="true"` on a link | page script |
| Anything hidden | the `hidden` attribute | whoever owns the element |
| What the floor holds | `data-floor` on `<html>`: absent while a car can be had today, `spoken` when cars are listed but none can (deposit pending, coming soon), `clear` when there is no car to show | `tools/build.js` writes `clear` into every page while no car that is not sold is built in, so the first paint is already right; `home.js` keeps it true on the home page, whose buttons, stage and first section follow it (`home.css`); the inventory page reads the build's mark only until its first draw, to open as the empty floor instead of a waiting grid (`inventory.css`) |
| The shape of a car page's first photo | `--car-first` (width / height) in the `style` of `<html>`, on generated car pages only | `tools/build.js` writes it from the photo's measured size; `car.css` gives the stage that shape before any script runs and `car.js` keeps it, so nothing under the stage moves when the photo goes in |
| Toast showing | `is-on` on `[data-toast]` | `JT.ui.toast` |
| Text bar stepped away | `is-away` on `[data-textbar]` (the partial ships it that way) | ui.js |
| Text bar off for a page | `hidden` on `[data-textbar]` | `JT.ui.setTextBar(null)` |
| Sheet shows a QR code | `sheet--qr` on `#jt-text`, `[data-text-qr]` un-hidden | `JT.ui.openText` |
| Reveal not yet seen | `reveal is-waiting` on a `.reveal` or `[data-reveal]` block | `JT.ui.reveal` |
| The photo that morphs between pages | `vt-photo` on one `.bay__plate` | ui.js, car page |
| Home carousel position | `is-on` (the middle car), `is-near` (the cars peeking either side), `is-far` (the rest) on `.home-slide`; `home-show--solo` on `[data-home-show]` with one car (the middle slide alone at the same size: no peeks, segments or movement) | home.js |
| Photo reached (segments) | `is-on` on `.segments > i` | lightbox, gallery |
| Lightbox strip easing to rest | `is-sliding` on `.lightbox__track` | `JT.ui.lightbox` |
| Lightbox photo measured | `lightbox__img--sized` on `.lightbox__img` | `JT.ui.lightbox` |
| Grid is showing skeletons | `aria-busy="true"` on the `.card-grid` | `JT.ui.skeletonCards` (taken off by `mountCards`) |
| Copy button just used | its text reads `Copied` or `Copy failed` for 1.6s; the original is kept in `data-label` | ui.js |
| Slider position | `--fill` on `.range__input` | page script |
| Car status | `card--{tone}`, `bay--{tone}`, `badge--{tone}` | `mountCards`, `bayHTML`, `badgeHTML` |
| Double bay | `card--wide` | `mountCards` |
| Open bay across three columns | `card--span3` | `mountCards` (the closing tile) |
| Photo not measured | `bay--unsized` | `bayHTML` |
| Preview mode showing | `aria-current="true"` on that ribbon link | ui.js |
| Preview ribbon on the page | `has-ribbon` on `<html>`; `open` on the ribbon while it is expanded | ui.js, local preview only |
| Clips row showing | `hidden` off `[data-watch-rail]` | `JT.watch.rail` |
| A clip's picture is up | `is-live` on its `.clip-frame` (the video fades in over the poster) | watch.js, on the video's `playing` |
| A clip waits for a tap | `is-paused` on a viewer slide's `.watch__media` (the big play glyph); `is-blocked` on a row tile (its play glyph stays) | watch.js: a tap, a refused `play()`, reduced motion, a row tile after its three passes |
| A clip cannot load | `is-failed` on its `.clip-frame` (the poster stays, the video is hidden) | watch.js, on the video's `error` |
| The viewer slide on show | the one slide without `inert` / `aria-hidden` | watch.js |
| Sound in the viewer | `[data-watch-sound]` has the fixed label `Sound` and `aria-pressed="true"` while the sound is on (it starts off), with the matching icon. `hidden` while the clip on show has no sound (`silent:true`); it comes back, in the state the viewer holds, on a clip with sound | watch.js |
| Pause in the viewer | `[data-watch-pause]` has the fixed label `Pause` and `aria-pressed="true"` while the clip on show waits (stopped, at rest after the pass, or refused); its icon is a play glyph then | watch.js |

Header behaviour by width, all CSS: under 480px the bar is mark · Inventory · garage (only when it holds cars) · menu. From 360px (22.5em) a second shortcut, "For Owners", stands beside Inventory. A saved car brings the garage button into the bar and takes 44px of it: the shortcut then goes away under 375px, and reads just "Owners" (its `.site-header__for` span is hidden) up to 400px and again from 480px to 540px, where "Call or text" has just joined. The garage button comes before the shortcut in the markup so sibling rules can see it. The brand never shrinks (`flex: none`); if text is enlarged in a way no width query sees, the owner shortcut is cut short before the menu button is pushed off the screen. From 480px "Call or text" joins. From 768px: the mark with the EXOTICS wordmark (under it at first, beside it from 1240px, written 77.5em), the inline nav of four links, garage, "Call or text"; the menu button, the two phone shortcuts and the phone text bar are gone. The fourth link goes to the owner page: it reads "For Owners" up to 959px and "Lease Out Your Car" from 960px (60em; two spans, `.site-header__short` and `.site-header__long`; the link's name follows whichever is shown). From 1024px the garage button reads "Garage".

## 8. `JT.ui`: what `assets/js/ui.js` provides

`window.JT.ui`, ES2019, no modules, no dependencies. It adds no global but `JT.ui` and logs nothing. Every string from the sheet goes through `JT.esc()` before it enters HTML. Functions that return HTML return strings. Nothing throws when an element is missing, and one part failing does not stop the rest: on the live site a mistake inside a part is swallowed; on a local preview it is thrown again out of band, so it shows in the console.

Everything it exposes: `icon`, `badgeHTML`, `priceHTML`, `priceLine`, `bayHTML`, `carCta` (8.1) · `openBayHTML`, `skeletonCards`, `mountCards` (8.2) · `upgrade` (8.3) · `textLink`, `openText` (8.4) · `setTextBar` (8.5) · `lightbox` (8.6) · `openGarage` (8.7) · `toast`, `copy`, `share` (8.8) · `openDialog`, `closeDialog` (8.9) · `reveal`, `isDarkPhoto` (8.10) · `loadWatch` (8.11) · `_.pack` (the packing rule on its own, for the style guide's proof; not for pages).

### 8.1 Small builders

```js
JT.ui.icon(name)                    // '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="…"/></svg>' (paths in section 6)
JT.ui.badgeHTML(car, { chip })      // '<span class="badge badge--{tone}[ badge--chip]">{label}</span>'
JT.ui.priceHTML(car, { large, cls })
                                    // '<div class="[{cls} ]price-box">…</div>' exactly as 6.6. large: true is the car page's .price--lg
                                    // and its labels. cls: extra classes for the box (a card passes 'card__price').
JT.ui.priceLine(car, { short })     // plain text, tested in this order:
                                    //   no numbers (downNum and moNum both null) → 'Numbers coming — ask'
                                    //   car.sale → '$X for sale'
                                    //   else '$X down' and '$Y/mo' (each only when it is a number), joined with ' · ',
                                    //   plus ' · or buy it $Z' when car.saleNum is not null and short is not set
JT.ui.bayHTML(car, { cls, file, full, eager, alt, placard })
                                    // '<div class="bay bay--{tone} [bay--unsized] {cls}">…</div>' exactly as 6.4, the no-photo and
                                    // not-measured cases included. cls: extra classes ('card__bay', a page's stage class).
                                    // file: which photo (default car.photos[0]). full: true uses the full photo, not the card photo.
                                    // eager: true leaves out loading="lazy" (and, with full, adds fetchpriority="high").
                                    // alt: default ''. placard: true adds the Sold placard on a sold car (and nothing on any other).
                                    // Every image is decoding="async". car.focus goes on the car's first photo only.
JT.ui.carCta(car)                   // { label, sub } for the car button and the phone text bar:
                                    //   sold → 'Text us for one like it' · deposit pending → 'Text us to get in line' ·
                                    //   status COMING SOON → 'Text us for first dibs' · no down and no monthly → 'Text us for the numbers' ·
                                    //   otherwise 'Inquire about this vehicle'.
                                    //   sub = JT.ui.priceLine(car, { short: true }); '' for a sold car and when there are no numbers.
```

### 8.2 Cards

Cards are built by `mountCards` only. Each is the `<article class="card …">` of 6.5: `JT.ui.bayHTML(car, { cls: 'card__bay', eager, placard })`, `badgeHTML`, the name link, the meta line, `priceHTML`, then the count and the save button. `card--wide` when the first photo is measured and `w / h >= 1.2`. Tone classes on the card, the bay and the badge from `JT.statusTone(car)`. `heading` is `h2` to `h6` (anything else gives `h3`). `save: false` and `count: false` leave those two out. With `placard: true` a sold car gets the Sold placard in its bay and an empty status row (`<p class="card__status"></p>`, no badge); every other car is unchanged.

```js
JT.ui.openBayHTML({ title, sub, cta, href, hunt, wide, span, kicker = 'Open bay', heading = 'h3' })
```
Returns the open-bay `<a class="card">` of 6.5. With `hunt: 'a G-Wagon'` it adds `data-text="hunt" data-hunt="…"` and the href of that text, and the CTA reads `Text us`. `wide: true` (or `span: 2`) adds `card--wide`; `span: 3` adds `card--span3`, a tile across three columns whose bay takes the row's height. Defaults are the request tile's words and `href="/request/"`; pass `sub: ''` for a prompt (the empty meta row stays in the markup).

```js
JT.ui.skeletonCards(container, n = 4) // writes n skeleton cards (6.5) into a .card-grid and sets aria-busy="true" on it
JT.ui.mountCards(container, cars, { tile = true, tileMax = cols, eager = 4, heading = 'h3', placard = false, save = true, count = true })
```
`mountCards` fills a `.card-grid` and owns the packing. `tile` is `true` (the request tile may be used), `false` (never), or an object of `openBayHTML` words for a tile that says something else (`{ title, sub, cta, href, hunt, kicker }`). `tileMax` caps how many columns the closing tile may take (home passes 2 and fills what is left with its own prompts). The other options are the card's (above), applied to every card. Empty entries in `cars` (`null`, `undefined`: a saved slug that is no longer on the board) are skipped; a missing container does nothing.

1. `cols` = `parseInt(getComputedStyle(container).getPropertyValue('--card-cols'), 10) || 2`.
2. Walk the cars in the order given, keeping `x`, the columns taken in the current row. A single bay needs 1 column, a double bay 2.
3. When a double bay meets a row with one column left (`x === cols - 1`), the first of these that applies:
   - **Pull forward.** If one of the next **two** cars is a single bay, the nearer one moves up into the gap. A car never moves forward more than two places.
   - **The tile.** Otherwise, if the tile is allowed and not yet used, the Open bay tile fills the gap. Once per grid, and only when the grid still ends on a full row that way. If it would not, the grid is packed again without this step and the tile is kept for the end, unless that sets a car back more than two places (and further than spending the tile does).
   - **Step back.** Otherwise the single bay that made the row odd steps back behind the double bays that follow it: to two places before the next single-bay car (the first rule then pairs the two), or to the end of the list when there is none. So no cell is left empty, with or without the tile. A car steps back more than two places only when three or more double bays follow it and the tile is not spent on the gap.
4. After the last car, when the tile is allowed and still unused, it closes the grid across every column the last row leaves free (`cols - x`, at most `tileMax`): a single bay, `card--wide` for two, `card--span3` for three. When the last row is already full (`x === 0`) the tile is left out, so it never starts a row of its own (the inventory's request banner sits right under the grid).
5. The first `eager` cards carry no `loading` attribute (the browser's default is eager); the rest are `loading="lazy"`.
6. The HTML is written once (`innerHTML`), `aria-busy` comes off the grid, and `JT.ui.upgrade(container)` runs. When the column count changes (a `matchMedia('(min-width: 768px)')` listener) every grid that still shows what `mountCards` put in it is packed again from the same cars and options; a grid the page has since emptied or filled itself is left alone. Calling `mountCards` again when the list changes (`JT.onChange`) is the page's job. On a `.card-grid--rail` below 768px steps 3 and 4 are skipped: the row is in list order and has no tile.
7. An image that fails to load is swapped for the no-photo markup (6.4).

The order in the page is always the order on screen: no `order`, no dense flow. The rule is written for the two column counts the design uses, 2 and 4. The style guide's Live section mounts 1, 2, 3, 7 and all of the sample cars, reads the result back from the screen (order, empty cells, which cards are double), and checks the rule alone on every stretch of the sample board and on every pattern of single and double bays up to twelve cars.

Design for 0, 1, 2, 3 and 50 cars: with zero cars a page never calls `mountCards`; it shows its empty-floor state. (Called with an empty list and the tile allowed, it draws the tile alone, as a double bay.) The packing never leaves a cell empty before the last card, With the tile allowed it leaves none after the last card either (on two or four columns), except where that would set a car back more than two places: a long run of double bays after an odd single one.

### 8.3 `JT.ui.upgrade(root = document)`
Makes what is under `root` current: every text control's `href`, every save button's `aria-pressed`, the reveals, and the list of buttons the text bar yields to. It runs when the script starts, on `DOMContentLoaded` and `load`, on the tick after any HTML is added anywhere in `<body>` (a `MutationObserver`), when `JT.ready` resolves and on every `JT.onChange`. So a page only calls it to have those ready in the same tick as the HTML it just wrote. Safe to repeat: a second pass changes nothing.

### 8.4 Text links and the text sheet

```js
JT.ui.textLink(el, body, { sheet = false })   // el: an <a> (a <button> works too)
JT.ui.openText(body, from)                    // opens #jt-text with this message; true when it opened
```
- **A text control** is any element with `data-text`, `data-text-car` or `data-text-body` (section 7). Its message: `data-text-body` when present, else the car's, else the hunt or the general message. An `<a>` gets `href = JT.sms(message)` in `upgrade()`, and again on `pointerdown` and on click, so a long-press menu, a middle click and a device that sends no pointer events all read the current one.
- `textLink(el, body)` writes `body` into `data-text-body` (`null` takes it off, and the element goes back to what its other attributes say), adds `data-text-sheet` when `sheet` is true, and sets the `href`. It adds no listener; the click is handled like any other text control's.
- **On click** (a plain click or keyboard activation; a click with a modifier key, or one another listener has already prevented, is left alone): when the control has `data-text-sheet`, or the visitor is at a desk, the default is prevented and the sheet opens with the message. Otherwise an `<a>` simply follows its `sms:` link and a `<button>` goes to the same address. If the sheet cannot open (no dialog on the page, or a browser without `showModal`), the link is followed as it would be on a phone.
- **At a desk** means `matchMedia('(hover: hover) and (pointer: fine)')` matches and the user agent is not a phone's (`/Mobi|Android|iP(hone|od)/i`). A phone with a stylus or a mouse still goes straight to Messages.
- `openText(body, from)` puts `body` (default: the general message) in `[data-text-message]` as text, sets `[data-text-send]`'s `href` to `JT.sms(body)`, empties `[data-text-status]`, and at a desk draws the code: `[data-text-qr-code].innerHTML = JT.qr.svg(JT.smsQr(body), { label: 'Scan to text us from your phone' })` inside `try`/`catch`, then gives the `<svg>` its `width` and `height`: a whole number of screen pixels a module, the most that fit 244px (never style that `<svg>` to a width; stretched, its modules come out uneven and a camera struggles). `.sheet__qr-code` is the white plate that takes the code's size. On success `[data-text-qr]` is un-hidden and the dialog gets `sheet--qr`. With no `JT.qr`, a message too long for a code or for modules of at least 2px, or away from a desk, the code stays hidden and the class comes off: the sheet is complete without it. When `from` (the control that asked) is inside the menu, the menu closes first. Then `showModal()`.
- `[data-copy="message"]` copies the text of the `[data-text-message]` in the same dialog, `[data-copy="number"]` copies `JT.config.phoneDisplay`, both through `JT.ui.copy`. Feedback stays in place: the button's text becomes `Copied` (or `Copy failed`) for 1.6s, and the `[data-text-status]` in the same dialog (a hidden live region) is set to `Message copied`, `Number copied` or `Copy failed`. No toast here: a toast lives on the page, behind an open dialog. On a page, outside any dialog, the two hooks work the same way with the page's own `[data-text-message]` and `[data-text-status]` (the request page's ready message); a page that uses `data-copy="message"` must have its own `[data-text-message]`.
- The messages are exactly what `JT.msg.*` returns. Nothing is appended.

### 8.5 The phone text bar

```js
JT.ui.setTextBar({ label, body, sub })   // replace its content. label: default 'Text us'. body: default the general message
JT.ui.setTextBar(null)                   // no bar on this page
```
- Sets `[data-textbar-label]` text, `[data-textbar-sub]` text (`hidden` when empty), and makes `[data-textbar-link]` a text link for `body`. `null` sets `hidden` on `[data-textbar]`; a later call with an object shows it again.
- **Phones only.** From 768px the bar is not displayed, whatever is set.
- **Measured, never hard-coded:** after every change, on `resize`, when the screen crosses 768px and whenever the bar's own size changes (`ResizeObserver`), the script writes `--textbar-h` on `<html>`: the bar's `offsetHeight` plus the 1px line above it, or `0px` when the bar is hidden or not displayed. The CSS estimate on phones is the same 73px, so nothing moves when the script takes over.
- **It never covers the last content.** The footer's bottom padding is `--textbar-h`, so the footer's last line always ends above the bar, and the strip behind the bar is the footer's own colour. The page itself is not padded. `scroll-padding-bottom` on `<html>` keeps whatever is scrolled into view (a focused control, an anchor) clear of the bar. The toast and the preview ribbon sit `--textbar-h` above the bottom edge. The bar's own bottom padding takes in the safe area.
- **Never doubled:** the bar steps away (`is-away`) while a text button is on screen: every `.btn`, `.slab` and `.card` inside `<main>` that is a text control, plus anything inside `<main>` marked `data-textbar-yield` (a hero whose button arrives late, a button that sends a text some other way such as the request form's). IntersectionObserver, at least half on screen, not counting the 56px under the header. Inline text links in a sentence do not count. The footer's padding does not change while the bar is away. The watched set is collected again in `upgrade()`.
- **Never over a field:** while an `input` (other than a range, checkbox, radio, button or submit) or a `textarea` has focus, the bar is away, so it cannot sit between the field and the keyboard. A focused `<select>` does not move it.
- **It starts away.** The partial ships the bar with `is-away`. It comes in on the first observer report, or, on a page with no button to wait for, once `DOMContentLoaded` has passed (every deferred script has run by then). So the bar never flashes in over a first screen that has its own text button, as long as that button is in the page by then: write the first screen's button in the static HTML, or mark the hero `data-textbar-yield`. With scripting switched off the bar is simply there (`@media (scripting: none)`).
- **Lift:** `--textbar-lift` is `50px` in Instagram's and Facebook's own browsers on iPhone (a user agent with `iPhone`, `iPad` or `iPod` and `Instagram`, `FBAN` or `FBAV`), which draw a toolbar over the bottom of the page, and 0 everywhere else. It is extra padding under the bar's buttons and is part of the measured height. This still needs a check on a real phone.
- The car page calls `JT.ui.setTextBar({ label: cta.label, sub: cta.sub, body: JT.msg.car(car) })` with `cta = JT.ui.carCta(car)`.

### 8.6 Lightbox

```js
JT.ui.lightbox(photos, startIndex = 0, { name, onChange, onClose })   // true when it opened
```
Fills `#jt-lightbox` and opens it. `photos`: filenames, each resolved with `JT.photo`; empty entries are dropped, and with none left (or no dialog on the page) it returns `false` and does nothing. `startIndex` is clamped to the list. `name` is the car's name, for the words a screen reader hears: the dialog's `aria-label` becomes `{name} photos` (`Photos` without one) and the photo on show has `alt="{name}, photo {i} of {n}"` (`Photo {i} of {n}`). `onChange(index)` runs after every change of photo and `onClose(index)` once when it closes, so a gallery can follow along.

What the script builds inside `[data-lightbox-stage]`:

```html
<div class="lightbox__track">
  <div class="lightbox__slide" style="--i:-1" aria-hidden="true"><img class="lightbox__img lightbox__img--sized" … alt=""></div>
  <div class="lightbox__slide" style="--i:0">
    <img class="lightbox__img lightbox__img--sized" src="{src}" width="{w}" height="{h}" alt="{name}, photo 3 of 9"
         style="--ar:1.5; --w:1600px" decoding="async" draggable="false">
  </div>
  <div class="lightbox__slide" style="--i:1" aria-hidden="true"><img class="lightbox__img lightbox__img--sized" … alt=""></div>
</div>
```

- **Three slides:** the photo on show and its two neighbours. That is the preloading: the neighbours are real images already in place, so the next photo is there the moment a swipe starts. With one photo there is one slide, and prev, next and the segments are hidden.
- A measured photo gets `width`, `height`, `--ar` and `--w` (`lightbox__img--sized`), so its box is right before it loads and it is never drawn larger than its own pixels. When the card photo of the same file is already loaded on the page, it shows as the image's background until the full photo arrives. A photo that is not measured is simply fitted inside the slide.
- `[data-lightbox-count]` reads `{i} / {n}`; `[data-lightbox-segments]` holds `n` `<i>`, with `is-on` up to the current one (6.12).
- **Next and previous:** the two buttons, ArrowRight and ArrowLeft, and a sideways drag past 40px with a finger or the mouse. The strip follows the pointer while it is down and springs back from a shorter drag. It wraps both ways.
- **Closing:** the close button, Escape, a pull down past 90px, and with a mouse a click on the dark around the photo (a click on the photo does not close, nor does the click that ends a drag).
- While the page is pinch-zoomed the gestures are off and the browser pans the photo.
- The change of photo slides (`is-sliding` on the track; `transform` and `opacity` only) when motion is welcome and happens at once under reduced motion. Nothing waits on the transition: a timer finishes the change if `transitionend` never comes, and a new key, tap or drag finishes the one in flight first.
- The focus trap and focus return are the dialog's own. The page behind cannot scroll (`has-modal`) and does not move. The dialog is `overflow: clip`, so nothing can scroll the off-screen slides into view. The stage is emptied when it closes.

### 8.7 Garage

- Header button and count: section 7. The drawer, the count and every save button are brought up to date on `JT.garage.onChange`, on `JT.onChange`, when `JT.ready` resolves and when a page comes back from the back-forward cache.
- `[data-garage-list]` gets one item per `JT.garage.cars()` (cars that left the board are simply not in it):

```html
<li class="garage-item">
  <a class="garage-item__thumb" href="{carUrl}" tabindex="-1" aria-hidden="true"><img src="{thumb}" width="{tw}" height="{th}" alt="" loading="lazy" decoding="async"></a>
  <div>
    <a class="garage-item__name" href="{carUrl}">{car}</a>
    <p class="garage-item__price">{JT.ui.priceLine(car)}</p>
  </div>
  <button class="garage-item__remove" type="button" data-garage-remove="{slug}" aria-label="Remove {car}">Remove</button>
</li>
```
  No photo: the thumb link is empty, with no whitespace inside it (`<a class="garage-item__thumb" …></a>`); the stylesheet draws the faint mark in an empty thumb. A photo with no card version uses the full photo, without `width` and `height`. The name link is stretched over the whole row, so the row is one tap target that opens the car; the Remove button sits above it. For a car that is not Available the price line starts with its status: `Sold · $4,000 down · $1,100/mo`.
- With cars: the list and `[data-garage-foot]` are un-hidden, `[data-garage-empty]` is hidden, and `[data-garage-text]` is a text link for `JT.msg.garage(cars)`. With none: the reverse, and that link goes back to the general message. Before `JT.ready`, while slugs are saved but their cars are not known yet, neither the list nor the empty state shows.
- `[data-garage-remove]` removes that car (`JT.garage.remove(slug)`); the row leaving the list is the feedback. Focus then moves to the next row's Remove button, else the previous one, else the drawer's close button.
- `JT.ui.openGarage()` (true when it opened). A link followed inside the drawer closes it.
- **Saving:** a click on any `[data-garage-toggle]` calls `JT.garage.toggle(slug)` and shows the toast `Saved to your garage` or `Removed from your garage`. Every button for that slug is then synced, so a page never sets `aria-pressed` itself and never adds a listener for saving.
- **Cars that left the board** are dropped from the saved list quietly when `JT.ready` resolves and on every `JT.onChange`, except while the list on screen is only the built-in fallback (`JT.source() === 'baked'`: the sheet could not be reached, so a missing car proves nothing). The header count is the number of saved cars that are on the board.

### 8.8 Toast, copy, share

```js
JT.ui.toast(message, ms = 2400)
JT.ui.copy(text)                      // Promise<boolean>: did it reach the clipboard?
JT.ui.share({ title, text, url })     // Promise<boolean>. url: default location.href
```
- `toast` sets the text of `[data-toast]`, adds `is-on`, and removes it after `ms` (a new call restarts the timer). Toasts are for the page: `Saved to your garage`, `Link copied`. A modal dialog covers the page and the toast with it, so inside a dialog the feedback is given in place (8.4, 8.7).
- `copy` uses `navigator.clipboard.writeText` in a secure context. Where that is missing or refused it falls back to a hidden read-only `<textarea>` and `document.execCommand('copy')`; the helper is put inside the open dialog when there is one (the rest of the page is inert then), and focus goes back to where it was. It shows nothing itself.
- `share` calls `navigator.share` where the browser has it: `true` when shared, `false` when the visitor closed the share sheet (nothing is shown). Without Web Share, or when it fails for any other reason, it copies `url` and toasts `Link copied` (or `Couldn't copy the link`), resolving with whether the copy worked.

### 8.9 Dialog plumbing (all four, and the clips viewer)

```js
JT.ui.openDialog(dialog)    // showModal() with the plumbing below; true when it is open. For a dialog a component builds itself (the clips viewer)
JT.ui.closeDialog(dialog)   // close() and tidy at once
```

- `has-modal` is on `<html>` while any dialog is open, and comes off when no `dialog[open]` remains. What follows a dialog closing (that class, `aria-expanded` on the menu button, emptying the lightbox, the focus fallback below) runs at once when the script closes it. When the browser closes it (Escape) it runs on the tick after the dialog's `cancel` event and again on its `close` event, which a browser may hold back while the page is hidden. Running twice changes nothing.
- A click whose `event.target` is the dialog element itself is a click on the backdrop: it closes the text sheet and the garage drawer, provided the press began on the backdrop too (a drag that ends there does not close). The menu and the lightbox cover the whole screen.
- Dialogs stack: the text sheet opens over the garage drawer and closing it returns to the drawer. Opened from the menu, the sheet replaces it.
- First focus is set in the HTML with `autofocus` (the menu's close button, the sheet's Text us). The drawer and the lightbox take the browser's default, their close button. Focus is not moved by script on open.
- On close, focus goes back to the control that opened the dialog: the link or button whose click opened it, otherwise whatever had focus at the time. The browser does this itself when that control had focus; Safari does not focus a button that is tapped, so the script does it there. A dialog that a page opens outside a click (after an `await`, from a timer) goes back to whatever had focus before it.
- A link to a page (`/…` or `http…`) followed inside any dialog closes that dialog, so Back never returns to an open overlay.
- Styling is by class only, so the style guide draws each one open as a plain `<div>` with the same classes.

### 8.10 Motion, nav, ribbon, photo helper

```js
JT.ui.reveal(root = document)       // watches .reveal and [data-reveal] under root (6.13); called by upgrade()
JT.ui.isDarkPhoto(img)              // Promise<boolean>: after the image loads, draw its bottom fifth into a small canvas
                                    // and resolve true when the mean luminance is under about 0.2. false on any error.
```
- **Reveal:** a block is hidden and then revealed only when the script is running, motion is welcome, the browser has `IntersectionObserver`, and the block starts below the fold. Otherwise it is simply there. Each block is revealed once.
- **View transitions:** on `pointerdown` / `click` of a `.card__link`, `vt-photo` comes off any element that has it and goes on that card's `.bay__plate`.
- **Current nav item:** section 7, on load.
- **The header has no scrolled state.** It is opaque from the start.
- **Preview ribbon** (only when `JT.isLocal`; never drawn on the live site), appended to `<body>`:

```html
<details class="preview-ribbon" data-preview-ribbon>
  <summary>Preview · <b>{label of JT.preview}</b> <span>{JT.previewNote}</span></summary>
  <nav aria-label="Preview data">
    <a href="/inventory/?tab=lease&preview=demo" aria-current="true">Sample cars</a>
    <a href="/inventory/?tab=lease&preview=bare">No photos</a>
    <a href="/inventory/?tab=lease&preview=empty">Empty</a>
    <a href="/inventory/?tab=lease&preview=baked">New cars</a>
    <a href="/inventory/?tab=lease&preview=live">Live sheet</a>
  </nav>
</details>
```
  Each link is the current address with only `preview` changed: the path, the other query parameters and the hash are kept. `aria-current="true"` on the current mode only. The `<span>` is there only when `JT.previewNote` is set. It is a small chip, collapsed by default; open or closed is remembered in `localStorage['jt.ribbon']`. It is drawn again when `JT.ready` resolves and on `JT.onChange`. While it is on the page `<html>` carries `has-ribbon`, which gives the footer 44px more bottom padding so the chip never sits on the footer's last line.

### 8.11 Clips (`assets/js/watch.js`, `assets/css/watch.css`)

Short vertical videos of the cars on the floor: a row on the home page, a button and a slide in the photo stage on the car page, a badge on the card, and one full-screen viewer. **The feature is dormant until a car has a clip**: with none, no page fetches `watch.js`, `watch.css`, any poster or any video, the home section stays `hidden` (no height), and every card and every car page's stage is unchanged. A sold car's clip is dormant the same way on its own page.

**Data (jt.js).** A baked entry may carry `video:"<stem>.mp4"`; the files are `vid/<stem>.mp4` and its poster `vid/<stem>.jpg` (clip spec: README, checked by `tools/check.js` through `tools/lib/mp4.js`). The field rides through `fromBaked`, `mergeBaked` (a sheet row takes the clip of the baked entry it is matched to, by name or by its Photos cell) and `finalize`, like `focus` and `featured`, and is part of the change signature. Next to it an entry may carry `silent:true`: the clip has no sound track (`tools/video.js` prints the flag for such a clip, and `tools/check.js` fails when the flag and the file disagree, or when a car without a clip says it). It travels with the clip and only with it (a row that shares another row's photos but not its clip is not silent, and neither is a car with no clip), through the same three steps and the sample-cars path, and is part of the change signature too. On a car it is `car.silent`, always a boolean.

```js
JT.clip(car)          // { src: '/vid/<stem>.mp4', poster: '/vid/<stem>.jpg', silent }, or null (no clip, or not a plain *.mp4 file name).
                      // silent: true when the entry says silent:true (no sound track), otherwise false.
                      // In the local sample-cars preview the folder is /_preview/vid/ (the test clips).
JT.watchList(cars)    // the cars the clips show, a new array: every car with a clip that is not sold, flagged (featured) cars
                      // first, then by status (available, coming soon, deposit pending), lowest price first, then list order
JT.loadScript(src)    // Promise<boolean>; a file already asked for is not asked for again (a failed one may be retried)
JT.loadStyle(href)    // the same for a stylesheet
JT.ui.loadWatch()     // Promise<JT.watch | null>: loads watch.css and watch.js (both stamped ?v= by the build) once
```

A page calls `JT.ui.loadWatch()` only when it has something to show (`home.js`: `JT.watchList` is not empty; `car.js`: this car has a clip and is not sold, and again when its video slide is tapped), and again on `JT.onChange`. Then:

```js
JT.watch.rail(section, cars)   // fills [data-watch-row] inside section with a tile per car and un-hides it; [] hides it again
JT.watch.button(gallery, car)  // puts "Watch video" over the top right corner of the car page's stage; null (or a sold car) removes it
JT.watch.open(slug)            // opens the viewer on JT.watchList(JT.inventory()), at that car; true when it opened
JT.watch.sync()                // remakes an open viewer's slides when the list changed (watch.js runs it from JT.onChange)
```

**A tile** (home row; a swipe on a phone at about 62% of the screen, 280px at most; four across from 768px, five from 1100px):

```html
<li class="home-watch__item">
  <button class="clip" type="button" data-watch-open="{slug}" aria-label="Watch the {car} video">
    <span class="clip-frame"><img class="clip__poster" src="{poster}" alt="" loading="lazy" decoding="async">
      <video class="clip__video" …></video><span class="clip__play" aria-hidden="true">{play}</span></span>
    <span class="clip__name">{car}</span>
    <span class="clip__line">{JT.ui.priceLine(car, { short: true }), numerals in .num}</span>
  </button>
</li>
```

The frame is 9:16 through `padding-top`, never through a flex or grid item's own `aspect-ratio` (the Safari card bug, 6.5). The tile most in view (60% or more of it on screen, the first one on a tie) plays, muted and inline, up to three passes, then rests on its play glyph; it starts again when it comes back into view. Every other tile shows its poster and holds no source. With reduced motion, or `navigator.connection.saveData`, the row shows posters only. A tap opens the viewer at that car.

**The car page button:** `<button class="btn btn--secondary btn--sm watch-open" data-watch-car data-watch-open="{slug}">{play} Watch video</button>`, the first child of `[data-car-gallery]`, absolutely placed over the stage's top right corner (the counter is top left, the arrows at the sides; the phone text bar is at the bottom of the screen). Keyboard order: after the back link, before the stage. It stays when the stage has the video slide too.

**The car page's video slide.** When the car has a clip, is not sold (the button's rule) and has at least one photo, `car.js` puts one more slide on its stage, last, after every photo (Jude, Dec 16 2026: buyers swipe through all the photos, then get the video). With no photo the stage stays the "Photos coming" one. `car.js` draws it itself, so it never waits for `watch.js` or `watch.css` (its style is in `car.css`):

```html
<button class="car-slide car-slide--clip" type="button" data-car-video aria-label="Watch the {car} video">
  <span class="bay__plate car-clip" style="--ar:0.8000">
    <img class="car-clip__poster" src="{poster}" alt="" loading="lazy" decoding="async">   <!-- no loading="lazy" when it shows without a swipe -->
    <span class="clip__play" aria-hidden="true">{play, as on the tiles}</span>
  </span>
</button>
```

- **No words on it** and nothing plays on the stage: the poster, cropped to fill its plate (`object-fit: cover`, centred), and a play mark in the middle: the tiles' glyph (`.clip__play`) at 64px with a hairline edge, so the slide reads as a video at a glance. (The home tiles keep 36px; the strip's video thumbnail uses 20px.) The plate is the bay's own (6.4), so the poster stands exactly where a 4:5 photo would, top feathered into the wall, dimmed like a photo when the lamp is low.
- **A tap, a click, Enter or Space** calls `JT.ui.loadWatch()` (after `JT.ready`) and then `JT.watch.open(slug)`, so a tap that comes before `watch.js` has loaded waits for it (and does nothing if the clip has gone meanwhile). The slide takes focus first, so the viewer gives focus back to it when it closes (Safari does not focus a tapped button). It never opens the lightbox and never carries `data-watch-open` (only `watch.js` writes that hook).
- **Shape:** the stage's shape logic counts it as a photo of ratio 0.8 (4:5). On a phone the stage takes that shape on it, as for any photo; on the wide stage it is a tall photo, so it stands beside a tall neighbour (a pair view) or alone in the frame.
- **Counting:** it is a slide like the others: the counter (`2 / 4`), the segments, the arrows, ArrowLeft / ArrowRight, the tab order (only what is on the stage takes a Tab), the hand-off of focus, the preloading of neighbours (its poster too) and the phone / wide switch all include it. The wide stage's strip gives it a thumbnail: `<button class="bay bay--{tone} car-thumb car-thumb--clip" data-car-go="{slide}" style="--ar:0.8000" aria-label="Video">` with the same plate and a small glyph.
- **Photos keep their own numbers:** alt text and thumbnail labels say `photo {i} of {n}` with n the number of photos, the lightbox gets the photos alone, and `data-car-open` is a photo number. The lightbox's `onClose` index is a photo number too, and the stage maps it back to that photo's slide. "All N photos" is photos only. `car.js` keeps the order in `g.order` (`orderOf`, `stageAt`, both tested by `tools/test.js`).
- **When the list changes** (the sheet arrives, the clip comes or goes, the car sells), the stage is drawn again (its key includes the clip) and the visitor stays on the photo they were on; on the video slide when it goes, on the photo that took its place. A slide that had focus gives it to the slide the visitor is then on.
- The floor's reflection never shows under it. A poster that fails is removed (`car.js`); the plate keeps its size and tone.
- Before the sheet is in (`JT.ready`), the built-in list decides where the slide stands, like everything else drawn early, so nothing moves when the sheet confirms it. Until then its poster waits in `data-src` (stage and thumbnail) and a tap waits for `JT.ready` before it loads `watch.js`: a car the sheet has since marked sold loses the slide having fetched no poster and no watch file.

**The viewer** is `<dialog class="watch" data-watch aria-label="Videos">`, built once, opened with `JT.ui.openDialog` (8.9: `has-modal`, focus return to the tile or button, Escape). Inside: the top bar, as wide as the clip's column (`[data-watch-pause]` "Pause", `[data-watch-sound]` "Sound", `[data-close]` "Close", each in its own fixed column of a grid, so Pause and Close never move when Sound is hidden), `.watch__steps` with `[data-watch-prev]` "Previous video" and `[data-watch-next]` "Next video" (displayed only with `(hover: hover) and (pointer: fine)`, hidden with one clip), `[data-watch-track]` (`tabindex="-1" autofocus`, so first focus is the strip and Space is free for play), and a visually hidden live region `[data-watch-status]` that says "Saved to your garage" / "Removed from your garage" (the page's toast is behind the dialog). The track is a vertical scroll-snap strip, one slide per car (`scroll-snap-stop: always`), so a finger swipe moves one car natively:

```html
<section class="watch__slide" aria-label="{car}">
  <div class="watch__col">                                     <!-- the whole slide on a phone; a 9:16 column on a wide screen -->
    <div class="watch__media clip-frame"><img class="clip__poster" …><video class="clip__video" …></video>
      <span class="clip__play watch__play" aria-hidden="true">{play}</span></div>
    <div class="watch__bar" aria-hidden="true"><i></i></div>     <!-- progress: scaleX(currentTime / duration) -->
    <div class="watch__info">
      <p class="watch__name">{car}</p>
      [<p class="watch__status">{badgeHTML(car, { chip: true })}</p>   only when the status is not AVAILABLE]
      <p class="watch__price">{priceLine(car, { short: true })}</p>
      <div class="watch__actions">
        <a class="btn btn--primary btn--sm watch__ask" href="{sms}" data-text-car="{slug}">{text} {carCta(car).label}</a>
        <a class="btn btn--secondary btn--sm watch__more" href="{JT.carUrl(car)}">View details</a>
        <button class="icon-btn watch__save" type="button" data-garage-toggle="{slug}" aria-pressed="…" aria-label="Save {car} to your garage">{save}</button>
      </div>
    </div>
  </div>
</section>
```

- **Moving:** a swipe (it counts once the strip rests on a slide, so a drag past halfway and back does not restart the clip); ArrowDown / PageDown and ArrowUp / PageUp; the two buttons. It wraps both ways; the step from the last clip to the first is made at once, others scroll smoothly when motion is welcome. When a clip ends the next one comes in (not with reduced motion: the clip then waits on its play glyph). After one full pass through the list, and at least three clips (one clip plays three times), the viewer rests on its play glyph: nothing loops for good. A tap, Pause, Space or a step starts it again.
- **Focus:** when the slide on show changes, focus on one of the old slide's controls moves to the same control on the new slide (or to the strip), so the keys keep working. The keys are listened for on the document while the viewer is open, and ignored when another dialog (the text sheet) is over it.
- **The list changes while it is open** (the sheet arrives, a car sells or leaves): `JT.watch.sync()`, run from `JT.onChange`, makes the slides again on the same car, or the one that took its place, and closes the viewer when no car with a clip is left.
- **Playing:** the slide on show plays; every other slide is paused and `inert`. A tap on the picture, the Pause button, or Space (when focus is not on a button), pauses and plays. M turns the sound on and off. The sound starts off, holds while the viewer is open and goes back off when it closes. The tap (or M) that turns the sound on also plays and at once pauses every other clip in the viewer that has sound, unmuted, because Safari allows sound per video and only from a tap; so the next clip keeps the sound. A text control in the viewer stops the clip (the text sheet opens over the viewer at a desk; a phone goes to Messages).
- **A clip with no sound** (`silent:true`): while it is on show the Sound button is `hidden` (not focusable, not announced), M does nothing, and the clip is never unmuted. The viewer keeps the visitor's sound choice across it, as across any clip, and the button comes back in that state on the next clip with sound. If the button had focus as it hides, focus moves to Pause. Opened on a silent clip, the button is hidden before the viewer shows; with one clip only and it silent, it never appears.
- **Words over the picture** sit on a dark wash (`.watch__media::after`) with a text shadow, so they read over any footage. The text control and the save button are the shared hooks (7, 8.4, 8.7); the save button's pressed state and the live region are its feedback (a toast would be behind the dialog).
- **Size:** `100vh`, then `100dvh` where known; the top bar, the bar and the words keep inside the safe areas. Nothing overflows sideways at 320px.
- **Closing** (the button, Escape, a link followed): every clip stops and gives back its source, the slides are removed, and the home row may play again.

**Media rules**, for every `<video>` here: `muted` and `playsinline` set as attributes and properties (plus `webkit-playsinline`) before it has a source; no `controls`; `preload="none"`; `disablepictureinpicture`, `disableremoteplayback`; the poster set; `object-fit: cover`; `aria-hidden="true"` and out of the tab order (the button or slide around it carries the words). The source is in `data-watch-src` and goes into `src` only for the tile or slide on show, and in the viewer the next slide (`preload="auto"`); any other video has `src` removed and `load()` called, so a phone holds two decoders at most. One video plays on the page at a time. `visibilitychange` to hidden pauses all of them. Every `play()` promise is handled: a refusal with sound (`NotAllowedError`) falls back to muted (and the sound button shows off); any other failure leaves the sound as it is; a refusal muted (Low Power Mode, autoplay blocked) leaves the poster and the play glyph, and a tap plays. A clip that fails (`error`) keeps its poster, hides its glyph in the viewer and never stops a move to the next clip; a poster that fails is removed and the frame keeps its size and tone (the car page's video slide: its plate). The stage's video slide holds no `<video>` at all.

## 9. Do and do not

**Do**
- Reserve every photo's space from `JT.photo()` sizes (`width`, `height`, `--ar`). Nothing may jump when data or an image arrives.
- Load the first screen's photos eagerly and everything else `loading="lazy" decoding="async"`.
- Use state-aware words everywhere (sold, coming soon, deposit pending, numbers not posted): COPY.md has each line.
- Hide any computed line that would read zero (`hidden`), and never type a number that the data should supply.
- Keep every tap target at least 44px tall and every informational label at least 12px.
- Use `svh` (with a `vh` line before it) for anything sized to the screen.
- Test pages at 360, 390 and 1440 wide, with `?preview=empty`, `?preview=demo` and `?preview=bare`.

**Do not**
- Do not restyle a shared class from a page file, and do not copy a shared rule into a page file to change it.
- Do not put a price, a count or a car name in static HTML.
- Do not set car names in Michroma. Do not use green anywhere but the Available dot, and do not add a second accent.
- Do not crop a car photo sideways, and do not show one without its bay.
- Do not use lot, bay or stock numbers.
- Do not add `filter: blur`, `backdrop-filter`, CSS nesting, `@import` or another web font.
- Do not round corners. The one exception is the home carousel's bays (`.home-reel .home-bay`, 14px, home page only), because the owner asked for it.
- Do not leave anything looping. A loop a page needs (the home carousel: one car every 3.5s, sliding sideways; arrows `[data-home-prev]` / `[data-home-next]` only from 900px with a fine pointer; swipe and the Arrow keys move one car; `[data-home-reel]` is the row) runs only when motion is allowed, and stops while its element is off screen or the tab is hidden. It also carries a 44px Pause toggle (`aria-pressed`), stops for good on a touch or pen press in the stage, and stops after one full pass (WCAG 2.2.2). The clips row (8.11) plays only the tile in view, muted, for three passes at most, never with reduced motion, and a tap on it opens the viewer, where the Pause button stops any clip and the clips rest after one pass.
- Do not nest a button inside a link (the card shows the pattern: stretched link plus a sibling button).
- Do not write "check back", a testimonial, or a statistic that is not computed from the data on screen.
- Do not use `--c-silver-4` for words.
