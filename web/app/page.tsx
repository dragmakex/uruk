import { Button } from "@/components/Button";
import { LandingStage } from "@/components/LandingStage";

/**
 * Editorial landing view with Liquid Glass controls and the anime
 * Principal Researcher companion ringed by its specialists, who act out
 * this browser's running research as it happens.
 */
export default function LandingPage() {
  return (
    <div className="canvas landing">
      <div className="landing-hero">
        <div className="landing-copy">
          <h1>URUKAI</h1>
          <p className="lede">
            An autonomous research engine. Specify a research goal, watch a
            supervised team of agents draft, review, and rank hypotheses in a
            live tournament, and read the evidence-backed report it exports.
          </p>
          <div className="landing-actions">
            <Button href="/runs/new" variant="primary" size="cta">
              Start research
            </Button>
            <Button href="/runs" variant="outline" size="cta">
              View runs
            </Button>
          </div>
        </div>
        <LandingStage />
      </div>
    </div>
  );
}
