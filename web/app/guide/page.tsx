import type { Metadata } from "next";
import { Guide } from "@/components/Guide";

export const metadata: Metadata = {
  title: "Guide",
  description: "A practical guide to Uruk's research agents, comparisons, evidence, live controls, reports, and scientific limits.",
};

export default function GuidePage() {
  return <Guide />;
}
