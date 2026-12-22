import { SiteNav } from "@/components/SiteNav";
import { LabStage } from "@/components/LabStage";
export default function LandingPage() {
  return (
    <>
      <SiteNav />
      <main id="main">
        <h1>URUKAI</h1>
        <p id="team-heading">autonomous research team</p>
        <LabStage />
      </main>
    </>
  );
}
