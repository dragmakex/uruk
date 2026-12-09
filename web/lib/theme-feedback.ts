export interface ThemeFeedbackDetail {
  id: "light" | "dark";
  label: string;
}

export const THEME_FEEDBACK_EVENT = "uruk:theme-feedback";

interface ViewTransitionLike {
  ready: Promise<void>;
  finished: Promise<void>;
}

type DocumentWithTransition = Document & {
  startViewTransition?: (updateCallback: () => void) => ViewTransitionLike;
};

/**
 * Applies a light/dark DOM mutation with an Apple-style circular radial
 * reveal from the clicked control (via the View Transitions API when supported,
 * falling back cleanly to a smooth CSS crossfade) and emits a feedback toast event.
 */
export function applyThemeWithFeedback(
  originEl: HTMLElement | null,
  applyMutation: () => void,
  feedback: ThemeFeedbackDetail,
): void {
  const reducedMotion =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const doc = document as DocumentWithTransition;

  const emitToast = () => {
    window.dispatchEvent(
      new CustomEvent<ThemeFeedbackDetail>(THEME_FEEDBACK_EVENT, {
        detail: feedback,
      }),
    );
  };

  if (
    !reducedMotion &&
    typeof doc.startViewTransition === "function" &&
    typeof window !== "undefined"
  ) {
    const rect = originEl?.getBoundingClientRect();
    const x = rect ? rect.left + rect.width / 2 : window.innerWidth - 48;
    const y = rect ? rect.top + rect.height / 2 : 34;
    const maxRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );

    const root = document.documentElement;
    root.style.setProperty("--theme-reveal-x", `${Math.round(x)}px`);
    root.style.setProperty("--theme-reveal-y", `${Math.round(y)}px`);
    root.style.setProperty("--theme-reveal-r", `${Math.ceil(maxRadius)}px`);
    root.dataset.themeReveal = "active";

    try {
      const transition = doc.startViewTransition(() => {
        applyMutation();
      });
      transition.finished.finally(() => {
        delete root.dataset.themeReveal;
      });
      emitToast();
      return;
    } catch {
      delete root.dataset.themeReveal;
    }
  }

  // Fallback smooth crossfade when View Transitions API is absent.
  const root = document.documentElement;
  if (!reducedMotion) {
    root.dataset.themeTransition = "true";
    window.setTimeout(() => {
      delete root.dataset.themeTransition;
    }, 340);
  }
  applyMutation();
  emitToast();
}
