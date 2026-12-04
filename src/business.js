// Business contact details, used in the header, home page and footer.
export const BUSINESS = {
  name: "Minster Stor-N-Lok",
  street: "207 Southgate Drive",
  cityStateZip: "Minster, OH 45865",
  mailing: "PO Box 53, Minster, OH 45865",
  phone: "419-628-2384",
  phoneHref: "tel:+14196282384",
  hours: "Monday–Friday, 8:00am–4:30pm",
  hoursShort: "Mon–Fri 8:00–4:30",
};

// Facility photos for the home page gallery. Put image files in public/photos/,
// then list them here, e.g. { src: "/photos/front-gate.jpg", caption: "Front gate" }.
// The gallery stays hidden while this list is empty.
// To show a photo on a unit size's cards instead of the drawing, add `photo: "/photos/10x10.jpg"`
// to that size in SIZES (src/billing.js).
export const PHOTOS = [];

// Site pages, addressed by the URL hash (#units, #account, #admin).
export const PAGES = { units: "Rent a Unit", account: "My Account", admin: "Owner Dashboard" };
