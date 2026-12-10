"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/** Typing pauses this long before the metadata filter is applied. */
const TYPING_SETTLE_MS = 300;

/**
 * The library's filters, applied as they change: choosing an access level
 * or an origin reloads the list at once, and the metadata field does so
 * once typing pauses. Each filter state is its own URL, starting at page
 * one, so the browser's back button steps through earlier filters.
 */
export function LibraryFilterBar({
  access,
  origin,
  q,
  accessLevels,
  originKinds,
}: {
  access: string;
  origin: string;
  q: string;
  accessLevels: readonly string[];
  originKinds: readonly string[];
}) {
  const router = useRouter();
  const form = useRef<HTMLFormElement | null>(null);
  const typing = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(typing.current), []);

  function apply() {
    window.clearTimeout(typing.current);
    if (form.current === null) return;
    const data = new FormData(form.current);
    const search = new URLSearchParams();
    for (const key of ["access", "origin", "q"]) {
      const value = String(data.get(key) ?? "").trim();
      if (value !== "") search.set(key, value);
    }
    const qs = search.toString();
    router.replace(qs === "" ? "/library" : `/library?${qs}`, { scroll: false });
  }

  return (
    <form
      ref={form}
      method="get"
      className="filter-bar"
      aria-label="Filter sources"
      onSubmit={(event) => {
        event.preventDefault();
        apply();
      }}
    >
      <div className="filter-field">
        <label htmlFor="filter-access">Access</label>
        <select id="filter-access" name="access" defaultValue={access} onChange={apply}>
          <option value="">any</option>
          {accessLevels.map((level) => (
            <option key={level} value={level}>
              {level.replace(/_/g, " ")}
            </option>
          ))}
        </select>
      </div>
      <div className="filter-field">
        <label htmlFor="filter-origin">Origin</label>
        <select id="filter-origin" name="origin" defaultValue={origin} onChange={apply}>
          <option value="">any</option>
          {originKinds.map((kind) => (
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
          type="search"
          defaultValue={q}
          placeholder="title, authors, identifier"
          onChange={() => {
            window.clearTimeout(typing.current);
            typing.current = window.setTimeout(apply, TYPING_SETTLE_MS);
          }}
        />
      </div>
    </form>
  );
}
