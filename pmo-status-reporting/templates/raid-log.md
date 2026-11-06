<!--
RAID LOG — Risks, Assumptions, Issues, Dependencies. The evidence base behind the status RAG.
A RAID entry with no owner and no date is a wish, not a log line — flag [NEEDS OWNER]/[NEEDS DATE] rather than dropping it.
Risk vs Issue: a RISK might happen (has probability + mitigation); an ISSUE is happening now (has an impact + a fix).
Delete guidance before delivering.
-->

# [Project Name] — RAID Log
**Updated:** [DD Mon YYYY]  ·  **Owner:** [Name]

## Risks (might happen — reduce likelihood/impact before it lands)
| ID | Risk | Likelihood | Impact | Score | Mitigation | Owner | Review by | Trend |
|---|---|---|---|---|---|---|---|---|
| R1 | [If X then Y, causing Z] | [H/M/L] | [H/M/L] | [H/M/L] | [action to reduce it] | [Name] | [DD Mon] | [↑↓→] |

## Assumptions (taken as true — if wrong, the plan changes)
| ID | Assumption | If false, impact | Validated? | Owner | By |
|---|---|---|---|---|---|
| A1 | [We assume …] | [what breaks] | [Y/N/pending] | [Name] | [DD Mon] |

## Issues (happening now — resolve or escalate)
| ID | Issue | Impact | Severity | Resolution action | Owner | Target | Status |
|---|---|---|---|---|---|---|---|
| I1 | [ ] | [on which milestone/outcome] | [Crit/High/Med] | [ ] | [Name] | [DD Mon] | [open/in progress] |

## Dependencies (needs from / to others — the classic hidden slip)
| ID | Dependency | Direction | On whom | Needed by | Status | Owner |
|---|---|---|---|---|---|---|
| D1 | [what must land] | [inbound/outbound] | [team/vendor] | [DD Mon] | [🟢/🟡/🔴] | [Name] |

<!--
Scoring guide (adapt to org): Score = Likelihood × Impact. H×H and H×M are your top risks — these are the ones that belong in the status report's "top risks" section. Anything scored High should map to an Amber or Red somewhere in the RAG.
-->
