import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AgentReportPage from "./page";

const { fetchAgentReportMock, ApiFailure } = vi.hoisted(() => ({
  fetchAgentReportMock: vi.fn(),
  ApiFailure: class ApiFailure extends Error {
    constructor(public kind: string) {
      super(kind);
    }
  },
}));

vi.mock("@/lib/api", () => ({ ApiFailure, fetchAgentReport: fetchAgentReportMock }));

vi.mock("@/lib/server-identity", () => ({
  identityCookieHeader: vi.fn().mockResolvedValue(""),
}));

beforeEach(() => {
  fetchAgentReportMock.mockReset();
});

const page = (query: Record<string, string | string[]> = {}) =>
  AgentReportPage({
    params: Promise.resolve({ id: "run_abc" }),
    searchParams: Promise.resolve(query),
  });

describe("AgentReportPage", () => {
  it("pages a collection from its query parameter and ignores malformed ones", async () => {
    fetchAgentReportMock.mockResolvedValue({
      sources: Array.from({ length: 12 }, (_, index) => ({ id: `src_${index + 1}` })),
      works: Array.from({ length: 12 }, (_, index) => ({ id: `work_${index + 1}` })),
    });
    const { container } = render(await page({ sources: "2", works: "two" }));

    const [sources, works] = Array.from(container.querySelectorAll("details.rpt-disclosure"));
    expect(sources).toHaveAttribute("open");
    expect(sources).toHaveTextContent("11 to 12 of 12");
    expect(works).not.toHaveAttribute("open");
    expect(works).toHaveTextContent("1 to 10 of 12");
  });

  it("explains a run that has no agent report yet", async () => {
    fetchAgentReportMock.mockRejectedValue(new ApiFailure("not_found"));
    render(await page());

    expect(screen.getByRole("heading", { name: "No agent report yet" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to run" })).toHaveAttribute(
      "href",
      "/runs/run_abc",
    );
  });
});
