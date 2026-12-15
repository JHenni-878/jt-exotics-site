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
  {status:"AVAILABLE", car:"2023 Mansory Rolls-Royce Cullinan", down:80000, monthly:7500, salePrice:375000, term:"6 or 12 months · Lease to own", miles:"7,257", city:"Miami, FL", photos:["cullinanmansory-1.jpg", "cullinanmansory-2.jpg", "cullinanmansory-3.jpg", "cullinanmansory-4.jpg", "cullinanmansory-5.jpg", "cullinanmansory-6.jpg", "cullinanmansory-7.jpg", "cullinanmansory-8.jpg", "cullinanmansory-9.jpg", "cullinanmansory-10.jpg"], note:"$458,800 window sticker · authentic Mansory build, over $100,000 invested · previously celebrity owned · Asanti 24″ one-of-one custom forged wheels · illuminated front grille · Tempeste Grey over Forge Blue with white piping · rear captain seats · rear refrigerator with crystal champagne flutes · lease it or buy it outright."},
  {status:"AVAILABLE", car:"2022 Lamborghini Urus Mansory", down:"", monthly:"", term:"", miles:"", city:"", photos:["urusmansory-1.jpg", "urusmansory-2.jpg", "urusmansory-3.jpg", "urusmansory-4.jpg", "urusmansory-5.jpg", "urusmansory-6.jpg", "urusmansory-7.jpg", "urusmansory-8.jpg", "urusmansory-9.jpg"], note:"Mansory body kit · black with a light-blue interior."},
  {status:"AVAILABLE", car:"2026 Porsche 911 Carrera GTS Cabriolet", down:39995, monthly:4000, salePrice:229995, term:"6 or 12 months · Lease to own", miles:"2,321", city:"Miami, FL", photos:["gtscab-1.jpg", "gtscab-2.jpg", "gtscab-3.jpg", "gtscab-4.jpg", "gtscab-5.jpg", "gtscab-6.jpg", "gtscab-7.jpg", "gtscab-8.jpg"], note:"$232,460 window sticker · Slate Grey Neo · Club Leather interior in Truffle Brown · Porsche Dynamic Chassis Control (PDCC) · front axle lift system · SportDesign package in carbon fibre · Premium package with Remote ParkAssist · Burmester high-end surround sound · H&R lowering springs."},
  {status:"AVAILABLE", car:"2026 BMW M5", down:25000, monthly:3900, salePrice:124995, term:"6 or 12 months · Lease to own", miles:"8,898", city:"Miami, FL", photos:["m5blue-1.jpg", "m5blue-2.jpg", "m5blue-3.jpg", "m5blue-4.jpg", "m5blue-5.jpg", "m5blue-6.jpg", "m5blue-7.jpg", "m5blue-8.jpg", "m5blue-9.jpg"], note:"$137,490 window sticker · special-order exterior paint · carbon package · executive package · driving assistance pro · over $40,000 invested: Adro full carbon kit, Forgiato wheels, Akrapovic full titanium exhaust, Eventuri intakes · full PPF and ceramic coated · lease it or buy it outright."},
  {status:"AVAILABLE", car:"2018 Lamborghini Huracan Spyder LP610-4", down:50995, monthly:6499, term:"6 or 12 months · Lease to own", miles:"16,000", city:"Phoenix, AZ", photos:["huracanspy-1.jpg", "huracanspy-2.jpg", "huracanspy-3.jpg", "huracanspy-4.jpg", "huracanspy-5.jpg", "huracanspy-6.jpg"], note:"Red · aftermarket exhaust."},
  {status:"AVAILABLE", car:"2020 Lamborghini Urus", down:25995, monthly:5000, term:"6 or 12 months · Lease to own", miles:"40,000", city:"Phoenix, AZ", photos:["urus20w-1.jpg", "urus20w-2.jpg", "urus20w-3.jpg", "urus20w-4.jpg"], note:""},
];
