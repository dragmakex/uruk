import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PageLinks, readPage, requestedPage } from "./PageLinks";

afterEach(cleanup);

const hrefFor = (page: number) => `/things?page=${page}`;

describe("PageLinks", () => {
  it("renders nothing when everything fits on one page", () => {
    const { container } = render(
      <PageLinks label="things" page={1} totalPages={1} hrefFor={hrefFor} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("links the neighbouring pages with rel and states the current one", () => {
    render(<PageLinks label="things" page={2} totalPages={3} hrefFor={hrefFor} />);

    expect(screen.getByRole("navigation", { name: "things pages" })).toHaveClass(
      "record-table-pager",
    );
    const previous = screen.getByRole("link", { name: "Previous things page" });
    expect(previous).toHaveAttribute("href", "/things?page=1");
    expect(previous).toHaveAttribute("rel", "prev");
    const next = screen.getByRole("link", { name: "Next things page" });
    expect(next).toHaveAttribute("href", "/things?page=3");
    expect(next).toHaveAttribute("rel", "next");
    expect(screen.getByText("Page 2 of 3")).toHaveAttribute("aria-current", "page");
  });

  it("offers no link past either end", () => {
    const { rerender } = render(
      <PageLinks label="things" page={1} totalPages={3} hrefFor={hrefFor} />,
    );
    expect(screen.queryByRole("link", { name: "Previous things page" })).toBeNull();
    expect(screen.getByRole("button", { name: "Previous things page" })).toBeDisabled();

    rerender(<PageLinks label="things" page={3} totalPages={3} hrefFor={hrefFor} />);
    expect(screen.queryByRole("link", { name: "Next things page" })).toBeNull();
    expect(screen.getByRole("button", { name: "Next things page" })).toBeDisabled();
  });
});

describe("requestedPage", () => {
  it("reads a positive whole number and falls back to the first page otherwise", () => {
    expect(requestedPage("3")).toBe(3);
    for (const invalid of [undefined, "", "0", "-2", "1.5", "two", "2abc", ["2", "3"]]) {
      expect(requestedPage(invalid)).toBe(1);
    }
  });
});

describe("readPage", () => {
  const listing = (total: number) =>
    vi.fn(async (page: { offset: number; limit: number }) => ({ total, ...page }));

  it("reads the requested page once when it exists", async () => {
    const read = listing(45);
    expect(await readPage(3, 20, read)).toMatchObject({ page: 3, totalPages: 3 });
    expect(read.mock.calls).toEqual([[{ offset: 40, limit: 20 }]]);
  });

  it("reads the last page instead of one past the end", async () => {
    const read = listing(45);
    const result = await readPage(9, 20, read);
    expect(result).toMatchObject({ page: 3, totalPages: 3, data: { offset: 40 } });
    expect(read.mock.calls).toEqual([
      [{ offset: 160, limit: 20 }],
      [{ offset: 40, limit: 20 }],
    ]);
  });

  it("treats an empty listing as one page", async () => {
    expect(await readPage(1, 20, listing(0))).toMatchObject({ page: 1, totalPages: 1 });
  });
});
