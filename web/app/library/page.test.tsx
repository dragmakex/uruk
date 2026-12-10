import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SourceView } from "@/lib/types";
import LibraryPage from "./page";

vi.mock("@/lib/server-identity", () => ({
  identityCookieHeader: vi.fn().mockResolvedValue(""),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
}));

function source(overrides: Partial<SourceView> = {}): SourceView {
  return {
    id: "src_1",
    run_id: "run_1",
    origin: { kind: "url", at: "https://example.org/p" },
    title: "A paper",
    authors: null,
    date: null,
    identifier: null,
    retrieved_at: "2026-10-04T14:00:00Z",
    content_hash: "abc123def456",
    access: "full_text",
    access_limitations: null,
    text_artifact: "art_1",
    ...overrides,
  };
}

/**
 * Stand in for a library of `total` sources: each read is answered with
 * exactly the slice it asked for, and its URL is recorded.
 */
function stubLibrary(total: number): string[] {
  const seen: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL): Promise<Response> => {
    seen.push(String(input));
    const query = new URL(String(input), "http://localhost").searchParams;
    const offset = Number(query.get("offset"));
    const limit = Number(query.get("limit"));
    const sources = Array.from(
      { length: Math.min(limit, Math.max(0, total - offset)) },
      (_, index) =>
        source({ id: `src_${offset + index + 1}`, title: `Paper ${offset + index + 1}` }),
    );
    return new Response(JSON.stringify({ ok: true, sources, total, offset, limit }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });
  return seen;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("LibraryPage", () => {
  it("asks for the first twenty sources with the search-params filters", async () => {
    const seen = stubLibrary(0);
    render(
      await LibraryPage({
        searchParams: Promise.resolve({
          access: "full_text",
          origin: "url",
          q: " heat ",
        }),
      }),
    );
    expect(seen).toEqual([
      "/api/library?offset=0&limit=20&access=full_text&origin=url&q=heat",
    ]);
  });

  it("reads page two as the next twenty and links its neighbours with the filters kept", async () => {
    const seen = stubLibrary(45);
    render(
      await LibraryPage({
        searchParams: Promise.resolve({ access: "full_text", q: "heat", page: "2" }),
      }),
    );

    expect(seen).toEqual(["/api/library?offset=20&limit=20&access=full_text&q=heat"]);
    expect(screen.getByText("45 sources matching")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Paper 21" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Paper 20" })).toBeNull();
    expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();

    const previous = screen.getByRole("link", { name: "Previous library page" });
    expect(previous).toHaveAttribute("href", "/library?access=full_text&q=heat");
    expect(previous).toHaveAttribute("rel", "prev");
    const next = screen.getByRole("link", { name: "Next library page" });
    expect(next).toHaveAttribute("href", "/library?access=full_text&q=heat&page=3");
    expect(next).toHaveAttribute("rel", "next");
  });

  it("shows the last page when the requested one is past the end", async () => {
    const seen = stubLibrary(45);
    render(await LibraryPage({ searchParams: Promise.resolve({ page: "9" }) }));

    expect(seen).toEqual([
      "/api/library?offset=160&limit=20",
      "/api/library?offset=40&limit=20",
    ]);
    expect(screen.getByText("Page 3 of 3")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Paper 45" })).toBeInTheDocument();
  });

  it("needs no pager when every source fits on one page", async () => {
    stubLibrary(3);
    render(await LibraryPage({ searchParams: Promise.resolve({ page: "nonsense" }) }));
    expect(screen.getByText("3 sources across this browser's runs")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "library pages" })).toBeNull();
  });

  it("renders the filters with the active values and no Filter button", async () => {
    stubLibrary(0);
    render(
      await LibraryPage({
        searchParams: Promise.resolve({ access: "full_text", q: "heat" }),
      }),
    );
    const access = screen.getByLabelText("Access");
    expect(access).toHaveValue("full_text");
    expect(screen.getByLabelText("Origin")).toHaveValue("");
    expect(screen.getByLabelText("Metadata")).toHaveValue("heat");
    expect(screen.queryByRole("button", { name: "Filter" })).toBeNull();
  });

  it("links each source to its detail page under its run", async () => {
    stubLibrary(1);
    render(await LibraryPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("link", { name: "Paper 1" })).toHaveAttribute(
      "href",
      "/runs/run_1/sources/src_1",
    );
  });

  it("links to the owner-wide passage search", async () => {
    stubLibrary(0);
    render(await LibraryPage({ searchParams: Promise.resolve({}) }));
    expect(
      screen.getByRole("link", { name: "Search passages" }),
    ).toHaveAttribute("href", "/library/search");
  });

  it("distinguishes a filtered empty result from an empty library", async () => {
    stubLibrary(0);
    render(
      await LibraryPage({ searchParams: Promise.resolve({ q: "nothing" }) }),
    );
    expect(screen.getByText(/no sources match/i)).toBeInTheDocument();
    expect(
      screen.queryByText(/No sources in this browser/i),
    ).not.toBeInTheDocument();
  });

  it("says the API is down instead of showing an empty library", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new Error("offline");
    });
    render(await LibraryPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText(/No sources in this browser/i)).toBeNull();
  });
});
