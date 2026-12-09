import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ReportPage from "./page";

const { fetchReportMock, ApiFailure } = vi.hoisted(() => ({
  fetchReportMock: vi.fn(),
  ApiFailure: class ApiFailure extends Error {
    constructor(public kind: string) {
      super(kind);
    }
  },
}));

vi.mock("@/lib/api", () => ({ ApiFailure, fetchReport: fetchReportMock }));

vi.mock("@/lib/server-identity", () => ({
  identityCookieHeader: vi.fn().mockResolvedValue(""),
}));

beforeEach(() => {
  fetchReportMock.mockReset();
});

const page = () => ReportPage({ params: Promise.resolve({ id: "run_abc" }) });

describe("ReportPage", () => {
  it("renders the fetched report with its canonical downloads", async () => {
    fetchReportMock.mockResolvedValue({
      run_id: "run_abc",
      markdown: "# Why\n\n## 2. Findings\n\nNo findings were produced.\n",
      manifest: { state: "completed" },
    });
    render(await page());

    expect(screen.getByRole("link", { name: "Download PDF" })).toHaveAttribute(
      "href",
      "/api/runs/run_abc/report.pdf",
    );
    expect(screen.getByRole("link", { name: "Markdown" })).toHaveAttribute(
      "href",
      "/api/runs/run_abc/report.md",
    );
    expect(screen.getByRole("heading", { level: 2, name: "2. Findings" })).toBeInTheDocument();
    expect(screen.getByText("Completed")).toBeInTheDocument();
  });

  it("explains a run that has no report yet and links back to it", async () => {
    fetchReportMock.mockRejectedValue(new ApiFailure("not_found"));
    render(await page());

    expect(screen.getByRole("heading", { name: "No report yet" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to run" })).toHaveAttribute(
      "href",
      "/runs/run_abc",
    );
  });

  it("reports an unreachable service instead of an empty page", async () => {
    fetchReportMock.mockRejectedValue(new ApiFailure("unreachable"));
    render(await page());

    expect(screen.getByRole("alert")).toBeInTheDocument();
  });
});
