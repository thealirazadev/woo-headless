import { logger } from '@/lib/logger';
import { wooGet, WooCommerceError } from '@/lib/woocommerce/client';
import { mapCategory } from '@/lib/woocommerce/map';
import type { WcCategory } from '@/lib/woocommerce/types';
import type { Category } from '@/lib/types';

const MAX_PER_PAGE = 100;
/** Upper bound on pages fetched for the index: 20 x 100 = 2,000 categories. */
export const MAX_CATEGORY_PAGES = 20;
/** Pages after the first are fetched this many at a time. */
const PAGE_CONCURRENCY = 4;

/**
 * Fetches every product category, following `X-WP-TotalPages` past the API's 100-per-page
 * limit. hideEmpty defaults to true for the categories index.
 *
 * The walk stops after MAX_CATEGORY_PAGES so a misbehaving store cannot fan out into an
 * unbounded number of requests; a truncated list is logged. Categories that shift between
 * pages while the store is being edited are de-duplicated by id.
 */
export async function getCategories(hideEmpty = true): Promise<Category[]> {
  const fetchPage = (page: number) =>
    wooGet<WcCategory[]>('/products/categories', {
      per_page: MAX_PER_PAGE,
      page,
      hide_empty: hideEmpty,
    });

  const first = await fetchPage(1);
  const lastPage = Math.min(first.totalPages, MAX_CATEGORY_PAGES);
  const pages: WcCategory[][] = [first.data];

  for (let start = 2; start <= lastPage; start += PAGE_CONCURRENCY) {
    const batch: number[] = [];
    for (
      let page = start;
      page <= Math.min(lastPage, start + PAGE_CONCURRENCY - 1);
      page++
    ) {
      batch.push(page);
    }
    const results = await Promise.all(batch.map(fetchPage));
    pages.push(...results.map((result) => result.data));
  }

  if (first.totalPages > MAX_CATEGORY_PAGES) {
    logger.warn({
      event: 'woocommerce_categories_truncated',
      message: `Store reports ${first.totalPages} category pages; only the first ${MAX_CATEGORY_PAGES} were fetched`,
    });
  }

  const seen = new Set<number>();
  const categories: Category[] = [];
  for (const raw of pages.flat()) {
    if (seen.has(raw.id)) continue;
    seen.add(raw.id);
    categories.push(mapCategory(raw));
  }
  return categories;
}

/** Resolves a category by slug. Throws WooCommerceError(code: 'not_found') if no match. */
export async function getCategoryBySlug(slug: string): Promise<Category> {
  const { data } = await wooGet<WcCategory[]>('/products/categories', { slug });
  const first = data[0];
  if (!first) {
    throw new WooCommerceError('Category not found', 404, 'not_found');
  }
  return mapCategory(first);
}
