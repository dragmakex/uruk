import { useEffect, useState, type RefObject } from "react";

// Animation is optional. Never hide the team, defer controls, or wait for a
// performance measurement before allowing interaction.
export function useStageMotion(viewport: RefObject<HTMLElement | null>) {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const device = navigator as Navigator & {
      deviceMemory?: number;
      connection?: { saveData?: boolean };
    };
    if (
      device.connection?.saveData ||
      device.hardwareConcurrency <= 2 ||
      (device.deviceMemory ?? Infinity) <= 2
    ) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let visible = true;
    let slow = false;
    let frame = 0;
    let last = 0;
    let samples = 0;
    let late = 0;

    // Sample a short burst at entry and on interaction, not a permanent FPS
    // loop. A single long layout or a backgrounded tab isn't a slow device.
    function measure(now: number) {
      if (last && now - last > 42) late++;
      last = now;
      if (late >= 6) {
        slow = true;
        update();
      } else {
        frame = ++samples < 20 ? requestAnimationFrame(measure) : 0;
      }
    }
    function sample() {
      if (frame || slow || reduce.matches || document.hidden || !visible) return;
      last = samples = late = 0;
      frame = requestAnimationFrame(measure);
    }
    function update() {
      cancelAnimationFrame(frame);
      frame = 0;
      setEnabled(!slow && !reduce.matches && visible && !document.hidden);
      sample();
    }
    const observer = typeof IntersectionObserver === "undefined" ? null :
      new IntersectionObserver(([entry]) => {
        visible = !!entry?.isIntersecting;
        update();
      });
    observer?.observe(element);
    reduce.addEventListener("change", update);
    document.addEventListener("visibilitychange", update);
    element.addEventListener("pointerenter", sample, { passive: true });
    element.addEventListener("pointerdown", sample, { passive: true });
    update();
    return () => {
      observer?.disconnect();
      cancelAnimationFrame(frame);
      reduce.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", update);
      element.removeEventListener("pointerenter", sample);
      element.removeEventListener("pointerdown", sample);
    };
  }, [viewport]);
  return enabled;
}
