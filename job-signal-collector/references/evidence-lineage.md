# Evidence Lineage

Use this reference when normalizing records, creating evidence records, writing run manifests, or handing source output to downstream FOXNEX skills.

## Purpose

Evidence Lineage makes every job record traceable back to its public source and acquisition route. It does not interpret the signal. It only proves what was collected, where it came from, how confident the collector is, and what downstream work is allowed.

## Source Run Package

The source-layer handoff should include:

```json
{
  "run_id": "job_source_20260624_001",
  "source_profile": {},
  "acquisition_strategy": {},
  "normalized_records_file": "output/jobs.records.jsonl",
  "evidence_records_file": "output/jobs.evidence-records.jsonl",
  "run_log_file": "output/jobs.run-log.json",
  "run_manifest_file": "output/jobs.run-manifest.json",
  "report_file": "output/jobs.report.md",
  "lineage_status": "pass",
  "downstream_handoff": ["evidence_validation", "signal_card_builder"]
}
```

## Evidence Levels

| evidence_level | Meaning | Default review |
|---|---|---|
| `primary_source` | Public ATS API or official structured public source. | not_required unless fields are missing |
| `official_source` | Company-owned public careers page. | not_required or pending |
| `public_page` | Public detail/list page from a recruiting site. | pending when partial |
| `public_snippet` | Search/list snippet without full detail body. | pending |
| `public_source` | Public but weakly structured source. | pending |
| `blocked` | Source hit a boundary. | pending/block |

Never upgrade `public_snippet` into a strong downstream signal inside this skill.

## Record Lineage Fields

Every normalized record should be able to link to:

- `run_id`
- `source_id` when available
- `source_url`
- `job_url`
- `source_type`
- `parser_strategy`
- `collection_status`
- `evidence_id`
- `content_hash`
- `missing_fields`
- `human_review_required`
- `review_status`

If a field cannot be linked to public evidence, keep it `null` or add it to `missing_fields`.

## Manifest Checks

A run manifest passes when it records:

- input source profile or provisional source profile
- acquisition strategy and fallback attempts
- page/detail counts
- final record count
- evidence record count
- parser/adapter route
- blocked/partial source reasons
- compliance boundary
- downstream handoff targets
- files written

## Handoff Boundary

This skill can hand off to:

- Evidence Validation
- Signal Card Builder
- Cross-Signal Judgment
- Runtime Governance
- Storage/DB writer
- Product report generator

This skill must not perform those downstream jobs. It may provide hints such as `downstream_handoff`, `human_review_required`, and `review_status`.

## Lineage Failure Conditions

Mark `lineage_status: fail` or `warn` when:

- records lack source URLs
- a job URL cannot be traced to a public source
- parser strategy is unknown
- snippets are treated as full detail records
- private/candidate data appears in output
- evidence count does not match successful record count
- a downstream interpretation is present without evidence boundary
