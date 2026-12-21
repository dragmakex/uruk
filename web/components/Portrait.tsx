import Image from "next/image";

export const orbits = (
  <>
    <svg className="track desktop" viewBox="0 0 1000 520" aria-hidden="true">
      <g stroke="currentColor" fill="none">
        <ellipse cx="500" cy="250" rx="415" ry="228" />
        <ellipse cx="500" cy="250" rx="428" ry="237" strokeDasharray="2 10" />
        <circle cx="500" cy="256" r="216" fill="var(--halo)" />
        <circle
          cx="500"
          cy="256"
          r="226"
          strokeDasharray="1 6"
          strokeWidth="3"
        />
        <path d="M33 250h95m744 0h95M500 12V55" />
      </g>
      <g fill="var(--mint)">
        <path d="M85 241l4 9-4 9-4-9zm830 0 4 9-4 9-4-9zM500 16l5 6-5 6-5-6z" />
        <circle cx="85" cy="250" r="2" />
        <circle cx="915" cy="250" r="2" />
      </g>
      <g fill="var(--sub)">
        <path d="M250 183l2 9 8 2-8 2-2 9-2-9-8-2 8-2zm550 121 2 9 8 2-8 2-2 9-2-9-8-2 8-2zM727 96l1.5 6 6 2-6 2-1.5 6-1.5-6-6-2 6-2z" />
        <circle cx="272" cy="169" r="2" />
        <circle cx="775" cy="328" r="2.5" />
        <circle cx="200" cy="280" r="2.5" />
      </g>
    </svg>
    <svg className="track mobile" viewBox="0 0 400 476" aria-hidden="true">
      <g fill="none" stroke="currentColor">
        <ellipse cx="200" cy="231" rx="164" ry="190" />
        <ellipse cx="200" cy="231" rx="172" ry="196" strokeDasharray="1 5" />
        <circle cx="200" cy="231" r="103" fill="var(--halo)" />
        <circle cx="200" cy="231" r="109" strokeDasharray="1 4" />
      </g>
    </svg>
  </>
);
export const supervisor = (
  <>
    <Image
      src="/images/supervisor.webp"
      alt=""
      width={1052}
      height={800}
      unoptimized
      preload
    />
    <svg
      className="spark"
      aria-hidden="true"
      viewBox="0 0 60 60"
      fill="currentColor"
    >
      <path d="M23 7Q25 30 43 32Q25 34 23 57Q21 34 3 32Q21 30 23 7M46 0Q48 12 57 13Q48 14 46 26Q44 14 35 13Q44 12 46 0" />
    </svg>
  </>
);
const paw = (
  <g className="paw">
    <path
      fill="var(--fur)"
      d="M21 89Q10 80 20 68Q22 59 32 60Q40 50 50 58Q65 55 66 69Q71 77 60 88L53 97L26 95Z"
    />
    <path
      fill="none"
      strokeWidth="3"
      d="M33 60Q29 65 31 71M50 58Q45 61 46 69M22 72Q44 66 42 79Q41 83 32 83"
    />
    <path d="M17 86L59 94L53 106L14 103Z" fill="#fcf3e7" />
  </g>
);
export const portraits = {
  Generation: (
    <>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        className="face critter"
        aria-hidden="true"
        viewBox="0 0 200 200"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <defs>
          <clipPath id="hem0">
            <circle cx="100" cy="100" r="99" />
          </clipPath>
        </defs>
        <g className="coat" clipPath="url(#hem0)">
          <path
            d="M15 210Q15 161 47 148L76 129H124L153 148Q185 161 185 210Z"
            fill="#fffaf2"
            stroke="#111931"
            strokeWidth="5"
          />
          <path
            d="M20 195Q25 157 55 149L38 171L47 165L37 199Z"
            fill="#bbc5e1"
            stroke="none"
            strokeWidth="0"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <path
              d="M20 195Q25 157 55 149L38 171L47 165L37 199Z"
              fill="#bbc5e1"
              stroke="none"
              strokeWidth="0"
            />
          </g>
          <path
            d="M62 131L85 207H115L138 131Z"
            fill="#a5bddc"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M92 157L86 202H114L108 157Z"
            fill="#cf3822"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M87 145H113L108 163H92Z"
            fill="#cf3822"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M92 149H104L95 158Z"
            fill="#ffbd66"
            stroke="none"
            strokeWidth="0"
          />
          <path
            d="M60 133L40 156L55 161L45 170L87 205L72 136Z"
            fill="#fffaf2"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M47 172L59 170L82 200Z"
            fill="#bbc5e1"
            stroke="none"
            strokeWidth="0"
          />
          <path
            d="M68 128L100 149L80 168Z"
            fill="#fffaf2"
            stroke="#111931"
            strokeWidth="3"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <path
              d="M60 133L40 156L55 161L45 170L87 205L72 136Z"
              fill="#fffaf2"
              stroke="#111931"
              strokeWidth="3"
            />
            <path
              d="M47 172L59 170L82 200Z"
              fill="#bbc5e1"
              stroke="none"
              strokeWidth="0"
            />
            <path
              d="M68 128L100 149L80 168Z"
              fill="#fffaf2"
              stroke="#111931"
              strokeWidth="3"
            />
          </g>
          <path
            d="M127 176L151 171"
            fill="none"
            stroke="#111931"
            strokeWidth="4"
          />
          <path
            d="M133 172L131 164"
            fill="none"
            stroke="#cf3822"
            strokeWidth="5"
          />
          <path
            d="M143 170L141 161"
            fill="none"
            stroke="#293d77"
            strokeWidth="4"
          />
        </g>
        <g className="head" transform="rotate(-5 100 101)">
          <g className="ear" transform="">
            <path
              d="M39 82Q17 58 22 2Q49 6 76 48Z"
              fill="#f6752f"
              stroke="#111931"
              strokeWidth="5"
            />
            <path
              d="M22 4Q33 5 48 17L22 30Z"
              fill="#111931"
              stroke="none"
              strokeWidth="0"
            />
            <path
              d="M44 69L32 23Q46 28 62 57Z"
              fill="#923545"
              stroke="#111931"
              strokeWidth="3"
            />
            <path
              d="M40 67L36 42L47 52L46 42L57 61Z"
              fill="#fff2d6"
              stroke="none"
              strokeWidth="0"
            />
          </g>
          <g transform="translate(200 0) scale(-1 1)">
            <g className="ear" transform="">
              <path
                d="M39 82Q17 58 22 2Q49 6 76 48Z"
                fill="#f6752f"
                stroke="#111931"
                strokeWidth="5"
              />
              <path
                d="M22 4Q33 5 48 17L22 30Z"
                fill="#111931"
                stroke="none"
                strokeWidth="0"
              />
              <path
                d="M44 69L32 23Q46 28 62 57Z"
                fill="#923545"
                stroke="#111931"
                strokeWidth="3"
              />
              <path
                d="M40 67L36 42L47 52L46 42L57 61Z"
                fill="#fff2d6"
                stroke="none"
                strokeWidth="0"
              />
            </g>
          </g>
          <path
            d="M34 88Q43 48 78 40L68 30L96 34L88 20Q148 27 166 87L185 86L171 101L185 104L149 127L107 145H93L51 127L15 104L29 101L15 86Z"
            fill="#f6752f"
            stroke="#111931"
            strokeWidth="5"
          />
          <path
            d="M31 100L23 90Q59 91 89 111L101 97V142L57 125L22 106L42 106Z"
            fill="#fff2d6"
            stroke="none"
            strokeWidth="0"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <path
              d="M31 100L23 90Q59 91 89 111L101 97V142L57 125L22 106L42 106Z"
              fill="#fff2d6"
              stroke="none"
              strokeWidth="0"
            />
          </g>
          <path
            d="M97 36L117 35L107 30Q151 42 160 77L140 57L145 70Z"
            fill="#d84b27"
            stroke="none"
            strokeWidth="0"
          />
          <path
            d="M49 62Q60 44 87 42L75 49L79 52L65 52Z"
            fill="#ffb95d"
            stroke="none"
            strokeWidth="0"
          />
          <path
            d="M54 65Q65 59 78 66"
            fill="none"
            stroke="#111931"
            strokeWidth="4"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <path
              d="M54 65Q65 59 78 66"
              fill="none"
              stroke="#111931"
              strokeWidth="4"
            />
          </g>
          <g className="eyes" transform="">
            <g transform="translate(67 85) rotate(7) scale(1 0.84)">
              <path
                d="M-20 -10Q-4 -21 14 -6Q18 14 2 15Q-14 16 -20 -10Z"
                fill="#fffaf2"
                stroke="#111931"
                strokeWidth="3"
              />
              <ellipse
                cx="1"
                cy="0"
                rx="12"
                ry="13"
                fill="#111931"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="1"
                cy="4"
                rx="10"
                ry="8"
                fill="#1ec6c2"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="1"
                cy="-2"
                rx="7"
                ry="11"
                fill="#111931"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="-4"
                cy="-6"
                rx="4.7"
                ry="5"
                fill="#ffffff"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="6"
                cy="5"
                rx="2.4"
                ry="2.4"
                fill="#fff9da"
                stroke="none"
                strokeWidth="0"
              />
              <path
                d="M-24 -16L-17 -15Q1 -22 17 -3Q0 -13 -14 -7L-19 -4Z"
                fill="#111931"
                stroke="none"
                strokeWidth="0"
              />
            </g>
            <g transform="translate(200 0) scale(-1 1)">
              <g transform="translate(67 85) rotate(7) scale(1 0.84)">
                <path
                  d="M-20 -10Q-4 -21 14 -6Q18 14 2 15Q-14 16 -20 -10Z"
                  fill="#fffaf2"
                  stroke="#111931"
                  strokeWidth="3"
                />
                <ellipse
                  cx="1"
                  cy="0"
                  rx="12"
                  ry="13"
                  fill="#111931"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="1"
                  cy="4"
                  rx="10"
                  ry="8"
                  fill="#1ec6c2"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="1"
                  cy="-2"
                  rx="7"
                  ry="11"
                  fill="#111931"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="-4"
                  cy="-6"
                  rx="4.7"
                  ry="5"
                  fill="#ffffff"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="6"
                  cy="5"
                  rx="2.4"
                  ry="2.4"
                  fill="#fff9da"
                  stroke="none"
                  strokeWidth="0"
                />
                <path
                  d="M-24 -16L-17 -15Q1 -22 17 -3Q0 -13 -14 -7L-19 -4Z"
                  fill="#111931"
                  stroke="none"
                  strokeWidth="0"
                />
              </g>
            </g>
          </g>
          <ellipse
            cx="49"
            cy="106"
            rx="10"
            ry="5"
            fill="#fc9893"
            stroke="none"
            strokeWidth="0"
          />
          <path
            d="M44 108l3 -4m3 4l3 -4"
            fill="none"
            stroke="#c85d56"
            strokeWidth="1.8"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <ellipse
              cx="49"
              cy="106"
              rx="10"
              ry="5"
              fill="#fc9893"
              stroke="none"
              strokeWidth="0"
            />
            <path
              d="M44 108l3 -4m3 4l3 -4"
              fill="none"
              stroke="#c85d56"
              strokeWidth="1.8"
            />
          </g>
          <path
            d="M86 121Q101 127 117 117Q104 143 86 121Z"
            fill="#c03e52"
            stroke="#111931"
            strokeWidth="3"
          />
          <g transform="translate(100 111) scale(1)">
            <path
              d="M-11 -3Q-10 -9 0 -8Q10 -9 11 -3Q8 5 0 7Q-8 5 -11 -3Z"
              fill="#111931"
              stroke="#111931"
              strokeWidth="2.5"
            />
            <ellipse
              cx="-3"
              cy="-4"
              rx="4"
              ry="1.9"
              fill="#ffffff"
              stroke="none"
              strokeWidth="0"
            />
          </g>
          <path d="M100 117V122" fill="none" stroke="#111931" strokeWidth="3" />
          <path
            d="M139 31L155 31L146 44L158 43L133 65L139 50L128 51Z"
            fill="#ffe577"
            stroke="#111931"
            strokeWidth="3"
          />
        </g>
      </svg>
      <svg aria-hidden="true" className="prop" viewBox="0 0 100 110">
        <g
          stroke="#11152b"
          strokeWidth="4.2"
          strokeLinejoin="round"
          strokeLinecap="round"
          fill="#11152b"
        >
          <path fill="#ffc764" d="M22 76L57 9Q60 5 69 11T73 18L36 82L19 93Z" />
          <path fill="#fff0c8" d="M22 76L36 82L19 93Z" />
          <path d="M19 93L23 83L28 87Z" />
          <path fill="#ff907b" d="M52 18L57 9Q60 5 69 11T73 18L67 28Z" />
          <path d="M58 25L35 67M49 24L64 33" />
          {paw}
        </g>
      </svg>
    </>
  ),
  Reflection: (
    <>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        className="face critter"
        aria-hidden="true"
        viewBox="0 0 200 200"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <defs>
          <clipPath id="hem1">
            <circle cx="100" cy="100" r="99" />
          </clipPath>
        </defs>
        <g className="coat" clipPath="url(#hem1)">
          <path
            d="M15 210Q15 161 47 148L76 129H124L153 148Q185 161 185 210Z"
            fill="#fffaf2"
            stroke="#111931"
            strokeWidth="5"
          />
          <path
            d="M20 195Q25 157 55 149L38 171L47 165L37 199Z"
            fill="#bbc5e1"
            stroke="none"
            strokeWidth="0"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <path
              d="M20 195Q25 157 55 149L38 171L47 165L37 199Z"
              fill="#bbc5e1"
              stroke="none"
              strokeWidth="0"
            />
          </g>
          <path
            d="M62 131L85 207H115L138 131Z"
            fill="#a5bddc"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M92 157L86 202H114L108 157Z"
            fill="#a82d69"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M87 145H113L108 163H92Z"
            fill="#a82d69"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M92 149H104L95 158Z"
            fill="#ee9fbb"
            stroke="none"
            strokeWidth="0"
          />
          <path
            d="M60 133L40 156L55 161L45 170L87 205L72 136Z"
            fill="#fffaf2"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M47 172L59 170L82 200Z"
            fill="#bbc5e1"
            stroke="none"
            strokeWidth="0"
          />
          <path
            d="M68 128L100 149L80 168Z"
            fill="#fffaf2"
            stroke="#111931"
            strokeWidth="3"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <path
              d="M60 133L40 156L55 161L45 170L87 205L72 136Z"
              fill="#fffaf2"
              stroke="#111931"
              strokeWidth="3"
            />
            <path
              d="M47 172L59 170L82 200Z"
              fill="#bbc5e1"
              stroke="none"
              strokeWidth="0"
            />
            <path
              d="M68 128L100 149L80 168Z"
              fill="#fffaf2"
              stroke="#111931"
              strokeWidth="3"
            />
          </g>
          <path
            d="M127 176L151 171"
            fill="none"
            stroke="#111931"
            strokeWidth="4"
          />
          <path
            d="M133 172L131 164"
            fill="none"
            stroke="#a82d69"
            strokeWidth="5"
          />
          <path
            d="M143 170L141 161"
            fill="none"
            stroke="#293d77"
            strokeWidth="4"
          />
        </g>
        <g className="head" transform="rotate(6 100 101)">
          <path
            d="M25 89Q23 70 36 53L20 16Q50 34 68 32Q100 19 132 32Q150 34 180 16L164 53Q177 70 175 89Q176 131 100 145Q24 131 25 89Z"
            fill="#644366"
            stroke="#111931"
            strokeWidth="5"
          />
          <path
            d="M33 35L56 46L38 51Z"
            fill="#ec9da4"
            stroke="none"
            strokeWidth="0"
          />
          <path
            d="M100 77Q76 40 45 63Q18 89 50 120L46 113Q70 137 101 140Z"
            fill="#ffdfb6"
            stroke="none"
            strokeWidth="0"
          />
          <ellipse
            cx="65"
            cy="88"
            rx="30"
            ry="31"
            fill="#fff2d6"
            stroke="none"
            strokeWidth="0"
          />
          <path
            d="M22 42Q64 39 100 70L98 77Q71 57 43 57Z"
            fill="#bc7484"
            stroke="#111931"
            strokeWidth="3"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <path
              d="M33 35L56 46L38 51Z"
              fill="#ec9da4"
              stroke="none"
              strokeWidth="0"
            />
            <path
              d="M100 77Q76 40 45 63Q18 89 50 120L46 113Q70 137 101 140Z"
              fill="#ffdfb6"
              stroke="none"
              strokeWidth="0"
            />
            <ellipse
              cx="65"
              cy="88"
              rx="30"
              ry="31"
              fill="#fff2d6"
              stroke="none"
              strokeWidth="0"
            />
            <path
              d="M22 42Q64 39 100 70L98 77Q71 57 43 57Z"
              fill="#bc7484"
              stroke="#111931"
              strokeWidth="3"
            />
          </g>
          <path
            d="M88 39L100 44L112 39L100 57Z"
            fill="#f5b0b3"
            stroke="none"
            strokeWidth="0"
          />
          <g className="eyes" transform="">
            <g transform="translate(65 89) rotate(0) scale(1.15 1.14)">
              <ellipse
                cx="0"
                cy="0"
                rx="17"
                ry="19"
                fill="#fffaf2"
                stroke="#111931"
                strokeWidth="3.8"
              />
              <ellipse
                cx="1"
                cy="0"
                rx="12"
                ry="16"
                fill="#111931"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="1"
                cy="4"
                rx="10"
                ry="10"
                fill="#ffa531"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="1"
                cy="-2"
                rx="7"
                ry="11"
                fill="#111931"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="-4"
                cy="-6"
                rx="4.7"
                ry="5"
                fill="#ffffff"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="6"
                cy="5"
                rx="2.4"
                ry="2.4"
                fill="#fff9da"
                stroke="none"
                strokeWidth="0"
              />
            </g>
            <g transform="translate(200 0) scale(-1 1)">
              <g transform="translate(65 89) rotate(0) scale(1.15 1.14)">
                <ellipse
                  cx="0"
                  cy="0"
                  rx="17"
                  ry="19"
                  fill="#fffaf2"
                  stroke="#111931"
                  strokeWidth="3.8"
                />
                <ellipse
                  cx="1"
                  cy="0"
                  rx="12"
                  ry="16"
                  fill="#111931"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="1"
                  cy="4"
                  rx="10"
                  ry="10"
                  fill="#ffa531"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="1"
                  cy="-2"
                  rx="7"
                  ry="11"
                  fill="#111931"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="-4"
                  cy="-6"
                  rx="4.7"
                  ry="5"
                  fill="#ffffff"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="6"
                  cy="5"
                  rx="2.4"
                  ry="2.4"
                  fill="#fff9da"
                  stroke="none"
                  strokeWidth="0"
                />
              </g>
            </g>
          </g>
          <path
            d="M94 89 q6 -8 12 0"
            fill="none"
            stroke="#111931"
            strokeWidth="5"
          />
          <path d="M36 87l-9 -4" fill="none" stroke="#111931" strokeWidth="5" />
          <ellipse
            cx="65"
            cy="89"
            rx="29"
            ry="29"
            fill="none"
            stroke="#111931"
            strokeWidth="6"
          />
          <ellipse
            cx="65"
            cy="89"
            rx="29"
            ry="29"
            fill="none"
            stroke="#ffd376"
            strokeWidth="2.4"
          />
          <path d="M42 83l7 -8" fill="none" stroke="#fffaf2" strokeWidth="3" />
          <g transform="translate(200 0) scale(-1 1)">
            <path
              d="M36 87l-9 -4"
              fill="none"
              stroke="#111931"
              strokeWidth="5"
            />
            <ellipse
              cx="65"
              cy="89"
              rx="29"
              ry="29"
              fill="none"
              stroke="#111931"
              strokeWidth="6"
            />
            <ellipse
              cx="65"
              cy="89"
              rx="29"
              ry="29"
              fill="none"
              stroke="#ffd376"
              strokeWidth="2.4"
            />
            <path
              d="M42 83l7 -8"
              fill="none"
              stroke="#fffaf2"
              strokeWidth="3"
            />
          </g>
          <path
            d="M89 103Q100 93 111 103L100 123Z"
            fill="#ffc356"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M99 103L106 104L100 117Z"
            fill="#dc6c27"
            stroke="none"
            strokeWidth="0"
          />
        </g>
      </svg>
      <svg aria-hidden="true" className="prop" viewBox="0 0 100 110">
        <g
          stroke="#11152b"
          strokeWidth="4.2"
          strokeLinejoin="round"
          strokeLinecap="round"
          fill="#11152b"
        >
          <path d="M54 38L34 89Q31 95 26 91T23 84L45 33Z" fill="#fcadae" />
          <ellipse cx="57" cy="30" rx="25" ry="28" fill="#fcadae" />
          <ellipse cx="57" cy="30" rx="19" ry="22" fill="#c4e6f4" />
          <path stroke="white" strokeWidth="6" d="M45 31L59 16M52 37L67 21" />
          {paw}
        </g>
      </svg>
    </>
  ),
  Ranking: (
    <>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        className="face critter"
        aria-hidden="true"
        viewBox="0 0 200 200"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <defs>
          <clipPath id="hem2">
            <circle cx="100" cy="100" r="99" />
          </clipPath>
        </defs>
        <g className="coat" clipPath="url(#hem2)">
          <path
            d="M15 210Q15 161 47 148L76 129H124L153 148Q185 161 185 210Z"
            fill="#fffaf2"
            stroke="#111931"
            strokeWidth="5"
          />
          <path
            d="M20 195Q25 157 55 149L38 171L47 165L37 199Z"
            fill="#bbc5e1"
            stroke="none"
            strokeWidth="0"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <path
              d="M20 195Q25 157 55 149L38 171L47 165L37 199Z"
              fill="#bbc5e1"
              stroke="none"
              strokeWidth="0"
            />
          </g>
          <path
            d="M62 131L85 207H115L138 131Z"
            fill="#a5bddc"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M92 157L86 202H114L108 157Z"
            fill="#006998"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M87 145H113L108 163H92Z"
            fill="#006998"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M92 149H104L95 158Z"
            fill="#7adce2"
            stroke="none"
            strokeWidth="0"
          />
          <path
            d="M60 133L40 156L55 161L45 170L87 205L72 136Z"
            fill="#fffaf2"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M47 172L59 170L82 200Z"
            fill="#bbc5e1"
            stroke="none"
            strokeWidth="0"
          />
          <path
            d="M68 128L100 149L80 168Z"
            fill="#fffaf2"
            stroke="#111931"
            strokeWidth="3"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <path
              d="M60 133L40 156L55 161L45 170L87 205L72 136Z"
              fill="#fffaf2"
              stroke="#111931"
              strokeWidth="3"
            />
            <path
              d="M47 172L59 170L82 200Z"
              fill="#bbc5e1"
              stroke="none"
              strokeWidth="0"
            />
            <path
              d="M68 128L100 149L80 168Z"
              fill="#fffaf2"
              stroke="#111931"
              strokeWidth="3"
            />
          </g>
          <path
            d="M127 176L151 171"
            fill="none"
            stroke="#111931"
            strokeWidth="4"
          />
          <path
            d="M133 172L131 164"
            fill="none"
            stroke="#006998"
            strokeWidth="5"
          />
          <path
            d="M143 170L141 161"
            fill="none"
            stroke="#293d77"
            strokeWidth="4"
          />
        </g>
        <g className="head" transform="rotate(0 100 101)">
          <g className="ear" transform="">
            <ellipse
              cx="46"
              cy="45"
              rx="24"
              ry="24"
              fill="#293148"
              stroke="#111931"
              strokeWidth="5"
            />
            <ellipse
              cx="46"
              cy="47"
              rx="15.84"
              ry="15.84"
              fill="#ffa18a"
              stroke="#111931"
              strokeWidth="2.8"
            />
            <path
              d="M27 45q2 -17 18 -17q-14 6 -18 17"
              fill="#fff1cd"
              stroke="none"
              strokeWidth="0"
            />
          </g>
          <g transform="translate(200 0) scale(-1 1)">
            <g className="ear" transform="">
              <ellipse
                cx="46"
                cy="45"
                rx="24"
                ry="24"
                fill="#293148"
                stroke="#111931"
                strokeWidth="5"
              />
              <ellipse
                cx="46"
                cy="47"
                rx="15.84"
                ry="15.84"
                fill="#ffa18a"
                stroke="#111931"
                strokeWidth="2.8"
              />
              <path
                d="M27 45q2 -17 18 -17q-14 6 -18 17"
                fill="#fff1cd"
                stroke="none"
                strokeWidth="0"
              />
            </g>
          </g>
          <path
            d="M27 86Q30 28 100 28Q170 28 173 86L181 95L172 94L180 111L165 109L168 121Q137 143 100 143Q63 143 32 121L35 109L20 111L28 94L19 95Z"
            fill="#ffb131"
            stroke="#111931"
            strokeWidth="5"
          />
          <path
            d="M37 82Q37 44 75 37L53 60L61 56Z"
            fill="#ffdc70"
            stroke="none"
            strokeWidth="0"
          />
          <path
            d="M28 105L47 100Q63 111 83 105L101 86L101 140Q66 139 37 120L42 105Z"
            fill="#fff2d6"
            stroke="none"
            strokeWidth="0"
          />
          <path
            d="M44 49L77 38L84 59L67 47ZM28 77L50 87L28 87ZM27 104L54 96L37 111ZM39 124L65 115L55 132Z"
            fill="#111931"
            stroke="none"
            strokeWidth="0"
          />
          <path
            d="M47 68Q60 54 88 77L83 82Z"
            fill="#fff2d6"
            stroke="none"
            strokeWidth="0"
          />
          <path
            d="M49 65Q60 61 85 77"
            fill="none"
            stroke="#111931"
            strokeWidth="5"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <path
              d="M37 82Q37 44 75 37L53 60L61 56Z"
              fill="#ffdc70"
              stroke="none"
              strokeWidth="0"
            />
            <path
              d="M28 105L47 100Q63 111 83 105L101 86L101 140Q66 139 37 120L42 105Z"
              fill="#fff2d6"
              stroke="none"
              strokeWidth="0"
            />
            <path
              d="M44 49L77 38L84 59L67 47ZM28 77L50 87L28 87ZM27 104L54 96L37 111ZM39 124L65 115L55 132Z"
              fill="#111931"
              stroke="none"
              strokeWidth="0"
            />
            <path
              d="M47 68Q60 54 88 77L83 82Z"
              fill="#fff2d6"
              stroke="none"
              strokeWidth="0"
            />
            <path
              d="M49 65Q60 61 85 77"
              fill="none"
              stroke="#111931"
              strokeWidth="5"
            />
          </g>
          <path
            d="M89 30H111L100 64Z"
            fill="#111931"
            stroke="none"
            strokeWidth="0"
          />
          <g className="eyes" transform="">
            <g transform="translate(67 90) rotate(12) scale(0.98 0.74)">
              <path
                d="M-20 -10Q-4 -21 14 -6Q18 14 2 15Q-14 16 -20 -10Z"
                fill="#fffaf2"
                stroke="#111931"
                strokeWidth="3"
              />
              <ellipse
                cx="1"
                cy="0"
                rx="12"
                ry="13"
                fill="#111931"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="1"
                cy="4"
                rx="10"
                ry="8"
                fill="#1aafa1"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="1"
                cy="-2"
                rx="7"
                ry="11"
                fill="#111931"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="-4"
                cy="-6"
                rx="4.7"
                ry="5"
                fill="#ffffff"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="6"
                cy="5"
                rx="2.4"
                ry="2.4"
                fill="#fff9da"
                stroke="none"
                strokeWidth="0"
              />
              <path
                d="M-24 -16L-17 -15Q1 -22 17 -3Q0 -13 -14 -7L-19 -4Z"
                fill="#111931"
                stroke="none"
                strokeWidth="0"
              />
            </g>
            <g transform="translate(200 0) scale(-1 1)">
              <g transform="translate(67 90) rotate(12) scale(0.98 0.74)">
                <path
                  d="M-20 -10Q-4 -21 14 -6Q18 14 2 15Q-14 16 -20 -10Z"
                  fill="#fffaf2"
                  stroke="#111931"
                  strokeWidth="3"
                />
                <ellipse
                  cx="1"
                  cy="0"
                  rx="12"
                  ry="13"
                  fill="#111931"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="1"
                  cy="4"
                  rx="10"
                  ry="8"
                  fill="#1aafa1"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="1"
                  cy="-2"
                  rx="7"
                  ry="11"
                  fill="#111931"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="-4"
                  cy="-6"
                  rx="4.7"
                  ry="5"
                  fill="#ffffff"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="6"
                  cy="5"
                  rx="2.4"
                  ry="2.4"
                  fill="#fff9da"
                  stroke="none"
                  strokeWidth="0"
                />
                <path
                  d="M-24 -16L-17 -15Q1 -22 17 -3Q0 -13 -14 -7L-19 -4Z"
                  fill="#111931"
                  stroke="none"
                  strokeWidth="0"
                />
              </g>
            </g>
          </g>
          <ellipse
            cx="84"
            cy="116"
            rx="17"
            ry="12"
            fill="#fff2d6"
            stroke="none"
            strokeWidth="0"
          />
          <ellipse
            cx="74"
            cy="114"
            rx="2"
            ry="2"
            fill="#111931"
            stroke="none"
            strokeWidth="0"
          />
          <ellipse
            cx="81"
            cy="118"
            rx="2"
            ry="2"
            fill="#111931"
            stroke="none"
            strokeWidth="0"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <ellipse
              cx="84"
              cy="116"
              rx="17"
              ry="12"
              fill="#fff2d6"
              stroke="none"
              strokeWidth="0"
            />
            <ellipse
              cx="74"
              cy="114"
              rx="2"
              ry="2"
              fill="#111931"
              stroke="none"
              strokeWidth="0"
            />
            <ellipse
              cx="81"
              cy="118"
              rx="2"
              ry="2"
              fill="#111931"
              stroke="none"
              strokeWidth="0"
            />
          </g>
          <g transform="translate(100 121)">
            <path
              d="M0 -4V0Q-7 9 -15 2M0 0Q7 9 15 2"
              fill="none"
              stroke="#111931"
              strokeWidth="3.3"
            />
          </g>
          <g transform="translate(100 111) scale(1.1)">
            <path
              d="M-11 -3Q-10 -9 0 -8Q10 -9 11 -3Q8 5 0 7Q-8 5 -11 -3Z"
              fill="#ae5148"
              stroke="#111931"
              strokeWidth="2.5"
            />
            <ellipse
              cx="-3"
              cy="-4"
              rx="4"
              ry="1.9"
              fill="#ffffff"
              stroke="none"
              strokeWidth="0"
            />
          </g>
        </g>
      </svg>
      <svg aria-hidden="true" className="prop" viewBox="0 0 100 110">
        <g
          stroke="#11152b"
          strokeWidth="4.2"
          strokeLinejoin="round"
          strokeLinecap="round"
          fill="#11152b"
        >
          <path
            fill="#e9a23c"
            d="M26 14H12Q12 48 40 48H60Q87 48 87 14H73V24H78Q76 36 66 36H33Q22 36 21 24H30Z"
          />
          <path
            fill="#ffd574"
            d="M26 9H74Q73 46 56 50V70L69 77V85H31V77L44 70V50Q26 46 26 9Z"
          />
          <path
            strokeWidth="2"
            fill="#fffbe5"
            d="M50 14L54 24L65 24L56 30L60 40L50 34L40 40L44 30L35 24L46 24Z"
          />
          {paw}
        </g>
      </svg>
    </>
  ),
  Proximity: (
    <>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        className="face critter"
        aria-hidden="true"
        viewBox="0 0 200 200"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <defs>
          <clipPath id="hem3">
            <circle cx="100" cy="100" r="99" />
          </clipPath>
        </defs>
        <g className="coat" clipPath="url(#hem3)">
          <path
            d="M15 210Q15 161 47 148L76 129H124L153 148Q185 161 185 210Z"
            fill="#fffaf2"
            stroke="#111931"
            strokeWidth="5"
          />
          <path
            d="M20 195Q25 157 55 149L38 171L47 165L37 199Z"
            fill="#bbc5e1"
            stroke="none"
            strokeWidth="0"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <path
              d="M20 195Q25 157 55 149L38 171L47 165L37 199Z"
              fill="#bbc5e1"
              stroke="none"
              strokeWidth="0"
            />
          </g>
          <path
            d="M62 131L85 207H115L138 131Z"
            fill="#a5bddc"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M92 157L86 202H114L108 157Z"
            fill="#6846c6"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M87 145H113L108 163H92Z"
            fill="#6846c6"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M92 149H104L95 158Z"
            fill="#bfa1f2"
            stroke="none"
            strokeWidth="0"
          />
          <path
            d="M60 133L40 156L55 161L45 170L87 205L72 136Z"
            fill="#fffaf2"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M47 172L59 170L82 200Z"
            fill="#bbc5e1"
            stroke="none"
            strokeWidth="0"
          />
          <path
            d="M68 128L100 149L80 168Z"
            fill="#fffaf2"
            stroke="#111931"
            strokeWidth="3"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <path
              d="M60 133L40 156L55 161L45 170L87 205L72 136Z"
              fill="#fffaf2"
              stroke="#111931"
              strokeWidth="3"
            />
            <path
              d="M47 172L59 170L82 200Z"
              fill="#bbc5e1"
              stroke="none"
              strokeWidth="0"
            />
            <path
              d="M68 128L100 149L80 168Z"
              fill="#fffaf2"
              stroke="#111931"
              strokeWidth="3"
            />
          </g>
          <path
            d="M127 176L151 171"
            fill="none"
            stroke="#111931"
            strokeWidth="4"
          />
          <path
            d="M133 172L131 164"
            fill="none"
            stroke="#6846c6"
            strokeWidth="5"
          />
          <path
            d="M143 170L141 161"
            fill="none"
            stroke="#293d77"
            strokeWidth="4"
          />
        </g>
        <g className="head" transform="rotate(-6 100 101)">
          <g className="ear" transform="">
            <path
              d="M53 74C3 23 43 -48 66 -4Q77 12 82 59Z"
              fill="#fffaf2"
              stroke="#111931"
              strokeWidth="5"
            />
            <path
              d="M58 59Q34 10 50 -5Q66 4 69 57Z"
              fill="#fc9893"
              stroke="none"
              strokeWidth="0"
            />
            <path
              d="M42 2Q39 29 59 54L50 62Q33 27 42 2Z"
              fill="#bbc5e1"
              stroke="none"
              strokeWidth="0"
            />
          </g>
          <g transform="translate(200 0) scale(-1 1)">
            <g className="ear" transform="">
              <path
                d="M53 74C3 23 43 -48 66 -4Q77 12 82 59Z"
                fill="#fffaf2"
                stroke="#111931"
                strokeWidth="5"
              />
              <path
                d="M58 59Q34 10 50 -5Q66 4 69 57Z"
                fill="#fc9893"
                stroke="none"
                strokeWidth="0"
              />
              <path
                d="M42 2Q39 29 59 54L50 62Q33 27 42 2Z"
                fill="#bbc5e1"
                stroke="none"
                strokeWidth="0"
              />
            </g>
          </g>
          <path
            d="M35 87Q42 47 88 43L80 35Q95 32 104 42L115 34L115 44Q159 49 165 87Q190 139 100 146Q10 139 35 87Z"
            fill="#fffaf2"
            stroke="#111931"
            strokeWidth="5"
          />
          <path
            d="M39 117Q69 146 134 132Q171 121 162 89Q183 135 100 143Q49 140 39 117Z"
            fill="#bbc5e1"
            stroke="none"
            strokeWidth="0"
          />
          <path
            d="M57 75Q65 64 77 69"
            fill="none"
            stroke="#111931"
            strokeWidth="3.4"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <path
              d="M57 75Q65 64 77 69"
              fill="none"
              stroke="#111931"
              strokeWidth="3.4"
            />
          </g>
          <g className="eyes" transform="">
            <g transform="translate(68 93) rotate(0) scale(0.89 0.94)">
              <ellipse
                cx="0"
                cy="0"
                rx="17"
                ry="19"
                fill="#fffaf2"
                stroke="#111931"
                strokeWidth="3.8"
              />
              <ellipse
                cx="1"
                cy="0"
                rx="12"
                ry="16"
                fill="#111931"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="1"
                cy="4"
                rx="10"
                ry="10"
                fill="#a54ac2"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="1"
                cy="-2"
                rx="7"
                ry="11"
                fill="#111931"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="-4"
                cy="-6"
                rx="4.7"
                ry="5"
                fill="#ffffff"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="6"
                cy="5"
                rx="2.4"
                ry="2.4"
                fill="#fff9da"
                stroke="none"
                strokeWidth="0"
              />
            </g>
            <g transform="translate(200 0) scale(-1 1)">
              <g transform="translate(68 93) rotate(0) scale(0.89 0.94)">
                <ellipse
                  cx="0"
                  cy="0"
                  rx="17"
                  ry="19"
                  fill="#fffaf2"
                  stroke="#111931"
                  strokeWidth="3.8"
                />
                <ellipse
                  cx="1"
                  cy="0"
                  rx="12"
                  ry="16"
                  fill="#111931"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="1"
                  cy="4"
                  rx="10"
                  ry="10"
                  fill="#a54ac2"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="1"
                  cy="-2"
                  rx="7"
                  ry="11"
                  fill="#111931"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="-4"
                  cy="-6"
                  rx="4.7"
                  ry="5"
                  fill="#ffffff"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="6"
                  cy="5"
                  rx="2.4"
                  ry="2.4"
                  fill="#fff9da"
                  stroke="none"
                  strokeWidth="0"
                />
              </g>
            </g>
          </g>
          <ellipse
            cx="49"
            cy="114"
            rx="10"
            ry="5"
            fill="#fc9893"
            stroke="none"
            strokeWidth="0"
          />
          <path
            d="M44 116l3 -4m3 4l3 -4"
            fill="none"
            stroke="#c85d56"
            strokeWidth="1.8"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <ellipse
              cx="49"
              cy="114"
              rx="10"
              ry="5"
              fill="#fc9893"
              stroke="none"
              strokeWidth="0"
            />
            <path
              d="M44 116l3 -4m3 4l3 -4"
              fill="none"
              stroke="#c85d56"
              strokeWidth="1.8"
            />
          </g>
          <path
            d="M94 125H106L104 134H96Z"
            fill="#ffffff"
            stroke="#111931"
            strokeWidth="2.5"
          />
          <g transform="translate(100 121)">
            <path
              d="M0 -4V0Q-7 9 -15 2M0 0Q7 9 15 2"
              fill="none"
              stroke="#111931"
              strokeWidth="3.3"
            />
          </g>
          <g transform="translate(100 112) scale(0.7)">
            <path
              d="M-11 -3Q-10 -9 0 -8Q10 -9 11 -3Q8 5 0 7Q-8 5 -11 -3Z"
              fill="#f77c8d"
              stroke="#111931"
              strokeWidth="2.5"
            />
            <ellipse
              cx="-3"
              cy="-4"
              rx="4"
              ry="1.9"
              fill="#ffffff"
              stroke="none"
              strokeWidth="0"
            />
          </g>
          <g transform="translate(147 52) rotate(23)">
            <path
              d="M-4 0Q-29 -24 -20 11L-3 6M4 0Q30 -24 20 11L3 6"
              fill="#7851c5"
              stroke="#111931"
              strokeWidth="3"
            />
            <ellipse
              cx="0"
              cy="2"
              rx="7"
              ry="7"
              fill="#ba97ff"
              stroke="#111931"
              strokeWidth="3"
            />
          </g>
        </g>
      </svg>
      <svg aria-hidden="true" className="prop" viewBox="0 0 100 110">
        <g
          stroke="#11152b"
          strokeWidth="4.2"
          strokeLinejoin="round"
          strokeLinecap="round"
          fill="#11152b"
        >
          <path strokeWidth="10" d="M28 89L56 39L31 16M56 39L85 21" />
          <path
            strokeWidth="4"
            stroke="#f2e4ff"
            d="M28 89L56 39L31 16M56 39L85 21"
          />
          <circle cx="29" cy="15" r="11" fill="#e4c9ff" />
          <circle cx="82" cy="19" r="12" fill="#ffa9b1" />
          <circle cx="56" cy="39" r="15" fill="#96d8ff" />
          {paw}
        </g>
      </svg>
    </>
  ),
  Evolution: (
    <>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        className="face critter"
        aria-hidden="true"
        viewBox="0 0 200 200"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <defs>
          <clipPath id="hem4">
            <circle cx="100" cy="100" r="99" />
          </clipPath>
        </defs>
        <g className="coat" clipPath="url(#hem4)">
          <path
            d="M15 210Q15 161 47 148L76 129H124L153 148Q185 161 185 210Z"
            fill="#fffaf2"
            stroke="#111931"
            strokeWidth="5"
          />
          <path
            d="M20 195Q25 157 55 149L38 171L47 165L37 199Z"
            fill="#bbc5e1"
            stroke="none"
            strokeWidth="0"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <path
              d="M20 195Q25 157 55 149L38 171L47 165L37 199Z"
              fill="#bbc5e1"
              stroke="none"
              strokeWidth="0"
            />
          </g>
          <path
            d="M62 131L85 207H115L138 131Z"
            fill="#a5bddc"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M92 157L86 202H114L108 157Z"
            fill="#007756"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M87 145H113L108 163H92Z"
            fill="#007756"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M92 149H104L95 158Z"
            fill="#cde57c"
            stroke="none"
            strokeWidth="0"
          />
          <path
            d="M60 133L40 156L55 161L45 170L87 205L72 136Z"
            fill="#fffaf2"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M47 172L59 170L82 200Z"
            fill="#bbc5e1"
            stroke="none"
            strokeWidth="0"
          />
          <path
            d="M68 128L100 149L80 168Z"
            fill="#fffaf2"
            stroke="#111931"
            strokeWidth="3"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <path
              d="M60 133L40 156L55 161L45 170L87 205L72 136Z"
              fill="#fffaf2"
              stroke="#111931"
              strokeWidth="3"
            />
            <path
              d="M47 172L59 170L82 200Z"
              fill="#bbc5e1"
              stroke="none"
              strokeWidth="0"
            />
            <path
              d="M68 128L100 149L80 168Z"
              fill="#fffaf2"
              stroke="#111931"
              strokeWidth="3"
            />
          </g>
          <path
            d="M127 176L151 171"
            fill="none"
            stroke="#111931"
            strokeWidth="4"
          />
          <path
            d="M133 172L131 164"
            fill="none"
            stroke="#007756"
            strokeWidth="5"
          />
          <path
            d="M143 170L141 161"
            fill="none"
            stroke="#293d77"
            strokeWidth="4"
          />
        </g>
        <g className="head" transform="rotate(3 100 101)">
          <path
            d="M24 88Q29 80 31 73C9 18 80 7 92 49Q100 46 108 49C120 7 191 18 169 73Q175 80 176 88Q200 144 100 145Q0 144 24 88Z"
            fill="#75d884"
            stroke="#111931"
            strokeWidth="5"
          />
          <path
            d="M25 104Q56 92 100 100Q144 92 175 104Q165 143 100 142Q35 143 25 104Z"
            fill="#f5f2b1"
            stroke="none"
            strokeWidth="0"
          />
          <ellipse
            cx="60"
            cy="61"
            rx="24"
            ry="25"
            fill="#fff2d6"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M36 49Q48 24 69 34Q47 31 36 49Z"
            fill="#d2ffab"
            stroke="none"
            strokeWidth="0"
          />
          <ellipse
            cx="92"
            cy="88"
            rx="2.4"
            ry="3"
            fill="#215044"
            stroke="none"
            strokeWidth="0"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <ellipse
              cx="60"
              cy="61"
              rx="24"
              ry="25"
              fill="#fff2d6"
              stroke="#111931"
              strokeWidth="3"
            />
            <path
              d="M36 49Q48 24 69 34Q47 31 36 49Z"
              fill="#d2ffab"
              stroke="none"
              strokeWidth="0"
            />
            <ellipse
              cx="92"
              cy="88"
              rx="2.4"
              ry="3"
              fill="#215044"
              stroke="none"
              strokeWidth="0"
            />
          </g>
          <g className="eyes" transform="">
            <g transform="translate(60 61) rotate(0) scale(1.05 1)">
              <ellipse
                cx="0"
                cy="0"
                rx="17"
                ry="19"
                fill="#fffaf2"
                stroke="#111931"
                strokeWidth="3.8"
              />
              <ellipse
                cx="1"
                cy="0"
                rx="12"
                ry="16"
                fill="#111931"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="1"
                cy="4"
                rx="10"
                ry="10"
                fill="#e0922e"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="1"
                cy="-2"
                rx="7"
                ry="11"
                fill="#111931"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="-4"
                cy="-6"
                rx="4.7"
                ry="5"
                fill="#ffffff"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="6"
                cy="5"
                rx="2.4"
                ry="2.4"
                fill="#fff9da"
                stroke="none"
                strokeWidth="0"
              />
            </g>
            <g transform="translate(200 0) scale(-1 1)">
              <g transform="translate(60 61) rotate(0) scale(1.05 1)">
                <ellipse
                  cx="0"
                  cy="0"
                  rx="17"
                  ry="19"
                  fill="#fffaf2"
                  stroke="#111931"
                  strokeWidth="3.8"
                />
                <ellipse
                  cx="1"
                  cy="0"
                  rx="12"
                  ry="16"
                  fill="#111931"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="1"
                  cy="4"
                  rx="10"
                  ry="10"
                  fill="#e0922e"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="1"
                  cy="-2"
                  rx="7"
                  ry="11"
                  fill="#111931"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="-4"
                  cy="-6"
                  rx="4.7"
                  ry="5"
                  fill="#ffffff"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="6"
                  cy="5"
                  rx="2.4"
                  ry="2.4"
                  fill="#fff9da"
                  stroke="none"
                  strokeWidth="0"
                />
              </g>
            </g>
          </g>
          <ellipse
            cx="46"
            cy="94"
            rx="10"
            ry="5"
            fill="#fc9893"
            stroke="none"
            strokeWidth="0"
          />
          <path
            d="M41 96l3 -4m3 4l3 -4"
            fill="none"
            stroke="#c85d56"
            strokeWidth="1.8"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <ellipse
              cx="46"
              cy="94"
              rx="10"
              ry="5"
              fill="#fc9893"
              stroke="none"
              strokeWidth="0"
            />
            <path
              d="M41 96l3 -4m3 4l3 -4"
              fill="none"
              stroke="#c85d56"
              strokeWidth="1.8"
            />
          </g>
          <path
            d="M60 102Q100 116 140 102Q99 154 60 102Z"
            fill="#653246"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M81 116Q100 107 119 116Q100 134 81 116Z"
            fill="#ff9082"
            stroke="none"
            strokeWidth="0"
          />
          <g className="sprout" transform="">
            <path
              d="M100 43Q68 17 81 3Q104 10 100 43Q98 8 134 8Q129 43 100 43Z"
              fill="#239861"
              stroke="#111931"
              strokeWidth="3"
            />
            <path
              d="M100 43L118 23M100 43L88 18"
              fill="none"
              stroke="#d7f694"
              strokeWidth="3"
            />
          </g>
        </g>
      </svg>
      <svg aria-hidden="true" className="prop" viewBox="0 0 100 110">
        <g
          stroke="#11152b"
          strokeWidth="4.2"
          strokeLinejoin="round"
          strokeLinecap="round"
          fill="#11152b"
        >
          <path
            fill="#86e6ab"
            d="M49 46Q13 47 10 14Q46 10 49 46Q46 5 88 4Q90 46 49 46Z"
          />
          <path d="M45 82Q47 47 50 42L71 21M49 43L25 25" fill="none" />
          {paw}
        </g>
      </svg>
    </>
  ),
  "Meta-review": (
    <>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        className="face critter"
        aria-hidden="true"
        viewBox="0 0 200 200"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <defs>
          <clipPath id="hem5">
            <circle cx="100" cy="100" r="99" />
          </clipPath>
        </defs>
        <g className="coat" clipPath="url(#hem5)">
          <path
            d="M15 210Q15 161 47 148L76 129H124L153 148Q185 161 185 210Z"
            fill="#fffaf2"
            stroke="#111931"
            strokeWidth="5"
          />
          <path
            d="M20 195Q25 157 55 149L38 171L47 165L37 199Z"
            fill="#bbc5e1"
            stroke="none"
            strokeWidth="0"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <path
              d="M20 195Q25 157 55 149L38 171L47 165L37 199Z"
              fill="#bbc5e1"
              stroke="none"
              strokeWidth="0"
            />
          </g>
          <path
            d="M62 131L85 207H115L138 131Z"
            fill="#a5bddc"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M92 157L86 202H114L108 157Z"
            fill="#9b423b"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M87 145H113L108 163H92Z"
            fill="#9b423b"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M92 149H104L95 158Z"
            fill="#e8b78b"
            stroke="none"
            strokeWidth="0"
          />
          <path
            d="M60 133L40 156L55 161L45 170L87 205L72 136Z"
            fill="#fffaf2"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M47 172L59 170L82 200Z"
            fill="#bbc5e1"
            stroke="none"
            strokeWidth="0"
          />
          <path
            d="M68 128L100 149L80 168Z"
            fill="#fffaf2"
            stroke="#111931"
            strokeWidth="3"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <path
              d="M60 133L40 156L55 161L45 170L87 205L72 136Z"
              fill="#fffaf2"
              stroke="#111931"
              strokeWidth="3"
            />
            <path
              d="M47 172L59 170L82 200Z"
              fill="#bbc5e1"
              stroke="none"
              strokeWidth="0"
            />
            <path
              d="M68 128L100 149L80 168Z"
              fill="#fffaf2"
              stroke="#111931"
              strokeWidth="3"
            />
          </g>
          <path
            d="M127 176L151 171"
            fill="none"
            stroke="#111931"
            strokeWidth="4"
          />
          <path
            d="M133 172L131 164"
            fill="none"
            stroke="#9b423b"
            strokeWidth="5"
          />
          <path
            d="M143 170L141 161"
            fill="none"
            stroke="#293d77"
            strokeWidth="4"
          />
        </g>
        <g className="head" transform="rotate(-4 100 101)">
          <g className="ear" transform="">
            <ellipse
              cx="45"
              cy="45"
              rx="28"
              ry="28"
              fill="#1b2749"
              stroke="#111931"
              strokeWidth="5"
            />
            <ellipse
              cx="45"
              cy="47"
              rx="18.48"
              ry="18.48"
              fill="#404d74"
              stroke="#111931"
              strokeWidth="2.8"
            />
            <path
              d="M22 45q2 -17 18 -17q-14 6 -18 17"
              fill="#fff1cd"
              stroke="none"
              strokeWidth="0"
            />
          </g>
          <g transform="translate(200 0) scale(-1 1)">
            <g className="ear" transform="">
              <ellipse
                cx="45"
                cy="45"
                rx="28"
                ry="28"
                fill="#1b2749"
                stroke="#111931"
                strokeWidth="5"
              />
              <ellipse
                cx="45"
                cy="47"
                rx="18.48"
                ry="18.48"
                fill="#404d74"
                stroke="#111931"
                strokeWidth="2.8"
              />
              <path
                d="M22 45q2 -17 18 -17q-14 6 -18 17"
                fill="#fff1cd"
                stroke="none"
                strokeWidth="0"
              />
            </g>
          </g>
          <ellipse
            cx="100"
            cy="87"
            rx="75"
            ry="58"
            fill="#fffaf2"
            stroke="#111931"
            strokeWidth="5"
          />
          <path
            d="M33 103Q58 133 105 130Q161 128 172 82Q178 136 100 142Q48 140 33 103Z"
            fill="#bbc5e1"
            stroke="none"
            strokeWidth="0"
          />
          <g transform="rotate(24 66 90)">
            <ellipse
              cx="66"
              cy="90"
              rx="25"
              ry="29"
              fill="#1c2644"
              stroke="none"
              strokeWidth="0"
            />
          </g>
          <path
            d="M57 75Q67 65 82 79L81 74Q68 63 57 75Z"
            fill="#646c90"
            stroke="none"
            strokeWidth="0"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <g transform="rotate(24 66 90)">
              <ellipse
                cx="66"
                cy="90"
                rx="25"
                ry="29"
                fill="#1c2644"
                stroke="none"
                strokeWidth="0"
              />
            </g>
            <path
              d="M57 75Q67 65 82 79L81 74Q68 63 57 75Z"
              fill="#646c90"
              stroke="none"
              strokeWidth="0"
            />
          </g>
          <g className="eyes" transform="">
            <g transform="translate(67 89) rotate(0) scale(0.79 0.72)">
              <ellipse
                cx="0"
                cy="0"
                rx="17"
                ry="19"
                fill="#fffaf2"
                stroke="#111931"
                strokeWidth="3.8"
              />
              <ellipse
                cx="1"
                cy="0"
                rx="12"
                ry="16"
                fill="#111931"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="1"
                cy="4"
                rx="10"
                ry="10"
                fill="#6ea9ef"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="1"
                cy="-2"
                rx="7"
                ry="11"
                fill="#111931"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="-4"
                cy="-6"
                rx="4.7"
                ry="5"
                fill="#ffffff"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="6"
                cy="5"
                rx="2.4"
                ry="2.4"
                fill="#fff9da"
                stroke="none"
                strokeWidth="0"
              />
            </g>
            <g transform="translate(200 0) scale(-1 1)">
              <g transform="translate(67 89) rotate(0) scale(0.79 0.72)">
                <ellipse
                  cx="0"
                  cy="0"
                  rx="17"
                  ry="19"
                  fill="#fffaf2"
                  stroke="#111931"
                  strokeWidth="3.8"
                />
                <ellipse
                  cx="1"
                  cy="0"
                  rx="12"
                  ry="16"
                  fill="#111931"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="1"
                  cy="4"
                  rx="10"
                  ry="10"
                  fill="#6ea9ef"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="1"
                  cy="-2"
                  rx="7"
                  ry="11"
                  fill="#111931"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="-4"
                  cy="-6"
                  rx="4.7"
                  ry="5"
                  fill="#ffffff"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="6"
                  cy="5"
                  rx="2.4"
                  ry="2.4"
                  fill="#fff9da"
                  stroke="none"
                  strokeWidth="0"
                />
              </g>
            </g>
          </g>
          <g transform="translate(100 111) scale(0.92)">
            <path
              d="M-11 -3Q-10 -9 0 -8Q10 -9 11 -3Q8 5 0 7Q-8 5 -11 -3Z"
              fill="#111931"
              stroke="#111931"
              strokeWidth="2.5"
            />
            <ellipse
              cx="-3"
              cy="-4"
              rx="4"
              ry="1.9"
              fill="#ffffff"
              stroke="none"
              strokeWidth="0"
            />
          </g>
          <g transform="translate(100 120)">
            <path
              d="M0 -4V0Q-7 9 -15 2M0 0Q7 9 15 2"
              fill="none"
              stroke="#111931"
              strokeWidth="3.3"
            />
          </g>
          <path
            d="M38 71L94 72L91 105Q70 115 45 107Z"
            fill="none"
            stroke="#dc733c"
            strokeWidth="4"
          />
          <path
            d="M44 74L53 74L46 84"
            fill="none"
            stroke="#fff2d6"
            strokeWidth="2.4"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <path
              d="M38 71L94 72L91 105Q70 115 45 107Z"
              fill="none"
              stroke="#dc733c"
              strokeWidth="4"
            />
            <path
              d="M44 74L53 74L46 84"
              fill="none"
              stroke="#fff2d6"
              strokeWidth="2.4"
            />
          </g>
          <path
            d="M94 78Q100 75 106 78"
            fill="none"
            stroke="#dc733c"
            strokeWidth="4"
          />
        </g>
      </svg>
      <svg aria-hidden="true" className="prop" viewBox="0 0 100 110">
        <g
          stroke="#11152b"
          strokeWidth="4.2"
          strokeLinejoin="round"
          strokeLinecap="round"
          fill="#11152b"
        >
          <path fill="#c8d3f0" d="M18 7H69V73H18Z" />
          <path
            transform="rotate(12 53 49)"
            d="M27 14H80V81H27Z"
            fill="#fff3d5"
          />
          <path
            stroke="#088863"
            strokeWidth="7"
            fill="none"
            d="M43 32L51 44L71 27"
          />
          <path d="M39 52L67 58M37 61L53 64" />
          {paw}
        </g>
      </svg>
    </>
  ),
  Search: (
    <>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        className="face critter"
        aria-hidden="true"
        viewBox="0 0 200 200"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <defs>
          <clipPath id="hem6">
            <circle cx="100" cy="100" r="99" />
          </clipPath>
        </defs>
        <g className="coat" clipPath="url(#hem6)">
          <path
            d="M15 210Q15 161 47 148L76 129H124L153 148Q185 161 185 210Z"
            fill="#fffaf2"
            stroke="#111931"
            strokeWidth="5"
          />
          <path
            d="M20 195Q25 157 55 149L38 171L47 165L37 199Z"
            fill="#bbc5e1"
            stroke="none"
            strokeWidth="0"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <path
              d="M20 195Q25 157 55 149L38 171L47 165L37 199Z"
              fill="#bbc5e1"
              stroke="none"
              strokeWidth="0"
            />
          </g>
          <path
            d="M62 131L85 207H115L138 131Z"
            fill="#a5bddc"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M92 157L86 202H114L108 157Z"
            fill="#2446c7"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M87 145H113L108 163H92Z"
            fill="#2446c7"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M92 149H104L95 158Z"
            fill="#85c5ff"
            stroke="none"
            strokeWidth="0"
          />
          <path
            d="M60 133L40 156L55 161L45 170L87 205L72 136Z"
            fill="#fffaf2"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M47 172L59 170L82 200Z"
            fill="#bbc5e1"
            stroke="none"
            strokeWidth="0"
          />
          <path
            d="M68 128L100 149L80 168Z"
            fill="#fffaf2"
            stroke="#111931"
            strokeWidth="3"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <path
              d="M60 133L40 156L55 161L45 170L87 205L72 136Z"
              fill="#fffaf2"
              stroke="#111931"
              strokeWidth="3"
            />
            <path
              d="M47 172L59 170L82 200Z"
              fill="#bbc5e1"
              stroke="none"
              strokeWidth="0"
            />
            <path
              d="M68 128L100 149L80 168Z"
              fill="#fffaf2"
              stroke="#111931"
              strokeWidth="3"
            />
          </g>
          <path
            d="M127 176L151 171"
            fill="none"
            stroke="#111931"
            strokeWidth="4"
          />
          <path
            d="M133 172L131 164"
            fill="none"
            stroke="#2446c7"
            strokeWidth="5"
          />
          <path
            d="M143 170L141 161"
            fill="none"
            stroke="#293d77"
            strokeWidth="4"
          />
        </g>
        <g className="head" transform="rotate(-7 100 101)">
          <path
            d="M43 63Q60 33 91 35L83 23L108 35L119 29L120 38Q163 44 165 90Q176 141 100 145Q24 141 35 90Z"
            fill="#e99647"
            stroke="#111931"
            strokeWidth="5"
          />
          <g className="ear" transform="">
            <path
              d="M56 48Q26 40 14 90Q6 132 32 126Q54 117 56 48Z"
              fill="#80412a"
              stroke="#111931"
              strokeWidth="5"
            />
            <path
              d="M19 101Q21 61 46 58Q31 75 29 109L26 99L22 108Z"
              fill="#ad6439"
              stroke="none"
              strokeWidth="0"
            />
          </g>
          <g transform="translate(200 0) scale(-1 1)">
            <g className="ear" transform="">
              <path
                d="M56 48Q26 40 14 90Q6 132 32 126Q54 117 56 48Z"
                fill="#80412a"
                stroke="#111931"
                strokeWidth="5"
              />
              <path
                d="M19 101Q21 61 46 58Q31 75 29 109L26 99L22 108Z"
                fill="#ad6439"
                stroke="none"
                strokeWidth="0"
              />
            </g>
          </g>
          <path
            d="M96 39Q106 48 109 79Q113 98 135 103C163 116 137 142 100 142C63 142 37 116 65 103Q87 98 91 79Z"
            fill="#fff2d6"
            stroke="none"
            strokeWidth="0"
          />
          <path
            d="M58 69Q67 61 77 63"
            fill="none"
            stroke="#fff2d6"
            strokeWidth="5"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <path
              d="M58 69Q67 61 77 63"
              fill="none"
              stroke="#fff2d6"
              strokeWidth="5"
            />
          </g>
          <g className="eyes" transform="">
            <g transform="translate(68 86) rotate(0) scale(0.84 0.93)">
              <ellipse
                cx="0"
                cy="0"
                rx="17"
                ry="19"
                fill="#fffaf2"
                stroke="#111931"
                strokeWidth="3.8"
              />
              <ellipse
                cx="1"
                cy="0"
                rx="12"
                ry="16"
                fill="#111931"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="1"
                cy="4"
                rx="10"
                ry="10"
                fill="#2867af"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="1"
                cy="-2"
                rx="7"
                ry="11"
                fill="#111931"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="-4"
                cy="-6"
                rx="4.7"
                ry="5"
                fill="#ffffff"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="6"
                cy="5"
                rx="2.4"
                ry="2.4"
                fill="#fff9da"
                stroke="none"
                strokeWidth="0"
              />
            </g>
            <g transform="translate(200 0) scale(-1 1)">
              <g transform="translate(68 86) rotate(0) scale(0.84 0.93)">
                <ellipse
                  cx="0"
                  cy="0"
                  rx="17"
                  ry="19"
                  fill="#fffaf2"
                  stroke="#111931"
                  strokeWidth="3.8"
                />
                <ellipse
                  cx="1"
                  cy="0"
                  rx="12"
                  ry="16"
                  fill="#111931"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="1"
                  cy="4"
                  rx="10"
                  ry="10"
                  fill="#2867af"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="1"
                  cy="-2"
                  rx="7"
                  ry="11"
                  fill="#111931"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="-4"
                  cy="-6"
                  rx="4.7"
                  ry="5"
                  fill="#ffffff"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="6"
                  cy="5"
                  rx="2.4"
                  ry="2.4"
                  fill="#fff9da"
                  stroke="none"
                  strokeWidth="0"
                />
              </g>
            </g>
          </g>
          <path
            d="M87 123L113 123Q114 150 100 149Q86 150 87 123Z"
            fill="#fe8a8b"
            stroke="#111931"
            strokeWidth="3"
          />
          <path d="M100 127V137" fill="none" stroke="#b64554" strokeWidth="2" />
          <g transform="translate(100 110) scale(1.35)">
            <path
              d="M-11 -3Q-10 -9 0 -8Q10 -9 11 -3Q8 5 0 7Q-8 5 -11 -3Z"
              fill="#111931"
              stroke="#111931"
              strokeWidth="2.5"
            />
            <ellipse
              cx="-3"
              cy="-4"
              rx="4"
              ry="1.9"
              fill="#ffffff"
              stroke="none"
              strokeWidth="0"
            />
          </g>
          <g transform="translate(100 121)">
            <path
              d="M0 -4V0Q-7 9 -15 2M0 0Q7 9 15 2"
              fill="none"
              stroke="#111931"
              strokeWidth="3.3"
            />
          </g>
          <ellipse
            cx="72"
            cy="113"
            rx="2"
            ry="2"
            fill="#111931"
            stroke="none"
            strokeWidth="0"
          />
          <ellipse
            cx="80"
            cy="109"
            rx="2"
            ry="2"
            fill="#111931"
            stroke="none"
            strokeWidth="0"
          />
          <ellipse
            cx="79"
            cy="117"
            rx="2"
            ry="2"
            fill="#111931"
            stroke="none"
            strokeWidth="0"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <ellipse
              cx="72"
              cy="113"
              rx="2"
              ry="2"
              fill="#111931"
              stroke="none"
              strokeWidth="0"
            />
            <ellipse
              cx="80"
              cy="109"
              rx="2"
              ry="2"
              fill="#111931"
              stroke="none"
              strokeWidth="0"
            />
            <ellipse
              cx="79"
              cy="117"
              rx="2"
              ry="2"
              fill="#111931"
              stroke="none"
              strokeWidth="0"
            />
          </g>
        </g>
      </svg>
      <svg aria-hidden="true" className="prop" viewBox="0 0 100 110">
        <g
          stroke="#11152b"
          strokeWidth="4.2"
          strokeLinejoin="round"
          strokeLinecap="round"
          fill="#11152b"
        >
          <path fill="#96d6ff" d="M50 39L60 47L33 89Q30 94 23 89T20 81Z" />
          <circle cx="62" cy="31" r="27" fill="#ffcf80" />
          <circle cx="62" cy="31" r="20" fill="#a5dcff" />
          <path
            d="M50 29Q54 20 61 19"
            stroke="#fff"
            strokeWidth="5"
            fill="none"
          />
          {paw}
        </g>
      </svg>
    </>
  ),
  Tools: (
    <>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        className="face critter"
        aria-hidden="true"
        viewBox="0 0 200 200"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <defs>
          <clipPath id="hem7">
            <circle cx="100" cy="100" r="99" />
          </clipPath>
        </defs>
        <g className="coat" clipPath="url(#hem7)">
          <path
            d="M15 210Q15 161 47 148L76 129H124L153 148Q185 161 185 210Z"
            fill="#fffaf2"
            stroke="#111931"
            strokeWidth="5"
          />
          <path
            d="M20 195Q25 157 55 149L38 171L47 165L37 199Z"
            fill="#bbc5e1"
            stroke="none"
            strokeWidth="0"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <path
              d="M20 195Q25 157 55 149L38 171L47 165L37 199Z"
              fill="#bbc5e1"
              stroke="none"
              strokeWidth="0"
            />
          </g>
          <path
            d="M62 131L85 207H115L138 131Z"
            fill="#a5bddc"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M92 157L86 202H114L108 157Z"
            fill="#b64821"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M87 145H113L108 163H92Z"
            fill="#b64821"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M92 149H104L95 158Z"
            fill="#f8a564"
            stroke="none"
            strokeWidth="0"
          />
          <path
            d="M60 133L40 156L55 161L45 170L87 205L72 136Z"
            fill="#fffaf2"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M47 172L59 170L82 200Z"
            fill="#bbc5e1"
            stroke="none"
            strokeWidth="0"
          />
          <path
            d="M68 128L100 149L80 168Z"
            fill="#fffaf2"
            stroke="#111931"
            strokeWidth="3"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <path
              d="M60 133L40 156L55 161L45 170L87 205L72 136Z"
              fill="#fffaf2"
              stroke="#111931"
              strokeWidth="3"
            />
            <path
              d="M47 172L59 170L82 200Z"
              fill="#bbc5e1"
              stroke="none"
              strokeWidth="0"
            />
            <path
              d="M68 128L100 149L80 168Z"
              fill="#fffaf2"
              stroke="#111931"
              strokeWidth="3"
            />
          </g>
          <path
            d="M127 176L151 171"
            fill="none"
            stroke="#111931"
            strokeWidth="4"
          />
          <path
            d="M133 172L131 164"
            fill="none"
            stroke="#b64821"
            strokeWidth="5"
          />
          <path
            d="M143 170L141 161"
            fill="none"
            stroke="#293d77"
            strokeWidth="4"
          />
        </g>
        <g className="head" transform="rotate(4 100 101)">
          <g className="ear" transform="">
            <path
              d="M30 71Q7 38 24 12Q58 10 72 49Z"
              fill="#adb8ca"
              stroke="#111931"
              strokeWidth="5"
            />
            <path
              d="M41 62Q25 37 32 25Q49 28 60 52Z"
              fill="#263051"
              stroke="#111931"
              strokeWidth="3"
            />
          </g>
          <g transform="translate(200 0) scale(-1 1)">
            <g className="ear" transform="">
              <path
                d="M30 71Q7 38 24 12Q58 10 72 49Z"
                fill="#adb8ca"
                stroke="#111931"
                strokeWidth="5"
              />
              <path
                d="M41 62Q25 37 32 25Q49 28 60 52Z"
                fill="#263051"
                stroke="#111931"
                strokeWidth="3"
              />
            </g>
          </g>
          <path
            d="M34 78Q51 31 100 32Q149 31 166 78L178 74L174 88L189 99L173 102L183 115L163 114Q129 144 100 144Q71 144 37 114L17 115L27 102L11 99L26 88L22 74Z"
            fill="#8997b1"
            stroke="#111931"
            strokeWidth="5"
          />
          <path
            d="M28 99Q62 44 100 94L101 141Q69 141 36 110L25 111Z"
            fill="#f1e7d8"
            stroke="none"
            strokeWidth="0"
          />
          <path
            d="M18 98Q45 73 70 76Q91 76 100 99Q87 132 47 108L30 108L40 100Z"
            fill="#222b48"
            stroke="none"
            strokeWidth="0"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <path
              d="M28 99Q62 44 100 94L101 141Q69 141 36 110L25 111Z"
              fill="#f1e7d8"
              stroke="none"
              strokeWidth="0"
            />
            <path
              d="M18 98Q45 73 70 76Q91 76 100 99Q87 132 47 108L30 108L40 100Z"
              fill="#222b48"
              stroke="none"
              strokeWidth="0"
            />
          </g>
          <g className="eyes" transform="">
            <g transform="translate(65 92) rotate(3) scale(1 0.84)">
              <path
                d="M-20 -10Q-4 -21 14 -6Q18 14 2 15Q-14 16 -20 -10Z"
                fill="#fffaf2"
                stroke="#111931"
                strokeWidth="3"
              />
              <ellipse
                cx="1"
                cy="0"
                rx="12"
                ry="13"
                fill="#111931"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="1"
                cy="4"
                rx="10"
                ry="8"
                fill="#fec044"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="1"
                cy="-2"
                rx="7"
                ry="11"
                fill="#111931"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="-4"
                cy="-6"
                rx="4.7"
                ry="5"
                fill="#ffffff"
                stroke="none"
                strokeWidth="0"
              />
              <ellipse
                cx="6"
                cy="5"
                rx="2.4"
                ry="2.4"
                fill="#fff9da"
                stroke="none"
                strokeWidth="0"
              />
              <path
                d="M-24 -16L-17 -15Q1 -22 17 -3Q0 -13 -14 -7L-19 -4Z"
                fill="#111931"
                stroke="none"
                strokeWidth="0"
              />
            </g>
            <g transform="translate(200 0) scale(-1 1)">
              <g transform="translate(65 92) rotate(3) scale(1 0.84)">
                <path
                  d="M-20 -10Q-4 -21 14 -6Q18 14 2 15Q-14 16 -20 -10Z"
                  fill="#fffaf2"
                  stroke="#111931"
                  strokeWidth="3"
                />
                <ellipse
                  cx="1"
                  cy="0"
                  rx="12"
                  ry="13"
                  fill="#111931"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="1"
                  cy="4"
                  rx="10"
                  ry="8"
                  fill="#fec044"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="1"
                  cy="-2"
                  rx="7"
                  ry="11"
                  fill="#111931"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="-4"
                  cy="-6"
                  rx="4.7"
                  ry="5"
                  fill="#ffffff"
                  stroke="none"
                  strokeWidth="0"
                />
                <ellipse
                  cx="6"
                  cy="5"
                  rx="2.4"
                  ry="2.4"
                  fill="#fff9da"
                  stroke="none"
                  strokeWidth="0"
                />
                <path
                  d="M-24 -16L-17 -15Q1 -22 17 -3Q0 -13 -14 -7L-19 -4Z"
                  fill="#111931"
                  stroke="none"
                  strokeWidth="0"
                />
              </g>
            </g>
          </g>
          <ellipse
            cx="100"
            cy="117"
            rx="23"
            ry="16"
            fill="#f1e7d8"
            stroke="none"
            strokeWidth="0"
          />
          <g transform="translate(100 111) scale(1.05)">
            <path
              d="M-11 -3Q-10 -9 0 -8Q10 -9 11 -3Q8 5 0 7Q-8 5 -11 -3Z"
              fill="#111931"
              stroke="#111931"
              strokeWidth="2.5"
            />
            <ellipse
              cx="-3"
              cy="-4"
              rx="4"
              ry="1.9"
              fill="#ffffff"
              stroke="none"
              strokeWidth="0"
            />
          </g>
          <g transform="translate(100 121)">
            <path
              d="M0 -4V0Q-7 9 -15 2M0 0Q7 9 15 2"
              fill="none"
              stroke="#111931"
              strokeWidth="3.3"
            />
          </g>
          <path
            d="M32 68L51 52L149 52L168 68"
            fill="none"
            stroke="#111931"
            strokeWidth="12"
          />
          <path
            d="M47 39Q47 27 60 27H83Q94 27 94 38L93 55Q92 66 80 66H58Q45 66 45 52Z"
            fill="#ff912e"
            stroke="#111931"
            strokeWidth="4"
          />
          <path
            d="M52 37H87V57H52Z"
            fill="#217f9c"
            stroke="#111931"
            strokeWidth="3"
          />
          <path
            d="M53 52L65 38H73L58 56H53ZM65 56L79 38H83L69 56Z"
            fill="#a2edf2"
            stroke="none"
            strokeWidth="0"
          />
          <g transform="translate(200 0) scale(-1 1)">
            <path
              d="M47 39Q47 27 60 27H83Q94 27 94 38L93 55Q92 66 80 66H58Q45 66 45 52Z"
              fill="#ff912e"
              stroke="#111931"
              strokeWidth="4"
            />
            <path
              d="M52 37H87V57H52Z"
              fill="#217f9c"
              stroke="#111931"
              strokeWidth="3"
            />
            <path
              d="M53 52L65 38H73L58 56H53ZM65 56L79 38H83L69 56Z"
              fill="#a2edf2"
              stroke="none"
              strokeWidth="0"
            />
          </g>
        </g>
      </svg>
      <svg aria-hidden="true" className="prop" viewBox="0 0 100 110">
        <g
          stroke="#11152b"
          strokeWidth="4.2"
          strokeLinejoin="round"
          strokeLinecap="round"
          fill="#11152b"
        >
          <path
            fill="#bdcce6"
            d="M33 87Q25 95 18 87Q13 82 18 74L49 37Q37 6 71 5L58 23L69 32L85 14Q95 45 63 48Z"
          />
          <path stroke="#ffffff" d="M36 64L54 42" />
          {paw}
        </g>
      </svg>
    </>
  ),
};
