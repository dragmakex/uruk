"use client";
import { useState } from "react";
import { Button } from "./Button";

export function MotionToggle() {
  const [paused, setPaused] = useState(false);
  const label = paused ? "Resume animations" : "Pause animations";
  return (
    <Button
      unstyled
      className="icon motion"
      title={label}
      aria-label={label}
      data-paused={paused}
      onClick={() => setPaused(!paused)}
    >
      <svg key={label} viewBox="0 0 24 24" aria-hidden="true">
        <path d={paused ? "M7 4L20 12L7 20Z" : "M8 5V19M16 5V19"} />
      </svg>
    </Button>
  );
}
