/* JT Exotics — the baked inventory.
 *
 * The Google Sheet ("JT Exotics Inventory v8") is the truth for status, prices, term, miles, city and notes.
 * This file is (1) the ONLY place photo filenames live and (2) the fallback list if the sheet cannot be reached.
 * The Car name here must match the sheet's Car cell exactly (capital letters aside).
 *
 * After editing this file or adding photos to /img, run:   node tools/build.js
 *
 * Entry shapes:
 *   lease        {status:"AVAILABLE", car:"2023 BMW M4 CSL", down:25750, monthly:3300, term:"6 or 12 months · Lease to own", miles:"3,578", city:"Miami, FL", photos:["m4csl-1.jpg","m4csl-2.jpg"], note:"..."},
 *   lease + buy  the same, plus  salePrice:119995
 *   sale only    sale:true, down:<the price>, monthly:"", term:"For sale"
 *
 * Optional per car:
 *   featured:true        pin it to the home page
 *   focus:"50% 65%"      where the first photo is centred when a card has to crop it (x% y%)
 *   slug:"2022-urus-white"   fix the car's link by hand; needed when two cars share a name
 *
 * The first photo is the one cards and link previews use.
 * Public file: never put an owner's name, an owner's price or a client's details in here.
 */
window.JT_BAKED = [
];
