import ReactMarkdown from "react-markdown";
import rehypeSanitize from "rehype-sanitize";
import "./report.css";

/**
 * Rendered view of canonical report markdown, whole or one slice of it.
 *
 * The markdown contains model-generated text, so raw HTML inside it is
 * never turned into markup. Raw HTML is skipped, the resulting HAST is
 * passed through an explicit allowlist sanitizer, and images are disabled
 * so generated Markdown cannot trigger a passive request to a tracking URL.
 * Links to other sites open in a new tab without a referrer or an opener;
 * links into this app stay in the tab. The canonical bytes themselves are
 * not touched here: they stay available verbatim through the Markdown and
 * Download PDF actions.
 */
export function ReportMarkdown({
  markdown,
  className,
}: {
  markdown: string;
  /** Layout hook for the slice's place on the page. */
  className?: string;
}) {
  return (
    <div className={className ? `rpt-prose ${className}` : "rpt-prose"}>
      <ReactMarkdown
        skipHtml
        rehypePlugins={[rehypeSanitize]}
        disallowedElements={["img"]}
        components={{
          // `node` is react-markdown's HAST node, not a DOM attribute;
          // it is destructured away so it never reaches the element.
          a: ({ node, children, href, ...props }) => (
            <a
              {...props}
              href={href}
              target={href && /^https?:\/\//i.test(href) ? "_blank" : undefined}
              rel="noreferrer noopener"
            >
              {children}
            </a>
          ),
        }}
      >
        {markdown}
      </ReactMarkdown>
    </div>
  );
}
