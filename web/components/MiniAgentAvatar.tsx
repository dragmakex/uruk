"use client";

import { memo } from "react";
import { m, type MotionValue } from "framer-motion";

/**
 * Satellite numbers follow the order in which the AI co-scientist paper
 * enumerates its specialized agents (Generation 01 through Meta-review 06).
 */
export const SATELLITE_CODE: Record<string, string> = {
  generation: "01",
  reflection: "02",
  ranking: "03",
  proximity: "04",
  evolution: "05",
  meta_review: "06",
  search: "07",
  tool: "08",
};

export type MiniMood = "idle" | "happy" | "excited" | "curious";

/**
 * Six gender-swapped retro-futuristic specialist researcher avatars lightly
 * inspired by a multi-satellite genius-scientist lab (100% original,
 * non-copyright) drawn in URUKAI's bold charcoal-navy ink-line editorial style
 * with lively cursor-following eyes, random blinking, expressive moods,
 * rosy blush on interaction, and an animated waving hand gesture.
 */
export const MiniAgentAvatar = memo(function MiniAgentAvatar({
  role,
  accentHex,
  thinking,
  blinking = false,
  mood = "idle",
  waving = false,
  gazeX,
  gazeY,
}: {
  role: string;
  accentHex: string;
  thinking: boolean;
  blinking?: boolean;
  mood?: MiniMood;
  waving?: boolean;
  gazeX?: MotionValue<number>;
  gazeY?: MotionValue<number>;
}) {
  const ink = "#131d36";
  const porcelain = "#f6f8fd";
  const happyEyes = mood === "happy";
  const eyesClosed = blinking || happyEyes;
  const excited = mood === "excited";
  const showBlush = mood === "happy" || mood === "excited";
  const code = SATELLITE_CODE[role] ?? "";

  const eyeStyle = gazeX && gazeY ? { x: gazeX, y: gazeY } : undefined;

  return (
    <svg
      className="mini-agent-svg"
      viewBox="0 0 76 80"
      width="64"
      height="68"
      fill="none"
      aria-hidden="true"
    >
      {/* ==================== 06 META-REVIEW (Female Visor-Helmet Strategist) ==================== */}
      {role === "meta_review" && (
        <>
          <path
            d="M52 25 C64 26, 68 38, 63 52 C59 47, 57 42, 54 38 Z"
            fill="#2b4a7d"
            stroke={ink}
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <path
            d="M16 78 C17 62, 24 56, 38 56 C52 56, 59 62, 60 78 Z"
            fill={porcelain}
            stroke={ink}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="M27 56 L38 71 L49 56 Z"
            fill="#1a2f5c"
            stroke={ink}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <path
            d="M25 57 C30 62, 46 62, 51 57 L49 52 C44 55, 32 55, 27 52 Z"
            fill={accentHex}
            stroke={ink}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <path
            d="M17 34 C17 14, 59 14, 59 34 C59 46, 51 53, 38 53 C25 53, 17 46, 17 34 Z"
            fill={porcelain}
            stroke={ink}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="M20 31 C24 23, 52 23, 56 31 C56 40, 49 44, 38 44 C27 44, 20 40, 20 31 Z"
            fill="#1b315e"
            stroke={ink}
            strokeWidth="2"
          />
          <path
            d="M25 27.5 Q38 24 50 27.5"
            stroke="#9fc0f7"
            strokeWidth="2.2"
            strokeLinecap="round"
            opacity="0.7"
          />
          {eyesClosed ? (
            <>
              <path
                d={happyEyes ? "M26 36.5 Q30 32.5 34 36.5" : "M26 35 Q30 37.5 34 35"}
                stroke="#dbe9ff"
                strokeWidth="2.1"
                strokeLinecap="round"
              />
              <path
                d={happyEyes ? "M42 36.5 Q46 32.5 50 36.5" : "M42 35 Q46 37.5 50 35"}
                stroke="#dbe9ff"
                strokeWidth="2.1"
                strokeLinecap="round"
              />
            </>
          ) : (
            <m.g style={eyeStyle}>
              <ellipse cx="30" cy="34.5" rx={excited ? 3.4 : 2.9} ry={excited ? 3.4 : 2.9} fill="#dbe9ff" />
              <ellipse cx="46" cy="34.5" rx={excited ? 3.4 : 2.9} ry={excited ? 3.4 : 2.9} fill="#dbe9ff" />
              <circle cx="29" cy="33.4" r="1.1" fill="#ffffff" />
              <circle cx="45" cy="33.4" r="1.1" fill="#ffffff" />
            </m.g>
          )}
          <path
            d={showBlush ? "M33.5 47.6 Q38 51.2 42.5 47.6" : "M34.5 48.2 Q38 50.2 41.5 48.2"}
            stroke={ink}
            strokeWidth="1.7"
            strokeLinecap="round"
          />
          <text x="38" y="21.5" textAnchor="middle" fill={ink} fontSize="7.5" fontWeight="800" fontFamily="ui-monospace, monospace">{code}</text>
        </>
      )}

      {/* ==================== 05 EVOLUTION (Male Cheeky Windswept Prodigy) ==================== */}
      {role === "evolution" && (
        <>
          <path
            d="M15 78 C16 62, 23 56, 38 56 C53 56, 60 62, 61 78 Z"
            fill="#1d2f58"
            stroke={ink}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="M27 56 L38 71 L49 56 Z"
            fill={porcelain}
            stroke={ink}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <path
            d="M22 57 L29 64 L34 57 Z M54 57 L47 64 L42 57 Z"
            fill={accentHex}
            stroke={ink}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <rect x="34" y="48" width="8" height="9" rx="3" fill={porcelain} stroke={ink} strokeWidth="2" />
          <circle cx="17.5" cy="35" r="5" fill={accentHex} stroke={ink} strokeWidth="2" />
          <circle cx="58.5" cy="35" r="5" fill={accentHex} stroke={ink} strokeWidth="2" />
          <path
            d="M21 28 C21 17, 55 17, 55 28 C55 41, 47 50, 38 50.5 C29 50, 21 41, 21 28 Z"
            fill={porcelain}
            stroke={ink}
            strokeWidth="2.2"
          />
          {showBlush && (
            <>
              <ellipse cx="26.5" cy="40.5" rx="3.4" ry="1.8" fill="#f08ea3" opacity="0.45" />
              <ellipse cx="49.5" cy="40.5" rx="3.4" ry="1.8" fill="#f08ea3" opacity="0.45" />
            </>
          )}
          {eyesClosed ? (
            <>
              <path
                d={happyEyes ? "M26 36.2 Q29.5 32.8 33 36.2" : "M26 35.5 Q29.5 37.5 33 35.5"}
                stroke={ink}
                strokeWidth="2"
                strokeLinecap="round"
              />
              <path
                d={happyEyes ? "M43 36.2 Q46.5 32.8 50 36.2" : "M43 35.5 Q46.5 37.5 50 35.5"}
                stroke={ink}
                strokeWidth="2"
                strokeLinecap="round"
              />
            </>
          ) : (
            <m.g style={eyeStyle}>
              <circle cx="29.5" cy="35" r={excited ? 3.2 : 2.7} fill={ink} />
              <circle cx="46.5" cy="35" r={excited ? 3.2 : 2.7} fill={ink} />
              <circle cx="28.6" cy="33.9" r="0.95" fill="#ffffff" />
              <circle cx="45.6" cy="33.9" r="0.95" fill="#ffffff" />
            </m.g>
          )}
          <path d="M25.5 33.2 Q29.5 31.0 33.5 33.4" stroke={ink} strokeWidth="1.8" strokeLinecap="round" />
          <path d="M42.5 33.4 Q46.5 31.0 50.5 33.2" stroke={ink} strokeWidth="1.8" strokeLinecap="round" />
          {showBlush ? (
            <path d="M33 42.4 Q38.5 47.4 44 41.8 Z" fill="#ffffff" stroke={ink} strokeWidth="1.6" strokeLinejoin="round" />
          ) : (
            <path d="M33.5 43.2 Q38.5 45.8 43.5 42.2" stroke={ink} strokeWidth="1.8" strokeLinecap="round" />
          )}
          <path
            d="M17 31 C15 16, 25 8, 39 9 C52 10, 61 17, 58 32 C55 26, 51 23, 46 24 L42 19 L37 26 L31 21 C26 28, 22 33, 17 31 Z"
            fill="#563550"
            stroke={ink}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path d="M25 18 Q39 14 52 19" stroke="#cf96be" strokeWidth="2.8" strokeLinecap="round" opacity="0.85" />
          <text x="38" y="75" textAnchor="middle" fill="#dbe9ff" fontSize="7" fontWeight="800" fontFamily="ui-monospace, monospace">{code}</text>
        </>
      )}

      {/* ==================== 01 GENERATION (Female Bright Twin-Fin Cyber-Inventor) ==================== */}
      {role === "generation" && (
        <>
          <path d="M18 22 L11 10 C15 7, 23 11, 25 18 Z" fill={accentHex} stroke={ink} strokeWidth="2" strokeLinejoin="round" />
          <path d="M58 22 L65 10 C61 7, 53 11, 51 18 Z" fill={accentHex} stroke={ink} strokeWidth="2" strokeLinejoin="round" />
          <circle cx="14" cy="11.5" r="2.2" fill={porcelain} />
          <circle cx="62" cy="11.5" r="2.2" fill={porcelain} />
          <path
            d="M17 78 C18 62, 25 56, 38 56 C51 56, 58 62, 59 78 Z"
            fill={porcelain}
            stroke={ink}
            strokeWidth="2.2"
          />
          <path d="M28 56 C32 62, 44 62, 48 56 L46 52 C42 55, 34 55, 30 52 Z" fill={accentHex} stroke={ink} strokeWidth="1.9" />
          <rect x="34" y="48" width="8" height="8" rx="3" fill={porcelain} stroke={ink} strokeWidth="2" />
          <path
            d="M19 32 C19 14, 57 14, 57 32 C57 44, 49 51, 38 51 C27 51, 19 44, 19 32 Z"
            fill={porcelain}
            stroke={ink}
            strokeWidth="2.2"
          />
          <path
            d="M18.5 30 C19 13, 57 13, 57.5 30 C51 25, 25 25, 18.5 30 Z"
            fill="#284b8e"
            stroke={ink}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path d="M24 22 Q38 18 52 22" stroke="#9ec0f8" strokeWidth="2.8" strokeLinecap="round" />
          {showBlush && (
            <>
              <ellipse cx="25.5" cy="41" rx="3.6" ry="1.9" fill="#f08ea3" opacity="0.52" />
              <ellipse cx="50.5" cy="41" rx="3.6" ry="1.9" fill="#f08ea3" opacity="0.52" />
            </>
          )}
          {eyesClosed ? (
            <>
              <path
                d={happyEyes ? "M25.5 37 Q29.5 33 33.5 37" : "M25.5 36.5 Q29.5 39 33.5 36.5"}
                stroke={ink}
                strokeWidth="2.1"
                strokeLinecap="round"
              />
              <path
                d={happyEyes ? "M42.5 37 Q46.5 33 50.5 37" : "M42.5 36.5 Q46.5 39 50.5 36.5"}
                stroke={ink}
                strokeWidth="2.1"
                strokeLinecap="round"
              />
            </>
          ) : (
            <m.g style={eyeStyle}>
              <circle cx="29.5" cy="36" r={excited ? 3.5 : 3.1} fill={ink} />
              <circle cx="46.5" cy="36" r={excited ? 3.5 : 3.1} fill={ink} />
              <circle cx="28.4" cy="34.8" r="1.1" fill="#ffffff" />
              <circle cx="45.4" cy="34.8" r="1.1" fill="#ffffff" />
            </m.g>
          )}
          <path d="M24.8 33.6 Q29.5 31.0 33.8 33.8" stroke={ink} strokeWidth="1.7" strokeLinecap="round" />
          <path d="M42.2 33.8 Q46.5 31.0 51.2 33.6" stroke={ink} strokeWidth="1.7" strokeLinecap="round" />
          {showBlush ? (
            <path d="M33 43 Q38 48.2 43 43 Z" fill="#f499ab" stroke={ink} strokeWidth="1.6" strokeLinejoin="round" />
          ) : (
            <path d="M33.5 43.8 Q38 46.8 42.5 43.8" stroke={ink} strokeWidth="1.7" strokeLinecap="round" />
          )}
          <text x="38" y="21.5" textAnchor="middle" fill="#ffffff" fontSize="7.2" fontWeight="800" fontFamily="ui-monospace, monospace">{code}</text>
        </>
      )}

      {/* ==================== 02 REFLECTION (Female Serene Geometric Scholar-Bot) ==================== */}
      {role === "reflection" && (
        <>
          <line x1="38" y1="6" x2="38" y2="14" stroke={ink} strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="38" cy="6" r="2.6" fill={accentHex} stroke={ink} strokeWidth="1.8" />
          <path
            d="M16 78 C17 61, 24 55, 38 55 C52 55, 59 61, 60 78 Z"
            fill={porcelain}
            stroke={ink}
            strokeWidth="2.2"
          />
          <path d="M27 56 C31 61, 45 61, 49 56 L47 52 C43 55, 33 55, 29 52 Z" fill={accentHex} stroke={ink} strokeWidth="1.9" />
          <rect x="34" y="48" width="8" height="8" rx="3" fill={porcelain} stroke={ink} strokeWidth="2" />
          <rect x="14" y="29" width="6" height="14" rx="3" fill="#463d73" stroke={ink} strokeWidth="2" />
          <rect x="56" y="29" width="6" height="14" rx="3" fill="#463d73" stroke={ink} strokeWidth="2" />
          <path
            d="M20 31 C20 14, 56 14, 56 31 C56 44, 48 51, 38 51 C28 51, 20 44, 20 31 Z"
            fill={porcelain}
            stroke={ink}
            strokeWidth="2.2"
          />
          <path
            d="M19 30 C19 14, 57 14, 57 30 C52 24, 46 21, 38 21 C30 21, 24 24, 19 30 Z"
            fill="#433a6b"
            stroke={ink}
            strokeWidth="2.2"
          />
          <circle cx="30" cy="22.5" r="4.8" fill="#d9d4fa" stroke={ink} strokeWidth="1.9" />
          <circle cx="46" cy="22.5" r="4.8" fill="#d9d4fa" stroke={ink} strokeWidth="1.9" />
          <line x1="34.8" y1="22.5" x2="41.2" y2="22.5" stroke={ink} strokeWidth="1.9" />
          {showBlush && (
            <>
              <ellipse cx="26" cy="40.8" rx="3.4" ry="1.8" fill="#f08ea3" opacity="0.46" />
              <ellipse cx="50" cy="40.8" rx="3.4" ry="1.8" fill="#f08ea3" opacity="0.46" />
            </>
          )}
          {eyesClosed ? (
            <>
              <path
                d={happyEyes ? "M26 36.8 Q30 33.4 34 36.8" : "M26 36 Q30 38 34 36"}
                stroke={ink}
                strokeWidth="2"
                strokeLinecap="round"
              />
              <path
                d={happyEyes ? "M42 36.8 Q46 33.4 50 36.8" : "M42 36 Q46 38 50 36"}
                stroke={ink}
                strokeWidth="2"
                strokeLinecap="round"
              />
            </>
          ) : (
            <m.g style={eyeStyle}>
              <circle cx="30" cy="36" r={excited ? 3.1 : 2.7} fill={ink} />
              <circle cx="46" cy="36" r={excited ? 3.1 : 2.7} fill={ink} />
              <circle cx="29.1" cy="34.9" r="0.95" fill="#ffffff" />
              <circle cx="45.1" cy="34.9" r="0.95" fill="#ffffff" />
            </m.g>
          )}
          <path d="M25.5 33.6 Q30 31.6 34 33.6" stroke={ink} strokeWidth="1.7" strokeLinecap="round" />
          <path d="M42 33.6 Q46 31.6 50.5 33.6" stroke={ink} strokeWidth="1.7" strokeLinecap="round" />
          <path
            d={showBlush ? "M33.5 43.4 Q38 46.8 42.5 43.4" : "M34.5 44.2 Q38 45.8 41.5 44.2"}
            stroke={ink}
            strokeWidth="1.7"
            strokeLinecap="round"
          />
          <text x="38" y="73" textAnchor="middle" fill={ink} fontSize="7.2" fontWeight="800" fontFamily="ui-monospace, monospace">{code}</text>
        </>
      )}

      {/* ==================== 03 RANKING (Male Bold Split Two-Tone Challenger) ==================== */}
      {role === "ranking" && (
        <>
          <path
            d="M14 78 C15 61, 23 55, 38 55 C53 55, 61 61, 62 78 Z"
            fill="#24314e"
            stroke={ink}
            strokeWidth="2.2"
          />
          <path
            d="M21 57 C26 65, 50 65, 55 57 L52 51 C46 56, 30 56, 24 51 Z"
            fill={accentHex}
            stroke={ink}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <rect x="34" y="48" width="8" height="8" rx="3" fill={porcelain} stroke={ink} strokeWidth="2" />
          <circle cx="19" cy="35" r="3.6" fill={porcelain} stroke={ink} strokeWidth="2" />
          <circle cx="57" cy="35" r="3.6" fill={porcelain} stroke={ink} strokeWidth="2" />
          <path
            d="M20 29 C20 17, 56 17, 56 29 C56 41, 48 50.5, 38 50.5 C28 50.5, 20 41, 20 29 Z"
            fill={porcelain}
            stroke={ink}
            strokeWidth="2.2"
          />
          <path
            d="M17 31 C16 15, 26 8, 38 9 L38 24 C30 23, 23 26, 17 31 Z"
            fill="#1f2e52"
            stroke={ink}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="M38 9 C50 8, 60 15, 59 31 C53 26, 46 23, 38 24 Z"
            fill="#e4b78a"
            stroke={ink}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <rect x="24" y="18" width="28" height="6.5" rx="3" fill="#1e325c" stroke={ink} strokeWidth="1.8" />
          <text x="38" y="23.5" textAnchor="middle" fill="#ffffff" fontSize="6.5" fontWeight="800" fontFamily="ui-monospace, monospace">{code}</text>
          <path d="M25 30.5 L33.5 32.4" stroke={ink} strokeWidth="1.9" strokeLinecap="round" />
          <path d="M51 30.5 L42.5 32.4" stroke={ink} strokeWidth="1.9" strokeLinecap="round" />
          {eyesClosed ? (
            <>
              <path
                d={happyEyes ? "M26 36.8 Q29.5 33.4 33 36.8" : "M26 36.2 L33 36.2"}
                stroke={ink}
                strokeWidth="2.1"
                strokeLinecap="round"
              />
              <path
                d={happyEyes ? "M43 36.8 Q46.5 33.4 50 36.8" : "M43 36.2 L50 36.2"}
                stroke={ink}
                strokeWidth="2.1"
                strokeLinecap="round"
              />
            </>
          ) : (
            <m.g style={eyeStyle}>
              <circle cx="29.5" cy="36.2" r={excited ? 3.2 : 2.8} fill={ink} />
              <circle cx="46.5" cy="36.2" r={excited ? 3.2 : 2.8} fill={ink} />
              <circle cx="28.6" cy="35.1" r="0.95" fill="#ffffff" />
              <circle cx="45.6" cy="35.1" r="0.95" fill="#ffffff" />
            </m.g>
          )}
          {showBlush ? (
            <path d="M32.5 43.2 Q38 47.6 43.5 42.4 Z" fill="#ffffff" stroke={ink} strokeWidth="1.6" strokeLinejoin="round" />
          ) : (
            <path d="M33.5 44 Q38 45.8 42.5 43.2" stroke={ink} strokeWidth="1.8" strokeLinecap="round" />
          )}
        </>
      )}

      {/* ==================== 04 PROXIMITY (Male Relaxed Curly Goggle Researcher) ==================== */}
      {role === "proximity" && (
        <>
          <path
            d="M15 33 C12 21, 20 10, 38 10 C56 10, 64 21, 61 33 C62 40, 58 45, 54 46 L22 46 C18 45, 14 40, 15 33 Z"
            fill="#3f5e84"
            stroke={ink}
            strokeWidth="2.2"
          />
          <path
            d="M15 78 C16 61, 23 55, 38 55 C53 55, 60 61, 61 78 Z"
            fill={porcelain}
            stroke={ink}
            strokeWidth="2.2"
          />
          <path d="M26 56 C30 62, 46 62, 50 56 L48 52 C43 55, 33 55, 28 52 Z" fill={accentHex} stroke={ink} strokeWidth="1.9" />
          <rect x="34" y="48" width="8" height="8" rx="3" fill={porcelain} stroke={ink} strokeWidth="2" />
          <path
            d="M21 30 C21 19, 55 19, 55 30 C55 42, 47.5 50.5, 38 50.5 C28.5 50.5, 21 42, 21 30 Z"
            fill={porcelain}
            stroke={ink}
            strokeWidth="2.2"
          />
          <path
            d="M20 29 C22 22, 28 21, 31 26 C34 21, 42 21, 45 26 C48 21, 54 22, 56 29 C55 17, 21 17, 20 29 Z"
            fill="#3f5e84"
            stroke={ink}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <rect x="22" y="13.5" width="32" height="10" rx="5" fill="#2b4464" stroke={ink} strokeWidth="1.9" />
          <circle cx="31" cy="18.5" r="4.3" fill="#b3d4f0" stroke={ink} strokeWidth="1.7" />
          <circle cx="45" cy="18.5" r="4.3" fill="#b3d4f0" stroke={ink} strokeWidth="1.7" />
          {showBlush && (
            <>
              <ellipse cx="25.5" cy="40.8" rx="3.5" ry="1.8" fill="#f08ea3" opacity="0.48" />
              <ellipse cx="50.5" cy="40.8" rx="3.5" ry="1.8" fill="#f08ea3" opacity="0.48" />
            </>
          )}
          {eyesClosed ? (
            <>
              <path d="M26 36.2 Q29.5 33.4 33 36.2" stroke={ink} strokeWidth="2" strokeLinecap="round" />
              <path d="M43 36.2 Q46.5 33.4 50 36.2" stroke={ink} strokeWidth="2" strokeLinecap="round" />
            </>
          ) : (
            <m.g style={eyeStyle}>
              <circle cx="29.5" cy="36" r={excited ? 3.1 : 2.7} fill={ink} />
              <circle cx="46.5" cy="36" r={excited ? 3.1 : 2.7} fill={ink} />
              <circle cx="28.6" cy="34.9" r="0.95" fill="#ffffff" />
              <circle cx="45.6" cy="34.9" r="0.95" fill="#ffffff" />
            </m.g>
          )}
          <path d="M26 32.5 Q29.5 31.2 33 32.5" stroke={ink} strokeWidth="1.6" strokeLinecap="round" />
          <path d="M43 32.5 Q46.5 31.2 50 32.5" stroke={ink} strokeWidth="1.6" strokeLinecap="round" />
          {showBlush ? (
            <path d="M31.5 42.4 Q38 48.4 44.5 42.4 Z" fill="#f499ab" stroke={ink} strokeWidth="1.6" strokeLinejoin="round" />
          ) : (
            <path d="M32 42.8 Q38 47.4 44 42.8" stroke={ink} strokeWidth="1.8" strokeLinecap="round" />
          )}
          <text x="38" y="73" textAnchor="middle" fill={ink} fontSize="7.2" fontWeight="800" fontFamily="ui-monospace, monospace">{code}</text>
        </>
      )}

      {/* ==================== 07/08 FALLBACK SATELLITES ==================== */}
      {!["meta_review", "evolution", "generation", "reflection", "ranking", "proximity"].includes(role) && (
        <>
          <path d="M17 78 C18 62, 25 56, 38 56 C51 56, 58 62, 59 78 Z" fill={porcelain} stroke={ink} strokeWidth="2.2" />
          <path d="M27 56 C31 61, 45 61, 49 56 L47 52 C43 55, 33 55, 29 52 Z" fill={accentHex} stroke={ink} strokeWidth="1.9" />
          <rect x="34" y="48" width="8" height="8" rx="3" fill={porcelain} stroke={ink} strokeWidth="2" />
          <path d="M20 31 C20 15, 56 15, 56 31 C56 44, 48 51, 38 51 C28 51, 20 44, 20 31 Z" fill={porcelain} stroke={ink} strokeWidth="2.2" />
          <path d="M19 30 C19 14, 57 14, 57 30 C50 24, 26 24, 19 30 Z" fill="#2c4370" stroke={ink} strokeWidth="2.2" />
          {eyesClosed ? (
            <>
              <path d="M26 36 Q30 33.5 34 36" stroke={ink} strokeWidth="2" strokeLinecap="round" />
              <path d="M42 36 Q46 33.5 50 36" stroke={ink} strokeWidth="2" strokeLinecap="round" />
            </>
          ) : (
            <m.g style={eyeStyle}>
              <circle cx="30" cy="36" r="2.7" fill={ink} />
              <circle cx="46" cy="36" r="2.7" fill={ink} />
              <circle cx="29.1" cy="34.9" r="0.95" fill="#ffffff" />
              <circle cx="45.1" cy="34.9" r="0.95" fill="#ffffff" />
            </m.g>
          )}
          <path d="M34 44 Q38 46.2 42 44" stroke={ink} strokeWidth="1.6" strokeLinecap="round" />
        </>
      )}

      {/* Animated waving hand gesture when hovered / clicked / gesturing */}
      {waving && (
        <m.g
          style={{ transformOrigin: "61px 67px" }}
          initial={{ rotate: -18, scale: 0.7, opacity: 0 }}
          animate={{
            rotate: [-16, 22, -16, 20, -10, 0],
            scale: 1,
            opacity: 1,
          }}
          transition={{ duration: 0.72, ease: "easeInOut" }}
        >
          <path
            d="M57 68 C55 62, 57 55, 61 54 C64 53, 66 56, 66 60 C68 58, 70 60, 69 64 C68 68, 64 71, 59 71 Z"
            fill={porcelain}
            stroke={ink}
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </m.g>
      )}

      {/* Active thinking indicator (live runs only) */}
      {thinking && (
        <circle cx="62" cy="14" r="4.2" fill={accentHex} stroke="#ffffff" strokeWidth="1.6" />
      )}
    </svg>
  );
});
