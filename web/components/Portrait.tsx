import type { CrewMember } from "@/lib/crew";

/**
 * A researcher portrait, composed from the crew sprite's three panes
 * (hair | coat | face) drawn at one position, plus the visor glow. Server
 * component: the only motion is CSS, gated behind `prefers-reduced-motion`
 * in the stylesheet. Decorative by default; the surrounding card names the
 * character in text.
 */
export function Portrait({
  member,
  className,
}: {
  member: CrewMember;
  className?: string;
}) {
  const classes = ["portrait", className].filter(Boolean).join(" ");
  return (
    <svg
      className={classes}
      viewBox="0 0 400 460"
      role="img"
      aria-label={`${member.name}, ${member.label}`}
      data-agent={member.role}
    >
      <image href={member.sprite} x={0} width={1200} height={460} />
      <image href={member.sprite} x={-400} width={1200} height={460} />
      <image href={member.sprite} x={-800} width={1200} height={460} />
      <g transform={member.visor}>
        <path
          className="portrait-visor-light"
          d="M110 181Q196 164 289 182"
          stroke="#83e6ff"
          strokeWidth={8}
          strokeLinecap="round"
          fill="none"
        />
      </g>
    </svg>
  );
}
