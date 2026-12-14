"use client";

import { memo } from "react";
import { m, type MotionValue } from "framer-motion";

interface Portrait {
  name: string;
  code: string;
  accent: string;
  skin: string;
  src: string;
  visor: string;
}

// Match the head transform in each portrait so the visor can change expression.
function portrait(
  name: string, code: string, accent: string, skin: string,
  tilt: number, width = 1, height = 1,
): Portrait {
  return {
    name, code, accent, skin,
    src: `/images/crew/${name === "Dr. Vega" ? "vega" : name.toLowerCase()}.svg`,
    visor: `rotate(${tilt} 200 245) translate(200 190) scale(${width} ${height}) translate(-200 -190)`,
  };
}

const portraits: Record<string, Portrait> = {
  supervisor: portrait("Dr. Vega", "00", "#849cea", "#bf805d", -6),
  generation: portrait("Edison", "01", "#de7e48", "#ffe2ca", 4, .97, 1.02),
  reflection: portrait("Lilith", "02", "#a58be0", "#faddd2", 6, 1.07, 1.03),
  ranking: portrait("Atlas", "03", "#e36e63", "#b97055", -4, 1.08),
  proximity: portrait("Pythagoras", "04", "#41b9ad", "#f5c8a5", 3, .98, .97),
  evolution: portrait("York", "05", "#f3ab51", "#f4bb8c", -6, 1.03, 1.02),
  meta_review: portrait("Shaka", "06", "#498cd6", "#dd9672", 4, .97, 1.04),
  search: portrait("Iris", "07", "#d26895", "#fff0e7", 5, 1.02, .97),
  tool: portrait("Forge", "08", "#91b0d5", "#995942", 1, 1.08, .97),
};

const unnumbered: Portrait = { name: "", code: "", accent: "#939bc0", skin: "", src: "", visor: "" };

export function portraitFor(role: string): Portrait {
  return Object.hasOwn(portraits, role) ? portraits[role]! : unnumbered;
}

export type MiniMood = "idle" | "happy" | "excited" | "curious";

type Expression = {
  role: string;
  featured?: boolean;
  thinking?: boolean;
  waving?: boolean;
  mood?: MiniMood;
  gazeX?: MotionValue<number>;
  gazeY?: MotionValue<number>;
};

const ink = "#17233f";

// The tablet and hand have independent pivots: the stylus can pause over the
// page, lift to acknowledge a visitor, or follow a line while taking notes.
function Notebook({ skin, accent }: Portrait) {
  return (
    <g stroke={ink} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round">
      <g className="companion-tablet">
        <path d="M92 402Q88 390 102 390H297Q308 390 306 402L293 480H106Z" fill="#465a80" />
        <path d="M98 400Q97 395 106 395H300L289 474H110Z" fill="#637aa1" stroke="none" />
        <circle cx="116" cy="409" r="6" fill={ink} />
        <circle cx="116" cy="409" r="3" fill={accent} stroke="none" />
        <path d="M186 432h28v19h-28zM193 432v8h14v-8M193 451v-5h14v5" fill="none" stroke="#dce8ff" />
        <g className="companion-grip">
          <path d="M315 471L325 438Q325 427 312 416L292 406Q283 404 283 411L305 428L285 423Q276 424 279 431L296 444L283 441Q277 443 280 449L295 468Z" fill={skin} />
          <path d="M285 466L323 442L354 471Z" fill={ink} />
        </g>
      </g>
      <g className="companion-pen">
        <path d="M45 460L65 418L79 399L80 383Q77 375 87 372L112 367Q124 368 130 382L114 400Q106 417 90 427L80 462Z" fill={skin} />
        <path d="M56 349L62 345L149 394L158 404L144 402Z" fill="#f5f9ff" />
        <path d="M64 353L123 387" fill="none" stroke={accent} strokeWidth="3" />
        <path d="M86 396L96 377Q101 371 111 374L129 384Q133 393 123 393L111 389L116 394Q120 401 110 401L113 406Q112 414 102 410L92 416" fill={skin} />
        <path d="M22 470L54 414L96 435L85 469Z" fill={ink} />
        <path d="M54 421L91 439" stroke={accent} strokeWidth="5" />
      </g>
    </g>
  );
}

// Three cells share one image. The coat sits between the two moving layers
// so long hair passes behind the shoulders, not over the lapels.
const layerX = { hair: 0, coat: -400, face: -800 };

function PortraitLayer({ src, part, gazeX, gazeY, children }: {
  src: string;
  part: keyof typeof layerX;
  gazeX?: MotionValue<number>;
  gazeY?: MotionValue<number>;
  children?: React.ReactNode;
}) {
  const cell = (
    <svg width="400" height="460" overflow="hidden">
      <image href={src} x={layerX[part]} width="1200" height="460" />
    </svg>
  );
  if (part === "coat") return cell;
  return (
    <g className="companion-head">
      <m.g style={gazeX ? { x: gazeX, y: gazeY } : undefined}>
        {cell}
        {children}
      </m.g>
    </g>
  );
}

export const MiniAgentAvatar = memo(function MiniAgentAvatar({
  role, featured, mood = "idle", thinking, waving, gazeX, gazeY,
}: Expression) {
  const art = portraitFor(role);
  const light = mood === "happy" ? "M114 188Q149 149 181 182M219 182Q251 149 286 188"
    : mood === "curious" ? "M114 184L177 171M221 173L286 168"
    : "M110 181Q196 164 289 182";
  return (
    <svg
      className="companion"
      viewBox={featured ? "0 -12 400 472" : "0 0 400 400"}
      width="100%" height="100%" aria-hidden="true"
      data-agent={art.name} data-mood={mood}
    >
      {art.src ? (
        <>
          <PortraitLayer src={art.src} part="hair" gazeX={gazeX} gazeY={gazeY} />
          <PortraitLayer src={art.src} part="coat" />
          <PortraitLayer src={art.src} part="face" gazeX={gazeX} gazeY={gazeY}>
            <g transform={art.visor}>
              <g className="companion-light">
                <path d={light} stroke={mood === "excited" ? "#e6ffff" : "#83e6ff"}
                  strokeWidth={featured ? 5 : 8} strokeLinecap="round" fill="none" />
                {featured && mood === "idle" && (
                  <m.g style={gazeX ? { x: gazeX, y: gazeY } : undefined}>
                    <path d="M181 173H219" stroke="#eaffff" strokeWidth="5" strokeLinecap="round" />
                  </m.g>
                )}
              </g>
            </g>
          </PortraitLayer>
          {featured && <Notebook {...art} />}
          {waving && (
            <g transform={featured ? "translate(23 10)" : undefined}>
              <g className="companion-wave" stroke={ink} strokeWidth={featured ? 2.6 : 5} strokeLinejoin="round">
                <path d="M287 363Q254 338 258 304Q261 289 275 304L283 316L280 271Q284 257 295 270L303 301L308 259Q318 245 324 263L322 300L337 270Q351 264 349 284L336 313Q349 297 355 310L335 357L336 400H284Z" fill={art.skin} />
                <path d="M278 374L341 363L368 456H266Z" fill={ink} />
                <path d="M281 382L341 372" stroke={art.accent} strokeWidth="5" />
              </g>
            </g>
          )}
        </>
      ) : <circle cx="200" cy="200" r="120" fill={art.accent} />}
      {thinking && <circle cx="319" cy="82" r="21" fill={art.accent} stroke="white" strokeWidth="7" />}
    </svg>
  );
});
