import { SiteNav } from "@/components/SiteNav";
import { LabStage } from "@/components/LabStage";
export default function LandingPage() {
  return (
    <>
      <SiteNav />
      <main id="main">
        <h1>Research team</h1>
        <LabStage />
      </main>
    </>
  );
}
