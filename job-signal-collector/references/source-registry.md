# Source Registry

Use this reference before collecting from a recurring company, sector, ATS board, or platform search source.

## Purpose

Source Registry prevents the collector from rediscovering and reclassifying the same source on every run. It is a source-control layer, not a database, not evidence, and not a downstream signal product.

The registry answers:

- Which public source should be used first?
- What platform or ATS family owns the source?
- Is the source confirmed, candidate, blocked, or review-only?
- What parser or adapter route should be tried first?
- What evidence boundary applies before downstream interpretation?

## Minimal Source Profile

Use these fields for company-dimension collection and for reusable position-dimension sources:

```json
{
  "source_id": "figure_ai_greenhouse",
  "company_id": "figure_ai",
  "company_name": "Figure AI",
  "sector": "embodied_ai",
  "subsector": "humanoid_robotics",
  "source_url": "https://job-boards.greenhouse.io/figureai",
  "source_type": "ats_job_board",
  "ats_platform": "greenhouse",
  "source_priority": "primary",
  "validation_status": "confirmed",
  "guard_status": "pass",
  "collector_allowed": true,
  "collection_strategy": "api",
  "parser_strategy": "greenhouse_api",
  "page_kind": null,
  "evidence_allowed": "list_and_detail_public",
  "risk_level": "low",
  "last_checked_at": null,
  "notes": "Public official ATS board."
}
```

Keep unknown fields as `null`. Do not invent sector, platform, or company identity when the source does not expose it.

For a confirmed static official job-detail URL, set `parser_strategy: "direct_http_job_detail"` and `page_kind: "job_detail"`. This explicit contract may relax generic JD-keyword detection, but only when admission is `confirmed + pass + true`; candidate pages cannot use it to bypass admission or content checks. When the page mixes navigation or newsletter content into the body, add literal `content_start` and `content_end` anchors to bound normalized text while preserving the full raw acquisition artifact.

## Source Types

| source_type | Meaning |
|---|---|
| `company_careers` | Company-owned careers page. |
| `ats_job_board` | Public ATS board such as Greenhouse, Lever, Ashby, Workday, Workable. |
| `embedded_job_board` | Company page embedding an ATS board. |
| `domestic_vertical` | Industry-specific public recruiting site. |
| `domestic_comprehensive` | Broad recruiting site with higher anti-bot/login risk. |
| `search_scrape` | Search-discovered public snippets or detail URLs. |
| `manual_review_candidate` | Candidate source requiring human review before collection. |
| `blocked` | Source must not be automated. |

## Admission Rules

| validation_status | guard_status | collector_allowed | Handling |
|---|---|---:|---|
| `confirmed` | `pass` | true | Can run normal scoped collection. |
| `candidate` | `not_checked` | false | Diagnose only; do not scale. |
| `needs_review` | `review_required` | false | Ask for public URL confirmation or human review. |
| `redirect_detected` | `review_required` | false | Inspect redirect target before collection. |
| `blocked_by_guard` | `blocked` | false | Stop that source branch. |
| `unknown` | `not_checked` | false | Run at most a small source diagnosis. |

Use `collector_allowed: "diagnostic_only"` when a one-page public diagnostic is safe but the source is not ready for collection.

## Runtime Admission Gate

Apply admission before any network or browser action:

- `confirmed + pass + true` -> normal scoped collection.
- `diagnostic_only` -> at most one record/page diagnostic, regardless of configured limit.
- `false`, `blocked`, `blocked_by_guard`, blocked priority, or inactive status -> stop without a network request.
- Missing admission fields default to `unknown + not_checked + diagnostic_only`; never infer confirmed access.
- Inconsistent combinations are blocked and logged as `SOURCE_BLOCKED` or `ADAPTER_CANDIDATE_ONLY`.

The run log and manifest must include the admission decision. A profile that says blocked while the adapter still runs is a failed Source Registry implementation.

## Registry Rules

- Industry or sector decides source grouping, not parser implementation.
- ATS/platform decides adapter route.
- Candidate sources cannot be promoted because one crawl returned HTTP 200.
- A source profile should preserve both the visible source URL and any discovered canonical ATS/API URL.
- Guard status must mention login, captcha, abnormal traffic, robots/rate-limit concern, or public-only confirmation when relevant.
- If a source is blocked, keep the reason so future runs do not retry it with a larger budget.

## Output Impact

Every source-backed run should carry these values into the run manifest:

- `source_id`
- `source_type`
- `ats_platform`
- `validation_status`
- `guard_status`
- `collector_allowed`
- `parser_strategy`
- `page_kind` when the adapter depends on list/detail semantics
- `evidence_allowed`
- `risk_level`

If a user gives only a raw URL and no reusable source profile exists, create a provisional profile in the final answer or report rather than silently collecting from an unnamed source.
