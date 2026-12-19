import type { CSSProperties } from "react";
import { SPECIALISTS, SUPERVISOR } from "@/lib/crew";
import { Portrait } from "./Portrait";

/**
 * The homepage stage: Dr. Vega (00) at the lab bench, the six specialists
 * (01–06) around her, and the workshop they share — a hand-drawn retro
 * research lab (reel deck, glassware, a CRT terminal) rendered as inline SVG
 * in the palette's hairlines, so both themes draw it. Everything decorative
 * is `aria-hidden` and every idle animation is gated behind
 * `prefers-reduced-motion` (globals.css). Static markup: positioning and
 * motion are pure CSS.
 */
export function LabStage() {
  return (
    <div className="lab-stage">
      <svg
        className="lab-bench"
        viewBox="0 0 1200 620"
        preserveAspectRatio="xMidYMax meet"
        aria-hidden="true"
      >
        {/* wall dressing: shelf, pinned note, clock, lamp, cables */}
        <g className="lab-wall">
          <path d="M0 556h1200" className="lab-hairline" />
          <path d="M118 556v-86M1082 556v-86" className="lab-hairline lab-leg" />
          {/* shelf with jars and books */}
          <rect x="150" y="168" width="300" height="12" rx="2" className="lab-fill" />
          <path d="M156 180v10M444 180v10" className="lab-hairline" />
          <g className="lab-fill">
            <rect x="168" y="128" width="16" height="40" rx="2" />
            <rect x="192" y="118" width="16" height="50" rx="2" />
            <rect x="222" y="136" width="12" height="32" rx="2" />
            <rect x="240" y="126" width="14" height="42" rx="2" />
            <rect x="262" y="132" width="18" height="36" rx="2" />
          </g>
          <g className="lab-jar">
            <rect x="330" y="130" width="26" height="38" rx="3" />
            <rect x="366" y="122" width="30" height="46" rx="3" />
            <circle cx="343" cy="158" r="4" />
            <circle cx="381" cy="152" r="5" />
          </g>
          {/* pinned note with a scribbled waveform */}
          <g className="lab-note">
            <path d="M470 128l70 6-5 76-70-6z" className="lab-fill" />
            <path d="M504 128v8" className="lab-hairline" />
            <path d="M482 158q10 -12 20 0t20 0t20 0" className="lab-scribble" />
            <path d="M484 178q12 -10 22 0t22 0" className="lab-scribble" />
          </g>
          {/* wall clock */}
          <g className="lab-clock">
            <circle cx="1004" cy="184" r="34" className="lab-fill" />
            <circle cx="1004" cy="184" r="27" className="lab-face" />
            <path d="M1004 184V166M1004 184l12 8" className="lab-hairline" />
          </g>
          {/* hanging lamp */}
          <g className="lab-lamp">
            <path d="M600 0v34" className="lab-hairline" />
            <path d="M578 52l22 -18 22 18z" className="lab-fill" />
            <ellipse cx="600" cy="56" rx="26" ry="7" className="lab-glow" />
          </g>
        </g>

        {/* the bench */}
        <g className="lab-table">
          <rect x="90" y="470" width="1020" height="20" rx="3" className="lab-fill" />
          <path d="M90 490h1020" className="lab-hairline" />
          <path d="M180 490l-24 66M1020 490l24 66" className="lab-hairline" />
        </g>

        {/* reel-to-reel deck */}
        <g className="lab-deck">
          <rect x="158" y="384" width="188" height="86" rx="5" className="lab-fill" />
          <path d="M196 386h112" className="lab-tape" />
          <g className="lab-reel lab-reel--a">
            <circle cx="196" cy="420" r="26" className="lab-face" />
            <circle cx="196" cy="420" r="7" className="lab-hub" />
            <path
              d="M196 398v10M196 432v10M174 420h10M208 420h10M181 405l7 7M204 428l7 7M211 405l-7 7M188 428l-7 7"
              className="lab-hairline"
            />
          </g>
          <g className="lab-reel lab-reel--b">
            <circle cx="308" cy="420" r="26" className="lab-face" />
            <circle cx="308" cy="420" r="7" className="lab-hub" />
            <path
              d="M308 398v10M308 432v10M286 420h10M320 420h10M293 405l7 7M316 428l7 7M323 405l-7 7M300 428l-7 7"
              className="lab-hairline"
            />
          </g>
          <circle cx="242" cy="452" r="7" className="lab-dial" />
          <circle cx="268" cy="452" r="7" className="lab-dial" />
          <rect x="176" y="446" width="34" height="12" rx="2" className="lab-vent" />
        </g>

        {/* glassware with rising bubbles */}
        <g className="lab-glassware">
          <path d="M420 470v-16M492 470v-16M414 454h84" className="lab-hairline" />
          <path
            d="M438 384h18v26l24 40q6 12-8 12h-50q-14 0-8-12l24-40z"
            className="lab-flask"
          />
          <path d="M442 452h32" className="lab-hairline" />
          <circle className="lab-bubble lab-bubble--a" cx="447" cy="448" r="3" />
          <circle className="lab-bubble lab-bubble--b" cx="457" cy="450" r="2.4" />
          <circle className="lab-bubble lab-bubble--c" cx="452" cy="452" r="2" />
          <path
            d="M496 404h16v20l18 30q6 10-6 10h-40q-12 0-6-10l18-30z"
            className="lab-flask"
          />
          <circle className="lab-bubble lab-bubble--b" cx="505" cy="452" r="2.4" />
          <circle className="lab-bubble lab-bubble--a" cx="513" cy="448" r="2.6" />
        </g>

        {/* CRT terminal with a live-looking waveform */}
        <g className="lab-crt">
          <rect x="800" y="348" width="204" height="122" rx="7" className="lab-fill" />
          <rect x="814" y="360" width="164" height="92" rx="4" className="lab-screen" />
          <path
            d="M822 408q9 -20 18 0t18 0t18 0t18 0t18 0t18 0t18 0t18 0"
            className="lab-wave"
          />
          <g className="lab-scanlines">
            <path d="M816 378h160M816 398h160M816 418h160M816 438h160" />
          </g>
          <path d="M878 470l10 -18h28l10 18z" className="lab-fill" />
          <circle cx="986" cy="412" r="6" className="lab-dial" />
          <circle cx="986" cy="440" r="6" className="lab-dial" />
          <circle cx="960" cy="412" r="6" className="lab-dial" />
        </g>

        {/* keyboard, floppies, mug */}
        <g className="lab-desk">
          <rect x="640" y="456" width="120" height="14" rx="3" className="lab-fill" />
          <path d="M652 460h96M652 465h96" className="lab-hairline" />
          <g className="lab-fill">
            <rect x="700" y="430" width="44" height="8" rx="2" />
            <rect x="704" y="438" width="44" height="8" rx="2" />
            <rect x="700" y="446" width="44" height="8" rx="2" />
          </g>
          <g className="lab-mug">
            <path d="M1076 440h34v30h-34z" className="lab-fill" />
            <path d="M1110 446q12 2 0 18" className="lab-hairline" />
            <path className="lab-steam" d="M1086 428q4 -8 0 -14M1096 430q4 -8 0 -14" />
          </g>
        </g>
      </svg>

      {/* the supervisor at the bench */}
      <figure className="lab-lead">
        <figcaption className="micro lab-lead-tag">
          <span className="lab-lead-code">{SUPERVISOR.code}</span>
          {SUPERVISOR.name} · {SUPERVISOR.label}
        </figcaption>
        <div className="lab-lead-frame">
          <Portrait member={SUPERVISOR} />
        </div>
      </figure>

      {/* the six specialists */}
      <div className="lab-orbit" aria-label="The six specialist roles">
        {SPECIALISTS.map((m, index) => (
          <div
            key={m.role}
            className="lab-chip"
            style={{ "--accent": m.accent, "--i": index } as CSSProperties}
          >
            <span className="lab-chip-frame">
              <Portrait member={m} />
            </span>
            <span className="lab-chip-meta">
              <span className="micro lab-chip-code">{m.code}</span>
              <span className="lab-chip-name">{m.label}</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
