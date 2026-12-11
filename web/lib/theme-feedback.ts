interface ViewTransitionLike {
  ready: Promise<void>;
  finished: Promise<void>;
}

type DocumentWithTransition = Document & {
  startViewTransition?: (updateCallback: () => void) => ViewTransitionLike;
};

/** Guards cleanup so rapid theme clicks cannot clear a newer transition's state. */
let activeRevealSeq = 0;

/**
 * Applies a light/dark DOM mutation with an Apple-style circular radial
 * reveal from the clicked control (via the View Transitions API when supported,
 * falling back cleanly to a smooth CSS crossfade).
 */
export function applyThemeWithFeedback(
  originEl: HTMLElement | null,
  applyMutation: () => void,
): void {
  const reducedMotion =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const doc = document as DocumentWithTransition;
  const root = document.documentElement;

  if (
    !reducedMotion &&
    typeof doc.startViewTransition === "function" &&
    typeof window !== "undefined"
  ) {
    const vw = Math.max(window.innerWidth, root.clientWidth);
    const vh = Math.max(window.innerHeight, root.clientHeight);
    const rect = originEl?.getBoundingClientRect();
    const x = rect ? rect.left + rect.width / 2 : vw - 48;
    const y = rect ? rect.top + rect.height / 2 : 34;
    const maxRadius = Math.hypot(
      Math.max(x, vw - x),
      Math.max(y, vh - y),
    );

    const seq = ++activeRevealSeq;
    root.style.setProperty("--theme-reveal-x", `${Math.round(x)}px`);
    root.style.setProperty("--theme-reveal-y", `${Math.round(y)}px`);
    root.style.setProperty("--theme-reveal-r", `${Math.ceil(maxRadius)}px`);
    root.dataset.themeReveal = "active";

    try {
      const transition = doc.startViewTransition(() => {
        applyMutation();
      });
      transition.finished.catch(() => undefined).finally(() => {
        if (activeRevealSeq === seq) {
          delete root.dataset.themeReveal;
        }
      });
      return;
    } catch {
      if (activeRevealSeq === seq) {
        delete root.dataset.themeReveal;
      }
    }
  }

  // Fallback smooth crossfade when View Transitions API is absent.
  if (!reducedMotion) {
    const seq = ++activeRevealSeq;
    root.dataset.themeTransition = "true";
    window.setTimeout(() => {
      if (activeRevealSeq === seq) {
        delete root.dataset.themeTransition;
      }
    }, 340);
  }
  applyMutation();
}
