import { Button, ButtonGroup } from "@/components/Button";
import { LabStage } from "@/components/LabStage";
import { Portrait } from "@/components/Portrait";
import { OPTIONAL_WORKERS, SPECIALISTS, SUPERVISOR } from "@/lib/crew";

/**
 * The sole public page: a statically prerendered landing for the Urukai
 * release — download, quick start, the lab roster, the method, integrations
 * and documentation. No console, no API: every number and link below is a
 * release fact, and the copy makes no third-party claims.
 */

const REPO = "https://github.com/dragmakex/uruk";
const RELEASE_TAG = "v0.1.0";
const RELEASE_BASE = `${REPO}/releases/download/${RELEASE_TAG}`;
const BINARY_URL = `${RELEASE_BASE}/urukai-linux-x86_64`;
const SUMS_URL = `${RELEASE_BASE}/SHA256SUMS`;
const RELEASE_URL = `${REPO}/releases/tag/${RELEASE_TAG}`;
const DOC = (path: string) => `${REPO}/blob/main/${path}`;

const METHOD_LOOP = [
  {
    step: "01",
    title: "Draft",
    text: "Generation drafts literature-grounded ideas, alone or through simulated debate, and commits them to the run's records.",
  },
  {
    step: "02",
    title: "Review",
    text: "Reflection screens every idea, from a quick first pass to deep verification, and records what it found.",
  },
  {
    step: "03",
    title: "Rank",
    text: "Ranking compares ideas in pairs under one rubric and keeps an Elo table as the comparisons come in.",
  },
  {
    step: "04",
    title: "Refine",
    text: "Proximity groups related ideas and flags duplicates; Evolution turns reviewed ideas into new, linked candidates.",
  },
  {
    step: "05",
    title: "Summarise",
    text: "Meta-review distils recurring critiques into the overview, and the loop closes with a report built from the records.",
  },
] as const;

const METHOD_FACTS = [
  {
    title: "A loop, not a pipeline",
    text: "The Supervisor reads the current records and picks the next useful work after every result. Up to four tasks run in parallel, and a run ends when its rounds or model calls are spent.",
  },
  {
    title: "Ranking is not proof",
    text: "Elo orders candidates under one rubric. It is never presented as a probability or as confirmation — the report says so.",
  },
  {
    title: "Honest about what was read",
    text: "Every source is recorded as full text, abstract only, metadata only, or unavailable, and the report repeats it.",
  },
  {
    title: "Everything is kept",
    text: "Each run writes REPORT.md, REPORT.pdf, AGENT_REPORT.json and JSONL records of items, evidence, reviews, decisions and lineage — in your project directory.",
  },
] as const;

const INTEGRATIONS = [
  { name: "Hermes", via: "via MCP" },
  { name: "Codex", via: "via MCP" },
  { name: "Claude Code", via: "via MCP" },
  { name: "OpenCode", via: "via MCP" },
  { name: "Pi", via: "via MCP" },
  { name: "Your own agent", via: "via CLI or MCP" },
] as const;

/** A terminal block: titled, monospaced, statically rendered. */
function Term({
  title,
  lines,
}: {
  title: string;
  lines: readonly { text: string; comment?: boolean }[];
}) {
  return (
    <figure className="term">
      <figcaption className="term-head micro">
        <span className="term-dot" aria-hidden="true" />
        <span className="term-dot" aria-hidden="true" />
        <span className="term-dot" aria-hidden="true" />
        <span className="term-title">{title}</span>
      </figcaption>
      <pre className="term-body">
        <code>
          {lines.map((line, index) => (
            <span
              key={index}
              className={line.comment ? "term-comment" : undefined}
            >
              {line.text}
              {"\n"}
            </span>
          ))}
        </code>
      </pre>
    </figure>
  );
}

export default function LandingPage() {
  return (
    <div className="landing">
      {/* ============================== hero ============================== */}
      <section className="hero">
        <div className="hero-copy">
          <p className="micro hero-eyebrow">
            Autonomous research engine · {RELEASE_TAG} · Linux x86_64
          </p>
          <h1 className="hero-title">
            An autonomous research team,&nbsp;on your machine.
          </h1>
          <p className="hero-sub">
            Urukai runs a Supervisor and six specialists that draft, review and
            rank hypotheses in a tournament — locally, with every source
            recorded. Watch the lab work, then read a report you can check.
          </p>
          <ButtonGroup className="hero-ctas">
            <Button href={BINARY_URL} size="cta" download>
              Download {RELEASE_TAG}
            </Button>
            <Button href="#quickstart" variant="outline" size="cta">
              Quick start
            </Button>
          </ButtonGroup>
          <p className="micro hero-facts">
            Single static binary · Local-first · No accounts · SHA256SUMS{" "}
            <a href={SUMS_URL}>published</a>
          </p>
        </div>
        <LabStage />
      </section>

      {/* ============================ download ============================ */}
      <section id="download" className="block">
        <header className="block-head">
          <h2>Download</h2>
          <p>
            One release, one binary. Drop it on your <code>PATH</code> and the
            whole lab is installed.
          </p>
        </header>
        <div className="download-grid">
          <div className="download-card">
            <p className="micro download-tag">Latest release</p>
            <h3>Urukai {RELEASE_TAG}</h3>
            <p className="download-desc">
              Linux x86_64, statically linked — no runtime to install.
            </p>
            <ButtonGroup className="download-actions">
              <Button href={BINARY_URL} download>
                urukai-linux-x86_64
              </Button>
              <Button href={SUMS_URL} variant="outline" download>
                SHA256SUMS
              </Button>
            </ButtonGroup>
            <p className="micro">
              Release notes: <a href={RELEASE_URL}>{RELEASE_TAG}</a> · Source:{" "}
              <a href={REPO}>dragmakex/uruk</a>
            </p>
          </div>
          <Term
            title="install"
            lines={[
              { text: "curl -fLO " + BINARY_URL },
              { text: "curl -fLO " + SUMS_URL },
              { text: "sha256sum --check SHA256SUMS" },
              {
                text: "install -m 0755 urukai-linux-x86_64 ~/.local/bin/urukai",
              },
              { text: "# make sure ~/.local/bin is on your PATH", comment: true },
            ]}
          />
        </div>
      </section>

      {/* =========================== quick start ========================== */}
      <section id="quickstart" className="block">
        <header className="block-head">
          <h2>Quick start</h2>
          <p>
            Point Urukai at any OpenAI-compatible model endpoint, then give the
            lab a question.
          </p>
        </header>
        <ol className="steps">
          <li className="step">
            <div className="step-copy">
              <h3>
                <span className="step-no micro">01</span> Configure a model
              </h3>
              <p>
                <code>URUK_PROVIDER_URL</code> and <code>URUK_MODEL</code> are
                required; <code>URUK_API_KEY</code> is optional and only needed
                when your endpoint asks for one.
              </p>
            </div>
            <Term
              title="configure"
              lines={[
                {
                  text: 'export URUK_PROVIDER_URL="http://localhost:11434/v1"',
                },
                { text: 'export URUK_MODEL="qwen3.5:9b"' },
                {
                  text: "# optional: export URUK_API_KEY=…",
                  comment: true,
                },
              ]}
            />
          </li>
          <li className="step">
            <div className="step-copy">
              <h3>
                <span className="step-no micro">02</span> Start a run
              </h3>
              <p>
                One question sets the whole lab in motion.{" "}
                <code>--depth high</code> picks the deep protocol,{" "}
                <code>--max-calls 60</code> caps the budget in model calls.
              </p>
            </div>
            <Term
              title="run"
              lines={[
                {
                  text: "urukai start --question 'Which low-cost catalysts could replace iridium in PEM electrolysis?' --depth high --max-calls 60",
                },
              ]}
            />
          </li>
          <li className="step">
            <div className="step-copy">
              <h3>
                <span className="step-no micro">03</span> Open the lab to your
                agents
              </h3>
              <p>
                The same binary speaks the Model Context Protocol, so the tools
                you already use can start runs and read reports.
              </p>
            </div>
            <Term
              title="mcp"
              lines={[{ text: "urukai mcp" }]}
            />
          </li>
        </ol>
      </section>

      {/* ============================== roles ============================= */}
      <section id="roles" className="block">
        <header className="block-head">
          <h2>The lab roster</h2>
          <p>
            A run is a loop, not a pipeline: the Supervisor reads the records
            and picks the next useful work, and each specialist commits its
            result before anything else can use it.
          </p>
        </header>
        <div className="crew-lead" style={{ "--accent": SUPERVISOR.accent } as React.CSSProperties}>
          <div className="crew-lead-frame">
            <Portrait member={SUPERVISOR} />
          </div>
          <div className="crew-lead-copy">
            <p className="micro crew-code">
              Lab Member {SUPERVISOR.code} · {SUPERVISOR.name}
            </p>
            <h3>{SUPERVISOR.label}</h3>
            <p>{SUPERVISOR.description}</p>
            <p className="micro">
              After launch there is no confirmation step — the Supervisor
              allocates work, guards the budget, and keeps the original
              question, permissions and report reserve intact.
            </p>
          </div>
        </div>
        <ul className="crew-grid">
          {SPECIALISTS.map((m) => (
            <li
              key={m.role}
              className="crew-card"
              style={{ "--accent": m.accent } as React.CSSProperties}
            >
              <div className="crew-frame">
                <Portrait member={m} />
              </div>
              <p className="micro crew-code">
                Lab Member {m.code} · {m.name}
              </p>
              <h3>{m.label}</h3>
              <p>{m.description}</p>
            </li>
          ))}
        </ul>
        <p className="micro crew-optional">
          Two more join only when you grant them:{" "}
          {OPTIONAL_WORKERS.map((m, i) => (
            <span key={m.role}>
              {i > 0 && " and "}
              <strong>
                {m.name} ({m.code}, {m.label})
              </strong>
            </span>
          ))}{" "}
          — {OPTIONAL_WORKERS.map((m) => m.description.toLowerCase()).join(" and ")}.
          Network retrieval and literature search stay off until you turn them
          on.
        </p>
      </section>

      {/* ============================= method ============================= */}
      <section id="method" className="block">
        <header className="block-head">
          <h2>Method</h2>
          <p>
            Ideas earn their place: drafted from literature, screened, debated
            in pairs, refined, then summarised into a report with claim
            provenance.
          </p>
        </header>
        <ol className="loop">
          {METHOD_LOOP.map((stage) => (
            <li key={stage.step} className="loop-stage">
              <span className="loop-no micro">{stage.step}</span>
              <h3>{stage.title}</h3>
              <p>{stage.text}</p>
            </li>
          ))}
        </ol>
        <div className="facts-grid">
          {METHOD_FACTS.map((fact) => (
            <div key={fact.title} className="fact-card">
              <h3>{fact.title}</h3>
              <p>{fact.text}</p>
            </div>
          ))}
        </div>
        <p className="micro method-cite">
          The architecture follows Gottweis et al.,{" "}
          <a href="https://arxiv.org/abs/2502.18864">
            Towards an AI co-scientist
          </a>{" "}
          (2025). The Rust runtime and the evidence provenance model are
          Urukai&apos;s own.
        </p>
      </section>

      {/* ========================== integrations ========================== */}
      <section id="integrations" className="block">
        <header className="block-head">
          <h2>Integrations</h2>
          <p>
            Urukai speaks MCP and a plain CLI, so the assistants and languages
            you already use can start runs, watch progress and read the
            exported reports. Setup for each is in{" "}
            <a href={DOC("docs/AGENT_INTEGRATIONS.md")}>docs/AGENT_INTEGRATIONS.md</a>.
          </p>
        </header>
        <ul className="integration-grid">
          {INTEGRATIONS.map((integration) => (
            <li key={integration.name} className="integration-card">
              <a href={DOC("docs/AGENT_INTEGRATIONS.md")}>
                <h3>{integration.name}</h3>
                <p className="micro">{integration.via}</p>
              </a>
            </li>
          ))}
          <li className="integration-card integration-card--wide">
            <a href={DOC("docs/AGENT_INTEGRATIONS.md")}>
              <h3>Rust · Python · JS/TS</h3>
              <p className="micro">drive the CLI from your own code</p>
            </a>
          </li>
        </ul>
      </section>

      {/* ============================== docs ============================== */}
      <section id="docs" className="block">
        <header className="block-head">
          <h2>Documentation</h2>
          <p>Everything lives in the repository.</p>
        </header>
        <ul className="doc-grid">
          <li className="doc-card">
            <a href={REPO}>
              <h3>README.md</h3>
              <p>
                What Urukai is, how a run works, what it produces, and how to
                build it.
              </p>
            </a>
          </li>
          <li className="doc-card">
            <a href={DOC("docs/AGENT_INTEGRATIONS.md")}>
              <h3>docs/AGENT_INTEGRATIONS.md</h3>
              <p>
                Wiring Urukai into Hermes, Codex, Claude Code, OpenCode, Pi, or
                anything that speaks MCP.
              </p>
            </a>
          </li>
          <li className="doc-card">
            <a href={DOC("docs/DREAM.md")}>
              <h3>docs/DREAM.md</h3>
              <p>Where the lab is headed, and why it is built this way.</p>
            </a>
          </li>
          <li className="doc-card">
            <a href={`${REPO}/releases`}>
              <h3>Releases</h3>
              <p>Binaries, checksums and notes for every tagged version.</p>
            </a>
          </li>
        </ul>
      </section>

      {/* ============================= footer ============================= */}
      <footer className="site-foot">
        <div className="site-foot-inner">
          <p className="site-foot-brand">
            <strong>URUKAI</strong>
            <span className="micro">
              An autonomous research engine that runs on your machine and shows
              its work.
            </span>
          </p>
          <nav className="site-foot-links" aria-label="Footer">
            <a href={REPO}>GitHub</a>
            <a href={RELEASE_URL}>{RELEASE_TAG}</a>
            <a href={DOC("README.md")}>README</a>
            <a href="#download">Download</a>
          </nav>
          <p className="micro site-foot-note">
            Local-first: the engine binds to 127.0.0.1 and is identified by one
            anonymous cookie. Ranking is not proof; the records are the
            evidence.
          </p>
        </div>
      </footer>
    </div>
  );
}
