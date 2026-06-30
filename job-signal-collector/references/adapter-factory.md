# Adapter Factory

Use this reference when a source needs a new platform route, parser, fallback, or site-specific handling.

## Purpose

Adapter Factory keeps parser growth controlled. It is not a product feature; it is the internal gate that decides whether a source-specific pattern should become a reusable adapter.

The MVP only needs three adapter states:

- `reused`: an existing route handled the source.
- `candidate`: a new route appears useful but is not promoted.
- `blocked`: the route requires login, captcha bypass, private data, or unsafe scaling.

## Adapter Candidate Packet

Before adding or promoting an adapter, capture:

```json
{
  "adapter_candidate_id": "greenhouse_embed_board",
  "source_id": "agility_robotics_greenhouse_embed",
  "platform": "greenhouse",
  "source_type": "embedded_job_board",
  "observed_pattern": "Company page embeds Greenhouse board token.",
  "first_route": "direct_http_embed_html",
  "fallback_route": "greenhouse_boards_api",
  "fixture_path": "tests/fixtures/agility_greenhouse_embed.html",
  "positive_signal": "Parsed title, job_url, location, department.",
  "failure_signal": "No job rows, loading shell, login/captcha, or missing stable URL.",
  "evidence_level": "list_level_only",
  "promotion_status": "candidate"
}
```

## Promotion Gate

Promote an adapter only when all checks pass:

- It works on at least one positive fixture or controlled source.
- It fails honestly on at least one negative or empty fixture.
- It preserves public-only boundaries.
- It emits normalized records with `source_url`, `job_url`, `title`, `source_type`, `parser_strategy`, `run_id`, and `schema_version`.
- It marks missing fields instead of fabricating them.
- It records evidence level and review status.
- It has a retry/fallback rule that does not increase scope blindly.

For MVP work, a candidate adapter can be described in the run report without creating code. Add code only when repeated collection needs it.

## Adapter Boundary

Adapters may:

- parse public list/detail content
- call public ATS APIs
- normalize source-specific fields
- classify partial/failed records
- produce parser warnings

Adapters must not:

- log in or reuse session cookies
- solve captcha or bypass anti-bot controls
- submit application forms
- collect candidate/resume/contact data
- write DB/Staging
- infer organization strategy or capability tags
- decide downstream signal strength

## Confirmed Direct Detail Route

Use `direct_http_job_detail` only for a company-owned public URL already confirmed as one job-detail page. The source profile must also set `page_kind: "job_detail"`. Runtime still requires `confirmed + pass + true`; script/style content is removed and contact emails are redacted from normalized records while the raw acquisition artifact remains available for evidence review. Optional literal `content_start` and `content_end` anchors isolate the job body on noisy static pages without adding a site-specific parser.

## When To Reuse Existing Routes

Prefer existing routes in this order:

1. Public ATS API or stable public JSON endpoint.
2. Known public job detail URLs.
3. Scoped Firecrawl scrape of public details.
4. Scoped Firecrawl search for indexed public detail URLs.
5. Direct HTTP for static public pages.
6. Crawlee public fallback when Firecrawl is blocked or insufficient.
7. Manual review candidate when automation is unsafe.

Do not create a new adapter when a source profile problem, URL redirect, or page budget issue is the real cause.

## Run Report Fields

When an adapter is involved, include:

- `adapter_status: reused | candidate | blocked | needs_review`
- `adapter_name`
- `parser_strategy`
- `fixture_or_sample`
- `positive_signal`
- `failure_signal`
- `promotion_condition`
- `rollback_condition`
