import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { portraits } from "./Portrait";
it("keeps eight independent animated portraits and their coat masks", () => {
  const { container } = render(<>{Object.values(portraits)}</>);
  for (const selector of [".face", ".eyes", ".prop .paw", ".coat"])
    expect(container.querySelectorAll(selector)).toHaveLength(8);
  expect(
    new Set([...container.querySelectorAll("clipPath")].map((el) => el.id))
      .size,
  ).toBe(8);
});
