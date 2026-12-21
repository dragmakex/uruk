"use client";
import { Button } from "./Button";
import {
  useRef,
  useState,
  useEffect,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { specialists } from "@/lib/crew";
import { gesture } from "@/lib/gesture";
import { orbits, portraits, supervisor } from "./Portrait";

const arrow = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4 12H20M13 5L20 12L13 19" />
  </svg>
);
const team = [
  {
    name: "Supervisor",
    line: "I lead the research. Let me introduce my team.",
    tone: "#8be4d9",
  },
  ...specialists,
] as const;

export function LabStage() {
  const stage = useRef<HTMLDivElement>(null);
  const [selected, select] = useState(0);
  const [visited, visit] = useState(new Set<number>());
  const speaker = team[selected]!;
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    function stop() {
      if (media.matches)
        stage.current
          ?.getAnimations?.({ subtree: true })
          .forEach((animation) => animation.cancel());
    }
    media.addEventListener("change", stop);
    return () => media.removeEventListener("change", stop);
  }, []);
  function pick(index: number, focus = false) {
    const i = (index + team.length) % team.length;
    const button = stage.current!.querySelectorAll("button")[i]!;
    select(i);
    if (i && !visited.has(i)) visit(new Set(visited).add(i));
    if (focus) button.focus({ preventScroll: true });
    gesture(button, i);
  }
  function navigate(e: KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const moves: Record<string, number> = {
      ArrowRight: selected + 1,
      ArrowLeft: selected - 1,
      Home: 0,
      End: team.length - 1,
      Escape: 0,
    };
    const index = moves[e.key];
    if (index === undefined) return;
    e.preventDefault();
    pick(index, true);
  }
  return (
    <div
      onKeyDown={navigate}
      style={{ "--accent": speaker.tone } as CSSProperties}
    >
      <div
        ref={stage}
        className="stage"
        role="group"
        aria-label="Research team"
      >
        {orbits}
        {team.map((member, i) => {
          const lead = member.name === "Supervisor";
          const style = lead
            ? undefined
            : ({
                "--tone": member.tone,
                "--fur": member.fur,
                "--x": member.x + "%",
                "--y": member.y + "%",
                "--mx": member.mx + "%",
                "--my": member.my + "%",
              } as CSSProperties);
          return (
            <Button
              unstyled
              key={member.name}
              className={
                lead ? "agent lead" : member.x > 50 ? "agent flip" : "agent"
              }
              style={style}
              aria-label={member.name}
              aria-pressed={i === selected}
              onPointerEnter={(e: React.PointerEvent<HTMLButtonElement>) => {
                if (e.pointerType === "mouse") gesture(e.currentTarget, i);
              }}
              onClick={() => pick(i)}
            >
              {lead ? (
                <span className="actor">{supervisor}</span>
              ) : (
                <span className="disc">
                  <span className="actor">{portraits[member.name]}</span>
                </span>
              )}
              <span className="label">
                {lead ? <strong>Supervisor</strong> : member.name}
              </span>
            </Button>
          );
        })}
      </div>
      <div className="talk">
        <Button
          unstyled
          className="icon"
          id="prev"
          aria-label="Previous team member"
          onClick={() => pick(selected - 1)}
        >
          {arrow}
        </Button>
        <div role="status" aria-atomic="true" style={{ display: "contents" }}>
          <div className="name">{speaker.name}</div>
          <p>
            {!selected && visited.size === specialists.length
              ? "You’ve met everyone. I decide which question we tackle next."
              : speaker.line}
          </p>
        </div>
        <Button
          unstyled
          className="icon"
          id="next"
          aria-label="Next team member"
          onClick={() => pick(selected + 1)}
        >
          {arrow}
        </Button>
      </div>
      <div className="foot">
        <p className="hint">
          <b>Select a portrait or use the arrow keys.</b>
          <span>Tap a portrait or use the arrows.</span>
        </p>
        <div className="headcount">
          <span aria-hidden="true">
            {specialists.map(({ name }, i) => (
              <i key={name} className={visited.has(i + 1) ? "met" : ""} />
            ))}
          </span>
          {`${visited.size}/${specialists.length} met`}
        </div>
      </div>
    </div>
  );
}
