#!/usr/bin/env python3
"""Mock OpenAI-compatible provider that speaks the Urukai campaign contracts.

Routes on the same template anchors tests/common/mod.rs uses, so the real
binary can complete a full research run locally: generation, reviews,
ranking, meta-review and the final synthesis. No network beyond loopback.
"""
import json, sys
from http.server import BaseHTTPRequestHandler, HTTPServer


def hypothesis(title, claim):
    return json.dumps({
        "title": title, "claim": claim,
        "mechanism": f"proposed mechanism for {title}",
        "assumptions": ["the measurement is valid"], "scope": "laboratory conditions",
        "predictions": [f"{title} predicts a measurable shift"],
        "falsifiers": ["no shift under controlled replication"],
        "validation_plan": "replicate across three independent sites",
        "grounding": [], "limitations": "no direct evidence yet", "provisional": False,
    })


def review(verdict, objection, fatal):
    return json.dumps({
        "verdict": verdict, "assessment_text": f"fast screening review: {verdict}",
        "evidence": [],
        "objections": [{
            "description": objection, "fatal": fatal, "fundamental": fatal,
            "rationale": "the central premise cannot hold" if fatal else "repairable uncertainty",
            "targets": "the central claim", "suggested_check": "run a controlled replication",
        }],
        "unknowns": ["effect size under field conditions"],
        "next_actions": ["replicate with a larger sample"],
    })


def ranking(outcome):
    return json.dumps({
        "outcome": outcome, "rationale": "one candidate is better grounded under the shared rubric",
        "tradeoffs": ["the loser is simpler to test"], "evidence_cited": ["both reviews"],
        "missing_to_decide": [],
    })


def proximity():
    return json.dumps({
        "relation": "related", "shared_mechanism": "both concern measurement error",
        "differences": [{"dimension": "mechanism", "difference": "drift versus sampling bias", "material": True}],
        "rationale": "different mechanisms and different tests", "cluster_label": "measurement error",
    })


def meta_review():
    return json.dumps({
        "critiques": [], "methodological_gaps": ["no independent measurement"],
        "coverage_gaps": ["sampling bias unexplored"], "caution": "not every proposal needs a falsifier",
    })


def overview():
    return json.dumps({
        "directions": [{"label": "instrument effects", "importance": "explains the disagreement without new physics",
                        "illustrative_items": [], "status": "untested proposals only",
                        "open_questions": ["is drift monotonic"]}],
        "discriminating_experiments": [], "underexplored": [], "suggested_reviewers": [], "limitations": "",
    })


def synthesis():
    return json.dumps({
        "title": "Comparison of the supplied studies",
        "body": "The two studies disagree on effect size.",
        "claims": [], "disagreements": ["Study A reports an increase; Study B reports no change"],
        "limitations": "two sources only", "next_actions": ["obtain the underlying data"],
    })


RULES = [
    ("formulating a hypothesis that addresses", hypothesis("Thermal drift", "instrument drift explains the disagreement")),
    ("collaborative discourse", hypothesis("Sampling window", "the sampling window differs between studies")),
    ("fast screening review", review("pass", "no falsifier is stated", False)),
    ("source-grounded review of a research item", review("pass", "no source connection", False)),
    ("deep verification review", review("pass", "assumption of stable housing is unchecked", False)),
    ("expert in scientific hypothesis evaluation", review("pass", "design rationale unrecorded", False)),
    ("step by step to find where it", review("pass", "step three needs a measurement", False)),
    ("comparing two hypotheses against a shared goal", ranking("win_1")),
    ("simulating a panel of domain experts", ranking("win_2")),
    ("technological feasibility", hypothesis("Calibrated variant", "drift explains it")),
    ("generating one new hypothesis inspired by", hypothesis("Feedback-locked measurement", "a control loop removes the disagreement")),
    ("testable conditional subassumptions", hypothesis("Conditional mechanism", "a testable intermediate condition explains it")),
    ("expanding the existing research frontier", hypothesis("Unexplored mechanism", "a distinct interaction predicts the discrepancy")),
    ("evidence-grounded reconstruction", hypothesis("Reconstructed mechanism", "the recorded evidence narrows the mechanism")),
    ("mechanistic combination", hypothesis("Combined mechanism", "both mechanisms act on the same path")),
    ("minimal sufficient mechanism", hypothesis("Minimal mechanism", "one stage suffices")),
    ("divergent alternative mechanism", hypothesis("Divergent mechanism", "a different pathway explains it")),
    ("genuinely the same proposal", proximity()),
    ("qualitative synthesis", meta_review()),
    ("periodic overview", overview()),
    ("Requested deliverable:", synthesis()),
]


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_POST(self):
        length = int(self.headers.get("content-length", 0))
        body = json.loads(self.rfile.read(length) or b"{}")
        prompt = json.dumps(body)
        content = next((reply for anchor, reply in RULES if anchor in prompt), meta_review())
        payload = {
            "id": "chatcmpl-mock", "object": "chat.completion", "created": 1,
            "model": body.get("model", "mock"),
            "choices": [{"index": 0, "finish_reason": "stop",
                         "message": {"role": "assistant", "content": content}}],
            "usage": {"prompt_tokens": 10, "completion_tokens": 20, "total_tokens": 30},
        }
        data = json.dumps(payload).encode()
        self.send_response(200)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


if __name__ == "__main__":
    HTTPServer(("127.0.0.1", int(sys.argv[1])), Handler).serve_forever()
