import type { Metadata } from "next";
import { RunForm } from "@/components/RunForm";

export const metadata: Metadata = { title: "New run" };

/** The run specification page: one heading over the specification sheet. */
export default function NewRunPage() {
  return (
    <div className="canvas">
      <div className="page-head">
        <h1>Run specification</h1>
      </div>
      <RunForm />
    </div>
  );
}
