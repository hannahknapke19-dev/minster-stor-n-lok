# Minster Stor-N-Lok · Storage Rental & Billing App

A responsive web app for a self-storage business in Minster, Ohio. Customers browse units and rent
online; tenants see what they owe and pay; the owner tracks every tenant's months paid, balances,
and occupancy from one dashboard.

Built with **React 19** and **Vite**, with an API and database on **Cloudflare Workers + D1**, and billing rules
covered by **unit tests**.

![Home page](docs/screenshots/home.png)

## Features

### For customers
- **Unit search.** Browse units by size, with live availability and monthly prices.
- **Online rental.** A checkout form shows the prorated first month, the admin fee, and the
  ongoing monthly rent before the customer confirms.
- **Tenant portal.** See the balance due, the next payment, and a full month-by-month billing history.
  Pay one month or everything owed, turn autopay on or off, or schedule a move-out.

### For the owner
- **Dashboard.** Occupancy, monthly rent roll, money collected this month, and outstanding balance.
- **Tenant tracking.** Add existing tenants by hand with their own monthly rent and the number of
  months they've already paid. See *months paid*, the *paid-through* month, and how far behind anyone is.
- **Record payments.** Each payment applies to the oldest unpaid month, then pays ahead.
- **Past-due list.** Lists late tenants with days late, late fees, and contact details.
- **Edit rent** or **move a tenant out** in one click.

### Billing rules
| Rule | How it works |
| --- | --- |
| Due date | Rent is due on the 1st of every month |
| First month | Prorated by day from move-in, plus a one-time admin fee (online rentals) |
| Grace period | 5 days |
| Late fee | Flat $20 once the grace period ends; kept on record after payment |
| Autopay | Bills are paid automatically on their due date |

All rules are in one place ([`src/billing.js`](src/billing.js)) and can be changed there.

## Screenshots

| Available units | Tenant portal |
| --- | --- |
| ![Unit listing](docs/screenshots/units.png) | ![Tenant account](docs/screenshots/account.png) |

| Owner dashboard | Adding a tenant |
| --- | --- |
| ![Owner dashboard](docs/screenshots/dashboard.png) | ![Add tenant form](docs/screenshots/add-tenant.png) |

<p>
  <img src="docs/screenshots/mobile-home.png" alt="Mobile home page" width="260" />
  &nbsp;
  <img src="docs/screenshots/mobile-dashboard.png" alt="Mobile dashboard" width="260" />
</p>

## Tech stack

- **React 19** with function components and hooks
- **Vite** for development and production builds
- **Cloudflare Workers** running a **Hono** API, with a **D1** (SQLite) database
- **Vitest** for unit tests
- **oxlint** for linting
- **Lucide** icons and **Inter** font, bundled with the app (no external requests)
- Hand-written CSS design system (custom properties, no UI framework), responsive from desktop to phone

## Getting started

Requires [Node.js](https://nodejs.org/) 22 or newer.

```bash
npm install
npm run dev        # start at http://localhost:5173 (site, API and a local database)
```

`npm run dev` sets up a local copy of the database in `.wrangler/` the first time. No Cloudflare account is
needed to develop.

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm test` | Run the unit tests once |
| `npm run test:watch` | Re-run tests as files change |
| `npm run lint` | Check the code with oxlint |
| `npm run build` | Build the production site and API into `dist/` |
| `npm run preview` | Build, then run the production build locally |
| `npm run db:migrate` | Apply database changes in `migrations/` to the live database |
| `npm run deploy` | Build and publish to Cloudflare |

Demo data loads automatically the first time the database is empty. On **My Account**, sign in with `demo@example.com`. On the
**Owner Dashboard**, use **Start fresh** to clear the sample tenants or **Load sample data** to restore them.

## Backend and database

All data (units, tenants, and every bill) is stored in a Cloudflare D1 database, so the owner and tenants see
the same thing on every device. One Cloudflare Worker serves both the website and the API.

| Endpoint | What it does |
| --- | --- |
| `GET /api/data` | All units and rentals with their bills (fills an empty database with sample data) |
| `POST /api/changes` | Saves added or changed units and rentals, and removed rentals, in one transaction |
| `POST /api/reset` | Owner dashboard's *Start fresh* (`{ "sample": false }`) or *Load sample data* (`{ "sample": true }`) |
| `POST /api/import` | One-time move of data saved in a browser before the server existed |

**How the app syncs.** Changes show on screen immediately, then only what changed is sent to the server.
The app reloads the latest data when it opens and whenever you come back to the tab, so changes made on another
device show up. If the server can't be reached, a banner says so; changes are kept in the browser and sent
when the connection is back. Billing rules still live in [`src/billing.js`](src/billing.js) and are shared by
the browser and the server.

The tables are defined in [`migrations/0001_init.sql`](migrations/0001_init.sql): `units`, `rentals`,
and `invoices` (one row per tenant per month).

### Deploying to Cloudflare

You need a free [Cloudflare account](https://dash.cloudflare.com/sign-up). Then, once:

```bash
npx wrangler login         # opens the browser to sign in
npm run deploy             # creates the database on first deploy and publishes the site
npm run db:migrate         # creates the tables in the live database
```

The site is then live at `https://minster-stor-n-lok.<your-subdomain>.workers.dev`. After later code
changes, run `npm run deploy` again. When a new file is added to `migrations/`, also run `npm run db:migrate`.

> **Important:** there are no logins yet, so anyone who has the site's address can see and change data,
> including on the Owner Dashboard. Until authentication is added (see the roadmap), keep the address private,
> or put the site behind [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/policies/access/)
> (free for up to 50 users) so only people you approve can open it.

## Testing

The billing logic is the most important part of the app, so it has its own test suite
([`src/billing.test.js`](src/billing.test.js)). The tests freeze the date so date-based rules are predictable.
They cover:

- Proration to the cent, including the admin fee and real price-list rates
- Monthly bills across a year boundary (December → January)
- Grace period and late fee boundaries (last day of grace vs. the day after)
- Months paid, paid-through month, months behind, and balance due
- Paying the oldest month first, paying ahead, and stopping at a move-out date
- Rent changes that update open bills but never paid ones
- Autopay, and protection against duplicate bills

The API has its own tests ([`server/app.test.js`](server/app.test.js)) that run against an in-memory SQLite
database with the real schema: saving and reading tenants and bills, rejecting bad data, and rolling back a save
that fails partway.

```bash
npm test
```

GitHub Actions runs lint, tests, and a production build on every push and pull request
([`.github/workflows/ci.yml`](.github/workflows/ci.yml)).

## Project structure

```
src/
├── billing.js            # Prices, fees, and all billing math (no React; easy to test)
├── billing.test.js       # Unit tests for billing.js
├── business.js           # Business name, address, phone, hours, photo list
├── useStore.js           # App state, syncing with the API, offline copy in the browser
├── App.jsx               # Page routing, header/footer, notifications
├── pages/
│   ├── RentUnits.jsx     # Home page, unit listing, rental checkout
│   ├── Account.jsx       # Tenant portal
│   └── OwnerDashboard.jsx
└── components/           # Layout, Modal, StatusBadge, TenantDialog, UnitFootprint
server/
├── app.js                # The API (Hono), runs as a Cloudflare Worker
├── db.js                 # Reading and writing the database
├── app.test.js           # API tests
└── sqliteD1.js           # In-memory database used by the tests
migrations/               # Database tables (SQL), applied in order
wrangler.jsonc            # Cloudflare settings
```

**Design choices**
- **Billing logic is kept separate from the UI.** `billing.js` is plain JavaScript, so the rules can be
  tested without a browser and reused by the server.
- **Bills are generated, not stored up front.** Each tenant's bills are filled in month by month from
  their start date, so the data stays small and a rent change only affects open bills.
- **State updates are immutable.** Every change copies the current data, applies the change, and
  saves the copy. That keeps React rendering predictable.

## Adding photos

Put image files in `public/photos/`, then list them in `PHOTOS` in [`src/business.js`](src/business.js).
A photo gallery then appears on the home page. To show a photo on a size's unit cards instead of
the floor-plan drawing, add `photo: "/photos/your-file.jpg"` to that size in `SIZES` in
[`src/billing.js`](src/billing.js).

## Roadmap

Before production it needs:

- [x] **A backend and database** so data is shared across devices
- [ ] **Real payments** through a payment processor such as Stripe (payments are currently simulated)
- [ ] **Authentication** with passwords for tenants and a protected owner login
- [ ] Email or text reminders before rent is due and when a payment is late

## Author

Built by **[Your Name]**: [LinkedIn](https://www.linkedin.com/) · [Portfolio](https://example.com)
