import { parseRefreshIds, type CartSnapshot } from '@/lib/cart/refresh';
import { WooCommerceError } from '@/lib/woocommerce/client';
import { getProductsByIds } from '@/lib/woocommerce/products';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

/**
 * Current price and stock of the products in a shopper's cart, read from the store without
 * the catalog cache. The cart calls this when the cart page loads and right before the
 * checkout handoff. Only public product data comes back; the credentials stay on the server.
 */
export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'invalid_request' }, { status: 400, headers: NO_STORE });
  }

  const ids = parseRefreshIds(body);
  if (ids === null) {
    return Response.json({ error: 'invalid_request' }, { status: 400, headers: NO_STORE });
  }

  try {
    const products = await getProductsByIds(ids);
    const snapshot: CartSnapshot = {};
    for (const product of products) {
      snapshot[product.id] = {
        price: product.price,
        stockStatus: product.stockStatus,
        purchasable: product.purchasable,
        maxQuantity: product.maxQuantity,
      };
    }
    return Response.json({ products: snapshot }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof WooCommerceError) {
      return Response.json({ error: 'store_unavailable' }, { status: 502, headers: NO_STORE });
    }
    throw err;
  }
}
