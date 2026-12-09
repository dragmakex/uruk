"use client";

import { Button } from "@/components/Button";
import { humanizeFailure } from "@/lib/errors";

/** Friendly last-resort error boundary for unexpected page errors. */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const friendly = humanizeFailure(error);
  return (
    <div className="canvas canvas-narrow">
      <div className="error-box" role="alert">
        <h1>{friendly.title}</h1>
        <p>{friendly.message}</p>
        <Button variant="outline" size="sm" onClick={reset}>
          Try again
        </Button>
      </div>
    </div>
  );
}
