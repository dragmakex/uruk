import { humanizeError } from "@/lib/errors";

/** Shared friendly service-unavailable state for server-rendered pages. */
export function ApiDown({ detail }: { detail?: string }) {
  const kindMatch = detail?.match(/^kind:\s*(\S+)$/i);
  const friendly = kindMatch
    ? humanizeError(null, kindMatch[1])
    : humanizeError(detail, "unreachable");

  return (
    <div className="error-box" role="alert">
      <h2>{friendly.title}</h2>
      <p>{friendly.message}</p>
      {friendly.hint && <p className="micro">{friendly.hint}</p>}
    </div>
  );
}
