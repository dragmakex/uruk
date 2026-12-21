import type { ReactNode } from "react";
import Image from "next/image";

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

function Pair({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <g transform="translate(200 0) scale(-1 1)">{children}</g>
    </>
  );
}
function Eyes({ iris, wide = false }: { iris: string; wide?: boolean }) {
  return (
    <g className="eyes">
      <Pair>
        <g transform={wide ? "translate(-8 -18) scale(1.11 1.24)" : undefined}>
          <path
            d="M61 69Q72 64 87 73Q76 84 61 69Z"
            fill="#fffcf4"
            strokeWidth="2.4"
          />
          <circle cx="76" cy="72" r="5.6" fill={iris} strokeWidth="1.5" />
          <circle cx="76" cy="72" r="3" stroke="none" fill="#111a30" />
          <path
            fill="#132037"
            stroke="none"
            d="M57 64Q73 62 89 73L84 74Q74 67 62 70Z"
          />
        </g>
      </Pair>
    </g>
  );
}
const spectacles = (
  <g stroke="#23314a" strokeWidth="3" fill="none">
    <Pair>
      <path d="M51 59L93 61L91 79Q90 86 77 86H67Q57 86 55 77ZM51 61L41 57" />
    </Pair>
    <path d="M93 69Q100 65 107 69" />
  </g>
);
const muzzle = (
  <>
    <path fill="#182033" d="M89 96Q100 92 111 96L104 103H96Z" />
    <path
      d="M100 103V109M86 111L100 109L114 111"
      strokeWidth="2.5"
      fill="none"
    />
  </>
);
function Scientist({ id, children }: { id: string; children: ReactNode }) {
  return (
    <svg
      className="face critter"
      aria-hidden="true"
      viewBox="0 0 200 200"
      stroke="#17233c"
      strokeWidth="3.5"
      strokeLinejoin="round"
      strokeLinecap="round"
      fill="var(--fur)"
    >
      <defs>
        <clipPath id={id}>
          <circle cx="100" cy="100" r="100" />
        </clipPath>
      </defs>
      <g className="coat" clipPath={`url(#${id})`}>
        <path
          fill="#fcfdff"
          d="M0 204L9 155Q10 143 26 137L68 120L77 108H123L132 120L174 137Q190 143 191 155L200 204Z"
        />
        <path fill="#a8bfdc" d="M67 117H133L111 202H89Z" />
        <path fill="#244880" d="M87 128H113L106 145L113 203H87L94 145Z" />
        <path
          stroke="#779edd"
          strokeWidth="5"
          d="M94 165L106 157M92 186L108 176"
        />
        <Pair>
          <path
            fill="#e6edf9"
            strokeWidth="2.5"
            d="M74 110L100 128L82 147L68 121Z"
          />
          <path
            fill="#fff"
            strokeWidth="3"
            d="M72 111L50 132L65 139L51 146L92 204Z"
          />
          <path
            stroke="none"
            fill="#b7c8e1"
            d="M14 155L34 142L25 161L37 153L49 195L8 194ZM55 146L66 140L83 188Z"
          />
          <path
            fill="none"
            stroke="#7c90af"
            strokeWidth="2"
            d="M32 153L42 186"
          />
        </Pair>
        <path stroke="#285287" strokeWidth="5" d="M145 149V166M154 153V166" />
        <path fill="white" strokeWidth="2" d="M134 165H163V192H134Z" />
      </g>
      {children}
    </svg>
  );
}
export const portraits = {
  Generation: (
    <>
      <Scientist id="hem-Generation">
        <Pair>
          <g className="ear">
            <path d="M48 62Q31 27 36 -7Q62 5 82 39Z" />
            <path fill="#423444" d="M48 46L41 7L69 36Z" />
          </g>
        </Pair>
        <path d="M47 54Q61 24 100 25Q139 24 153 54L171 85L158 83L166 96L132 103L113 122H87L68 103L34 96L42 83L29 85Z" />
        <Pair>
          <path
            fill="#fff3df"
            stroke="none"
            d="M35 88L51 88L42 76L74 86L91 98L100 96V120H89L67 101L40 95L56 94Z"
          />
          <path
            fill="#833f36"
            stroke="none"
            d="M46 66L61 46L54 61L72 56L89 68L64 63L54 74ZM88 74L94 93L77 82Z"
          />
        </Pair>
        <Eyes iris="#ce843b" />
        {muzzle}
      </Scientist>
      <svg aria-hidden="true" className="prop" viewBox="0 0 100 110">
        <g
          stroke="#11152b"
          strokeWidth="4.2"
          strokeLinejoin="round"
          strokeLinecap="round"
          fill="#11152b"
        >
          <path fill="#d4a972" d="M22 76L57 9Q60 5 69 11T73 18L36 82L19 93Z" />
          <path fill="#fff0c8" d="M22 76L36 82L19 93Z" />
          <path d="M19 93L23 83L28 87Z" />
          <path fill="#b17964" d="M52 18L57 9Q60 5 69 11T73 18L67 28Z" />
          <path d="M58 25L35 67M49 24L64 33" />
          {paw}
        </g>
      </svg>
    </>
  ),
  Reflection: (
    <>
      <Scientist id="hem-Reflection">
        <path d="M40 43L32 10L78 26Q100 19 122 26L168 10L160 43Q173 74 156 100L147 96L140 112L133 108L100 126L67 108L60 112L53 96L44 100Q27 74 40 43Z" />
        <Pair>
          <path
            fill="#efe1cb"
            stroke="none"
            d="M99 62Q39 23 48 78L56 96L56 87L83 110L81 98L100 118Z"
          />
          <path
            fill="#4c3b38"
            stroke="none"
            d="M37 24L94 53L96 67L71 53L45 47L59 45ZM44 64L57 53L78 60L59 62L55 87Z"
          />
        </Pair>
        <Eyes iris="#d2973e" wide />
        {spectacles}
        <path fill="#cc8e43" d="M90 85L100 76L110 85L100 108Z" />
      </Scientist>
      <svg aria-hidden="true" className="prop" viewBox="0 0 100 110">
        <g
          stroke="#11152b"
          strokeWidth="4.2"
          strokeLinejoin="round"
          strokeLinecap="round"
          fill="#11152b"
        >
          <path d="M54 38L34 89Q31 95 26 91T23 84L45 33Z" fill="#8093ad" />
          <ellipse cx="57" cy="30" rx="25" ry="28" fill="#8093ad" />
          <ellipse cx="57" cy="30" rx="19" ry="22" fill="#c4e6f4" />
          <path stroke="white" strokeWidth="6" d="M45 31L59 16M52 37L67 21" />
          {paw}
        </g>
      </svg>
    </>
  ),
  Ranking: (
    <>
      <Scientist id="hem-Ranking">
        <Pair>
          <g className="ear">
            <path d="M46 53C15 29 44 0 76 31Z" />
            <path fill="#362c34" d="M48 42Q30 17 64 30Z" />
          </g>
        </Pair>
        <path d="M43 58Q57 19 100 23Q143 19 157 58L164 92L151 87L155 100L121 124H79L45 100L49 87L36 92Z" />
        <Pair>
          <path
            fill="#f7ead8"
            stroke="none"
            d="M42 84L70 78L87 92H100V122H80L51 99L60 99ZM56 62Q65 44 91 63L88 68L70 61Z"
          />
          <path
            stroke="none"
            fill="#242335"
            d="M51 49L79 48L59 42ZM44 59L66 70L45 67ZM44 74L72 81L47 83ZM57 88L78 93L63 97ZM79 28L93 47L71 32ZM93 26H100V57Z"
          />
        </Pair>
        <Eyes iris="#a07945" />
        <path
          fill="#fff4df"
          strokeWidth="2"
          d="M74 105L86 91H114L126 105L119 115H81Z"
        />
        {muzzle}
      </Scientist>
      <svg aria-hidden="true" className="prop" viewBox="0 0 100 110">
        <g stroke="#16243b" strokeWidth="4">
          <rect x="12" y="8" width="78" height="70" rx="6" fill="#eef4ff" />
          <path
            stroke="#345588"
            strokeWidth="10"
            d="M30 56V42M50 56V32M70 56V20"
          />
          {paw}
        </g>
      </svg>
    </>
  ),
  Proximity: (
    <>
      <Scientist id="hem-Proximity">
        <Pair>
          <g className="ear">
            <path d="M65 58Q33 1 48 -22Q68 -24 86 44Z" />
            <path
              stroke="none"
              fill="#98767f"
              d="M70 46Q47 6 52 -12Q65 -3 79 42Z"
            />
          </g>
        </Pair>
        <path d="M51 81Q49 32 100 32Q151 32 149 81L154 95L144 94L145 103L114 124H86L55 103L56 94L46 95Z" />
        <Pair>
          <path
            stroke="none"
            fill="#8996b0"
            d="M55 71L61 53L62 62L86 65L76 70L64 68L56 84ZM63 98L77 82L95 99L88 114Z"
          />
          <path
            d="M100 85L79 99L74 107L88 122H100Z"
            fill="#f9f8f6"
            stroke="none"
          />
        </Pair>
        <Eyes iris="#4b628c" />
        {spectacles}
        {muzzle}
      </Scientist>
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
          <circle cx="29" cy="15" r="11" fill="#e1e6f4" />
          <circle cx="82" cy="19" r="12" fill="#9aafcc" />
          <circle cx="56" cy="39" r="15" fill="#96d8ff" />
          {paw}
        </g>
      </svg>
    </>
  ),
  Evolution: (
    <>
      <Scientist id="hem-Evolution">
        <path d="M36 87L47 69C44 34 71 26 87 46Q100 43 113 46C129 26 156 34 153 69L164 87Q173 102 132 118Q100 129 68 118Q27 102 36 87Z" />
        <Pair>
          <path
            fill="#283d65"
            stroke="none"
            d="M44 85Q51 46 72 49L90 64L87 84L64 82Z"
          />
          <path
            d="M56 59Q63 43 80 54"
            stroke="#97bbdf"
            strokeWidth="4"
            fill="none"
          />
          <path d="M88 89L90 87" />
        </Pair>
        <path
          d="M38 96Q100 106 162 96Q151 111 127 119L100 123L73 119Q49 111 38 96Z"
          fill="#e1e8f4"
          strokeWidth="2.5"
        />
        <g className="eyes">
          <Pair>
            <ellipse cx="71" cy="68" rx="13" ry="10" fill="#d5ab64" />
            <ellipse
              cx="71"
              cy="68"
              rx="7"
              ry="5"
              fill="#16243b"
              stroke="none"
            />
            <circle cx="68" cy="65" r="1.7" fill="white" stroke="none" />
          </Pair>
        </g>
      </Scientist>
      <svg aria-hidden="true" className="prop" viewBox="0 0 100 110">
        <g stroke="#16243b" strokeWidth="4">
          <path fill="#eff5ff" d="M34 7H66V16H61V37L88 80H12L39 37V16H34Z" />
          <path fill="#507fbe" d="M35 48H65L81 76H19Z" />
          {paw}
        </g>
      </svg>
    </>
  ),
  "Meta-review": (
    <>
      <Scientist id="hem-Meta-review">
        <Pair>
          <circle className="ear" cx="51" cy="41" r="20" />
        </Pair>
        <path
          fill="#f6f7fa"
          d="M42 73Q42 22 100 24Q158 22 158 73L161 92Q149 119 111 124H89Q51 119 39 92Z"
        />
        <Pair>
          <path stroke="none" d="M88 69C85 54 68 48 59 64Q42 99 68 94Z" />
          <path
            stroke="none"
            fill="#c3cee0"
            d="M43 95L76 108L100 121H89L57 111Z"
          />
        </Pair>
        <Eyes iris="#957041" />
        {spectacles}
        {muzzle}
      </Scientist>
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
            stroke="#244880"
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
      <Scientist id="hem-Search">
        <path d="M48 67Q46 25 100 24Q154 25 152 67L145 96L124 117L110 126H90L76 117L55 96Z" />
        <Pair>
          <g className="ear">
            <path fill="#533c39" d="M58 43Q25 37 25 102Q29 122 50 106L54 77Z" />
            <path d="M46 52L32 99L33 69Z" stroke="none" fill="#806055" />
          </g>
          <path
            fill="#fff3dd"
            stroke="none"
            d="M100 27L91 58L95 74L73 96L73 110L92 124H100Z"
          />
          <path
            d="M59 60Q66 51 84 59"
            fill="none"
            stroke="#553633"
            strokeWidth="5"
          />
        </Pair>
        <Eyes iris="#85503a" wide />
        <path
          fill="#fff0dc"
          d="M77 101L83 87H117L123 101L119 116H81Z"
          strokeWidth="2"
        />
        {muzzle}
      </Scientist>
      <svg aria-hidden="true" className="prop" viewBox="0 0 100 110">
        <g
          stroke="#11152b"
          strokeWidth="4.2"
          strokeLinejoin="round"
          strokeLinecap="round"
          fill="#11152b"
        >
          <path fill="#96d6ff" d="M50 39L60 47L33 89Q30 94 23 89T20 81Z" />
          <circle cx="62" cy="31" r="27" fill="#7891b5" />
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
      <Scientist id="hem-Tools">
        <Pair>
          <g className="ear">
            <path d="M49 61Q26 29 38 12Q58 13 78 39Z" />
            <path fill="#28344c" d="M50 46L42 21L66 36Z" />
          </g>
        </Pair>
        <path d="M44 60Q58 25 100 26Q142 25 156 60L172 94L158 91L164 102L118 119L110 124H90L82 119L36 102L42 91L28 94Z" />
        <Pair>
          <path
            stroke="none"
            fill="#ebeff7"
            d="M34 89L63 52L88 56L100 87V122L48 101L65 95ZM83 35L100 58V26Z"
          />
          <path
            stroke="none"
            fill="#222c40"
            d="M39 79L66 58L92 69L100 87L80 96L54 93L63 88L44 90L58 80Z"
          />
        </Pair>
        <path
          d="M79 100L100 78L121 100L112 119H88Z"
          stroke="none"
          fill="#e7edf4"
        />
        <Eyes iris="#708fbc" />
        {muzzle}
      </Scientist>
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
