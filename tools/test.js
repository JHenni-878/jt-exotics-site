#!/usr/bin/env node
/* Unit tests for the data rules in assets/js/jt.js, and for the car page stage's plan and markup in
 * assets/js/car.js. Run: node tools/test.js
 * No dependencies. Exits 1 on the first failing group so a broken rule never ships quietly. */
'use strict';
const assert = require('assert');
const path = require('path');

globalThis.JT_BAKED = [];
/* Measured sizes for the stage tests' photos (a wide one and two tall ones); no other test uses these names. */
globalThis.JT_PHOTO_META = { 'stw-1.jpg': [1500, 1000, 960, 640], 'stt-1.jpg': [800, 1000, 720, 900], 'stt-2.jpg': [750, 1000, 720, 960] };
const JT = require(path.join(__dirname, '..', 'assets', 'js', 'jt.js'));
const _ = JT._;
const stageKit = require(path.join(__dirname, '..', 'assets', 'js', 'car.js'));
const stage = stageKit(JT), VIDEO = stageKit.VIDEO;

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; }
  catch (e) { failed++; console.error('✗ ' + name + '\n    ' + String(e && e.message || e).split('\n').join('\n    ')); }
}
const eq = assert.deepStrictEqual;

const HEAD = 'Status,Car,Down,Monthly,Term,Miles,City,Photos,Notes,Sale';
const build = (csv, baked) => _.finalize(_.mergeBaked(_.parseSheet(csv), baked || []));

/* ---------------------------------------------------------------- CSV */
test('csv: plain rows', () => eq(_.parseCSV('a,b,c\n1,2,3'), [['a', 'b', 'c'], ['1', '2', '3']]));
test('csv: quoted fields with commas, quotes and newlines', () => {
  eq(_.parseCSV('"a,1","say ""hi""","line1\nline2"\nx,y,z'), [['a,1', 'say "hi"', 'line1\nline2'], ['x', 'y', 'z']]);
});
test('csv: CRLF, trailing newline, blank lines and BOM', () => {
  eq(_.parseCSV('﻿a,b\r\n\r\n1,2\r\n,\r\n3,4\r\n'), [['a', 'b'], ['1', '2'], ['3', '4']]);
});
test('csv: empty and whitespace-only input', () => { eq(_.parseCSV(''), []); eq(_.parseCSV('\n \n'), []); eq(_.parseCSV(null), []); });
test('csv: keeps empty cells in position', () => eq(_.parseCSV('a,,c,\n'), [['a', '', 'c', '']]));

/* -------------------------------------------------------------- sheet */
test('sheet: header only means an empty lot, not a failure', () => {
  eq(_.parseSheet(HEAD), []);
  eq(_.parseSheet(HEAD + '\r\n'), []);
  eq(_.parseSheet('"Status","Car","Down","Monthly","Term","Miles","City","Photos","Notes","Sale"\n'), []);
});
test('sheet: not our sheet returns null (so the next source is tried)', () => {
  eq(_.parseSheet(''), null);
  eq(_.parseSheet('<!DOCTYPE html><html><body>Sign in</body></html>'), null);
  eq(_.parseSheet('Name,Price\nX,1'), null);
  eq(_.parseSheet(undefined), null);
});
test('sheet: maps a row, trims, upper-cases status, defaults', () => {
  const rows = _.parseSheet(HEAD + '\n available , 2023 BMW M4 CSL ,25750,3300,6 or 12 months,"3,578","Miami, FL",,Clean title,119995\n,2020 Test Car,,,,,,,,');
  eq(rows.length, 2);
  eq(rows[0].status, 'AVAILABLE'); eq(rows[0].car, '2023 BMW M4 CSL'); eq(rows[0].down, '25750'); eq(rows[0].monthly, '3300');
  eq(rows[0].miles, '3,578'); eq(rows[0].city, 'Miami, FL'); eq(rows[0].note, 'Clean title'); eq(rows[0].salePrice, '119995');
  eq(rows[0].sale, false); eq(rows[0].order, 0);
  eq(rows[1].status, 'AVAILABLE'); eq(rows[1].term, 'Flexible — ask'); eq(rows[1].order, 1);
});
test('sheet: rows without a car name are dropped; columns may be reordered or missing', () => {
  const rows = _.parseSheet('Car,Status,Down\n,SOLD,1\nA Car,sold,5000\n');
  eq(rows.length, 1); eq(rows[0].car, 'A Car'); eq(rows[0].status, 'SOLD'); eq(rows[0].monthly, ''); eq(rows[0].salePrice, '');
});
test('sheet: "For sale" term marks a sale-only car, any case', () => {
  const rows = _.parseSheet(HEAD + '\nAVAILABLE,Car A,160000,,for sale,,,,,\nAVAILABLE,Car B,160000,,For Sale · Cash,,,,,\nAVAILABLE,Car C,1,2,Not for sale,,,,,');
  eq(rows.map(r => r.sale), [true, true, false]);
});
test('sheet: short rows do not throw', () => {
  const rows = _.parseSheet(HEAD + '\nAVAILABLE,Short Car');
  eq(rows[0].car, 'Short Car'); eq(rows[0].note, '');
});

/* -------------------------------------------------------------- money */
test('money: parse', () => {
  eq(_.parseMoney('24995'), 24995); eq(_.parseMoney('$24,995'), 24995); eq(_.parseMoney('24,995.00'), 24995);
  eq(_.parseMoney(' 3300 '), 3300); eq(_.parseMoney(3300), 3300); eq(_.parseMoney('25k'), 25000); eq(_.parseMoney('2.5K'), 2500);
  eq(_.parseMoney(''), null); eq(_.parseMoney(null), null); eq(_.parseMoney(undefined), null); eq(_.parseMoney('0'), null);
  eq(_.parseMoney('Call'), null); eq(_.parseMoney('$2,400/mo'), 2400);
});
test('money: display', () => {
  eq(JT.money(25750), '$25,750'); eq(JT.money('119995'), '$119,995'); eq(JT.money(''), 'Ask'); eq(JT.money(null), 'Ask');
  eq(JT.money('0'), 'Ask'); eq(JT.money('Call'), 'Call'); eq(JT.money('$1,000'), '$1,000');
});

/* --------------------------------------------------------------- kind */
const one = (csvRow, baked) => build(HEAD + '\n' + csvRow, baked)[0];
test('kind: lease, both, sale, soon, sold', () => {
  eq(one('AVAILABLE,A,10000,2000,6 months,,,,,').kind, 'lease');
  eq(one('AVAILABLE,A,10000,2000,6 months,,,,,99000').kind, 'both');
  eq(one('AVAILABLE,A,160000,,For sale,,,,,').kind, 'sale');
  eq(one('AVAILABLE,A,160000,,For sale,,,,,160000').kind, 'sale');
  eq(one('COMING SOON,A,10000,2000,,,,,,').kind, 'soon');
  eq(one('AVAILABLE,A,,,,,,,,').kind, 'soon');
  eq(one('AVAILABLE,A,0,0,,,,,,').kind, 'soon');
  eq(one('SOLD,A,10000,2000,,,,a-1.jpg,,').kind, 'sold');
  eq(one('SOLD,A,160000,,For sale,,,a-1.jpg,,').kind, 'sold');
  eq(one('PENDING,A,10000,2000,,,,,,').kind, 'lease');
  eq(one('AVAILABLE,A,,2000,,,,,,').kind, 'lease');
});
test('status: labels, tones and unknown statuses', () => {
  eq(JT.statusLabel(one('PENDING,A,1,1,,,,,,')), 'Deposit Pending');
  eq(JT.statusLabel(one('coming soon,A,,,,,,,,')), 'Coming Soon');
  eq(JT.statusLabel(one('on hold,A,1,1,,,,,,')), 'On Hold');
  eq(JT.statusTone(one('on hold,A,1,1,,,,,,')), 'other');
  eq(JT.statusTone(one('SOLD,A,1,1,,,,a-1.jpg,,')), 'sold');
  eq(one('on hold,A,1000,100,,,,,,').kind, 'lease');
});

/* -------------------------------------------------------------- slugs */
test('slug: basic', () => {
  eq(_.slugify('2023 BMW M4 CSL'), '2023-bmw-m4-csl');
  eq(_.slugify('  2021 Rolls-Royce Cullinan (Black Badge) '), '2021-rolls-royce-cullinan-black-badge');
  eq(_.slugify('Lamborghini Huracán EVO'), 'lamborghini-huracan-evo');
  eq(_.slugify('Mercedes-AMG G63 & S580'), 'mercedes-amg-g63-and-s580');
  eq(_.slugify(''), 'car'); eq(_.slugify('!!!'), 'car');
});
test('slug: photo stem', () => {
  eq(_.photoStem('urusw-1.jpg'), 'urusw'); eq(_.photoStem('m4csl-12.JPG'), 'm4csl'); eq(_.photoStem('g63.jpg'), 'g63'); eq(_.photoStem(''), 'car');
});
test('slug: same-name cars stay unique and stable', () => {
  const baked = [{ car: '2022 Lamborghini Urus', photos: ['urus-1.jpg'] }, { car: '2022 Lamborghini Urus', photos: ['urusb-1.jpg'] }];
  const cars = build(HEAD + '\nSOLD,2022 Lamborghini Urus,1,1,,,,,,\nAVAILABLE,2022 Lamborghini Urus,2,2,,,,"urusw-1.jpg, urusw-2.jpg",,\nAVAILABLE,2022 Lamborghini Urus,3,3,,,,,,', baked);
  eq(cars.map(c => c.slug), ['2022-lamborghini-urus', '2022-lamborghini-urus-urusw', '2022-lamborghini-urus-2']);
  eq(cars[1].photos, ['urusw-1.jpg', 'urusw-2.jpg']); eq(cars[1].photosFromCell, true);
});
test('slug: explicit baked slug wins and is reserved', () => {
  const baked = [{ car: 'Car A', photos: ['a-1.jpg'], slug: 'the-a' }, { car: 'The A', photos: ['x-1.jpg'] }];
  const cars = build(HEAD + '\nAVAILABLE,The A,1,1,,,,,,\nAVAILABLE,Car A,1,1,,,,,,', baked);
  eq(cars.map(c => c.slug), ['the-a-2', 'the-a']);
});
test('slug: every slug unique on a messy list', () => {
  const rows = []; for (let i = 0; i < 30; i++) rows.push('AVAILABLE,' + ['Same Car', 'same car', 'Same  Car!', 'Other'][i % 4] + ',1,1,,,,,,');
  const cars = build(HEAD + '\n' + rows.join('\n'));
  eq(new Set(cars.map(c => c.slug)).size, cars.length);
});

/* ------------------------------------------------------------- photos */
test('photos: baked photos join by name, any case', () => {
  const baked = [{ car: '2023 BMW M4 CSL', photos: ['m4csl-1.jpg', 'm4csl-2.jpg'], focus: '50% 60%', featured: true }];
  const c = one('AVAILABLE,2023 bmw m4 csl,1,1,,,,,,', baked);
  eq(c.photos, ['m4csl-1.jpg', 'm4csl-2.jpg']); eq(c.focus, '50% 60%'); eq(c.featured, true); eq(c.photosFromCell, false);
});
test('photos: a Photos cell overrides the baked list', () => {
  const baked = [{ car: 'Car', photos: ['old-1.jpg'] }];
  eq(one('AVAILABLE,Car,1,1,,,,"new-1.jpg , new-2.jpg,",,', baked).photos, ['new-1.jpg', 'new-2.jpg']);
});
test('photos: same-name rows take baked entries in order and never share one by accident', () => {
  const baked = [{ car: 'Twin', photos: ['a-1.jpg'] }, { car: 'Twin', photos: ['b-1.jpg'] }];
  let cars = build(HEAD + '\nAVAILABLE,Twin,1,1,,,,,,\nAVAILABLE,Twin,2,2,,,,,,', baked);
  eq(cars.map(c => c.photos[0]), ['a-1.jpg', 'b-1.jpg']);
  cars = build(HEAD + '\nAVAILABLE,Twin,1,1,,,,a-1.jpg,,\nAVAILABLE,Twin,2,2,,,,,,', baked);
  eq(cars.map(c => c.photos[0]), ['a-1.jpg', 'b-1.jpg']);
  cars = build(HEAD + '\nAVAILABLE,Twin,1,1,,,,,,\nAVAILABLE,Twin,2,2,,,,a-1.jpg,,', baked);
  eq(cars.map(c => c.photos[0]), ['b-1.jpg', 'a-1.jpg']);
  cars = build(HEAD + '\nAVAILABLE,Twin,1,1,,,,,,\nAVAILABLE,Twin,2,2,,,,,,\nAVAILABLE,Twin,3,3,,,,,,', baked);
  eq(cars.map(c => c.photos[0]), ['a-1.jpg', 'b-1.jpg', 'a-1.jpg']);
});
test('photos: a car that is not baked has no photos and still lists', () => {
  const c = one('AVAILABLE,Brand New Car,5000,900,,,,,,', [{ car: 'Other', photos: ['o-1.jpg'] }]);
  eq(c.photos, []); eq(c.kind, 'lease'); eq(c.slug, 'brand-new-car');
});
test('photos: a sold car with no photos is not listed at all; with photos it is', () => {
  eq(build(HEAD + '\nSOLD,Old Car,1,1,,,,,,').length, 0);
  eq(build(HEAD + '\nsold,Old Car,1,1,,,,,,\nAVAILABLE,New Car,2,2,,,,,,').map(c => c.car), ['New Car']);
  eq(build(HEAD + '\nSOLD,Old Car,1,1,,,,,,', [{ car: 'Old Car', photos: ['o-1.jpg'] }]).map(c => c.kind), ['sold']);
  eq(build(HEAD + '\nSOLD,Old Car,1,1,,,,o-1.jpg,,').length, 1);
  eq(JT.counts(build(HEAD + '\nSOLD,A,1,1,,,,,,\nSOLD,B,1,1,,,,,,\nPENDING,C,1,1,,,,,,')), { all: 1, both: 0, lease: 1, sale: 0, soon: 0, sold: 0 });
  eq(_.finalize(_.fromBaked([{ status: 'SOLD', car: 'Baked Sold', photos: [] }, { status: 'SOLD', car: 'Baked Sold 2', photos: ['b-1.jpg'] }])).map(c => c.car), ['Baked Sold 2']);
});
test('photos: a Photos cell that names files the site does not have is ignored, name by name', () => {
  const have = { 'urus-1.jpg': 1, 'urus-2.jpg': 1, 'g63-1.jpg': 1 };
  const knows = f => /^https?:\/\//i.test(f) || Object.prototype.hasOwnProperty.call(have, f);
  const baked = [{ car: '2022 Lamborghini Urus', photos: ['urus-1.jpg', 'urus-2.jpg'] }];
  const run = csv => _.finalize(_.mergeBaked(_.parseSheet(HEAD + '\n' + csv), baked, knows));
  // a parked sold row whose cell names photos that were never uploaded: gone, and it does not borrow the baked set
  eq(run('SOLD,2022 Lamborghini Urus,20000,4000,12 months,,,"urusw-1.jpg, urusw-2.jpg",,'), []);
  // the same stale cell on a car that is on the floor: listed, with no photos (the page draws "Photos coming")
  const stale = run('AVAILABLE,2022 Lamborghini Urus,20000,4000,12 months,,,"urusw-1.jpg, urusw-2.jpg",,');
  eq(stale.length, 1); eq(stale[0].photos, []); eq(stale[0].photosFromCell, true);
  // known names stay, unknown names fall out, order kept; a full web address is trusted
  const mixed = run('AVAILABLE,2021 Mercedes-AMG G63,15000,3500,12 months,,,"g63-1.jpg, missing.jpg, https://example.com/a.jpg",,');
  eq(mixed[0].photos, ['g63-1.jpg', 'https://example.com/a.jpg']);
  // a row without a cell still takes the baked photos by name, whatever the site knows
  eq(run('AVAILABLE,2022 Lamborghini Urus,20000,4000,12 months,,,,,')[0].photos, ['urus-1.jpg', 'urus-2.jpg']);
  // without the check (node, tests, tools) nothing is filtered
  eq(_.finalize(_.mergeBaked(_.parseSheet(HEAD + '\nSOLD,2022 Lamborghini Urus,1,1,,,,"urusw-1.jpg",,'), baked))[0].photos, ['urusw-1.jpg']);
});
test('photos: when a name has fewer photo sets than rows, the unsold rows get them', () => {
  const baked = [{ car: 'G63', photos: ['new-1.jpg'], featured: true }];
  // an old row parked as SOLD sits above the new listing of the same name: the new car keeps its photos, the old row vanishes
  let cars = build(HEAD + '\nSOLD,G63,1,1,,,,,,\nAVAILABLE,G63,2,2,,,,,,', baked);
  eq(cars.map(c => [c.status, c.photos[0], c.slug, c.featured]), [['AVAILABLE', 'new-1.jpg', 'g63', true]]);
  cars = build(HEAD + '\nSOLD,G63,1,1,,,,,,\nSOLD,G63,1,1,,,,,,\nPENDING,G63,2,2,,,,,,\nAVAILABLE,G63,3,3,,,,,,', baked);
  eq(cars.map(c => [c.status, c.photos[0]]), [['PENDING', 'new-1.jpg'], ['AVAILABLE', 'new-1.jpg']]);
  // enough sets for everyone: plain sheet order, so a sold car keeps its own photos
  const two = [{ car: 'G63', photos: ['old-1.jpg'] }, { car: 'G63', photos: ['new-1.jpg'] }];
  cars = build(HEAD + '\nSOLD,G63,1,1,,,,,,\nAVAILABLE,G63,2,2,,,,,,', two);
  eq(cars.map(c => [c.status, c.photos[0]]), [['SOLD', 'old-1.jpg'], ['AVAILABLE', 'new-1.jpg']]);
  // a sold row never borrows a set that a Photos cell already points at
  cars = build(HEAD + '\nSOLD,G63,1,1,,,,,,\nAVAILABLE,G63,2,2,,,,new-1.jpg,,', baked);
  eq(cars.map(c => [c.status, c.photos[0]]), [['AVAILABLE', 'new-1.jpg']]);
});
test('baked: fromBaked reads the documented entry shapes', () => {
  const cars = _.finalize(_.fromBaked([
    { status: 'AVAILABLE', car: '2023 BMW M4 CSL', down: 25750, monthly: 3300, salePrice: 119995, term: '6 or 12 months · Lease to own', miles: '3,578', city: 'Miami, FL', photos: ['m4csl-1.jpg'], note: 'n' },
    { status: 'AVAILABLE', car: 'Sale Car', sale: true, down: 160000, monthly: '', term: 'For sale', photos: [] },
    { car: 'Bare' }, null, { car: '  ' }
  ]));
  eq(cars.length, 3);
  eq([cars[0].kind, cars[0].downNum, cars[0].moNum, cars[0].saleNum], ['both', 25750, 3300, 119995]);
  eq([cars[1].kind, cars[1].downNum, cars[1].moNum], ['sale', 160000, null]);
  eq([cars[2].kind, cars[2].status, cars[2].term], ['soon', 'AVAILABLE', 'Flexible — ask']);
});

/* -------------------------------------------------------------- clips */
test('clips: the video field rides through fromBaked and finalize, trimmed; absent means none', () => {
  const cars = _.finalize(_.fromBaked([
    { car: 'With Clip', photos: ['w-1.jpg'], video: ' wclip.mp4 ' },
    { car: 'No Clip', photos: ['n-1.jpg'] },
    { car: 'Null Clip', photos: ['x-1.jpg'], video: null }
  ]));
  eq(cars.map(c => c.video), ['wclip.mp4', '', '']);
});
test('clips: a sheet row matched by name keeps its baked clip; an unbaked row has none', () => {
  const baked = [{ car: '2023 BMW M4 CSL', photos: ['m4csl-1.jpg'], video: 'm4csl.mp4' }];
  const cars = build(HEAD + '\nAVAILABLE,2023 bmw m4 csl,1,1,,,,,,\nAVAILABLE,Brand New Car,2,2,,,,,,', baked);
  eq(cars.map(c => [c.car, c.video]), [['2023 bmw m4 csl', 'm4csl.mp4'], ['Brand New Car', '']]);
});
test('clips: same-name rows matched by their Photos cell each keep their own clip', () => {
  const baked = [{ car: 'Twin', photos: ['a-1.jpg'], video: 'a.mp4' }, { car: 'Twin', photos: ['b-1.jpg'], video: 'b.mp4' }];
  let cars = build(HEAD + '\nAVAILABLE,Twin,1,1,,,,b-1.jpg,,\nAVAILABLE,Twin,2,2,,,,a-1.jpg,,', baked);
  eq(cars.map(c => [c.photos[0], c.video]), [['b-1.jpg', 'b.mp4'], ['a-1.jpg', 'a.mp4']]);
  // a Photos cell that matches no baked entry: the row has photos of its own and no clip
  cars = build(HEAD + '\nAVAILABLE,Twin,1,1,,,,c-1.jpg,,', baked);
  eq(cars.map(c => [c.photos[0], c.video]), [['c-1.jpg', '']]);
});
test('clips: two unsold rows sharing one baked set share its photos, but only the first keeps the clip', () => {
  const baked = [{ car: 'Urus', photos: ['u-1.jpg'], video: 'u.mp4' }];
  const cars = build(HEAD + '\nAVAILABLE,Urus,1,1,,,,,,\nPENDING,Urus,2,2,,,,,,', baked);
  eq(cars.map(c => [c.photos[0], c.video]), [['u-1.jpg', 'u.mp4'], ['u-1.jpg', '']]);
  eq(JT.watchList(cars).length, 1);
});
test('clips: the feed lists cars with a clip that are not sold, flagged first, then status, then price', () => {
  const cars = _.finalize(_.fromBaked([
    { status: 'AVAILABLE', car: 'Pricey', down: 50000, monthly: 5000, photos: ['p-1.jpg'], video: 'p.mp4' },
    { status: 'SOLD', car: 'Gone', down: 1000, monthly: 100, photos: ['g-1.jpg'], video: 'g.mp4' },
    { status: 'AVAILABLE', car: 'Cheap', down: 10000, monthly: 1000, photos: ['c-1.jpg'], video: 'c.mp4' },
    { status: 'AVAILABLE', car: 'Silent', down: 9000, monthly: 900, photos: ['s-1.jpg'] },
    { status: 'PENDING', car: 'Held', down: 2000, monthly: 200, photos: ['h-1.jpg'], video: 'h.mp4' },
    { status: 'COMING SOON', car: 'Soon', photos: ['s-1.jpg'], video: 's.mp4' },
    { status: 'AVAILABLE', car: 'Pinned', down: 90000, monthly: 9000, photos: ['f-1.jpg'], video: 'f.mp4', featured: true },
    { status: 'AVAILABLE', car: 'Odd Name', down: 1, monthly: 1, photos: ['o-1.jpg'], video: '../o.mp4' }
  ]));
  eq(JT.watchList(cars).map(c => c.car), ['Pinned', 'Cheap', 'Pricey', 'Soon', 'Held']);
  eq(JT.watchList([]), []); eq(JT.watchList(null), []);
  eq(JT.watchList(cars.filter(c => !c.video)), []);
  eq(cars.map(c => c.car).slice(0, 3), ['Pricey', 'Gone', 'Cheap']);   // the list itself is not reordered
});
test('clips: the resolver gives the clip and its poster, under /vid/ or the local preview folder', () => {
  eq(JT.clip({ video: 'm4csl.mp4' }), { src: '/vid/m4csl.mp4', poster: '/vid/m4csl.jpg', silent: false });
  eq(JT.clip({ video: 'URUS-white_2.MP4' }), { src: '/vid/URUS-white_2.MP4', poster: '/vid/URUS-white_2.jpg', silent: false });
  eq(_.clipFor({ video: 'test-a.mp4' }, '/_preview/vid/'), { src: '/_preview/vid/test-a.mp4', poster: '/_preview/vid/test-a.jpg', silent: false });
  [undefined, null, '', 'clip.mov', '../x.mp4', '/vid/x.mp4', 'https://example.com/x.mp4', 'a b.mp4', '.mp4'].forEach(v => eq(JT.clip({ video: v }), null));
  eq(JT.clip(null), null); eq(JT.clip({}), null);
});
/* silent:true: the clip has no sound track, so the viewer hides its Sound button (watch.js reads JT.clip(car).silent). */
test('clips: silent:true rides with the clip through fromBaked and finalize; JT.clip says it as a real boolean', () => {
  const cars = _.finalize(_.fromBaked([
    { car: 'Quiet', photos: ['q-1.jpg'], video: 'q.mp4', silent: true },
    { car: 'Loud', photos: ['l-1.jpg'], video: 'l.mp4' },
    { car: 'Said No', photos: ['n-1.jpg'], video: 'n.mp4', silent: false },
    { car: 'Not A Boolean', photos: ['b-1.jpg'], video: 'b.mp4', silent: 'yes' },
    { car: 'No Clip', photos: ['x-1.jpg'], silent: true }
  ]));
  eq(cars.map(c => c.silent), [true, false, false, false, false]);
  eq(cars.map(c => JT.clip(c) && JT.clip(c).silent), [true, false, false, false, null]);
  eq(JT.clip(cars[0]), { src: '/vid/q.mp4', poster: '/vid/q.jpg', silent: true });
  eq(_.clipFor(cars[0], '/_preview/vid/'), { src: '/_preview/vid/q.mp4', poster: '/_preview/vid/q.jpg', silent: true });
  // the sample-cars preview reads its list through fromBaked too, written as JSON
  eq(_.finalize(_.fromBaked(JSON.parse('[{"car":"Demo","photos":["d-1.jpg"],"video":"test-b.mp4","silent":true}]'))).map(c => c.silent), [true]);
  // a silent car is still in the feed
  eq(JT.watchList(cars).map(c => c.car), ['Quiet', 'Loud', 'Said No', 'Not A Boolean']);
});
test('clips: a sheet row takes silent from the baked entry it is matched to, by name or by its Photos cell', () => {
  const baked = [{ car: 'Twin', photos: ['a-1.jpg'], video: 'a.mp4', silent: true }, { car: 'Twin', photos: ['b-1.jpg'], video: 'b.mp4' },
    { car: 'Solo', photos: ['s-1.jpg'], video: 's.mp4', silent: true }];
  let cars = build(HEAD + '\nAVAILABLE,Twin,1,1,,,,b-1.jpg,,\nAVAILABLE,Twin,2,2,,,,a-1.jpg,,\nAVAILABLE,solo,3,3,,,,,,', baked);
  eq(cars.map(c => [c.photos[0], c.video, c.silent]), [['b-1.jpg', 'b.mp4', false], ['a-1.jpg', 'a.mp4', true], ['s-1.jpg', 's.mp4', true]]);
  // a Photos cell that matches no baked entry: no clip, so not silent either
  cars = build(HEAD + '\nAVAILABLE,Solo,1,1,,,,c-1.jpg,,', baked);
  eq(cars.map(c => [c.video, c.silent]), [['', false]]);
  // a row that is not baked has no clip and is not silent
  eq(build(HEAD + '\nAVAILABLE,Brand New Car,1,1,,,,,,', baked).map(c => c.silent), [false]);
});
test('clips: a row that shares another row\'s photos but not its clip is not silent', () => {
  const baked = [{ car: 'Urus', photos: ['u-1.jpg'], video: 'u.mp4', silent: true }];
  const cars = build(HEAD + '\nAVAILABLE,Urus,1,1,,,,,,\nPENDING,Urus,2,2,,,,,,', baked);
  eq(cars.map(c => [c.photos[0], c.video, c.silent]), [['u-1.jpg', 'u.mp4', true], ['u-1.jpg', '', false]]);
  eq(JT.clip(cars[1]), null);
});
test('clips: silent is part of the change signature, so a page hears when it comes or goes', () => {
  const one = s => _.finalize(_.fromBaked([{ car: 'Quiet', photos: ['q-1.jpg'], video: 'q.mp4', silent: s }]));
  assert.notStrictEqual(_.signature(one(true)), _.signature(one(false)));
  eq(_.signature(one(false)), _.signature(one(undefined)));
});

/* ------------------------------------------- the car page stage (car.js) */
/* A test car: one measured wide photo (with a focus) and one that is not measured. */
const staged = o => _.finalize(_.fromBaked([Object.assign({ status: 'AVAILABLE', car: '2024 Test <Car>', focus: '50% 60%', photos: ['stw-1.jpg', 'nometa-1.jpg'] }, o)]))[0];
/* What drawGallery writes for a car: the order, the views, the strip of slides (phone or wide stage) and the thumbnails. */
const draw = (c, wide) => {
  const order = stage.orderOf(c), views = stage.viewsOf(stage.ratiosOf(c, order));
  return { order: order, views: views, track: stage.trackHTML(c, order, views, wide ? views[0] || [] : [0]), strip: stage.stripHTML(c, order, JT.statusTone(c)) };
};
/* What the stage drew for the test car before clips existed, word for word (the same on a phone and on the wide stage). */
const TRACK = '<div class="car-view"><button class="car-slide" type="button" data-car-open="0"><span class="bay__plate vt-photo" style="--ar:1.5000"><span class="bay__ph" aria-hidden="true">2024 Test &lt;Car&gt;</span><img class="bay__img" src="/img/stw-1.jpg" width="1500" height="1000" alt="2024 Test &lt;Car&gt;, photo 1 of 2" style="object-position:50% 60%" fetchpriority="high" decoding="async"></span></button></div>' +
  '<div class="car-view"><button class="car-slide bay--unsized" type="button" data-car-open="1"><span class="bay__plate"><span class="bay__ph" aria-hidden="true">2024 Test &lt;Car&gt;</span><img class="bay__img" src="/img/nometa-1.jpg" alt="2024 Test &lt;Car&gt;, photo 2 of 2" loading="lazy" decoding="async"></span></button></div>';
const STRIP = '<button class="bay bay--available car-thumb" type="button" data-car-go="0" style="--ar:1.5000" aria-label="Photo 1 of 2"><span class="bay__plate" style="--ar:1.5000"><img class="bay__img" src="/img/t/stw-1.jpg" width="960" height="640" alt="" loading="lazy" decoding="async"></span></button>' +
  '<button class="bay bay--available car-thumb bay--unsized" type="button" data-car-go="1" aria-label="Photo 2 of 2"><span class="bay__plate"><img class="bay__img" src="/img/nometa-1.jpg" alt="" loading="lazy" decoding="async"></span></button>';
/* The clip's plate (lazy), its slide on the stage and its thumbnail, for the test car with video:"clip.mp4". */
const CLIP_PLATE = '<span class="bay__plate car-clip" style="--ar:0.8000"><img class="car-clip__poster" src="/vid/clip.jpg" alt="" loading="lazy" decoding="async">' +
  '<span class="clip__play" aria-hidden="true"><svg class="icon icon--fill" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg></span></span>';
const CLIP_SLIDE = '<button class="car-slide car-slide--clip" type="button" data-car-video aria-label="Watch the 2024 Test &lt;Car&gt; video">' + CLIP_PLATE + '</button>';
const CLIP_THUMB = '<button class="bay bay--available car-thumb car-thumb--clip" type="button" data-car-go="1" style="--ar:0.8000" aria-label="Video">' + CLIP_PLATE + '</button>';
const THREE = ['stw-1.jpg', 'stt-1.jpg', 'stt-2.jpg'];

test('stage: the video slide stands last, after every photo, for a car with a clip that is not sold', () => {
  eq(stage.orderOf(staged({ video: 'clip.mp4', photos: THREE })), [0, 1, 2, VIDEO]);
  eq(stage.orderOf(staged({ video: 'clip.mp4', photos: ['stt-1.jpg'] })), [0, VIDEO]);
  ['PENDING', 'COMING SOON'].forEach(s => eq(stage.orderOf(staged({ status: s, video: 'clip.mp4' })), [0, 1, VIDEO]));
  eq(stage.orderOf(staged({ video: 'clip.mp4', photos: [] })), []);       // no photo: the stage stays "Photos coming"
  eq(stage.orderOf(staged({ video: '../clip.mp4' })), [0, 1]);            // not a plain clip name: no clip, no slide
  eq(stage.orderOf(staged({})), [0, 1]);
});
test('stage: the video slide is a button with the poster and the play glyph, spoken as "Watch the {car} video"', () => {
  const d = draw(staged({ video: 'clip.mp4' }), false);
  // the photos' slides are exactly as before (still "photo i of 2"); the video's view comes after them
  eq(d.track, TRACK + '<div class="car-view">' + CLIP_SLIDE + '</div>');
  eq(d.track.match(/data-car-(open="\d"|video)/g), ['data-car-open="0"', 'data-car-open="1"', 'data-car-video']);
  // a car with one tall photo: on the wide stage the video shares the first view with it, so its poster loads at once
  const pair = draw(staged({ video: 'clip.mp4', photos: ['stt-1.jpg'] }), true);
  eq(pair.views, [[0, 1]]);
  assert.ok(pair.track.indexOf('<div class="car-view car-view--pair">') === 0, 'first view is a pair');
  assert.ok(pair.track.indexOf('<img class="car-clip__poster" src="/vid/clip.jpg" alt="" decoding="async">') > 0, 'poster loads at once');
  // after a wide last photo it stands alone in the last view, and its poster waits
  const alone = draw(staged({ video: 'clip.mp4', photos: ['stt-1.jpg', 'stw-1.jpg'] }), true);
  eq(alone.views, [[0], [1], [2]]);
  assert.ok(alone.track.indexOf('<img class="car-clip__poster" src="/vid/clip.jpg" alt="" loading="lazy" decoding="async">') > 0, 'poster waits');
});
test('stage: drawn before the sheet is in, the video slide holds its place but not its poster (the car may be sold)', () => {
  const c = staged({ video: 'clip.mp4', photos: ['stt-1.jpg', 'stw-1.jpg'] }), order = stage.orderOf(c), views = stage.viewsOf(stage.ratiosOf(c, order));
  const held = stage.trackHTML(c, order, views, views[0], true), strip = stage.stripHTML(c, order, 'available', true);
  // the same markup, the poster's src written as data-src (car.js moves it into src once the sheet confirms the clip)
  eq(held, stage.trackHTML(c, order, views, views[0]).replace('<img class="car-clip__poster" src=', '<img class="car-clip__poster" data-src='));
  eq(strip, stage.stripHTML(c, order, 'available').replace('<img class="car-clip__poster" src=', '<img class="car-clip__poster" data-src='));
  [held, strip].forEach(html => assert.ok(!/ src="\/vid\//.test(html), 'no poster fetched'));
  // a car with no clip is unaffected
  eq(stage.trackHTML(staged({}), [0, 1], [[0], [1]], [0], true), TRACK);
});
test('stage: a car with no clip draws exactly what it drew before clips, on a phone and on the wide stage', () => {
  [false, true].forEach(wide => {
    const d = draw(staged({}), wide);
    eq(d.order, [0, 1]); eq(d.track, TRACK); eq(d.strip, STRIP);
  });
  const solo = draw(staged({ car: 'Solo', focus: '', photos: ['stt-1.jpg'] }), false);
  eq(solo.track, '<div class="car-view"><button class="car-slide" type="button" data-car-open="0"><span class="bay__plate vt-photo" style="--ar:0.8000"><span class="bay__ph" aria-hidden="true">Solo</span><img class="bay__img" src="/img/stt-1.jpg" width="800" height="1000" alt="Solo" fetchpriority="high" decoding="async"></span></button></div>');
  eq(solo.strip, '');
  eq(draw(staged({ photos: [] }), false).track, '<div class="car-slide car-slide--blank"><span class="bay__blank"><span class="label">Photos coming</span></span></div>');
});
test('stage: a sold car with a clip gets no video slide: the markup of the same car without one', () => {
  const sold = staged({ status: 'SOLD', video: 'clip.mp4' });
  [false, true].forEach(wide => {
    const d = draw(sold, wide);
    eq(d, draw(staged({ status: 'SOLD' }), wide));
    eq(d.track, TRACK); eq(d.strip, STRIP.replace(/bay--available/g, 'bay--sold'));
  });
});
test('stage: slides and photo numbers map both ways (the lightbox and alt text count photos only)', () => {
  const c = staged({ video: 'clip.mp4', photos: THREE }), order = stage.orderOf(c);
  eq([0, 1, 2, 3].map(k => order[k]), [0, 1, 2, VIDEO]);                      // slide -> photo
  eq([0, 1, 2].map(i => stage.stageAt(order, i)), [0, 1, 2]);                // photo -> slide
  order.forEach((i, k) => { if (i !== VIDEO) eq(stage.stageAt(order, i), k); });
  // every photo is the slide of its own number; the video is slide 4, and the lightbox closing on photo 3 brings slide 3 back
  eq(draw(c, false).track.match(/data-car-(open="\d"|video)/g), ['data-car-open="0"', 'data-car-open="1"', 'data-car-open="2"', 'data-car-video']);
  eq(stage.stageAt(order, 2) + 1, 3);
  eq(draw(c, false).track.match(/photo \d of \d/g), ['photo 1 of 3', 'photo 2 of 3', 'photo 3 of 3']);
  // a photo past the end means the last photo (the stage always clamped); with no clip the numbers are the same
  eq(stage.stageAt(order, 9), 2);
  eq([0, 1, 2, 9].map(i => stage.stageAt(stage.orderOf(staged({ photos: THREE })), i)), [0, 1, 2, 2]);
  eq(stage.stageAt([0, VIDEO], 4), 0); eq(stage.stageAt([], 0), 0);
});
test('stage: the counter counts every slide, the video included', () => {
  const total = stage.orderOf(staged({ video: 'clip.mp4', photos: THREE })).length;
  eq(total, 4);
  eq(stage.countText([0], total), '1 / 4');
  eq(stage.countText([1], total), '2 / 4');
  eq(stage.countText([2, 3], total), '3–4 / 4');
  eq(stage.countText([0], stage.orderOf(staged({ photos: THREE })).length), '1 / 3');
});
test('stage: to the shape logic the clip is a 4:5 photo, its own shape on a phone and a tall one on the wide stage', () => {
  const tallLast = staged({ video: 'clip.mp4', photos: ['stw-1.jpg', 'stw-1.jpg', 'stt-2.jpg'] });
  const ratios = stage.ratiosOf(tallLast, stage.orderOf(tallLast));
  eq(ratios, [1.5, 1.5, 0.75, 0.8]);
  eq(stage.shapesOf(ratios, 0), [1.5, 1.5, 0.75, 0.8]);
  eq(stage.viewsOf(ratios), [[0], [1], [2, 3]]);                         // beside the tall photo before it
  eq(stage.viewsOf(stage.ratiosOf(staged({ video: 'clip.mp4', photos: THREE }), [0, 1, 2, VIDEO])), [[0], [1, 2], [3]]);   // two tall photos pair up; the clip has the last view alone
  eq(stage.viewsOf([0.75, 0.8, 1.5]), [[0, 1], [2]]);                    // beside a tall first photo
  eq(stage.viewsOf([1.5, 0.8, 1.5]), [[0], [1], [2]]);                   // alone between wide photos
});
test('stage: one thumbnail per slide; the clip\'s is its poster with a small glyph, labelled "Video"', () => {
  const d = draw(staged({ video: 'clip.mp4' }), true);
  eq(d.strip, STRIP + CLIP_THUMB.replace('data-car-go="1"', 'data-car-go="2"'));
  // one photo and a clip are two slides, so the strip shows
  eq(draw(staged({ video: 'clip.mp4', photos: ['stt-1.jpg'] }), true).strip.match(/aria-label="[^"]*"/g), ['aria-label="Photo 1 of 1"', 'aria-label="Video"']);
});

/* ----------------------------------------------------- tabs / filters */
const LOT = build(HEAD + '\n' + [
  'AVAILABLE,Lease Cheap,5000,1000,6 months,,"Dallas, TX",,,',
  'AVAILABLE,Lease Pricey,40000,6000,12 months,,"Miami, FL",,,',
  'AVAILABLE,Both Mid,20000,3000,6 months,,"Miami, FL",,,90000',
  'AVAILABLE,Sale Only,150000,,For sale,,,,,',
  'PENDING,Pending Lease,8000,1500,,,,,,',
  'COMING SOON,Soon Car,,,,,,,,',
  'AVAILABLE,No Numbers,,,,,,,,',
  'SOLD,Sold Small,3000,900,,,,ss-1.jpg,,',
  'SOLD,Sold Big,90000,9000,,,,sb-1.jpg,,',
  'AVAILABLE,Monthly Only,,2500,,,,,,'
].join('\n'));
const names = list => list.map(c => c.car);
test('tabs: counts', () => eq(JT.counts(LOT), { all: 6, both: 1, lease: 4, sale: 1, soon: 2, sold: 2 }));
test('tabs: All hides sold and coming soon, keeps deposit pending', () => {
  eq(names(JT.filter(LOT, { tab: 'all' })).sort(), ['Both Mid', 'Lease Cheap', 'Lease Pricey', 'Monthly Only', 'Pending Lease', 'Sale Only']);
  eq(names(JT.filter(LOT, {})).length, 6);
  eq(names(JT.filter(LOT, { tab: 'soon' })).sort(), ['No Numbers', 'Soon Car']);
  eq(names(JT.filter(LOT, { tab: 'sold' })).sort(), ['Sold Big', 'Sold Small']);
  eq(names(JT.filter(LOT, { tab: 'sale' })), ['Sale Only']);
  eq(names(JT.filter(LOT, { tab: 'both' })), ['Both Mid']);
});
test('sliders: cap lease cars only; sale-only always passes; missing number passes', () => {
  eq(names(JT.filter(LOT, { tab: 'all', maxDown: 10000 })).sort(), ['Lease Cheap', 'Monthly Only', 'Pending Lease', 'Sale Only']);
  eq(names(JT.filter(LOT, { tab: 'all', maxMonthly: 2000 })).sort(), ['Lease Cheap', 'Pending Lease', 'Sale Only']);
  eq(names(JT.filter(LOT, { tab: 'all', maxDown: 20000, maxMonthly: 3000 })).sort(), ['Both Mid', 'Lease Cheap', 'Monthly Only', 'Pending Lease', 'Sale Only']);
  eq(names(JT.filter(LOT, { tab: 'lease', maxDown: 1 })), ['Monthly Only']);
});
test('sliders: no cap when missing, null, NaN or Infinity; ignored on sale / soon / sold tabs', () => {
  const all = JT.filter(LOT, { tab: 'all' }).length;
  [undefined, null, NaN, Infinity].forEach(v => eq(JT.filter(LOT, { tab: 'all', maxDown: v, maxMonthly: v }).length, all));
  eq(JT.filter(LOT, { tab: 'sold', maxDown: 1, maxMonthly: 1 }).length, 2);
  eq(JT.filter(LOT, { tab: 'soon', maxDown: 1 }).length, 2);
  eq(JT.filter(LOT, { tab: 'sale', maxDown: 1 }).length, 1);
  eq([JT.slidersApply('all'), JT.slidersApply('lease'), JT.slidersApply('both'), JT.slidersApply('sale'), JT.slidersApply('sold'), JT.slidersApply('soon')], [true, true, true, false, false, false]);
});
test('search: every word must match name or city, any case', () => {
  eq(names(JT.filter(LOT, { q: 'lease' })).sort(), ['Lease Cheap', 'Lease Pricey', 'Pending Lease']);
  eq(names(JT.filter(LOT, { q: '  PRICEY lease ' })), ['Lease Pricey']);
  eq(names(JT.filter(LOT, { q: 'miami' })).sort(), ['Both Mid', 'Lease Pricey']);
  eq(JT.filter(LOT, { q: 'zzz' }), []);
});
test('sort: default groups by status then lowest down, no-down last', () => {
  eq(names(JT.sort(JT.filter(LOT, { tab: 'all' }))), ['Lease Cheap', 'Both Mid', 'Lease Pricey', 'Sale Only', 'Monthly Only', 'Pending Lease']);
});
test('sort: other modes', () => {
  const all = JT.filter(LOT, { tab: 'all' });
  eq(names(JT.sort(all, 'down-desc')), ['Sale Only', 'Lease Pricey', 'Both Mid', 'Lease Cheap', 'Monthly Only', 'Pending Lease']);
  eq(names(JT.sort(all, 'monthly-asc')), ['Lease Cheap', 'Monthly Only', 'Both Mid', 'Lease Pricey', 'Sale Only', 'Pending Lease']);
  eq(names(JT.sort(all, 'newest')), ['Monthly Only', 'Sale Only', 'Both Mid', 'Lease Pricey', 'Lease Cheap', 'Pending Lease']);
});
test('sort: sold tab defaults to highest down first; input array is not mutated', () => {
  const sold = JT.filter(LOT, { tab: 'sold' }); const before = names(sold);
  eq(names(JT.sort(sold, 'default', 'sold')), ['Sold Big', 'Sold Small']);
  eq(names(JT.sort(sold, undefined, 'sold')), ['Sold Big', 'Sold Small']);
  eq(names(JT.sort(sold, 'default')), ['Sold Small', 'Sold Big']);
  eq(names(sold), before);
});

/* ------------------------------------------------- featured / similar */
test('featured: only available cars with photos; flagged first; spread across the range', () => {
  const baked = []; const rows = [];
  for (let i = 1; i <= 10; i++) { baked.push({ car: 'Car ' + i, photos: ['c' + i + '-1.jpg'], featured: i === 7 }); rows.push('AVAILABLE,Car ' + i + ',' + (i * 1000) + ',500,,,,,,'); }
  rows.push('SOLD,Sold One,1,1,,,,x-1.jpg,,', 'PENDING,Pending One,1,1,,,,y-1.jpg,,', 'AVAILABLE,No Photo,1,1,,,,,,', 'COMING SOON,Soon,,,,,,z-1.jpg,,');
  const cars = build(HEAD + '\n' + rows.join('\n'), baked);
  const picks = JT.pickFeatured(cars, 4);
  eq(names(picks), ['Car 7', 'Car 1', 'Car 5', 'Car 10']);
  eq(JT.pickFeatured(cars, 50).length, 10);
  eq(JT.pickFeatured([], 6), []);
  eq(new Set(names(JT.pickFeatured(cars, 6))).size, 6);
});
test('similar: nearest in price, never the car itself, available only', () => {
  const rows = []; for (let i = 1; i <= 8; i++) rows.push('AVAILABLE,Car ' + i + ',' + (i * 1000) + ',500,,,,p' + i + '-1.jpg,,');
  rows.push('SOLD,Gone,4100,1,,,,g-1.jpg,,');
  const cars = build(HEAD + '\n' + rows.join('\n'));
  eq(names(JT.similar(cars[3], cars, 4)), ['Car 3', 'Car 5', 'Car 2', 'Car 6']);
  eq(JT.similar(cars[3], [cars[3]], 4), []);
});

/* ----------------------------------------------------------- messages */
test('messages: links', () => {
  eq(JT.sms('Yo Jude! A & B?'), 'sms:+18329956761?&body=Yo%20Jude!%20A%20%26%20B%3F');
  eq(JT.tel, 'tel:+18329956761');
  eq(JT.smsQr('Yo Jude! A & B?'), 'SMSTO:+18329956761:Yo Jude! A & B?');
});
test('messages: car wording follows status', () => {
  eq(JT.msg.car(one('AVAILABLE,2023 BMW M4 CSL,1,1,,,,,,')), "Yo Jude! I'm interested in the 2023 BMW M4 CSL. Is it still available?");
  eq(JT.msg.car(one('PENDING,X,1,1,,,,,,')), "Yo Jude! I'm interested in the X. Let me know if it frees up.");
  eq(JT.msg.car(one('COMING SOON,X,,,,,,,,')), 'Yo Jude! I want first dibs on the X. What are the numbers?');
  eq(JT.msg.car(one('AVAILABLE,X,,,,,,,,')), 'Yo Jude! What are the numbers on the X?');
  eq(JT.msg.car(one('SOLD,X,1,1,,,,x-1.jpg,,')), 'Yo Jude! I missed the X. Got anything like it?');
  eq(JT.msg.general(), 'Yo Jude! Came from your site, looking at the inventory.');
  eq(JT.msg.emptyHunt(), 'Yo Jude! Looking for a car — can you help me find one?');
});
test('messages: garage', () => {
  const a = one('AVAILABLE,A Car,1,1,,,,,,'), b = one('AVAILABLE,B Car,1,1,,,,,,');
  eq(JT.msg.garage([]), JT.msg.general());
  eq(JT.msg.garage([a]), JT.msg.car(a));
  eq(JT.msg.garage([a, null, b]), "Yo Jude! I'm looking at these: A Car, B Car. What's still available?");
});
test('messages: budget and hunt', () => {
  eq(JT.msg.budget(15000, 2500), "Yo Jude! I've got about $15,000 down and want to stay around $2,500 a month. What can I get into?");
  eq(JT.msg.budget('15000', null), "Yo Jude! I've got about $15,000 down. What can I get into?");
  eq(JT.msg.budget(Infinity, 3000), 'Yo Jude! I want to stay around $3,000 a month. What can I get into?');
  eq(JT.msg.budget(null, undefined), JT.msg.emptyHunt());
  eq(JT.msg.hunt(' a G-Wagon? '), "Yo Jude! I'm hunting a G-Wagon. What do you have coming?");
  eq(JT.msg.hunt(''), JT.msg.emptyHunt());
});
test('cities: towns of available cars, busiest first', () => {
  const cars = build(HEAD + '\n' + [
    'AVAILABLE,A,1,1,,,"Miami, FL",,,', 'AVAILABLE,B,1,1,,,"Phoenix, AZ",,,', 'AVAILABLE,C,1,1,,,"phoenix, AZ",,,',
    'AVAILABLE,D,1,1,,,Dallas,,,', 'PENDING,E,1,1,,,"Houston, TX",,,', 'SOLD,F,1,1,,,"Austin, TX",f-1.jpg,,', 'AVAILABLE,G,1,1,,,,,,'
  ].join('\n'));
  eq(JT.cities(cars), ['Phoenix', 'Miami', 'Dallas']);
  eq(JT.cities(cars, 1), ['Phoenix']);
  eq(JT.cities([]), []);
});
test('messages: request form builds only from filled fields', () => {
  eq(JT.msg.request({ name: ' Mike ', want: '2023+ G63, black on black.' }), "Yo Jude! My name is Mike. I'm looking for 2023+ G63, black on black.");
  eq(JT.msg.request({ name: 'Mike', want: 'a Urus', city: 'Houston, TX', down: '$15K–$25K', monthly: '$2,000–$3,000', when: 'This month' }),
    "Yo Jude! My name is Mike. I'm looking for a Urus. Trying to get it in Houston, TX. Working with about $15K–$25K down. Looking to stay around $2,000–$3,000 a month. Timing: this month.");
  eq(JT.msg.request({ name: 'Mike', want: 'a Urus', monthly: '$5,000+', down: '', when: 'Not sure yet' }),
    "Yo Jude! My name is Mike. I'm looking for a Urus. Can do $5,000 or more a month.");
  eq(JT.msg.request({ want: 'a Urus' }), "Yo Jude! I'm looking for a Urus.");
  eq(JT.msg.request({}), "Yo Jude! I'm looking for a car.");
  eq(JT.msg.request({ name: 'Dre?', want: 'Urus or a G63?! ' }), "Yo Jude! My name is Dre. I'm looking for Urus or a G63.");
});
test('messages: the request budget choices are the Revision 1 set', () => {
  eq(JT.BUDGETS.down, ['$15K–$25K', '$25K–$35K', '$35K–$50K', '$50K+']);
  eq(JT.BUDGETS.monthly, ['$2,000–$3,000', '$3,000–$5,000', '$5,000+']);
  [].concat(JT.BUDGETS.down, JT.BUDGETS.monthly).forEach(c => assert.ok(!/under|not sure/i.test(c), c));
});
test('messages: request budgets read like a person wrote them', () => {
  const r = (down, monthly) => JT.msg.request({ want: 'a Urus', down, monthly }).replace("Yo Jude! I'm looking for a Urus.", '').trim();
  const DOWN = { '$15K–$25K': 'Working with about $15K–$25K down.', '$25K–$35K': 'Working with about $25K–$35K down.',
    '$35K–$50K': 'Working with about $35K–$50K down.', '$50K+': 'Working with $50K or more down.' };
  const MONTHLY = { '$2,000–$3,000': 'Looking to stay around $2,000–$3,000 a month.', '$3,000–$5,000': 'Looking to stay around $3,000–$5,000 a month.',
    '$5,000+': 'Can do $5,000 or more a month.' };
  eq(Object.keys(DOWN), JT.BUDGETS.down);
  eq(Object.keys(MONTHLY), JT.BUDGETS.monthly);
  JT.BUDGETS.down.forEach(d => {
    eq(r(d, ''), DOWN[d]);
    JT.BUDGETS.monthly.forEach(m => eq(r(d, m), DOWN[d] + ' ' + MONTHLY[m]));
  });
  JT.BUDGETS.monthly.forEach(m => eq(r('', m), MONTHLY[m]));
  eq(r('$50K or more', '$5,000 or more.'), 'Working with $50K or more down. Can do $5,000 or more a month.');
  eq(r(' $15K–$25K. ', '$2,000–$3,000 '), 'Working with about $15K–$25K down. Looking to stay around $2,000–$3,000 a month.');
  eq(r('Not sure yet', 'not sure'), '');
  eq(r('20000', '3k'), 'Working with about 20000 down. Looking to stay around 3k a month.');
});
test('messages: owner form builds only from filled answers', () => {
  eq(JT.msg.owner({}), 'Yo Jude! I want to lease out my car. What numbers could it do?');
  eq(JT.msg.owner(null), JT.msg.owner({}));
  eq(JT.msg.owner({ name: ' Sam. ', car: 'my 2022 Lamborghini Urus.' }), 'Yo Jude! My name is Sam. I want to lease out my 2022 Lamborghini Urus. What numbers could it do?');
  eq(JT.msg.owner({ name: 'Sam', car: '2022 Urus', miles: '12400', city: 'Miami, FL.', owe: 'Yes', buyout: 'Yes, lease to own', why: 'It sits too much' }),
    "Yo Jude! My name is Sam. I want to lease out my 2022 Urus. It has 12,400 miles and it's in Miami, FL. I still owe on it. I'm open to a buyout. It doesn't get driven enough. What numbers could it do?");
  eq(JT.msg.owner({ car: 'G63', miles: 'about 12k miles', owe: 'No', buyout: 'Not sure yet', why: 'Something else' }),
    "Yo Jude! I want to lease out my G63. It has about 12k miles. I don't owe anything on it. What numbers could it do?");
  eq(JT.msg.owner({ car: 'G63', city: 'Dallas', buyout: 'Lease only', why: 'Cover its costs' }),
    "Yo Jude! I want to lease out my G63. It's in Dallas. I want a lease only, no buyout. I want it to cover its costs. What numbers could it do?");
  eq(JT.msg.owner({ car: 'X', miles: '8,900 mi.' }), 'Yo Jude! I want to lease out my X. It has 8,900 miles. What numbers could it do?');
  eq(JT.msg.owner({ car: 'X', miles: ' 0 ' }), 'Yo Jude! I want to lease out my X. It has 0 miles. What numbers could it do?');
  /* Loose answers: words after the unit, and a city given as "In …", do not double a word in the sentence. */
  eq(JT.msg.owner({ car: 'X', miles: '12k miles now' }), 'Yo Jude! I want to lease out my X. It has 12k miles. What numbers could it do?');
  eq(JT.msg.owner({ car: 'X', miles: '12,400 miles on it', city: 'In Miami' }), "Yo Jude! I want to lease out my X. It has 12,400 miles and it's in Miami. What numbers could it do?");
  eq(JT.msg.owner({ car: 'X', miles: '12400mi', city: 'in miami, FL' }), "Yo Jude! I want to lease out my X. It has 12,400 miles and it's in miami, FL. What numbers could it do?");
  eq(JT.msg.owner({ car: 'X', miles: '30k+ miles', city: 'Indianapolis, IN' }), "Yo Jude! I want to lease out my X. It has 30k+ miles and it's in Indianapolis, IN. What numbers could it do?");
  eq(JT.msg.owner({ car: 'X', miles: 'about 12,400 miles' }), 'Yo Jude! I want to lease out my X. It has about 12,400 miles. What numbers could it do?');
  /* An answer the form does not offer (an old tab, a value typed by hand) adds nothing. */
  eq(JT.msg.owner({ car: 'X', owe: 'constructor', buyout: 'maybe', why: 'toString' }), 'Yo Jude! I want to lease out my X. What numbers could it do?');
});
test('messages: the owner page offers exactly the answers the text knows', () => {
  const html = require('fs').readFileSync(path.join(__dirname, '..', 'lease-out-your-car', 'index.html'), 'utf8');
  const onPage = name => { const out = []; html.replace(new RegExp('<input type="radio" name="' + name + '" value="([^"]*)"', 'g'), (m, v) => { out.push(v); return m; }); return out; };
  Object.keys(JT.OWNER).forEach(k => eq(onPage(k), JT.OWNER[k], k));
  /* The Miles field invites a rough answer (its placeholder is "Roughly"), so it has to hold one: "about 12,400 miles" is 18 characters. */
  const room = html.match(/id="ow-miles"[^>]*\smaxlength="(\d+)"/);
  assert.ok(room && Number(room[1]) >= 24, 'the Miles field is too short for a rough answer');
  /* Every answer adds its own sentence, but for the two that are there to add none. */
  const base = JT.msg.owner({ car: 'X' });
  eq(JT.OWNER.owe.filter(v => JT.msg.owner({ car: 'X', owe: v }) === base), []);
  eq(JT.OWNER.buyout.filter(v => JT.msg.owner({ car: 'X', buyout: v }) === base), ['Not sure yet']);
  eq(JT.OWNER.why.filter(v => JT.msg.owner({ car: 'X', why: v }) === base), ['Something else']);
});
test('messages: the owner text never uses a word the site must not, or a dollar amount', () => {
  const { BANNED, MONEY } = require('./lib/rules');
  JT.OWNER.owe.forEach(o => JT.OWNER.buyout.forEach(b => JT.OWNER.why.forEach(w => {
    const t = JT.msg.owner({ name: 'A', car: 'B', miles: '1200', city: 'C', owe: o, buyout: b, why: w });
    BANNED.forEach(re => assert.ok(!re.test(t), t));
    assert.ok(!MONEY.test(t), t);
    assert.ok(/^Yo Jude! /.test(t) && / What numbers could it do\?$/.test(t), t);
  })));
});
/* Jude, Dec 23 2026: he could not find the owner page from the site ("put it at the top of the bar... we want it to be
 * up there"), and its first version read as "so many words and so much going on". These two hold both fixes in place. */
test('owner page: the top bar, the phone shortcut and the phone menu all lead to it', () => {
  const header = require('fs').readFileSync(path.join(__dirname, 'partials', 'header.html'), 'utf8');
  const inside = (open, close) => { const a = header.indexOf(open), b = header.indexOf(close, a); assert.ok(a !== -1 && b !== -1, open); return header.slice(a, b); };
  const link = '<a href="/lease-out-your-car/" data-nav="/lease-out-your-car/">';
  assert.ok(inside('<nav class="site-header__nav"', '</nav>').includes(link), 'the header nav has no link to the owner page');
  assert.ok(inside('<nav class="menu__nav"', '</nav>').includes(link), 'the phone menu has no link to the owner page');
  /* The phone shortcut hides itself while the Garage button shows, with a rule that only sees the button when it comes first. */
  const garage = header.indexOf('site-header__garage'), own = header.indexOf('site-header__own');
  assert.ok(own !== -1, 'the phone header has no owner shortcut');
  assert.ok(garage !== -1 && garage < own, 'the Garage button has to come before the owner shortcut in the markup');
  assert.ok(/class="site-header__inv site-header__own" href="\/lease-out-your-car\/" data-nav="\/lease-out-your-car\/"/.test(header), 'the owner shortcut needs its link and data-nav');
  /* The styles that show it: hidden by default, on from a phone's width, and stepping aside for the Garage button only on the narrowest phones. */
  const css = require('fs').readFileSync(path.join(__dirname, '..', 'assets', 'css', 'site.css'), 'utf8');
  assert.ok(/\.site-header__own \{ display: inline-flex; \}/.test(css), 'site.css no longer shows the owner shortcut on a phone');
  assert.ok(css.includes('.site-header__garage:not([data-count="0"]) ~ .site-header__own { display: none; }'), 'site.css no longer makes room for the Garage button');
  assert.ok(/\.site-header__long \{ display: inline; \}/.test(css) && /\.site-header__short \{ display: none; \}/.test(css), 'site.css no longer swaps the short label for the long one');
});
test('owner page: stays light above the form, with every answer shut until it is tapped', () => {
  const html = require('fs').readFileSync(path.join(__dirname, '..', 'lease-out-your-car', 'index.html'), 'utf8');
  const start = html.indexOf('<main'), form = html.indexOf('<form');
  assert.ok(start !== -1 && form > start);
  const top = html.slice(start, form);
  const items = top.match(/<details\b[^>]*>/g) || [];
  assert.ok(items.length >= 4, 'the questions are missing');
  items.forEach(d => assert.ok(!/\sopen\b/.test(d), 'a question is open before it is tapped: ' + d));
  /* What a visitor sees before tapping anything: everything but the answers and the drawings. */
  const seen = top.replace(/<div class="own-faq__a">[\s\S]*?<\/div>/g, ' ').replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ');
  const words = seen.split(/\s+/).filter(Boolean).length;
  assert.ok(words <= 300, 'the owner page shows ' + words + ' words above the form; keep it to 300. A new fact goes into a question, not a new paragraph');
});

/* -------------------------------------------------------------- misc */
test('esc: neutralises markup from the sheet', () => {
  eq(JT.esc('<img src=x onerror="alert(1)">&\''), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;&amp;&#39;');
  eq(JT.esc(null), ''); eq(JT.esc(5), '5');
});
test('urls: car links and photos', () => {
  eq(JT.carUrl({ slug: 'a-b' }), '/cars/?c=a-b');
  eq(JT.photo('x-1.jpg'), { src: '/img/x-1.jpg', thumb: null, w: null, h: null, tw: null, th: null });
  eq(JT.photo('with space.jpg').src, '/img/with%20space.jpg');
  eq(JT.photo('https://example.com/a.jpg'), { src: 'https://example.com/a.jpg', thumb: null, w: null, h: null, tw: null, th: null });
});
test('garage: saves to storage, and holds the list in memory when storage refuses the write', () => {
  const store = {}, refuse = { on: false };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, writable: true, value: {
    getItem: k => (k in store ? store[k] : null),
    setItem: (k, v) => { if (refuse.on) throw new Error('QuotaExceededError'); store[k] = String(v); }
  } });
  try {
    eq(JT.garage.toggle('a-car'), true);
    eq(JT.garage.slugs(), ['a-car']);
    refuse.on = true;
    eq(JT.garage.toggle('b-car'), true);
    eq(JT.garage.has('b-car'), true);
    eq(JT.garage.slugs(), ['b-car', 'a-car']);
    eq(JT.garage.toggle('a-car'), false);
    eq(JT.garage.slugs(), ['b-car']);
    refuse.on = false;
    JT.garage.clear();
    eq(JT.garage.slugs(), []);
    eq(store['jt.garage.v1'], '[]');
  } finally { delete globalThis.localStorage; }
});
test('node: no browser state leaks (ready never resolves, inventory is the baked list)', () => {
  eq(JT.inventory(), []); eq(JT.source(), 'baked'); eq(JT.preview, null); eq(JT.isLocal, false);
});

console.log((failed ? '✗ ' : '✓ ') + passed + ' passed' + (failed ? ', ' + failed + ' failed' : ''));
process.exit(failed ? 1 : 0);
