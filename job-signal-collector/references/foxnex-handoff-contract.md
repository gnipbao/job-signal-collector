# FOXNEX Source Handoff Contract

Use this reference when Job Signal Collector hands source-layer output to the FOXNEX Signal Intelligence Skill System.

## Role In FOXNEX

Job Signal Collector owns only public job-source acquisition:

```text
Source Registry
  -> Job Signal Collector
  -> Normalized Public Job Records
  -> Evidence Records
  -> Source Run Manifest
  -> Downstream Skills
```

It does not replace Evidence Validation, Signal Card Builder, Cross-Signal Judgment, Runtime Governance, Storage/DB Writer, or Product Report Generator.

## Input Contract

The preferred input is a `Source Run Plan` shaped as the existing harvester config:

```json
{
  "runType": "source_collection",
  "collectionDimension": "company",
  "schemaVersion": "job_signal_v1.0",
  "limit": 10,
  "sourceProfiles": [
    {
      "source_id": "figure_ai_greenhouse",
      "company_id": "figure_ai",
      "company_name": "Figure AI",
      "sector": "embodied_ai",
      "source_url": "https://job-boards.greenhouse.io/figureai",
      "source_type": "greenhouse",
      "ats_platform": "greenhouse",
      "validation_status": "confirmed",
      "guard_status": "pass",
      "collector_allowed": true,
      "collection_strategy": "api",
      "parser_strategy": "greenhouse_api",
      "risk_level": "low",
      "evidence_allowed": "list_and_detail_public",
      "status": "active"
    }
  ]
}
```

Do not include DB write mode, storage target, staging approval, or downstream interpretation requirements in the source run plan.

## Output Files

For an output path such as `output/job-sources.json`, the collector should provide:

| File | FOXNEX layer | Consumer |
|---|---|---|
| `job-sources.json` | Source envelope | Runtime Governance / debug |
| `job-sources.records.jsonl` | Raw public job records | Raw Signal Pool |
| `job-sources.records.csv` | Inspection export | Human review |
| `job-sources.evidence-records.jsonl` | Evidence candidates | Evidence Validation |
| `job-sources.run-manifest.json` | Source run manifest | Runtime Governance / downstream router |
| `job-sources.run-log.json` | Execution log | Runtime Governance |
| `job-sources.report.md` | Human-readable source report | Operator |

Legacy scripts may also emit `job-signal-cards` or `job-diff` files. Treat them as compatibility artifacts only; downstream skills own those layers.

## Evidence Record

Evidence records are generated from normalized job records and preserve source boundaries:

```json
{
  "evidence_id": "evd_...",
  "schema_version": "evidence_record_v0.1",
  "run_id": "job_source_...",
  "signal_type": "job",
  "source_record_id": "jsr_...",
  "source_id": "figure_ai_greenhouse",
  "company_id": "figure_ai",
  "company_name": "Figure AI",
  "sector": "embodied_ai",
  "source_url": "https://...",
  "job_url": "https://...",
  "source_type": "greenhouse",
  "parser_strategy": "greenhouse_api",
  "evidence_level": "primary_source | official_source | public_page | public_snippet | public_source | blocked",
  "confidence_score": "high | medium | low",
  "evidence_status": "validated | needs_review | blocked",
  "content_hash": "sha1",
  "evidence_summary": "short source summary",
  "missing_fields": ["posted_at"],
  "collected_at": "datetime",
  "human_review_required": false,
  "review_status": "not_required | pending"
}
```

Rules:

- `primary_source`: public ATS API or stable official structured public source.
- `official_source`: company-owned public careers source.
- `public_page`: public scraped page from a recruiting platform.
- `public_snippet`: visible job card only; always lower confidence and review-gated.
- `blocked`: source branch stopped by a boundary.
- Never promote weak source evidence into a strong interpretation inside this skill.

## Source Run Manifest

The manifest should include:

- `run_id`
- `schema_versions`
- `source_profiles`
- `acquisition_strategy`
- `adapter_status`
- `parser_strategy`
- `record_count`
- `evidence_record_count`
- `partial_or_failed_sources`
- `lineage_status`
- `compliance_boundary`
- `output_files`
- `downstream_handoff`

## Downstream Handoff

Valid handoff targets:

- `evidence_validation`
- `signal_card_builder`
- `cross_signal_judgment`
- `runtime_governance`
- `storage_writer`
- `report_generator`

The source collector may recommend handoff targets, but must not execute them unless the user explicitly invokes the appropriate downstream skill.

## Governance Rules

- Public snippets, high-risk sources, failed required fields, blocked sources, and explicit `humanReviewRequired` config must set `human_review_required: true`.
- Cross-Signal Judgment can use low-confidence source records as weak evidence only after Evidence Validation.
- Trend claims require a downstream baseline/diff skill; this collector only preserves source records and evidence.
- This skill must not store credentials, cookies, private profiles, application forms, resumes, recruiter chats, candidate contact data, or private group material.
