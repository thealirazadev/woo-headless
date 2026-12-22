# woo-headless

A headless storefront that presents an existing WooCommerce store's catalog through a fast, modern frontend. It reads products, categories, and product details from the WooCommerce REST API (wc/v3) in Next.js server components, renders listing, category, and product detail pages, keeps a client-side cart in the browser, and hands off to the WooCommerce store's own checkout when the shopper is ready to buy. The WooCommerce store remains the single source of truth; this app is a read-optimized presentation layer plus a local cart.

## Features

- Product listing page with pagination
- Product search (uses the WooCommerce `search` parameter)
- Category browsing (list of categories and per-category product listing)
- Product detail page with gallery image, price, description, and stock status
- Client-side cart (add, update quantity, remove, view totals) persisted to `localStorage`
- Checkout handoff through WooCommerce's shareable checkout link (`/checkout-link/?products=id:qty,...`), which fills the store cart and opens checkout
- Variable, grouped, and external products link to the store's product page to choose options; unpurchasable products cannot be added
- Server-side data fetching with caching / ISR for catalog pages
- Optimized images via `next/image`
- Light and dark theme
- Loading skeletons, empty states, and friendly error fallbacks
- Accessible, keyboard-navigable UI

## Tech stack

- Next.js (App Router) + TypeScript
- Tailwind CSS
- WooCommerce REST API (wc/v3) as the data source, fetched server-side
- `next/image` for images
- Zustand for client cart state, persisted to `localStorage`
- Vitest for unit/component tests, Playwright for a smoke test
- ESLint + Prettier

## Prerequisites

- Node.js 22.x or later (Node.js 20 reached end of life in April 2026)
- A running WooCommerce store (WordPress + WooCommerce) reachable over HTTPS. The checkout handoff needs a WooCommerce version that provides `/checkout-link/` (tested on 11.3).
- WooCommerce REST API keys (a read-only consumer key and consumer secret), created under WooCommerce > Settings > Advanced > REST API
- The store must have at least one published product and one category to see meaningful data

## Install

```
npm install
```

Copy the example environment file and fill in your store details:

```
cp .env.example .env.local
```

See `.env.example` for the required variables. Set `NEXT_PUBLIC_STORE_CURRENCY` (and optionally `NEXT_PUBLIC_STORE_LOCALE`) to match the store's currency; prices default to US dollars. `WOOCOMMERCE_CONSUMER_KEY` and `WOOCOMMERCE_CONSUMER_SECRET` are server-only and must never be prefixed with `NEXT_PUBLIC_`.

## Run

Development server:

```
npm run dev
```

Production build:

```
npm run build
```

The build needs the `WOOCOMMERCE_*` variables from `.env.example` set, even for static pages such as `/_not-found`.

Start the production server (after a build):

```
npm run start
```

The dev server runs on `http://localhost:3000` by default.

## Test

Unit and component tests (Vitest):

```
npm run test
npm run test:coverage   # same, with the coverage gate on lib/ (CI runs this)
```

End-to-end smoke test (Playwright):

```
npm run test:e2e
```

Both the build and the test suite must pass before a feature is considered done. See `docs/testing.md` for details, and `docs/decisions.md` for the main design decisions and the bugs that shaped them.

## Structure

```
woo-headless/
  app/            App Router routes (listing, categories, product detail, layout)
  components/     Reusable UI (product card, cart, buttons, skeletons, states)
  lib/            WooCommerce REST client, types, cart store, utils
  docs/           Architecture, API contracts, design, testing, and design decisions
  tests/          Vitest and Playwright tests
  public/         Static assets
  .env.example    Environment variable template
```

## License

MIT
