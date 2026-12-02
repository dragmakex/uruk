import Image from "next/image";
import type { ReactNode } from "react";
import { Button } from "./Button";
import { ROLES } from "@/lib/roles";
import "./guide.css";

const SECTION_LINKS = [
  ["Start a run", "#start"],
  ["The research loop", "#loop"],
  ["Meet the agents", "#agents"],
  ["Ranking and evidence", "#ranking"],
  ["Read the live run", "#live"],
  ["Reports and library", "#reports"],
  ["Sources and limits", "#sources"],
] as const;

const AGENT_GUIDES = [
  {
    role: "supervisor",
    title: "Plans and allocates the work",
    body: "The Supervisor turns the research goal into a plan, then chooses useful work from what the run currently knows. The paper describes an asynchronous task queue with resources allocated across specialists. Uruk makes that scheduling durable: the reason for a choice is saved before work is dispatched. A leader with a high Elo is not the only reason to work; missing evidence, coverage, open questions, and resource limits also matter.",
    produces: "Research plans, task allocation, queue decisions, and stopping checks.",
    inspect: "The Supervisor card and its Plan & compute facts. Open a task to see the recorded prompt and reasoning, or open Decisions for the scheduling rationale.",
    source: "https://arxiv.org/pdf/2502.18864#page=31",
    sourceLabel: "Methods: Supervisor and orchestration",
  },
  {
    role: "generation",
    title: "Explores and proposes ideas",
    body: "Generation explores a question from several directions instead of producing one answer to polish. The paper combines literature exploration, expanding focus areas, self-critique, simulated scientific debate, and expansion of earlier ideas. In Uruk, supplied sources and permitted search ground that exploration. A candidate records its origin and any grounding limitation; limited retrieval is not treated as proof that an idea is new.",
    produces: "Focus areas, initial hypotheses, and later candidate proposals.",
    inspect: "Generation worker cards, candidate origins, related source records, and the agent's recorded debate or generation strategy.",
    source: "https://arxiv.org/pdf/2502.18864#page=32",
    sourceLabel: "Methods: Generation agent",
  },
  {
    role: "reflection",
    title: "Reviews like a scientific peer",
    body: "Reflection challenges a proposal rather than agreeing with it. It can check assumptions and reasoning, review earlier evidence, inspect novelty and explanatory value, or simulate a proposed mechanism step by step. In the paper, reviews range from an initial screen to deep verification and tournament-aware revisits. Uruk preserves the review, objections, observations, evidence links, and remaining limits for inspection. A literature-based verification is still not an experiment.",
    produces: "Reviews, assumption checks, observations, objections, and follow-up questions.",
    inspect: "The candidate dossier, its review history and limits, and the Reflection task traces that produced those records.",
    source: "https://arxiv.org/pdf/2502.18864#page=33",
    sourceLabel: "Methods: Reflection agent",
  },
  {
    role: "ranking",
    title: "Compares ideas in a tournament",
    body: "Ranking compares two candidates against the same research goal and rubric, then updates their relative Elo ratings. The paper uses pairwise comparison and longer scientific debate to identify relative merits and guide later work. Uruk exposes Direct and Multi-turn comparison settings. Both feed the tournament; Multi-turn does not replace ranking with an unstructured conversation. These operational controls are adaptations, not a claim of identical implementation or published defaults.",
    produces: "Pairwise judgments, comparison transcripts, match records, and Elo updates.",
    inspect: "Leading candidates, each candidate's Elo trajectory, match counts, and the comparison task's reasoning trace.",
    source: "https://arxiv.org/pdf/2502.18864#page=34",
    sourceLabel: "Methods: Ranking agent",
  },
  {
    role: "proximity",
    title: "Finds related ideas and overlap",
    body: "Proximity compares the content of proposals and builds a map of related directions. This helps the tournament compare meaningful neighbors and helps you inspect the space rather than reading dozens of near-identical entries. The paper also uses this map to support diverse exploration. Uruk records pair relations and clusters while preserving material differences; similarity alone does not delete a hypothesis or establish its scientific merit.",
    produces: "Related pairs, overlap explanations, clusters, and comparison candidates.",
    inspect: "Memory cluster counts, candidate trace cluster information, and the Proximity worker's recorded assessments.",
    source: "https://arxiv.org/pdf/2502.18864#page=35",
    sourceLabel: "Methods: Proximity agent",
  },
  {
    role: "evolution",
    title: "Refines and combines hypotheses",
    body: "Evolution improves on the ideas already in the tournament. It can add grounding, correct coherence or feasibility problems, combine complementary ideas, simplify a proposal, or take inspiration from another mechanism to explore a materially different direction. In Uruk, these operations create linked child candidates instead of silently editing a ranked parent. Each child needs its own review and assessment; it does not inherit proof or rating merely because its parent ranked highly.",
    produces: "Child candidates, parent links, change rationales, and new directions for comparison.",
    inspect: "Candidate lineage, what changed from a parent, and the Evolution task's strategy and reasoning trace.",
    source: "https://arxiv.org/pdf/2502.18864#page=35",
    sourceLabel: "Methods: Evolution agent",
  },
  {
    role: "meta_review",
    title: "Synthesizes feedback and reports",
    body: "Meta-review looks across reviews and tournament debates for recurring problems. The paper feeds those patterns back into later reasoning so one weak review does not omit a concern everywhere. It also synthesizes a research overview rather than returning a bare list of winners. Uruk applies this synthesis role to its research overview and record-grounded reports. Those reports explain the candidates, limitations, and useful reading without asking a second model to invent an experiment or outcome.",
    produces: "Recurring critiques, research overview, candidate explanations, and report material.",
    inspect: "Meta-review activity, the finished human report, and the saved research artifacts derived from the same durable records.",
    source: "https://arxiv.org/pdf/2502.18864#page=36",
    sourceLabel: "Methods: Meta-review agent",
  },
] as const;

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="guide-section" aria-label={title}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function FactGroup({ children }: { children: ReactNode }) {
  return <dl className="guide-facts">{children}</dl>;
}

function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div>
      <dt>{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** Static reading guide: no run data, browser state, model calls, or new API. */
export function Guide() {
  return (
    <div className="canvas guide-canvas">
      <header className="guide-intro">
        <p className="micro">A practical handbook</p>
        <h1>A guide to your research</h1>
        <p>
          Learn how Uruk turns a scientific question into competing ideas, evidence, comparisons, and a report. Each agent, control, and result is explained below, along with the boundaries that keep a ranking from becoming a claim of truth.
        </p>
      </header>

      <div className="guide-layout">
        <nav className="guide-index" aria-label="Guide sections">
          <span className="micro-ink">In this guide</span>
          <ul>
            {SECTION_LINKS.map(([label, href]) => (
              <li key={href}><a href={href}>{label}</a></li>
            ))}
          </ul>
        </nav>

        <article className="guide-article">
          <Section id="start" title="Start a run">
            <p>
              A good run starts with a researchable question and your own definition of a useful answer. You are choosing the search space and the comparison criteria; the agents do not know your priorities unless you state them.
            </p>
            <ol className="guide-steps">
              <li>
                <h3>Frame the Research goal</h3>
                <p>Describe the scientific question, the scope, and what a useful answer would allow you to do. Give relevant background or contrasting explanations when they matter. A question with observable consequences is easier to review than a request for an impressive-sounding idea.</p>
              </li>
              <li>
                <h3>Define a useful answer</h3>
                <p><strong>Preferences</strong> are directions you favor. <strong>Attributes</strong> are qualities compared between candidates, such as novelty or testability. <strong>Constraints</strong> are hard boundaries. <strong>Acceptance criteria</strong> say what the final work must establish, while <strong>Requested outputs</strong> define the deliverable you want to read.</p>
              </li>
              <li>
                <h3>Choose evidence and permission</h3>
                <p>Add public source URLs or upload documents you want included. Network access and literature search are off by default; enable them only when the run may retrieve additional material. Uploaded scripts can be read as source material, but Uruk does not run experiments, execute those scripts, or imply that a proposed protocol was performed.</p>
              </li>
              <li>
                <h3>Set explicit limits</h3>
                <p><strong>Model calls</strong> caps total logical model usage. <strong>Rounds</strong> bounds the campaign loop. <strong>Source acquisitions</strong> limits documents acquired, not individual search queries. These are operational ceilings, not a prediction of wall-clock duration or quality.</p>
              </li>
              <li>
                <h3>Preview, then start</h3>
                <p>Use <strong>Preview plan</strong> to inspect how the specification will be interpreted before committing to a full campaign. Check the goal, plan, budgets, and included sources. <strong>Start research</strong> creates the durable run, after which its goal and rubric stay fixed.</p>
              </li>
            </ol>
            <Button href="/runs/new">Start research</Button>
          </Section>

          <Section id="loop" title="The research loop">
            <p>
              Co-Scientist describes a recurring cycle of <strong>generate, debate, and evolve</strong>. New hypotheses enter a shared research state, receive critique and comparison, and become starting points for later refinement. The Supervisor chooses where extra effort is most useful, so this is a feedback loop rather than every agent firing once in a fixed order.
            </p>
            <p>
              Uruk adopts that scientific loop while making its state visible and durable. You can inspect the evidence, reasoning, comparisons, parent-child changes, and scheduler decisions behind a candidate. The paper&apos;s experiments and publication findings are not claims about what Uruk has discovered in your run.
            </p>
            <figure className="guide-figure guide-figure-architecture">
              <a href="/guide/co-scientist-architecture.png" target="_blank" rel="noreferrer" aria-label="Open complete architecture figure">
                <Image
                  src="/guide/co-scientist-architecture.png"
                  width={1415}
                  height={2048}
                  unoptimized
                  sizes="(min-width: 900px) 860px, calc(100vw - 32px)"
                  alt="Complete Co-Scientist architecture figure: research-goal inputs, asynchronous specialist-agent orchestration, feedback loop, shared context memory and published scientific validations."
                />
              </a>
              <figcaption>
                <strong>Paper Figure 1, PDF page 4.</strong> The complete source figure covers the system overview, specialist architecture, and selected validations from the paper. <a href="https://arxiv.org/pdf/2502.18864#page=4" target="_blank" rel="noreferrer">See the original page</a>. Reproduced with attribution; it is not a capture of Uruk&apos;s runtime or results.
              </figcaption>
            </figure>
          </Section>

          <Section id="agents" title="Meet the agents">
            <p>
              One Supervisor coordinates six specialist roles. These responsibilities come from the Co-Scientist architecture, while Uruk&apos;s persistence, scheduling rules, traces, budgets, and boundaries are its own implementation. Roles describe separate research tasks, not separate places where you must manually paste intermediate answers.
            </p>
            <ol className="guide-agent-list">
              {AGENT_GUIDES.map((agent) => (
                <li key={agent.role}>
                  <article aria-labelledby={`guide-agent-${agent.role}`}>
                    <p className="micro">{agent.title}</p>
                    <h3 id={`guide-agent-${agent.role}`}>{ROLES[agent.role]!.label}</h3>
                    <p>{agent.body}</p>
                    <FactGroup>
                      <Fact term="Produces">{agent.produces}</Fact>
                      <Fact term="Where to look">{agent.inspect}</Fact>
                    </FactGroup>
                    <a className="guide-source-link" href={agent.source} target="_blank" rel="noreferrer">
                      {agent.sourceLabel}<span aria-hidden="true"> ↗</span>
                    </a>
                  </article>
                </li>
              ))}
            </ol>
            <aside className="guide-note" aria-label="Resource workers and reasoning traces">
              <h3>Retrieval workers</h3>
              <p><strong>Retrieves permitted sources.</strong> Search and other resource workers support the Supervisor and review tasks with granted source access. Their appearance in Tools & retrieval reflects recorded work and permissions, not a promise of a specialized external integration. They can support an evidence check without performing a laboratory or computational experiment.</p>
              <h3>Who is supervising?</h3>
              <p>Active worker cards show recorded thinking or activity. A card with a current or finished task <strong>opens the recorded reasoning trace</strong>. Wires and moving work markers come from observed task starts; they do not claim that software, a physical experiment, or an undocumented conversation happened.</p>
            </aside>
          </Section>

          <Section id="ranking" title="Ranking and evidence">
            <p>
              Elo answers a narrow question: <strong>which candidate should receive attention next under this rubric?</strong> It is a relative signal produced by model comparisons, not scientific confidence, proof of causality, or an experimental result. A rising score can change which idea the Supervisor explores; it cannot turn that idea into a validated discovery.
            </p>
            <FactGroup>
              <Fact term="Direct">One comparison response considers both candidates against the same criteria. The result still updates Elo; it is not a non-ranking shortcut.</Fact>
              <Fact term="Multi-turn">The comparison can use a bounded debate transcript. Its turn limit counts model contributions to that debate. The paper also uses longer scientific debate, but Uruk&apos;s exposed selection and cap are product choices.</Fact>
              <Fact term="Leading candidates">The ordered cards show rank, Elo, change from the available baseline, and comparison/review counts. Counts describe sampled work, not the quality of evidence.</Fact>
              <Fact term="Delta">A delta compares current Elo with the recorded baseline for that item. An unavailable baseline is left unavailable. A stale rating means later changes make the prior rating less informative.</Fact>
              <Fact term="Sources and observations">Read which document or observation supports, limits, or contradicts a statement. Distinguish an agent&apos;s assessment from evidence measured outside the model; a cited source or simulated review is not proof that a proposed result occurred.</Fact>
            </FactGroup>
            <figure className="guide-figure guide-figure-chart">
              <a href="/guide/co-scientist-elo-evaluation.jpg" target="_blank" rel="noreferrer" aria-label="Open Elo evaluation figure">
                <Image
                  src="/guide/co-scientist-elo-evaluation.jpg"
                  width={1322}
                  height={856}
                  unoptimized
                  sizes="(min-width: 1100px) 960px, calc(100vw - 32px)"
                  alt="Co-Scientist chart comparing auto-evaluated Elo and GPQA accuracy, with a reference model and uncertainty band. This is the paper's analysis, not an Uruk run or proof of scientific validity."
                />
              </a>
              <figcaption>
                <strong>Paper Supplementary Figure 1, PDF page 46.</strong> This chart compares an auto-evaluated Elo metric with GPQA accuracy and an original reference baseline. The paper explicitly notes that the metric is <strong>auto-evaluated, not independent ground truth</strong>. <a href="https://arxiv.org/pdf/2502.18864#page=46" target="_blank" rel="noreferrer">Read the figure caption in context</a>. These measurements are about the published system, not your Uruk candidates.
              </figcaption>
            </figure>
          </Section>

          <Section id="live" title="Read the live run">
            <p>The live page is a view into durable records. Different panels answer different questions; a large number or an active card alone does not establish research quality.</p>
            <FactGroup>
              <Fact term="Research system">See the Supervisor, specialist workers, retrieval area, connections, and brief. Working cards change from the recorded agent state. Hovering or clicking is not required to make research happen.</Fact>
              <Fact term="Shared context memory">The paper places persistent context at the center of long-horizon reasoning. Uruk exposes counts of Candidates, Reviews, Elo matches, Clusters, Decisions, and Sources. These are indexes into shared records across tasks, not six independent quality scores.</Fact>
              <Fact term="Decisions">Open the time-ordered record to inspect why the Supervisor chose particular work or recorded a resource decision. Additional history is available through its disclosure and pagination controls.</Fact>
              <Fact term="Candidate dossier">Follow a candidate&apos;s reviews, evidence, lineage, changes, activity, and rating history. Use the links to actual reasoning and sources to check why it moved rather than relying on its rank alone.</Fact>
              <Fact term="Queued">Queue position comes from the persisted queue. When an estimate is available, it is derived from recent run history and labeled as typical. Capacity pauses are shown as Queued; the system resumes automatically when work can continue.</Fact>
              <Fact term="Usage and cost">Model-call usage is a resource fact. Cost appears only when a real dollar value has been recorded, including zero. A partially recorded total is qualified as partial; a missing value is never estimated for display.</Fact>
              <Fact term="Stop research">Stopping is explicit and asks for confirmation. It ends the current research loop without deleting its records. You can still inspect the run and any recorded artifacts. Stopping is not a way to edit the goal.</Fact>
            </FactGroup>
            <div className="guide-note">
              <h3>Changing the brief means a new run</h3>
              <p>The paper describes ongoing scientist feedback and steering. This version of Uruk deliberately fixes the research goal, rubric, permissions, and input set at start. <strong>A new run is required</strong> to change them. The finished and in-progress records remain readable; no hidden chat is steering the Supervisor behind the visible decision record.</p>
            </div>
          </Section>

          <Section id="reports" title="Reports and library">
            <FactGroup>
              <Fact term="Human report">Leads with the active candidates in recorded Elo order. It explains mechanisms, tests, reading, and limitations in ordinary language while keeping Elo distinct from scientific validity. Newer exports include reading reasons where those annotations were recorded.</Fact>
              <Fact term="Citations">Inspect the relationship between a report claim or observation and its source locator. Resolution makes clear whether a passage was located or a citation remains unresolved. Source metadata alone is not the same as readable document text.</Fact>
              <Fact term="Markdown, PDF, and JSON">Download the available saved formats for offline reading or further inspection. Exports are snapshots of the same durable result, not fresh calls for arbitrary new conclusions. An older run may not contain every newer report feature.</Fact>
              <Fact term="Open source library">Browse sources accumulated across your runs and search their stored text where available. A run&apos;s source detail distinguishes supplied material, retrieval history, saved passages, and records for which only metadata is accessible.</Fact>
            </FactGroup>
            <p>Use the research output as a structured starting point for expert review and further investigation. Check assumptions, counterevidence, and actual source passages before treating any proposal as a finding.</p>
            <Button href="/library" variant="outline">Open source library</Button>
          </Section>

          <Section id="sources" title="Sources and limits">
            <h3>Where these explanations come from</h3>
            <p>The specialist roles, comparison mechanisms, generate/debate/evolve loop, shared context, and iterative scaling explanation are grounded in <a href="https://arxiv.org/abs/2502.18864" target="_blank" rel="noreferrer">Juraj Gottweis et al., <cite>Accelerating scientific discovery with Co-Scientist</cite></a>. Each agent above links to the relevant Methods page. The two figures are reproduced from the current arXiv version under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">Creative Commons Attribution 4.0</a>.</p>
            <FactGroup>
              <Fact term="Paper-derived">Specialist responsibilities, asynchronous orchestration, critique and comparison, proximity organization, evolutionary refinement, meta-review feedback, and Elo-guided prioritization.</Fact>
              <Fact term="Adapted">Direct and Multi-turn controls, operational debate limits, research-plan configuration, durable candidate lineage, and record-grounded overview generation.</Fact>
              <Fact term="Uruk-specific">Owner-scoped access, persistent scheduling and recovery, source extraction and storage, visible memory counts, decision history, traces, permissions, budgets, and exports. Do not attribute these implementation choices or numeric defaults to the paper.</Fact>
            </FactGroup>
            <div className="guide-boundary">
              <h3>What you should not infer</h3>
              <p><strong>The paper&apos;s results do not validate Uruk</strong> or any particular run. Figure 1 includes biomedical validation performed for the published Co-Scientist research. It is shown to explain the architecture and scope of that work, not to promise a new scientific result here.</p>
              <p>The published Elo evaluation is auto-evaluated and its sample is domain-specific. Uruk&apos;s ratings are likewise prioritization signals, not independent ground truth. There is no promise of a fixed runtime, an accuracy improvement, or validation in a new scientific domain. Read the source, inspect the reasoning, and design the necessary empirical check.</p>
            </div>
            <a className="guide-source-link" href="https://arxiv.org/abs/2502.18864" target="_blank" rel="noreferrer">Read the Co-Scientist paper<span aria-hidden="true"> ↗</span></a>
          </Section>
        </article>
      </div>
    </div>
  );
}
