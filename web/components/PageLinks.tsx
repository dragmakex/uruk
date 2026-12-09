import type { PageBounds, PageRequest } from "@/lib/types";
import { Button } from "./Button";

/** Far beyond any real listing, and small enough that offsets stay exact. */
const MAX_PAGE = 1_000_000;

/**
 * The 1-based page a `?page=` value asks for. Anything that is not a
 * positive whole number is page 1; whether the page exists is settled by
 * [`readPage`], once the listing has said how long it is.
 */
export function requestedPage(value: string | string[] | undefined): number {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return 1;
  return Math.min(Math.max(Number(value), 1), MAX_PAGE);
}

/**
 * Read the requested page of a listing. A page past the end is not an
 * error and not an empty list: the listing's own total names the last
 * page, and that one is read instead.
 */
export async function readPage<T extends PageBounds>(
  requested: number,
  pageSize: number,
  read: (page: PageRequest) => Promise<T>,
): Promise<{ page: number; totalPages: number; data: T }> {
  const data = await read({ offset: (requested - 1) * pageSize, limit: pageSize });
  const totalPages = Math.max(1, Math.ceil(data.total / pageSize));
  if (requested <= totalPages) return { page: requested, totalPages, data };
  return {
    page: totalPages,
    totalPages,
    data: await read({ offset: (totalPages - 1) * pageSize, limit: pageSize }),
  };
}

/**
 * Previous/next links for a server-rendered listing, in the same shape as
 * the record pager. Each page is its own URL, so a page can be linked,
 * reloaded, and reached with the back button. A single page needs none.
 */
export function PageLinks({
  label,
  page,
  totalPages,
  hrefFor,
}: {
  label: string;
  page: number;
  totalPages: number;
  hrefFor: (page: number) => string;
}) {
  if (totalPages <= 1) return null;
  const previous = `Previous ${label} page`;
  const next = `Next ${label} page`;

  return (
    <nav className="record-table-pager" aria-label={`${label} pages`}>
      {page > 1 ? (
        <Button
          href={hrefFor(page - 1)}
          rel="prev"
          size="xs"
          variant="outline"
          aria-label={previous}
          title={previous}
        >
          <span aria-hidden="true">←</span>
        </Button>
      ) : (
        <Button size="xs" variant="outline" aria-label={previous} disabled>
          <span aria-hidden="true">←</span>
        </Button>
      )}
      <span className="micro" aria-current="page">
        Page {page} of {totalPages}
      </span>
      {page < totalPages ? (
        <Button
          href={hrefFor(page + 1)}
          rel="next"
          size="xs"
          variant="outline"
          aria-label={next}
          title={next}
        >
          <span aria-hidden="true">→</span>
        </Button>
      ) : (
        <Button size="xs" variant="outline" aria-label={next} disabled>
          <span aria-hidden="true">→</span>
        </Button>
      )}
    </nav>
  );
}
