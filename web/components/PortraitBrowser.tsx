"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { HEAD_SCIENTIST, ROSTER } from "@/lib/crew";
import { tablistKeyDown } from "@/lib/tablist";
import { Button } from "./Button";

/**
 * The in-place portrait browser: one 3:2 portrait at a time, switched by a
 * numbered picker, never by a timer. The whole roster is active from the
 * start; portraits are optimized 1200x800 images in `public/scientists/`.
 */
export function PortraitBrowser() {
  const [activeIndex, setActiveIndex] = useState(0);
  const cellRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const active = ROSTER[activeIndex] ?? HEAD_SCIENTIST;

  return (
    <div className="portrait-browser">
      <figure
        className="portrait-frame"
        role="tabpanel"
        id="portrait-panel"
        aria-labelledby={`portrait-tab-${active.code}`}
      >
        <Image
          unoptimized
          loading="eager"
          className="portrait-img"
          src={active.image}
          alt={`${active.name}, ${active.label} of the Urukai research team`}
          width={1200}
          height={800}
          fetchPriority="high"
        />
        <figcaption className="portrait-caption">
          <span className="portrait-caption-name">{active.name}</span>
          <span className="portrait-caption-dot" aria-hidden="true">
            ·
          </span>
          <span className="portrait-caption-role">{active.label}</span>
        </figcaption>
      </figure>
      <div
        className="portrait-cells"
        role="tablist"
        aria-label="The research team"
      >
        {ROSTER.map((member, index) => {
          const selected = member.code === active.code;
          return (
            <Button
              unstyled
              key={member.code}
              className="portrait-cell"
              role="tab"
              id={`portrait-tab-${member.code}`}
              aria-selected={selected}
              aria-controls="portrait-panel"
              aria-label={`Show ${member.name}, ${member.label}`}
              tabIndex={selected ? 0 : -1}
              ref={(el) => {
                cellRefs.current[index] = el;
              }}
              onClick={() => setActiveIndex(index)}
              onKeyDown={(
                event: ReactKeyboardEvent<HTMLButtonElement>,
              ) =>
                tablistKeyDown(event, ROSTER.length, activeIndex, setActiveIndex, cellRefs)
              }
            >
              <span aria-hidden="true">{member.code}</span>
            </Button>
          );
        })}
      </div>
    </div>
  );
}