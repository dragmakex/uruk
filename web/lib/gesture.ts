// Subtle individual shifts. The button and its label stay put.
const poses = [
  [0, -1, -1.7],
  [1, -3, -3],
  [2, 0, 4],
  [0, -3, 0],
  [-2, -1, -3],
  [0, -2, 2],
  [0, 2, 0],
] as const;
export function gesture(b: HTMLButtonElement, i: number) {
  if (
    !b.animate ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return;
  const actor = b.querySelector(".actor");
  if (!actor) return;
  for (const animation of actor.getAnimations({ subtree: true }))
    if (
      !(animation instanceof CSSAnimation) &&
      !(animation instanceof CSSTransition)
    )
      animation.cancel();
  const [x, y, angle] = poses[i]!;
  const tween = { duration: 540, easing: "cubic-bezier(.27,.58,.47,1)" };
  actor.animate(
    {
      transform: ["none", `translate(${x}%,${y}%) rotate(${angle}deg)`, "none"],
    },
    tween,
  );
  if (!i) {
    const wink = actor.querySelector(".wink");
    for (const animation of wink?.getAnimations({ subtree: true }) ?? []) {
      animation.currentTime = animation.effect?.getTiming().delay ?? 0;
    }
    return;
  }
  actor
    .querySelector(".eyes")
    ?.animate(
      { transform: ["scaleY(1)", "scaleY(.08)", "scaleY(1)"] },
      { duration: 160, delay: 260 },
    );
  for (const ear of actor.querySelectorAll(".ear")) {
    ear.animate({ transform: ["none", `rotate(${angle}deg)`, "none"] }, tween);
  }
  actor
    .querySelector(".prop")
    ?.animate(
      { transform: [`translateY(12%) rotate(${angle * 2}deg)`, "none"] },
      { duration: 280, easing: "ease-out" },
    );
}
