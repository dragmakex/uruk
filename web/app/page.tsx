import { Button } from "@/components/Button";
import { PortraitBrowser } from "@/components/PortraitBrowser";

/**
 * The sole public page: one screen, statically prerendered. The pitch and
 * the release download on the left, the research team's portraits on the
 * right. Nothing else: the repository carries the docs.
 */

const REPO = "https://github.com/dragmakex/uruk";
const RELEASE_TAG = "v0.1.0";
const RELEASE_BASE = `${REPO}/releases/download/${RELEASE_TAG}`;
const BINARY_URL = `${RELEASE_BASE}/urukai-linux-x86_64`;
const SUMS_URL = `${RELEASE_BASE}/SHA256SUMS`;

export default function LandingPage() {
  return (
    <div className="landing">
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <h1 id="hero-title" className="hero-title">
            A research team{" "}
            <br className="hero-br" aria-hidden="true" />
            inside <span className="hero-accent">your agent</span>.
          </h1>
          <p className="hero-sub">
            Urukai runs a supervised team of researcher agents that drafts,
            reviews and ranks hypotheses, with every source recorded.
          </p>
          <div className="hero-ctas">
            <Button href={BINARY_URL} size="md" download>
              Download Linux binary
            </Button>
          </div>
          <p className="micro hero-facts">
            Urukai {RELEASE_TAG} for Linux x86_64.{" "}
            <a href={SUMS_URL} download>
              SHA256SUMS
            </a>{" "}
            published.
          </p>
        </div>
        <PortraitBrowser />
      </section>
    </div>
  );
}
