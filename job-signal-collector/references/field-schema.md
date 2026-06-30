# Job Signal Field Schema

Use this schema when converting public job content into normalized source-layer job records. This follows the source-collector MVP design. Keep missing fields as `null`; do not invent values.

## Normalized Job Record

| Field | Type | Required for MVP validation | Meaning |
|---|---|---:|---|
| `record_id` | string | yes | Stable generated record ID. |
| `source_id` | string/null | no | Stable Source Registry ID when available. |
| `company_id` | string | no | Company ID from source profile or normalized company name. May be missing in position-dimension searches. |
| `company_name` | string | no | Hiring company name. |
| `sector` | string | no | Company sector, industry, or research track. Prefer source profile value. |
| `source_url` | string | yes | Public source page, company board, ATS board, or platform search source. |
| `job_id` | string | no | Job ID parsed from URL/API when available. |
| `job_url` | string | yes | Public job detail URL or visible job-card URL. |
| `title` | string | yes | Job title. |
| `department` | string | no | Department, function, or team. |
| `location` | string | no | Job location or remote policy text. |
| `employment_type` | string | no | Full-time, intern, contractor, etc. |
| `workplace_type` | enum | yes | `onsite`, `remote`, `hybrid`, or `unknown`. |
| `posted_at` | datetime/null | no | Publish date when visible. |
| `updated_at` | datetime/null | no | Update date when visible. |
| `description` | string | no | Full JD body, job-card description, or normalized public content. Do not use a preview/summary field here. |
| `responsibilities` | string | no | Role responsibilities. |
| `requirements` | string | no | Required capabilities or conditions. |
| `qualifications` | string | no | Formal qualifications when separated from requirements. |
| `benefits` | string | no | Benefits or compensation text. |
| `source_type` | string | yes | Source family: `greenhouse`, `lever`, `workday`, `company_careers`, `domestic_vertical`, `domestic_comprehensive`, `static_html`, `custom`, etc. |
| `parser_strategy` | string | yes | Parser/adapter path used, such as `greenhouse_api`, `workday_cxs`, `firecrawl_search_scrape`. |
| `collection_status` | enum | yes | `success`, `partial_success`, or `failed`. |
| `evidence_level` | enum | no | `primary_source`, `official_source`, `public_page`, `public_snippet`, `public_source`, or `blocked`. |
| `missing_fields` | array | yes | Standard fields that were missing after normalization. |
| `collected_at` | datetime | yes | Collection timestamp. |
| `run_id` | string | yes | Collection run ID. |
| `schema_version` | string | yes | Schema version, default `job_signal_v1.0`. |

## Source Profile

Use source profiles for company-dimension collection and for configured position-dimension sources. Source profiles are the lightweight Source Registry unit for this MVP.

| Field | Meaning |
|---|---|
| `source_id` | Stable Source Registry ID. |
| `company_id` | Stable company ID. |
| `company_name` | Company name. |
| `sector` | Sector, industry, or research track. |
| `subsector` | Optional narrower sector segment. |
| `source_url` | Public careers, ATS, or platform URL. |
| `source_type` | Greenhouse, Lever, Workday, static HTML, custom, search scrape, etc. |
| `ats_platform` | ATS/platform name when relevant. |
| `source_priority` | `primary`, `secondary`, `fallback`, `candidate`, or `blocked`. |
| `validation_status` | `confirmed`, `candidate`, `needs_review`, `redirect_detected`, `blocked_by_guard`, or `unknown`. |
| `guard_status` | `pass`, `blocked`, `review_required`, or `not_checked`. |
| `collector_allowed` | `true`, `false`, or `diagnostic_only`. |
| `collection_strategy` | `api`, `html`, `browser`, or `manual_review`. |
| `risk_level` | `low`, `medium`, or `high`. |
| `status` | `active`, `inactive`, or `pending_review`. |
| `parser_strategy` | Adapter/parser name. |
| `evidence_allowed` | `list_level_only`, `list_and_detail_public`, `public_snippet_only`, or `false`. |
| `notes` | Human notes. |

## Run Log

Each run writes a JSON run log with:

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

## Evidence Record

Evidence records are generated beside normalized job records for FOXNEX Evidence Validation.

| Field | Type | Meaning |
|---|---|---|
| `evidence_id` | string | Stable evidence ID. |
| `schema_version` | string | Default `evidence_record_v0.1`. |
| `run_id` | string | Collection run ID. |
| `signal_type` | string | Always `job` for this skill. |
| `source_record_id` | string | Linked normalized job record ID. |
| `source_id` | string/null | Source Registry ID when available. |
| `company_id` | string/null | Company ID when known. |
| `company_name` | string/null | Company name when known. |
| `sector` | string/null | Sector or industry track. |
| `source_url` | string | Public source URL. |
| `job_url` | string | Public job URL or visible card URL. |
| `source_type` | string | Source family. |
| `parser_strategy` | string | Parser or acquisition route. |
| `evidence_level` | enum | `primary_source`, `official_source`, `public_page`, `public_snippet`, or `public_source`. |
| `confidence_score` | enum | `high`, `medium`, or `low`. |
| `evidence_status` | enum | `validated`, `needs_review`, or `blocked`. |
| `content_hash` | string | Hash of public JD content for change tracking. |
| `evidence_summary` | string | Short source summary. |
| `missing_fields` | array | Missing normalized fields. |
| `collected_at` | datetime | Collection timestamp. |
| `human_review_required` | boolean | Whether governance review is required. |
| `review_status` | enum | `not_required` or `pending`. |

## Downstream Job Signal Card

Job Signal Cards are downstream interpretation artifacts. They are not required for this source-collector MVP. Compatibility generation is disabled by default and requires `compatibilityOutputs: true`; even when enabled, cards stay in separate compatibility files rather than the default source-layer payload.

| Field | Type | Meaning |
|---|---|---|
| `signal_card_id` | string | Stable card ID. |
| `schema_version` | string | Default `job_signal_card_v0.1`. |
| `signal_type` | string | Always `job` for this skill. |
| `run_id` | string | Collection run ID. |
| `source_record_id` | string | Linked normalized job record ID. |
| `evidence_ids` | array | Linked evidence records. |
| `company_id` | string/null | Company ID when known. |
| `company_name` | string/null | Company name when known. |
| `sector` | string/null | Sector or industry track. |
| `job_title` | string | Job title. |
| `department` | string/null | Team, department, or function. |
| `location` | string/null | Location text. |
| `seniority_level` | string | Inferred level such as `senior`, `manager_or_lead`, or `ic_or_unknown`. |
| `function_area` | string | Deterministic function area, such as `deployment_field_engineering`. |
| `capability_tag` | array | Capability tags such as `simulation`, `field_deployment`, or `manufacturing_scale`. |
| `organization_signal` | array | Conservative organization-action hints. |
| `change_status` | enum | `added`, `unchanged`, or `new_without_baseline`. |
| `evidence_level` | string | Copied from Evidence Record. |
| `confidence_score` | enum | `high`, `medium`, or `low`. |
| `interpretation` | object | Evidence-bound hiring focus and caution fields. |
| `next_action` | string | Suggested downstream comparison action. |
| `human_review_required` | boolean | Whether review is required before strong judgment. |
| `review_status` | enum | `not_required` or `pending`. |
| `source_url` | string | Public source URL. |
| `job_url` | string | Public job URL. |
| `collected_at` | datetime | Collection timestamp. |

## Job Change Diff

Job Change Diff is a downstream trend artifact. It is not required for this source-collector MVP. It is written only when `compatibilityOutputs: true`; downstream skills must own any trend claim.

- `baseline_status`
- `current_record_count`
- `baseline_record_count`
- `added_count`
- `removed_count`
- `unchanged_count`
- `added_records`
- `removed_records`
- `density_by_function_area`
- `density_delta_by_function_area`

When no baseline is provided, the source collector must not claim新增/删除 trends.

## Run Manifest

The run manifest is the source-layer handoff envelope. It includes:

- subsystem name
- workflow stages
- schema versions
- source profile or provisional source profile
- acquisition strategy and fallback attempts
- adapter/parser route
- record and evidence counts
- lineage status
- downstream file contract
- compliance boundary
- whether human review is required

## Record Granularity

The SRS schema does not require a separate granularity field. If a platform blocks public detail pages but exposes public job-card summaries, preserve this difference through:

- `parser_strategy`: e.g. `firecrawl_search_scrape_list_snippet`
- `description`: public card text only
- `missing_fields`: usually includes detail-only fields such as `responsibilities`, `requirements`, `benefits`, `posted_at`

Do not use snippet records when the user explicitly requires full detail-page JD bodies.

## Minimum Job Signal

A record is usable when it has:

- `job_url`
- `title`
- `source_url`
- `source_type`
- `parser_strategy`
- `run_id`
- `schema_version`

For research-grade detail-page records, prefer at least one of:

- responsibilities
- requirements
- qualifications
- benefits
- a sufficiently descriptive `description`

## Data To Drop

Drop all of these even if they appear in raw content:

- Candidate name, email, phone, address, resume, cover letter, social profile, or demographic questions.
- Application-form questions and answer fields.
- Cookies, auth tokens, session identifiers, API keys, hidden form values, or account material.
- Recruiter chat messages, private member content, resume database records, or contact lists.

## Normalization Notes

- Keep original text for salary-like content inside `description` unless a later transform adds a dedicated compensation field.
- `description` should preserve the full available public body. Use separate preview fields internally if needed, but do not export truncated preview text as `description`.
- Preserve public source URLs for traceability.
- Deduplicate by `company_id + job_url`, then `company_id + job_id`, then `company_id + title + location + department`.
- Label uncertain or missing fields rather than guessing.
