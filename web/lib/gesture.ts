// The Supervisor is index zero; remaining poses follow specialist order.
const poses = [
  [
    [0, 0, -1.7, 1.015],
    [0, -1, 1.2, 1.02],
    [0, 0, -0.4, 1],
  ],
  [
    [0, -14, -8, 1.09],
    [0, 2, 6, 1],
    [0, -6, -2, 1.04],
  ],
  [
    [4, 0, 13, 1.03],
    [6, -2, 16, 1.05],
    [1, -1, 9, 1.02],
  ],
  [
    [0, -17, 0, 1.12],
    [0, 4, 0, 0.96],
    [0, -7, 0, 1.07],
  ],
  [
    [-6, 1, -9, 1.04],
    [7, -3, 10, 1.07],
    [1, 1, -3, 1],
  ],
  [
    [0, 5, 4, 0.93],
    [0, -12, -6, 1.13],
    [0, -2, 3, 1.04],
  ],
  [
    [0, 6, 0, 0.93],
    [0, -3, 0, 1.05],
    [0, 5, 0, 0.95],
  ],
  [
    [-7, 1, -9, 1.11],
    [8, -3, 7, 1.14],
    [-4, -2, -4, 1.07],
  ],
  [
    [0, 0, 8, 1.02],
    [0, -7, -4, 1.08],
    [0, 1, 7, 1],
  ],
];
const wrists = [
  [],
  [-43, 7, -24, 8, -9],
  [-20, 18, 8, -8, 3],
  [-25, 3, 0, 0, 0],
  [-45, 21, -4, 14, -3],
  [-30, 8, -8, 6, 0],
  [-20, 2, -3, 1, 0],
  [6, -37, -16, 11, 0],
  [-25, 35, -22, 35, -10],
];
export function gesture(b: HTMLButtonElement, i: number) {
  if (
    !b.animate ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return;
  for (const a of b.getAnimations({ subtree: true }))
    if (!("transitionProperty" in a)) a.cancel();
  const tween = { duration: 980, easing: "cubic-bezier(.27,.58,.47,1)" };
  const transform = [[0, 0, 0, 1], ...poses[i]!, [0, 0, 0, 1]].map(
    ([x, y, a, s]) => `translate(${x}%,${y}%) rotate(${a}deg) scale(${s})`,
  );
  b.querySelector(".actor")?.animate({ transform }, tween);
  if (i) {
    b.querySelector(".eyes")?.animate(
      { transform: ["scaleY(1)", "scaleY(.08)", "scaleY(1)"] },
      { duration: 160, delay: 260 },
    );
    const flick = [0, 12, 0, 9, 16, 12, 7, 18, 8][i]!;
    for (const ear of b.querySelectorAll(".ear,.sprout")) {
      ear.animate(
        {
          transform: [0, -flick, flick / 2, -flick / 3, 0].map(
            (a) => `rotate(${a}deg)`,
          ),
        },
        { duration: 620, delay: 95 },
      );
    }
  }
  if (i === 0)
    b.querySelector(".spark")?.animate(
      {
        transform: [
          "scale(.25)",
          "scale(1.6) rotate(25deg)",
          "scale(.85)",
          "scale(1)",
        ],
      },
      tween,
    );
  else
    b.querySelector(".prop")?.animate(
      {
        transform: [
          ...wrists[i]!.map(
            (deg, j) =>
              `translateY(${j === 0 ? 36 : j === 1 ? -19 : j === 3 ? -12 : 0}%) rotate(${deg}deg) scale(${j === 0 ? 0.34 : j === 1 ? 1.26 : 1.04})`,
          ),
          "none",
        ],
      },
      { duration: 1150, easing: "cubic-bezier(.22,.51,.55,1)" },
    );
}
