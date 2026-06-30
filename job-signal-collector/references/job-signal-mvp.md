# Job Signal Collector MVP

This reference defines the current MVP boundary. The skill is a public job-source collector, not the full job-signal product.

## Product Position

The skill owns source acquisition only:

```text
source profile
-> source classification
-> acquisition strategy
-> public list/detail collection
-> normalized public job records
-> evidence records
-> source run manifest
-> handoff
```

Downstream skills own signal-card interpretation, capability tagging, cross-signal judgment, product reports, DB writes, staging promotion, and runtime governance.

## MVP Goal

The collector should:

- collect public job records from configured or provisional sources
- validate source profile and source boundary before scaling
- normalize records into a stable public job schema
- generate evidence records with source URLs, evidence level, confidence, and content hash
- generate a run log, run manifest, and Markdown report
- preserve lineage from source profile to normalized records and evidence
- support company-dimension and position-dimension collection
- avoid login, captcha, cookie reuse, private pages, high-frequency crawling, and candidate data

## Non-Goals

For this MVP, do not require:

- job signal cards
- organization capability tags
- cross-signal judgment
- trend claims
- DB write plans
- staging promotion
- storage governance
- product-level reports

Compatibility files for older downstream flows are disabled by default. They require `compatibilityOutputs: true`, stay separate from the default source payload, and are not MVP acceptance criteria.

## Supported Collection Dimensions

### Company Dimension

Use this when the user names companies or company career sources.

Required target/profile fields:

- `company_id`
- `company_name`
- `sector` or `industry` when known
- `source_url`
- `source_type`
- `collection_strategy`
- `risk_level`
- `status`

Examples:

- Greenhouse company board
- Lever company board
- Ashby company board
- Workday CXS company site
- Company careers page

### Position Dimension

Use this when the user asks for a role, keyword, city, function, or industry-wide source scan.

Useful target fields:

- `collection_dimension: "position"`
- `target_role`
- `query`
- `platform`
- `sector` or `industry`
- `includeUrlRegex`

Position-dimension records may not have stable `company_id` when the platform exposes only company text. Do not fabricate missing IDs; record missing fields.

## Source Profile Schema

```json
{
  "source_id": "string",
  "company_id": "string|null",
  "company_name": "string|null",
  "sector": "string|null",
  "subsector": "string|null",
  "source_url": "string",
  "source_type": "greenhouse | lever | ashby | workable | static_html | custom | search_scrape | url_scrape | url_expand_scrape | workday | domestic_vertical | domestic_comprehensive",
  "ats_platform": "string|null",
  "source_priority": "primary | secondary | fallback | candidate | blocked",
  "validation_status": "confirmed | candidate | needs_review | redirect_detected | blocked_by_guard | unknown",
  "guard_status": "pass | blocked | review_required | not_checked",
  "collector_allowed": "true | false | diagnostic_only",
  "collection_strategy": "api | html | search_scrape | direct_http | browser | manual_review",
  "risk_level": "low | medium | high",
  "parser_strategy": "string|null",
  "evidence_allowed": "list_level_only | list_and_detail_public | public_snippet_only | false",
  "notes": "string|null"
}
```

## Normalized Job Record Schema

Every exported record should use these MVP fields:

```json
{
  "record_id": "string",
  "source_id": "string|null",
  "company_id": "string|null",
  "company_name": "string|null",
  "sector": "string|null",
  "source_url": "string",
  "job_id": "string|null",
  "job_url": "string",
  "title": "string",
  "department": "string|null",
  "location": "string|null",
  "employment_type": "string|null",
  "workplace_type": "onsite | remote | hybrid | unknown",
  "posted_at": "datetime|null",
  "updated_at": "datetime|null",
  "description": "string|null",
  "responsibilities": "string|null",
  "requirements": "string|null",
  "qualifications": "string|null",
  "benefits": "string|null",
  "source_type": "string",
  "parser_strategy": "string",
  "collection_status": "success | partial_success | failed",
  "evidence_level": "primary_source | official_source | public_page | public_snippet | public_source | blocked",
  "missing_fields": ["string"],
  "collected_at": "datetime",
  "run_id": "string",
  "schema_version": "string"
}
```

Do not add candidate data, recruiter chat, resumes, private contact data, cookies, hidden form values, or session material.

## MVP Outputs

For an output path such as `output/job-sources.json`, the source-layer outputs are:

- `output/job-sources.json`
- `output/job-sources.records.jsonl`
- `output/job-sources.records.csv`
- `output/job-sources.evidence-records.jsonl`
- `output/job-sources.run-manifest.json`
- `output/job-sources.run-log.json`
- `output/job-sources.report.md`

Compatibility outputs such as `.job-signal-cards.jsonl` or `.job-diff.json` may exist in legacy scripts, but downstream skills own their interpretation.

## Run Log Schema

Each run writes a run log with:

- `run_id`
- `run_type`
- `started_at`
- `ended_at`
- `duration_seconds`
- `source_id`
- `company_id`
- `company_name`
- `source_url`
- `source_type`
- `collection_strategy`
- `status`
- `list_job_count`
- `detail_success_count`
- `detail_failed_count`
- `duplicate_count`
- `final_record_count`
- `evidence_record_count`
- `schema_validation_status`
- `lineage_status`
- `error_code`
- `failure_reason`
- `output_files`

## Error Codes

Use these standard codes in logs and reports:

- `SOURCE_UNREACHABLE`
- `EMPTY_JOB_LIST`
- `PARSER_FAILED`
- `DETAIL_FETCH_FAILED`
- `SCHEMA_VALIDATION_FAILED`
- `LINEAGE_VALIDATION_FAILED`
- `RATE_LIMITED`
- `UNSUPPORTED_SOURCE_TYPE`
- `HIGH_RISK_SOURCE`
- `SOURCE_BLOCKED`
- `ADAPTER_CANDIDATE_ONLY`

## MVP Acceptance

An MVP run passes when:

- the source type and source boundary are named before collection
- the source has a profile or provisional profile
- records are exported in the normalized public job schema
- every record has `run_id`, `schema_version`, `source_url`, `job_url`, `title`, `source_type`, and `parser_strategy`
- every successful record has a linked Evidence Record
- evidence level and review status are preserved
- missing fields are marked, not invented
- run log, report, JSONL, CSV, Evidence Record stream, and Run Manifest are generated
- run manifest records source profile, acquisition route, parser route, counts, partial/blocked reasons, files, and downstream handoff
- high-risk sources are stopped or marked for review
- Source Admission is enforced before any network call
- `collector_allowed=false` and blocked states produce zero records and a blocked error code
- `diagnostic_only` forces an effective limit of 1
- the default main JSON contains no capability tags, organization signals, signal cards, or job diff
- single job/source failures do not crash the batch
- outputs can be consumed by downstream evidence validation and signal interpretation skills
