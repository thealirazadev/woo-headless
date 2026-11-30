import type { ReactElement } from 'react';
import { formatPrice } from '@/lib/format';

interface PriceProps {
  price: string;
  regularPrice?: string;
  onSale?: boolean;
  /** Show "From" before the price, for products whose price depends on chosen options. */
  from?: boolean;
  className?: string;
}

/**
 * Renders the current price, plus a struck-through regular price when the item is on sale.
 * Renders nothing for a product without a price (WooCommerce sends an empty string).
 */
export function Price({
  price,
  regularPrice,
  onSale,
  from = false,
  className = '',
}: PriceProps): ReactElement | null {
  const formatted = formatPrice(price);
  if (!formatted) return null;
  const showRegular = onSale && regularPrice && regularPrice !== price && formatPrice(regularPrice);

  return (
    <span className={`inline-flex items-baseline gap-2 ${className}`.trim()}>
      <span className="text-base font-bold tabular-nums text-fg">
        {from ? `From ${formatted}` : formatted}
      </span>
      {showRegular ? (
        <span className="text-sm tabular-nums text-fg-muted line-through">
          {formatPrice(regularPrice)}
        </span>
      ) : null}
    </span>
  );
}
