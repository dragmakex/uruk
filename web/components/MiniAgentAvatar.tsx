"use client";

import { memo, useEffect, useId, useState } from "react";
import { m, type MotionValue } from "framer-motion";

// The gallery models are rendered once with a front-facing head. Both crops
// share the same eye coordinates; only the viewBox and the pose change.
interface Portrait {
  name: string;
  code: string;
  accent: string;
  iris: string;
  tilt: number;
}

const portraits: Record<string, Portrait> = {
  supervisor: { name: "Stella", code: "00", accent: "#8799de", iris: "#5265c3", tilt: 2.7 },
  generation: { name: "Edison", code: "01", accent: "#e6a44b", iris: "#e4642e", tilt: -4.6 },
  reflection: { name: "Lilith", code: "02", accent: "#ae86cf", iris: "#a760ce", tilt: 3.4 },
  ranking: { name: "Atlas", code: "03", accent: "#e58685", iris: "#b35142", tilt: 0 },
  proximity: { name: "Pythagoras", code: "04", accent: "#61ae9d", iris: "#168c79", tilt: -2.9 },
  evolution: { name: "York", code: "05", accent: "#e5975f", iris: "#658246", tilt: 5.2 },
  meta_review: { name: "Shaka", code: "06", accent: "#72a9d4", iris: "#257bd1", tilt: 0 },
  search: { name: "Iris", code: "07", accent: "#da739b", iris: "#b64679", tilt: -4.3 },
  tool: { name: "Forge", code: "08", accent: "#939bc0", iris: "#e49525", tilt: 2 },
};

const unnumbered: Portrait = { name: "", code: "", accent: "#939bc0", iris: "", tilt: 0 };

export function portraitFor(role: string): Portrait {
  return Object.hasOwn(portraits, role) ? portraits[role]! : unnumbered;
}

export type MiniMood = "idle" | "happy" | "excited" | "curious";

interface Expression {
  role: string;
  mood?: MiniMood;
  gazeX?: MotionValue<number>;
  gazeY?: MotionValue<number>;
}

const ink = "#2a1d27";

// Keep blink updates local to the eyes. Static reasoning portraits have no
// motion values and never start a timer, even on very long threads.
export const AgentEyes = memo(function AgentEyes({ role, mood, gazeX, gazeY }: Expression) {
  const id = useId();
  const [blinking, setBlinking] = useState(false);
  useEffect(() => {
    if (!gazeX || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let timer: number;
    const schedule = () => {
      timer = window.setTimeout(() => {
        if (document.hidden) return schedule();
        setBlinking(true);
        timer = window.setTimeout(() => {
          setBlinking(false);
          schedule();
        }, 120);
      }, 2100 + Math.random() * 3400);
    };
    schedule();
    return () => window.clearTimeout(timer);
  }, [gazeX]);

  const { iris, tilt } = portraitFor(role);
  const happy = mood === "happy";
  const narrow = ["reflection", "ranking", "meta_review", "tool"].includes(role);
  const height = mood === "curious" ? 1.1 : narrow ? 0.86 : 1;
  const eye = "M-15 3C-14 -17 9 -18 14 -8Q17 2 10 8C3 13 -10 13 -15 3";
  return (
    <g transform={`rotate(${tilt} 118 134)`}>
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          <stop stopColor={ink} />
          <stop offset=".65" stopColor={iris} />
          <stop offset="1" stopColor="#ffefc4" />
        </linearGradient>
        <clipPath id={`${id}-clip`}><path d={eye} /></clipPath>
      </defs>
      {[-1, 1].map((side) => (
        <g key={side} transform={`translate(${118 + side * 28} 148) scale(${side} ${height})`}>
          {blinking || happy ? (
            <path
              d={happy ? "M-13 2Q0 -11 14 1L17 -2" : "M-13 0Q0 6 14 -1L16 -3"}
              fill="none" stroke={ink} strokeWidth={2.8} strokeLinecap="round"
            />
          ) : (
            <g transform={narrow ? "rotate(-7)" : undefined}>
              <path d={eye} fill="#fffdfb" />
              <g clipPath={`url(#${id}-clip)`}>
                {/* Undo the mirror so both pupils follow the same pointer. */}
                <g transform={`translate(-1.5 0) scale(${side} 1)`}>
                  <m.g style={{ x: gazeX, y: gazeY }}>
                    <ellipse cy={-1} rx={10.4} ry={13.5} fill={`url(#${id})`} stroke={ink} strokeWidth={1.2} />
                    <ellipse cy={-3} rx={5.6} ry={9.2} fill={ink} />
                    <circle cx={-4.4} cy={-5.8} r={mood === "excited" ? 4.3 : 3.3} fill="white" />
                    <circle cx={4.5} cy={3.4} r={1.5} fill="white" />
                  </m.g>
                </g>
              </g>
              <path d="M-15 3C-16 -11 -5 -19 10 -14Q14 -12 18 -16L16 -11L20 -13Q19 -9 14 -7C8 -15 -10 -14 -15 3" fill={ink} />
            </g>
          )}
        </g>
      ))}
    </g>
  );
});

export const MiniAgentAvatar = memo(function MiniAgentAvatar({
  thinking,
  waving,
  ...expression
}: Expression & { thinking?: boolean; waving?: boolean }) {
  const { name, accent } = portraitFor(expression.role);
  return (
    <svg viewBox="0 21 236 236" width="100%" height="100%" aria-hidden="true">
      {name ? (
        <>
          <image href={`/images/crew/${name.toLowerCase()}.webp`} y={21} width={236} height={236} />
          <AgentEyes {...expression} />
        </>
      ) : (
        <circle cx={118} cy={139} r={60} fill={accent} />
      )}
      {waving && (
        <m.g
          style={{ transformOrigin: "191px 216px" }}
          initial={{ rotate: -18, scale: 0.7, opacity: 0 }}
          animate={{ rotate: [-16, 22, -16, 20, -10, 0], scale: 1, opacity: 1 }}
          transition={{ duration: 0.72, ease: "easeInOut" }}
        >
          <path
            d="M180 218Q165 205 169 185Q171 174 178 185L179 163Q182 154 188 163L190 179L194 157Q201 151 202 162L201 182Q216 158 214 177L209 200Q204 217 190 220Z"
            fill="#fffdf5" stroke={ink} strokeWidth={4} strokeLinejoin="round"
          />
        </m.g>
      )}
      {thinking && <circle cx={189} cy={67} r={13} fill={accent} stroke="white" strokeWidth={5} />}
    </svg>
  );
});
