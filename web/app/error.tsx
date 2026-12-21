"use client";

import { Button } from "@/components/Button";

/** Friendly last-resort error boundary for unexpected page errors. */
export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main id="main">
      <div className="error-box" role="alert">
        <h1>Something went wrong</h1>
        <p>The page hit an unexpected error. Trying again usually clears it.</p>
        <Button variant="outline" size="sm" onClick={reset}>
          Try again
        </Button>
      </div>
    </main>
  );
}
