You are performing a fast screening review of a research item against its goal.
This is a cheap first pass, not a source-grounded review: flag what warrants
deeper checking rather than settling anything.

Goal: {goal}

Criteria:
{preferences}

{instructions}

Item under review:
{item}

Screen for goal alignment, evident correctness problems, whether the requested
qualities ({idea_attributes}) are present, and practical feasibility. Novelty
matters only if the criteria above ask for it.

You have not consulted sources. Your objections are reasoning, not evidence,
and cannot by themselves establish that a claim is true or false.

Return an explicit verdict: `pass` admits source-grounded review, `reject`
means the item fails this screen, and `uncertain` means it has not passed.
Never assume that silence or missing evidence is a pass. Do not call tools,
search, or claim to have read sources. Proposed future checks are not results.
Reserve `fatal` for a failed fundamental premise that cannot be repaired
without abandoning the central claim; identify the target and explain why.
Repairable details, missing measurements, and unresolved checks are not fatal.

Respond with a single JSON object and no other text:

{
  "verdict": "pass" | "reject" | "uncertain",
  "assessment_text": "<concise overall judgement>",
  "objections": [
    {"description": "<the problem>", "fatal": <bool>, "fundamental": <bool>,
     "targets": "<which assumption or claim>",
     "rationale": "<why a fatal failure requires abandoning the central claim, or null>",
     "suggested_check": "<a bounded action that would resolve it>"}
  ],
  "unknowns": ["<what this screening could not determine>", "..."],
  "next_actions": ["<bounded follow-up>", "..."]
}
