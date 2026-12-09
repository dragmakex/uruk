import { ApiFailure } from "./api";

export interface FriendlyError {
  title: string;
  message: string;
  hint?: string;
}

const TECHNICAL_PATTERNS = [
  /unrecognized error response/i,
  /unexpected client error/i,
  /unexpected failure/i,
  /failed to fetch/i,
  /networkerror/i,
  /econnrefused/i,
  /syntaxerror/i,
  /json/i,
  /^\s*[\[{]/,
  /^\s*<!doctype/i,
  /^\s*<html/i,
];

function isTechnicalNoise(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  return TECHNICAL_PATTERNS.some((pattern) => pattern.test(trimmed));
}

function cleanSentence(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const capped = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  return /[.!?]$/.test(capped) ? capped : `${capped}.`;
}

/**
 * Translates any backend or network error into plain, helpful copy for end
 * users—never exposing raw wire labels like "kind: unknown" or
 * "unrecognized error response".
 */
export function humanizeError(
  rawMessage: string | null | undefined,
  kind?: string | null,
): FriendlyError {
  const normalizedKind = (kind ?? "").toLowerCase();
  const raw = (rawMessage ?? "").trim();
  const readable = raw && !isTechnicalNoise(raw) ? cleanSentence(raw) : null;

  switch (normalizedKind) {
    case "unreachable":
    case "network":
      return {
        title: "Can't connect right now",
        message:
          "We couldn't reach the research service. Make sure it's running and try again.",
        hint: "If you're running locally, start the service and refresh this page.",
      };
    case "validation":
      return {
        title: "Please check your details",
        message:
          readable ??
          "Some of the information you entered couldn't be accepted.",
        hint: "Review your fields above and try again.",
      };
    case "permission":
    case "forbidden":
    case "unauthorized":
      return {
        title: "Action not allowed",
        message:
          readable ?? "You don't have permission to perform this action.",
        hint: "Try adjusting your selected options or workspace permissions.",
      };
    case "not_found":
      return {
        title: "We couldn't find that",
        message:
          readable ?? "This item may have been removed or is no longer available.",
      };
    case "rate_limit":
    case "capacity":
    case "busy":
      return {
        title: "The service is busy",
        message:
          readable ??
          "Too many requests are running right now. Please wait a moment and try again.",
      };
    case "timeout":
      return {
        title: "That took too long",
        message:
          "The request timed out before finishing. Please try again in a moment.",
      };
    case "internal":
      return {
        title: "Something went wrong",
        message:
          "The research service ran into a problem while handling your request. Please try again.",
      };
    case "client":
      return {
        title: "Something went wrong",
        message:
          "Your browser couldn't complete that request. Refresh the page and try again.",
      };
    default:
      return {
        title: "Something went wrong",
        message:
          readable ??
          "We couldn't complete your request right now. Please try again in a moment.",
      };
  }
}

export function humanizeFailure(error: unknown): FriendlyError {
  if (error instanceof ApiFailure) {
    return humanizeError(error.message, error.kind);
  }
  if (error instanceof Error) {
    return humanizeError(error.message, "client");
  }
  return humanizeError(null, "unknown");
}
