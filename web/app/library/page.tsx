import { Button } from "@/components/Button";
import type { Metadata } from "next";
import Link from "next/link";
import { ApiDown } from "@/components/ApiDown";
import { PageLinks, readPage, requestedPage } from "@/components/PageLinks";
import { ApiFailure, fetchLibrary } from "@/lib/api";
import { shortRunId } from "@/lib/format";
import { identityCookieHeader } from "@/lib/server-identity";
import type { LibraryFilter, SourcePage, SourceView } from "@/lib/types";

export const metadata: Metadata = { title: "Library" };
export const dynamic = "force-dynamic";

/** Sources shown per page; each page is its own URL. */
const PAGE_SIZE = 20;

/** The filter values valid on the API; the form offers exactly these. */
const ACCESS_LEVELS = [
  "full_text",
  "abstract_only",
  "metadata_only",
  "unavailable",
] as const;
const ORIGIN_KINDS = ["local_file", "url", "dataset", "code", "supplied"] as const;

function originText(source: SourceView): string {
  const kind = source.origin.kind.replace(/_/g, " ");
  return source.origin.at !== null ? `${kind}: ${source.origin.at}` : kind;
}

function cleanFilter(params: {
  access?: string;
  origin?: string;
  q?: string;
}): LibraryFilter {
  const filter: LibraryFilter = {};
  if (params.access) filter.access = params.access;
  if (params.origin) filter.origin = params.origin;
  if (params.q?.trim()) filter.q = params.q.trim();
  return filter;
}

/** A page of the library under the active filters, as its own URL. */
function libraryHref(filter: LibraryFilter, page: number): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(filter)) search.set(key, value);
  if (page > 1) search.set("page", String(page));
  const qs = search.toString();
  return qs === "" ? "/library" : `/library?${qs}`;
}

/**
 * The sources recorded across this browser's runs, a page at a time, with
 * the provenance facts the engine stores: how each was obtained, how much
 * was readable, and the content hash pinning exactly what was read.
 * Ownerless runs (from builds that predate the web-only product) belong to
 * no browser workspace, so their sources do not appear here. The metadata
 * filters and the page bounds are applied by the API itself.
 */
export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<{
    access?: string;
    origin?: string;
    q?: string;
    page?: string | string[];
  }>;
}) {
  const params = await searchParams;
  const filter = cleanFilter(params);
  const filtered = Object.keys(filter).length > 0;

  let listing: { page: number; totalPages: number; data: SourcePage };
  try {
    const cookie = await identityCookieHeader();
    listing = await readPage(requestedPage(params.page), PAGE_SIZE, (page) =>
      fetchLibrary(page, filter, cookie),
    );
  } catch (e) {
    const detail =
      e instanceof ApiFailure ? `kind: ${e.kind}` : "unexpected failure";
    return (
      <div className="canvas canvas-narrow">
        <div className="page-head">
          <h1>Library</h1>
        </div>
        <ApiDown detail={detail} />
      </div>
    );
  }
  const { sources, total } = listing.data;

  return (
    <div className="canvas canvas-narrow">
      <div className="page-head">
        <h1>Library</h1>
        <span className="micro">
          {total} source{total === 1 ? "" : "s"}
          {filtered ? " matching" : " across this browser's runs"}
        </span>
        <Button href="/library/search" variant="outline" size="sm">
          Search passages
        </Button>
      </div>

      <form method="get" className="filter-bar" aria-label="Filter sources">
        <div className="filter-field">
          <label htmlFor="filter-access">Access</label>
          <select id="filter-access" name="access" defaultValue={params.access ?? ""}>
            <option value="">any</option>
            {ACCESS_LEVELS.map((level) => (
              <option key={level} value={level}>
                {level.replace(/_/g, " ")}
              </option>
            ))}
          </select>
        </div>
        <div className="filter-field">
          <label htmlFor="filter-origin">Origin</label>
          <select id="filter-origin" name="origin" defaultValue={params.origin ?? ""}>
            <option value="">any</option>
            {ORIGIN_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {kind.replace(/_/g, " ")}
              </option>
            ))}
          </select>
        </div>
        <div className="filter-field filter-grow">
          <label htmlFor="filter-q">Metadata</label>
          <input
            id="filter-q"
            name="q"
            type="text"
            defaultValue={params.q ?? ""}
            placeholder="title, authors, identifier"
          />
        </div>
        <Button type="submit" variant="outline" size="sm">
          Filter
        </Button>
      </form>

      {total === 0 ? (
        filtered ? (
          <div className="empty-state">
            <h2>No sources match these filters</h2>
            <p>
              The filters are applied to the recorded metadata exactly;
              loosen them to see every source again.
            </p>
            <Button href="/library" variant="outline" size="sm">
              Clear filters
            </Button>
          </div>
        ) : (
          <div className="empty-state">
            <h2>No sources in this browser&apos;s runs</h2>
            <p>
              Sources are recorded when a run ingests files or URLs or
              acquires literature. Start a run with uploads, URLs, or
              literature search to populate this library.
            </p>
            <Button href="/runs" variant="outline" size="sm">
              View runs
            </Button>
          </div>
        )
      ) : (
        <>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Source</th>
                <th scope="col">Origin</th>
                <th scope="col">Access</th>
                <th scope="col">Run</th>
                <th scope="col">Retrieved</th>
                <th scope="col">Hash</th>
              </tr>
            </thead>
            <tbody>
              {sources.map((source) => (
                <tr key={source.id}>
                  <td data-label="Source">
                    <Link
                      href={`/runs/${encodeURIComponent(source.run_id)}/sources/${encodeURIComponent(source.id)}`}
                    >
                      <strong>{source.title ?? "untitled"}</strong>
                    </Link>
                    {source.authors !== null && (
                      <>
                        <br />
                        <span className="micro">
                          {source.authors}
                          {source.date !== null ? ` (${source.date})` : ""}
                        </span>
                      </>
                    )}
                    {source.access_limitations !== null && (
                      <>
                        <br />
                        <span className="micro">{source.access_limitations}</span>
                      </>
                    )}
                  </td>
                  <td className="micro-ink" data-label="Origin">
                    {originText(source)}
                  </td>
                  <td className="micro-ink" data-label="Access">
                    {source.access.replace(/_/g, " ")}
                  </td>
                  <td data-label="Run">
                    <Link
                      href={`/runs/${encodeURIComponent(source.run_id)}`}
                      className="micro-ink"
                    >
                      {shortRunId(source.run_id)}
                    </Link>
                  </td>
                  <td className="micro-ink" data-label="Retrieved">
                    {source.retrieved_at.slice(0, 10)}
                  </td>
                  <td className="micro-ink" data-label="Hash">
                    {source.content_hash.slice(0, 12)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <PageLinks
          label="library"
          page={listing.page}
          totalPages={listing.totalPages}
          hrefFor={(page) => libraryHref(filter, page)}
        />
        </>
      )}
    </div>
  );
}
