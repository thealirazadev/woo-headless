import Link from 'next/link';
import type { ReactElement } from 'react';

interface PaginationProps {
  page: number;
  totalPages: number;
  basePath: string;
}

const LINK_CLASSES =
  'rounded-md border border-border px-3 py-2 text-sm font-medium text-fg transition-colors ' +
  'hover:bg-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ' +
  'focus-visible:outline-focus-ring';

/** Prev/next pagination driven by the real `total`/`totalPages` from the WooCommerce response. */
export function Pagination({
  page,
  totalPages,
  basePath,
}: PaginationProps): ReactElement | null {
  const separator = basePath.includes('?') ? '&' : '?';
  if (totalPages <= 1) return null;

  const isFirst = page <= 1;
  const isLast = page >= totalPages;
  const prevPage = Math.max(1, page - 1);
  const nextPage = Math.min(totalPages, page + 1);

  // A disabled end is plain text: a link with aria-disabled stays in the tab order and still
  // follows its href on Enter, since pointer-events only stops the mouse.
  const pageLink = (label: string, target: number, disabled: boolean): ReactElement =>
    disabled ? (
      <span aria-disabled="true" className={`${LINK_CLASSES} opacity-50`}>
        {label}
      </span>
    ) : (
      <Link href={`${basePath}${separator}page=${target}`} className={LINK_CLASSES}>
        {label}
      </Link>
    );

  return (
    <nav aria-label="Pagination" className="mt-8 flex items-center justify-center gap-4">
      {pageLink('Previous', prevPage, isFirst)}
      <span className="text-sm text-fg-muted">
        Page {page} of {totalPages}
      </span>
      {pageLink('Next', nextPage, isLast)}
    </nav>
  );
}
