import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { portraits, supervisor } from "./Portrait";
it("keeps six independent animated portraits and their coat masks", () => {
  const { container } = render(
    <>
      {Object.entries(portraits).map(([name, art]) => (
        <div key={name}>{art}</div>
      ))}
    </>,
  );
  for (const selector of [".face", ".eyes", ".prop .paw", ".coat"])
    expect(container.querySelectorAll(selector)).toHaveLength(6);
  expect(
    new Set([...container.querySelectorAll("clipPath")].map((el) => el.id))
      .size,
  ).toBe(6);
});

it("separates the raised hand and both stars from the still portrait", () => {
  const { container } = render(<>{supervisor}</>);
  expect(container.querySelector(".hand")).not.toBeNull();
  expect(container.querySelectorAll(".spark path")).toHaveLength(2);
});

it("keeps the wink and glitter decorative and separate from the still image", () => {
  const { container } = render(<>{supervisor}</>);
  const wink = container.querySelector(".wink");
  expect(wink).toHaveAttribute("aria-hidden", "true");
  expect(wink?.querySelector(".lid")).not.toBeNull();
  expect(wink?.querySelector(".glitter")).not.toBeNull();
});
