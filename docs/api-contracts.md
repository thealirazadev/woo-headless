# API Contracts: WooCommerce REST (wc/v3) consumed by woo-headless

This app **consumes** the WooCommerce REST API. It does not define its own HTTP API. All endpoints below are called **server-side only** via `lib/woocommerce/`. Base URL is `${WOOCOMMERCE_STORE_URL}/wp-json/wc/v3`.

## Authentication

- WooCommerce REST API keys: a **consumer key** and **consumer secret** (read scope is sufficient).
- Sent **over HTTPS only**. Two supported transports:
  - Query string: `?consumer_key=ck_xxx&consumer_secret=cs_xxx` (simplest for server-to-server over HTTPS).
  - HTTP Basic auth header: `Authorization: Basic base64(consumer_key:consumer_secret)`.
- The client (`lib/woocommerce/client.ts`) picks one approach and uses it consistently. Prefer the `Authorization` header so secrets are not written into request URLs that might be logged.
- **Never** send these keys from the browser. If `WOOCOMMERCE_STORE_URL` is not `https://`, the client must refuse to run and log a misconfiguration error.

## Endpoints consumed

### 1. List products — `GET /wp-json/wc/v3/products`

Used by the home listing and category listing.

Query params the app uses:

| Param | Value | Purpose |
| --- | --- | --- |
| `page` | integer >= 1 | Pagination page (default 1) |
| `per_page` | integer, capped (default 12, max 24) | Page size |
| `status` | `publish` | Only published products |
| `category` | category id | Filter by category (category listing) |
| `search` | string | Optional search term |
| `orderby` / `order` | e.g. `date` / `desc` | Sort (optional) |

Response: JSON array of product objects. Relevant fields the app relies on:

```
id, slug, name, permalink, type, status,
price, regular_price, sale_price, on_sale, price_html,
description, short_description,
stock_status, stock_quantity, purchasable,
images: [{ id, src, alt, name }],
categories: [{ id, name, slug }]
```

### 2. Single product — `GET /wp-json/wc/v3/products/{id}`

Used by the product detail page. Same fields as above for one product. If the app routes by slug, resolve slug -> product via `GET /products?slug={slug}` (returns an array; take the first) and then optionally fetch by id, or rely on the array item directly.

- `200` -> map to `Product`.
- `404` -> route calls `notFound()` (app 404 page).

### Displayed prices — `GET /wp-json/wc/store/v1/products?include={ids}&per_page={n}` (Store API)

wc/v3's `price` is the amount as entered in the product editor. A store that enters prices without
tax but displays them with tax ("Display prices in the shop: Including tax") therefore showed
untaxed prices here. After each wc/v3 product read (listing, product page, cart refresh) the app
asks the public Store API for the same ids and uses its `prices.price`, `prices.regular_price`
and `prices.sale_price`, which WooCommerce computes with or without tax to match that setting.
They are integer strings in minor units (`"1105"` with `currency_minor_unit: 2` is 11.05) and are
converted with string arithmetic. No credentials are sent: the Store API is public.

The Store API is optional. When it is disabled, blocked, slow (8 s timeout, no retry), answers
something other than the documented array, or leaves a product out (for example one it does not
expose), that product keeps its wc/v3 price, so tax may again be missing from it. A product with
no wc/v3 price keeps none, so it stays unpurchasable. The cart refresh reads it uncached, catalog
reads cache it for 60 seconds like wc/v3. Tests use a fixture in the documented response shape
(`tests/fixtures/store-api-products.json`); this was not checked against a live store with tax
display set to inclusive.

### Cart refresh — `GET /wp-json/wc/v3/products?include={ids}&per_page={n}&status=publish`

Used by `POST /api/cart/refresh` to re-check the products in a shopper's cart: at most 100 ids per
request (the cart batches larger carts), sent with `cache: 'no-store'` so the answer is not up to
a minute old like catalog reads. Fields read: `price`, `stock_status`, `purchasable`,
`sold_individually`, `manage_stock`, `stock_quantity`, `backorders_allowed`. An id missing from
the answer is treated as no longer for sale.

### 3. Product categories — `GET /wp-json/wc/v3/products/categories`

Used by the categories index and to resolve a category slug to an id for filtering.

Query params used: `per_page` (default 100, capped), `hide_empty` (`true` to skip empty categories on the index), `slug` (to resolve one category).

The API returns at most 100 categories per request, so the index reads `X-WP-TotalPages` from the first response and fetches the remaining pages (four at a time, capped at 20 pages, or 2,000 categories). A store that reports more pages than the cap gets a `woocommerce_categories_truncated` warning in the logs. A failure on any page fails the whole index rather than showing a silently partial list.

Relevant response fields:

```
id, name, slug, parent, count, image: { src, alt } | null
```

## Response fields the app depends on

The mapper (`lib/woocommerce/map.ts`) must tolerate missing/optional fields and never assume presence beyond the core set below. Anything not listed is ignored.

- **Product (required to render):** `id`, `slug`, `name`, `permalink`, `price` or `price_html`, `stock_status`, `images` (may be empty -> use a placeholder image), `purchasable`.
- **Product (detail additionally):** `description`, `short_description`, `regular_price`, `sale_price`, `on_sale`, `categories`.
- **Category:** `id`, `name`, `slug`, `count`.

HTML fields (`price_html`, `description`, `short_description`) are sanitized before rendering.

## Pagination

- WooCommerce returns pagination metadata in **response headers**, not the body:
  - `X-WP-Total` — total number of items.
  - `X-WP-TotalPages` — total number of pages.
- The client reads these headers and returns `{ items, total, totalPages }` so the `Pagination` component can render page controls. Do not attempt to infer totals from array length.
- Page size is fixed by `per_page`; the app caps it (max 24) and clamps `page` to `[1, totalPages]`.

## Rate limits

- WooCommerce core does not impose a fixed documented rate limit, but the host or security plugins may throttle. Treat `429 Too Many Requests` and `5xx` as transient.
- Mitigations in this app:
  - Server-side fetching with **ISR/caching** (`next.revalidate`) drastically reduces call volume; identical catalog pages are served from cache between revalidations.
  - A per-request **timeout** (AbortController, ~8s) prevents hanging on a slow store.
  - A network error, `429`, or `5xx` (except `501`) is retried **once** after a jittered backoff (150-300 ms), or after the server's `Retry-After` when that is 2 seconds or less. A longer `Retry-After` fails fast rather than holding the page render. Each retry logs a `woocommerce_retry` warning with the attempt number and delay.
  - Timeouts are not retried (the attempt has already used its 8 s budget), and neither are `401`/`403`, `404`, or an unparseable body.
  - If the retry also fails, render a retryable error state.

## Error and timeout handling -> UI state mapping

All handled centrally in `lib/woocommerce/client.ts`, which throws a typed `WooCommerceError { status, code, message }`. Routes map errors to UI as follows:

| Condition | Detected as | Server log | UI state |
| --- | --- | --- | --- |
| Network unreachable | fetch throws | `error` event with path | Error fallback + "Try again" |
| Timeout (~8s) | AbortController abort | `code: 'timeout'` | Error fallback + "Try again" |
| `401` / `403` | status | `error` misconfiguration (redact keys) | Generic error (do not reveal auth issue to client) |
| `404` (single product) | status | `warn` | App 404 page (`notFound()`) |
| `429` | status | `warn` retryable (one retry first) | Retryable error state |
| `5xx` | status | `warn` retryable | Retryable error state |
| `200` with a non-JSON body (maintenance page, security challenge) | `response.json()` throws | `error` `code: 'invalid_response'` | Error fallback + "Try again" |
| `200` with empty array | ok | `info` (optional) | Empty state (not an error) |
| `200` with data | ok | `info` (optional, with durationMs) | Rendered content |

- The client never leaks the store URL with credentials, the raw response body, or a stack trace to the browser. UI copy is generic and friendly (see `design.md`).
- Structured logging (`lib/logger.ts`) records `{ level, event, status?, code?, durationMs?, path }` with credentials redacted.
