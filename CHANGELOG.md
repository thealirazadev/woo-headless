# Changelog

## Unreleased

Tested end to end against a real WooCommerce 11.3 store (Docker, HTTPS, read-only key).

### Fixed
- The screen reader announcement "Added ... to cart" was derived from the cart's last line, so it
  also fired when a saved cart loaded on page load and named the wrong product after a line was
  removed. It is now set only when something is added. The quantity and Remove buttons of each
  cart line also name their product, so a list of lines no longer reads as identical buttons.
- Pagination's disabled Previous and Next were links with `aria-disabled`, which stayed in the
  tab order and followed their href on Enter. They are now plain text.
- The cart drawer's focus trap read its controls once, when it opened. After a line was
  removed, the cart emptied or the saved cart loaded, Tab from the new last control (or from
  the removed line's button) moved focus to the page behind the drawer. The trap now reads the
  controls on every Tab and brings focus back inside when it has left.
- A product added to the cart while a cart re-check was still waiting for the store was
  removed as "no longer available", because the store's answer did not mention it. Only the
  lines the re-check asked about are changed now.
- A store that enters prices without tax but displays them with tax showed untaxed prices
  here, because wc/v3's `price` is the amount as entered. Product listings, product pages and
  the cart refresh now use the displayed price from the public Store API
  (`/wc/store/v1/products`), and fall back to the wc/v3 price when it does not answer.
- The cart kept the price and stock a product had when it was added, so a shopper could see
  an old price, or reach checkout with something sold out, and only find out at the store.
  The cart page and the Checkout button now re-check every line against the store (one
  uncached request through `POST /api/cart/refresh`): changed prices are updated, quantities
  above the stock on hand are cut, products no longer sold are removed, and a notice says
  what changed before the shopper leaves for checkout.
- Product and cart images hosted outside the store's own media host (an offloaded media
  bucket or another CDN) rendered as broken images in production, because the image
  optimizer refuses hosts outside `images.remotePatterns`. Those images now load directly from
  their host, unoptimized; the store host and its Jetpack CDN copies are still optimized.
- The cart let a shopper add more than the store sells: 99 of a product sold individually,
  or more than the stock on hand when stock is managed without backorders. WooCommerce then
  cut the quantity to 1 or refused the line at checkout. The cart now stops at the store's
  limit.
- Product HTML with a stray closing tag (`</div>`) closed the page's own layout, and an
  unclosed link turned the rest of the page into that link; sanitized HTML is now balanced.
- Checkout went to the domain root for a store installed in a subdirectory
  (`https://example.com/shop`); the handoff now keeps the store path, as REST calls do.
- Checkout handoff left the store cart empty: WooCommerce ignores `add-to-cart[]`
  arrays. The cart now hands off through WooCommerce's `/checkout-link/?products=id:qty`.
- Products the store will not sell (no price, `purchasable: false`) could be added at $0.
- Variable, grouped, and external products could be added without choosing options;
  they now link to the store's product page ("Choose options") and show a "From" price.
- Category and product names showed raw HTML entities ("Caf&eacute; &amp; Bar").
- "1 products" on the categories page.

### Added
- Product search in the header, using the WooCommerce `search` parameter, with a
  no-results state and pagination that keeps the search term.
- Coverage gate on `lib/` and CI on Node 20 and 22.

## 0.1.0

- Catalog, category and product pages from the WooCommerce REST API, client cart,
  checkout handoff, loading and empty states, dark mode.
