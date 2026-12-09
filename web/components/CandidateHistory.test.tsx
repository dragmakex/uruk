import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CandidateHistory as History, HistoryEntry } from "@/lib/types";
import { CandidateHistory } from "./CandidateHistory";

function entry(overrides: Partial<HistoryEntry> = {}): HistoryEntry {
  return {
    id: "match_1",
    opponent_id: "item_beta",
    opponent_title: "Beta candidate",
    result: "won",
    method: "debate",
    judge_model: "RCP-AIaaS/deepseek-ai/DeepSeek-V4.1-Flash-1017",
    rationale: "Alpha explains the observed effect; Beta does not.",
    rating_before: 1200,
    rating_after: 1216,
    delta: 16,
    created_at: "2026-01-01T00:00:00Z",
    produced_by: null,
    ...overrides,
  };
}

/** One page as the service answers it; `total` defaults to the rows given. */
function history(
  matches: HistoryEntry[],
  overrides: Partial<History> = {},
): History {
  const tally = { won: 0, lost: 0, drew: 0, unresolved: 0 };
  for (const match of matches) tally[match.result] += 1;
  return {
    run_id: "run_test",
    item_id: "item_alpha",
    title: "Alpha candidate",
    matches,
    total: matches.length,
    offset: 0,
    limit: 5,
    through: null,
    tally,
    ...overrides,
  };
}

/** `count` distinct rows, so a page is exactly the slice it declares. */
function rows(count: number, first: Partial<HistoryEntry> = {}): HistoryEntry[] {
  return Array.from({ length: count }, (_, index) =>
    entry(index === 0 ? { id: "row_0", ...first } : { id: `row_${index}` }),
  );
}

interface Seen {
  url: string;
  signal: AbortSignal | null;
}

/** Answer every history read through `respond`, recording what was asked. */
function stubHistory(respond: (url: URL) => History | Promise<History>): Seen[] {
  const seen: Seen[] = [];
  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      seen.push({ url: String(input), signal: init?.signal ?? null });
      const body = await respond(new URL(String(input), "http://localhost"));
      return new Response(JSON.stringify({ ok: true, history: body }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
  );
  return seen;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("CandidateHistory", () => {
  it("says it is reading, then shows what the record says", async () => {
    const seen = stubHistory(() => history([entry()]));
    const { container } = render(
      <CandidateHistory runId="run_test" itemId="item_alpha" />,
    );

    expect(screen.getByText("reading history…")).toBeDefined();
    await waitFor(() => {
      expect(screen.getByText("Beta candidate")).toBeDefined();
    });
    expect(seen.map((request) => request.url)).toEqual([
      "/api/runs/run_test/items/item_alpha/matches?offset=0&limit=5",
    ]);

    // The verdict, the rating it moved, and the judge's own words.
    expect(container.querySelector(".history-mark")?.textContent).toBe("W");
    expect(screen.getByText("won")).toBeDefined();
    expect(screen.getByText(/1200/)).toBeDefined();
    expect(screen.getByText(/1216/)).toBeDefined();
    expect(screen.getByText("+16")).toBeDefined();
    expect(
      screen.getByText("Alpha explains the observed effect; Beta does not."),
    ).toBeDefined();
    expect(screen.getByText(/multi-turn debate/)).toBeDefined();
    expect(screen.getByText(/judge deepseek-ai\/DeepSeek-V4\.1-Flash-1017/)).toBeDefined();
    expect(screen.queryByText(/RCP-AIaaS/)).toBeNull();
    // One page needs no pager.
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("marks a loss and a draw differently from a win", async () => {
    stubHistory(() =>
      history([
        entry({ id: "m1", result: "lost", delta: -16, rating_after: 1184 }),
        entry({
          id: "m2",
          result: "drew",
          delta: 0,
          rating_before: 1184,
          rating_after: 1184,
          opponent_title: "Gamma candidate",
        }),
        entry({
          id: "m3",
          result: "unresolved",
          delta: 0,
          opponent_title: "Delta candidate",
          rationale: "Neither side could be established from the evidence.",
        }),
      ]),
    );
    const { container } = render(
      <CandidateHistory runId="run_test" itemId="item_alpha" />,
    );
    await waitFor(() => {
      expect(screen.getByText("Gamma candidate")).toBeDefined();
    });

    const marks = Array.from(container.querySelectorAll(".history-mark")).map(
      (mark) => mark.textContent,
    );
    expect(marks).toEqual(["L", "=", "–"]);
    expect(screen.getByText("-16")).toBeDefined();
    // Three zero-delta rows would be misleading; the draw and the unresolved
    // verdict both say "0" because that is what the ratings did.
    expect(screen.getAllByText("0").length).toBe(2);
  });

  it("states the server's tally of every match, not a count of the page", async () => {
    stubHistory(() =>
      history(rows(5), {
        total: 12,
        tally: { won: 7, lost: 4, drew: 0, unresolved: 1 },
      }),
    );
    render(<CandidateHistory runId="run_test" itemId="item_alpha" />);
    await waitFor(() => {
      expect(
        screen.getByText(
          /12 matches · 7 won, 4 lost, 1 no basis to decide · newest first/,
        ),
      ).toBeDefined();
    });
    expect(screen.getByText("Page 1 of 3")).toBeDefined();
  });

  it("turns the page with the previous one kept in place until the next is read", async () => {
    const second = Promise.withResolvers<History>();
    const seen = stubHistory((url) =>
      url.searchParams.get("offset") === "0"
        ? history(rows(5, { opponent_title: "Newest opponent" }), { total: 7 })
        : second.promise,
    );
    const { container } = render(
      <CandidateHistory runId="run_test" itemId="item_alpha" />,
    );
    const next = await screen.findByRole("button", {
      name: "Next match history page",
    });
    fireEvent.click(next);

    await waitFor(() => expect(seen).toHaveLength(2));
    expect(seen[1]?.url).toBe(
      "/api/runs/run_test/items/item_alpha/matches?offset=5&limit=5",
    );
    // Still the first page, marked busy, with the pager held.
    expect(screen.getByText("Newest opponent")).toBeDefined();
    expect(container.querySelector(".history-rows")).toHaveAttribute(
      "aria-busy",
      "true",
    );
    expect(next).toBeDisabled();

    second.resolve(
      history(rows(2, { id: "row_5", opponent_title: "Older opponent" }), {
        total: 7,
        offset: 5,
        tally: { won: 7, lost: 0, drew: 0, unresolved: 0 },
      }),
    );
    await waitFor(() => {
      expect(screen.getByText("Older opponent")).toBeDefined();
    });
    expect(screen.queryByText("Newest opponent")).toBeNull();
    expect(screen.getByText("Page 2 of 2")).toBeDefined();
    expect(container.querySelector(".history-rows")).toHaveAttribute(
      "aria-busy",
      "false",
    );
  });

  it("abandons its read when the row closes", async () => {
    const seen = stubHistory(() => Promise.withResolvers<History>().promise);
    const { unmount } = render(
      <CandidateHistory runId="run_test" itemId="item_alpha" />,
    );
    await waitFor(() => expect(seen).toHaveLength(1));
    expect(seen[0]?.signal?.aborted).toBe(false);
    unmount();
    expect(seen[0]?.signal?.aborted).toBe(true);
  });

  it("says a candidate has not fought rather than showing an empty list", async () => {
    stubHistory(() => history([]));
    render(<CandidateHistory runId="run_test" itemId="item_alpha" />);
    await waitFor(() => {
      expect(screen.getByText("no recorded matches yet")).toBeDefined();
    });
    expect(screen.queryByText(/newest first/)).toBeNull();
  });

  it("says the read failed, and reads again on Retry", async () => {
    let fail = true;
    stubHistory(() => {
      if (fail) throw new Error("boom");
      return history([entry()]);
    });
    render(<CandidateHistory runId="run_test" itemId="item_alpha" />);
    await waitFor(() => {
      expect(screen.getByText("history could not be read")).toBeDefined();
    });
    expect(screen.queryByText("no recorded matches yet")).toBeNull();

    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => {
      expect(screen.getByText("Beta candidate")).toBeDefined();
    });
  });

  it("asks once per candidate", async () => {
    const seen = stubHistory(() => history([entry()]));
    const { rerender } = render(
      <CandidateHistory runId="run_test" itemId="item_alpha" />,
    );
    await waitFor(() => {
      expect(screen.getByText("Beta candidate")).toBeDefined();
    });
    rerender(<CandidateHistory runId="run_test" itemId="item_alpha" />);
    expect(seen).toHaveLength(1);
  });
});
