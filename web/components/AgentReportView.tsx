import { Button } from "@/components/Button";
import { Disclosure, ReportHeader, manifestFacts } from "@/components/ReportView";
import { shortRunId } from "@/lib/format";
import "./report.css";

/** Records shown per page of a collection. */
export const AGENT_PAGE_SIZE = 10;

/** Strings longer than this are folded like nested values. */
const LONG_TEXT = 280;

/** The collections the export is known to carry, in reading order. */
const COLLECTIONS: ReadonlyArray<{ key: string; label: string }> = [
  { key: "top_finding_ids", label: "Top findings" },
  { key: "research_records", label: "Research records" },
  { key: "sources", label: "Sources" },
  { key: "works", label: "Works" },
  { key: "searches", label: "Searches" },
];

/** Manifest fields shown as tiles; the rest is listed under Manifest. */
const RUN_TILES = ["state", "partial", "stop_condition", "models"] as const;
const VERSION_TILES = ["schema_version", "report_template_version", "uruk_version"] as const;

type Json = Record<string, unknown>;

function asRecord(value: unknown): Json | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Json)
    : null;
}

function isNested(value: unknown): boolean {
  if (typeof value === "string") return value.length > LONG_TEXT;
  if (Array.isArray(value)) return value.length > 0;
  const record = asRecord(value);
  return record !== null && Object.keys(record).length > 0;
}

/** A scalar (or empty container) exactly as the JSON spells it. */
function scalarText(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  return JSON.stringify(value) ?? "";
}

function nestedMeta(value: unknown): string {
  if (typeof value === "string") return `${value.length.toLocaleString("en-US")} characters`;
  if (Array.isArray(value)) return value.length === 1 ? "1 entry" : `${value.length} entries`;
  const size = Object.keys(asRecord(value) ?? {}).length;
  return size === 1 ? "1 field" : `${size} fields`;
}

/** Scalar fields as definition rows, nested values as folded JSON. */
function Fields({ record }: { record: Json }) {
  const entries = Object.entries(record);
  const scalars = entries.filter(([, value]) => !isNested(value));
  const nested = entries.filter(([, value]) => isNested(value));
  return (
    <>
      {scalars.length > 0 && (
        <dl className="rpt-fields">
          {scalars.map(([key, value]) => (
            <div className="rpt-field" key={key}>
              <dt className="micro">{key}</dt>
              <dd className={value === null || value === "" ? "micro" : "micro-ink"}>
                {value === "" ? '""' : scalarText(value)}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {nested.map(([key, value]) => (
        <details className="rpt-nested" key={key}>
          <summary>
            <span className="micro-ink">{key}</span>
            <span className="micro">{nestedMeta(value)}</span>
          </summary>
          <pre className="rpt-json">
            {typeof value === "string" ? value : JSON.stringify(value, null, 2)}
          </pre>
        </details>
      ))}
    </>
  );
}

function RecordItem({ value, position }: { value: unknown; position: number }) {
  const record = asRecord(value);
  if (record === null) {
    return (
      <li className="rpt-record rpt-record--plain">
        <span className="micro">{position}</span>
        {Array.isArray(value) ? (
          <pre className="rpt-json">{JSON.stringify(value, null, 2)}</pre>
        ) : (
          <span className="micro-ink">{scalarText(value)}</span>
        )}
      </li>
    );
  }
  const name = [record.title, record.query, record.id].find(
    (candidate): candidate is string => typeof candidate === "string" && candidate !== "",
  );
  const kind = [record.kind, record.record].filter(
    (candidate): candidate is string => typeof candidate === "string",
  );
  return (
    <li className="rpt-record">
      <p className="rpt-record-head">
        <span className="micro">{position}</span>
        <span className="rpt-record-name">{name ?? `Record ${position}`}</span>
        {kind.length > 0 && <span className="micro">{kind.join(" / ")}</span>}
      </p>
      <Fields record={record} />
    </li>
  );
}

function Collection({
  runId,
  name,
  label,
  records,
  pages,
}: {
  runId: string;
  name: string;
  label: string;
  records: unknown[];
  pages: Readonly<Record<string, number>>;
}) {
  const lastPage = Math.max(1, Math.ceil(records.length / AGENT_PAGE_SIZE));
  const requested = pages[name];
  const page = Math.min(Math.max(1, requested ?? 1), lastPage);
  const first = (page - 1) * AGENT_PAGE_SIZE;
  const shown = records.slice(first, first + AGENT_PAGE_SIZE);

  // Paging one collection keeps the pages the others are on.
  const hrefFor = (target: number) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...pages, [name]: target })) {
      query.set(key, String(value));
    }
    return `/runs/${encodeURIComponent(runId)}/report/agent?${query}#${encodeURIComponent(name)}`;
  };

  return (
    <Disclosure
      id={name}
      open={requested !== undefined}
      heading={
        <h2 className="rpt-disclosure-title">
          {label}
          {label !== name && <span className="micro rpt-key">{name}</span>}
        </h2>
      }
      meta={records.length.toLocaleString("en-US")}
    >
      {records.length === 0 ? (
        <p className="rpt-empty">This export has no entries here.</p>
      ) : (
        <>
          <ol className="rpt-records">
            {shown.map((value, index) => (
              <RecordItem key={first + index} value={value} position={first + index + 1} />
            ))}
          </ol>
          {lastPage > 1 && (
            <nav className="rpt-pager" aria-label={`${label} pages`}>
              {page > 1 ? (
                <Button href={hrefFor(page - 1)} variant="outline" size="sm">
                  Previous
                </Button>
              ) : (
                <Button variant="outline" size="sm" disabled>
                  Previous
                </Button>
              )}
              <span className="micro" aria-live="polite">
                {first + 1} to {first + shown.length} of {records.length.toLocaleString("en-US")}
              </span>
              {page < lastPage ? (
                <Button href={hrefFor(page + 1)} variant="outline" size="sm">
                  Next
                </Button>
              ) : (
                <Button variant="outline" size="sm" disabled>
                  Next
                </Button>
              )}
            </nav>
          )}
        </>
      )}
    </Disclosure>
  );
}

function Tiles({ title, entries }: { title: string; entries: Array<[string, unknown]> }) {
  if (entries.length === 0) return null;
  return (
    <section className="rpt-tile-group" aria-label={title}>
      <h2 className="rpt-tile-heading">{title}</h2>
      <dl className="rpt-tiles">
        {entries.map(([label, value]) => (
          <div className="rpt-tile" key={label}>
            <dt className="micro">{label}</dt>
            <dd>
              {typeof value === "number"
                ? value.toLocaleString("en-US")
                : Array.isArray(value)
                  ? value.map(scalarText).join(", ")
                  : scalarText(value)}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function pick(record: Json | null, keys: readonly string[]): Array<[string, unknown]> {
  if (!record) return [];
  return keys
    .filter((key) => record[key] !== undefined && record[key] !== null)
    .map((key) => [key, record[key]]);
}

/**
 * A reading view of `AGENT_REPORT.json`, the export agents consume. It
 * shows what the file holds without reshaping it: manifest facts as tiles,
 * each top-level collection as a disclosure paged ten records at a time,
 * and any other top-level field listed as it is. `pages` carries the page
 * requested per collection; a collection named there starts open.
 */
export function AgentReportView({
  runId,
  report,
  pages,
}: {
  runId: string;
  report: unknown;
  pages: Readonly<Record<string, number>>;
}) {
  const body = asRecord(report);
  if (!body) {
    return (
      <div className="canvas">
        <ReportHeader
          kind="agent"
          runId={runId}
          title={`Agent report, run ${shortRunId(runId)}`}
          facts={[]}
        />
        <div className="error-box" role="alert">
          <h2>This export cannot be shown</h2>
          <p>
            The agent report is not a JSON object, so there is nothing to lay out. The file
            itself is still available with Download JSON.
          </p>
        </div>
      </div>
    );
  }

  const manifest = asRecord(body.manifest);
  const goal = asRecord(manifest?.goal);
  const counts = asRecord(manifest?.counts);
  const usage = asRecord(manifest?.usage);
  const question = typeof goal?.question === "string" ? goal.question : null;

  const usageTiles = Object.entries(usage ?? {}).filter(
    ([, value]) => typeof value === "number",
  );
  const versionTiles = [
    ...pick(body, ["format_version"]),
    ...pick(manifest, VERSION_TILES),
  ];
  const tiled = new Set<string>([...RUN_TILES, ...VERSION_TILES, "counts", "usage"]);
  const manifestRest: Json = {};
  for (const [key, value] of Object.entries(manifest ?? {})) {
    if (!tiled.has(key)) manifestRest[key] = value;
  }
  // Usage notes (such as why cost is unknown) are not numbers; keep them.
  for (const [key, value] of Object.entries(usage ?? {})) {
    if (typeof value !== "number") manifestRest[`usage.${key}`] = value;
  }

  const known = new Set<string>(["format_version", "manifest"]);
  const collections: Array<{ key: string; label: string; records: unknown[] }> = [];
  for (const { key, label } of COLLECTIONS) {
    const value = body[key];
    if (Array.isArray(value)) {
      collections.push({ key, label, records: value });
      known.add(key);
    }
  }
  const other: Json = {};
  for (const [key, value] of Object.entries(body)) {
    if (known.has(key)) continue;
    if (Array.isArray(value)) collections.push({ key, label: key, records: value });
    else other[key] = value;
  }

  return (
    <div className="canvas">
      <ReportHeader
        kind="agent"
        runId={runId}
        title={question ?? `Agent report, run ${shortRunId(runId)}`}
        facts={manifestFacts(manifest)}
      />
      <p className="rpt-lede">
        The structured export agents download, laid out for reading. Download JSON serves the
        file itself, unchanged.
      </p>
      <div className="rpt-tile-groups">
        <Tiles title="Run" entries={pick(manifest, RUN_TILES)} />
        <Tiles
          title="Counts"
          entries={Object.entries(counts ?? {}).filter(([, value]) => typeof value === "number")}
        />
        <Tiles title="Usage" entries={usageTiles} />
        <Tiles title="Versions" entries={versionTiles} />
      </div>
      <div className="rpt-sections">
        {collections.map((collection) => (
          <Collection
            key={collection.key}
            runId={runId}
            name={collection.key}
            label={collection.label}
            records={collection.records}
            pages={pages}
          />
        ))}
        {Object.keys(manifestRest).length > 0 && (
          <Disclosure
            id="manifest"
            heading={<h2 className="rpt-disclosure-title">Manifest</h2>}
            meta={`${Object.keys(manifestRest).length} more fields`}
          >
            <Fields record={manifestRest} />
          </Disclosure>
        )}
        {Object.keys(other).length > 0 && (
          <Disclosure
            id="other-fields"
            heading={<h2 className="rpt-disclosure-title">Other fields</h2>}
            meta={Object.keys(other).length}
          >
            <Fields record={other} />
          </Disclosure>
        )}
      </div>
    </div>
  );
}
