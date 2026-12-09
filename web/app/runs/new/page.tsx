import type { Metadata } from "next";
import { RunForm } from "@/components/RunForm";

export const metadata: Metadata = { title: "New run" };

/**
 * The run specification page: focused Apple-HIG single-column sheet with
 * smooth form interactions and zero redundant agent explainer box.
 */
export default function NewRunPage() {
  return (
    <div className="canvas">
      <div className="spec-layout">
        <RunForm />
      </div>
    </div>
  );
}
