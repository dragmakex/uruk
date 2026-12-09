import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CitationView } from "@/lib/types";
import CitationsPage from "./page";

vi.mock("@/lib/server-identity", () => ({
  identityCookieHeader: vi.fn().mockResolvedValue(""),
}));

function citations(): CitationView[] {
  return [
    {
      origin: { kind: "deliverable_claim", basis: "source_reported" },
      claim: "the alloy melts at 900K",
      source_id: "src_1",
      source_title: "A paper",
      locator: "chars 10..90",
      resolution: {
        kind: "span",
        start: 10,
        end: 90,
        text: "the exact cited bytes",
        truncated: false,
      },
    },
    {
      origin: { kind: "review_observation", review_id: "rev_1" },
      claim: "figure 3 contradicts this",
      source_id: "src_1",
      source_title: "A paper",
      locator: "p. 4",
      resolution: { kind: "source_locator" },
    },
    {
      origin: { kind: "deliverable_claim", basis: "model_asserted" },
      claim: "ghost claim",
      source_id: "src_404",
      source_title: null,
      locator: null,
      resolution: {
        kind: "unresolved",
        reason: "the cited source src_404 is not recorded by this run",
      },
    },
  ];
}

/**
 * Stand in for the run's citations: each read is answered with exactly the
 * slice it asked for, and its URL is recorded.
 */
function stubCitations(all: CitationView[]): string[] {
  const seen: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL): Promise<Response> => {
    seen.push(String(input));
    const query = new URL(String(input), "http://localhost").searchParams;
    const offset = Number(query.get("offset"));
    const limit = Number(query.get("limit"));
    const body = {
      ok: true,
      citations: all.slice(offset, offset + limit),
      total: all.length,
      offset,
      limit,
    };
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });
  return seen;
}

function props(page?: string) {
  return {
    params: Promise.resolve({ id: "run_1" }),
    searchParams: Promise.resolve(page === undefined ? {} : { page }),
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("CitationsPage", () => {
  it("quotes a verified span's exact text", async () => {
    const seen = stubCitations(citations());
    render(await CitationsPage(props()));
    expect(seen).toEqual(["/api/runs/run_1/citations?offset=0&limit=20"]);
    expect(screen.getByText("the exact cited bytes")).toBeInTheDocument();
    expect(screen.getByText("the alloy melts at 900K")).toBeInTheDocument();
  });

  it("links a coarse locator to its source rather than quoting bytes", async () => {
    stubCitations(citations());
    render(await CitationsPage(props()));
    const links = screen.getAllByRole("link", { name: "A paper" });
    expect(links[0]).toHaveAttribute("href", "/runs/run_1/sources/src_1");
    expect(screen.getByText("p. 4")).toBeInTheDocument();
  });

  it("states an unresolved citation's reason verbatim", async () => {
    stubCitations(citations());
    render(await CitationsPage(props()));
    expect(
      screen.getByText("the cited source src_404 is not recorded by this run"),
    ).toBeInTheDocument();
  });

  it("says when a run has no citations yet", async () => {
    stubCitations([]);
    render(await CitationsPage(props()));
    expect(screen.getByText(/no citations/i)).toBeInTheDocument();
  });

  it("reads page two as the next twenty and links its neighbours", async () => {
    const [first] = citations();
    const seen = stubCitations(
      Array.from({ length: 41 }, (_, index) => ({
        ...first!,
        claim: `claim ${index + 1}`,
      })),
    );
    render(await CitationsPage(props("2")));

    expect(seen).toEqual(["/api/runs/run_1/citations?offset=20&limit=20"]);
    expect(screen.getByText("41 citations")).toBeInTheDocument();
    expect(screen.getByText("claim 21")).toBeInTheDocument();
    expect(screen.queryByText("claim 20")).toBeNull();
    expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Previous citations page" }),
    ).toHaveAttribute("href", "/runs/run_1/citations");
    expect(screen.getByRole("link", { name: "Next citations page" })).toHaveAttribute(
      "href",
      "/runs/run_1/citations?page=3",
    );
  });
});
