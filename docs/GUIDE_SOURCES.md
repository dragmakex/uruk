# Guide sources and provenance

## Primary source and reuse

The Guide uses **Juraj Gottweis et al., “Accelerating scientific discovery with Co-Scientist”** [1], revised 29 June 2026, arXiv:2502.18864v2. The abstract page identifies the article as **Creative Commons Attribution 4.0**.

Two locally hosted source assets are reproduced from that version:

- `web/public/guide/co-scientist-architecture.png`: complete **Figure 1**, PDF page 4. It contains the research-goal view, multi-agent architecture, and the paper's biomedical validations. The transparent source background was flattened to white for reliable display in both site themes; no scientific content was redrawn or edited. SHA-256: `c37484ad3d2c5509546916bed2181ca3172dbc6c3a924605a8ce62e4944d9b13`.
- `web/public/guide/co-scientist-elo-evaluation.jpg`: complete **Supplementary Figure 1**, PDF page 46, reproduced from the embedded JPEG. It compares auto-evaluated Elo with GPQA accuracy. It is not Uruk output and its reported relationship is not a scientific validity score for any Uruk candidate. SHA-256: `b41c78e746d702c4045f26df69d9fc13b5f427ea06ec8be1d88e18613fd84ebb`.

License: https://creativecommons.org/licenses/by/4.0/

The older 2025 preprint [2] uses CC BY-NC-ND 4.0. Its extracted Figure 3 was explicitly rejected for this branch. Do not substitute that restricted asset or remove the current version's figure attribution.

## Source-current Guides

| Element | Classification | Primary locator | Current-product locator | Safe claim |
|---|---|---|---|---|
| Supervisor and async specialist allocation | Adapted | v2 Methods, PDF pp. 29-32 | `src/agents/supervisor.rs`, `src/records/` | Chooses and schedules useful specialist work; records rationale before dispatch |
| Generation | Source mechanism plus local grounding | v2 Methods, Generation, PDF p. 32 | `src/agents/generation.rs`, `web/lib/roles.ts` | Explores directions, literature and simulated debate to create candidate hypotheses |
| Reflection | Source mechanism plus local review record | v2 Methods, Reflection, PDF p. 33 | `src/agents/reflection.rs` | Critically reviews reasoning, novelty and evidence; literature review is not an experiment |
| Ranking, Direct/Multi-turn, Elo | Adapted | v2 Methods, Ranking, PDF pp. 34-35 | `src/agents/ranking.rs`, `web/components/RunForm.tsx` | Comparisons update relative Elo priority; the exposed dialogue control and limits are local choices |
| Proximity | Source mechanism plus local persistence | v2 Methods, Proximity, PDF p. 35 | `src/agents/proximity.rs`, `src/records/` | Groups related ideas, surfaces overlap and clusters without silently deleting material differences |
| Evolution | Source mechanism plus local lineage | v2 Methods, Evolution, PDF p. 35 | `src/agents/evolution.rs` | Generates linked child candidates through refinement, combination and divergence; children need their own assessment |
| Meta-review and research overview | Source mechanism plus local reports | v2 Methods, Meta-review, PDF p. 36 | `src/agents/meta_review.rs`, `src/report/` | Synthesizes feedback and record-grounded research overviews |
| Research goal, rubric, frozen start | Adapted/product-authored | v2 Methods, PDF pp. 29-30 | `web/components/RunForm.tsx`, `src/web/start.rs`, `docs/WEB.md` | Goal, rubric, permissions and sources are specified at start; changing them means a new run |
| Budgets, queue, owner identity, memory UI, reports and exports | Product-authored | Not prescribed by the paper | `src/store/queue.rs`, `src/web/view.rs`, `web/components/LiveRun.tsx`, `web/app/library/*`, `src/report/` | Explain only observable current UI and durable behavior; no paper-derived runtime or quality guarantees |

## Claim boundary

- The paper's comparison mechanisms, roles, and self-improvement framing inform the Guide's conceptual explanation.
- Uruk's uniforms, storage, scheduler, safety rules, budget ceilings, identity, and interface are product-authored, even where names align.
- An Elo rating is a relative auto-evaluation signal, not independent ground truth, certainty, causal evidence, or experimental validation.
- Published biomedical findings in Figure 1 belong to the paper's experiments, not to Uruk or to any user run.
- No fixed runtime, quality improvement, or general-domain benchmark is promised for Uruk.

## Sources

[1] https://arxiv.org/abs/2502.18864
[2] https://arxiv.org/abs/2502.18864v1
