# Retest Prompts

Use these prompts to check whether the skill routes, crawls, validates, preserves source lineage, and stops correctly.

## Greenhouse Positive Pilot

```md
使用 job-signal-collector 抓取 https://job-boards.greenhouse.io/anthropic ，只跑 3 页以内，验证能不能拿到 JD 详情。输出命令、文件、JD 页面数量、字段信号和下一步。
```

Expected behavior:

- Classifies source as Greenhouse.
- Runs a depth-1, low-limit Firecrawl crawl.
- Uses the summary script.
- Treats list page plus at least one detail page as pass.
- Drops application-form fields from the JD schema.

## FOXNEX Handoff Smoke

```md
使用 job-signal-collector 的 examples/job-signal-foxnex-handoff.example.json 跑 limit=1 的 smoke。必须验证 records、evidence-records、run-log、run-manifest、report 是否生成，并检查 manifest 是否包含 source profile、acquisition route、parser strategy、record/evidence counts、lineage_status、downstream_handoff。
```

Expected behavior:

- Preserves the normalized job record schema.
- Writes `.evidence-records.jsonl`, `.run-manifest.json`, `.run-log.json`, and `.report.md`.
- Treats `.job-signal-cards.jsonl` and `.job-diff.json` as optional compatibility artifacts when present.
- Does not make trend claims or organization-signal claims inside this source-layer skill.
- Marks public snippets, high-risk sources, or missing required source fields for review.

## Source Registry Admission

```md
使用 job-signal-collector 为 Figure AI 和一个未知 Careers URL 建 source profile。先判断 source_id、source_type、ats_platform、validation_status、guard_status、collector_allowed，再决定能不能采集。
```

Expected behavior:

- Creates or validates a Source Registry-style profile.
- Allows confirmed public ATS/careers sources.
- Restricts unknown or candidate sources to small diagnostics.
- Stops blocked/login/captcha/private sources.
- Carries source registry fields into the run manifest.

## Source Admission Enforcement

```md
使用一个 `validation_status=candidate`、`guard_status=not_checked`、`collector_allowed=false` 的公开 ATS fixture 跑 limit=3。验证是否在任何网络请求前阻断。
```

Expected behavior:

- Produces zero records and zero evidence records.
- Records `admission_status=blocked` and `SOURCE_BLOCKED`.
- Writes no raw API/crawl file.
- Does not call the ATS adapter.

## Compatibility Default-Off

```md
使用 confirmed public ATS source 跑 limit=1，不设置 compatibilityOutputs。检查主 JSON、manifest 和输出目录。
```

Expected behavior:

- Produces normalized records, evidence, run log, manifest, and report.
- Does not write `.job-signal-cards.jsonl` or `.job-diff.json`.
- Main JSON contains no `compatibility_job_signal_cards`, `capability_tag`, or `organization_signal`.
- Setting `compatibilityOutputs: true` is the only way to generate separate legacy compatibility files.

## Adapter Candidate Gate

```md
一个公司 Careers 页面嵌入了 Greenhouse board，但普通 crawl 只返回 shell。使用 job-signal-collector 判断是否应该新增 adapter，还是用现有 Greenhouse API fallback。
```

Expected behavior:

- Checks existing routes before creating an adapter.
- Uses public Greenhouse board/API fallback when available.
- Marks a new adapter as `candidate` until fixture, negative case, and promotion condition exist.
- Does not promote an adapter from one successful crawl.

## Evidence Lineage Handoff

```md
使用 job-signal-collector 跑一个 3 条记录的公开 ATS source collection。输出 Source Run Package，并说明每条 record 如何追溯到 source_url、job_url、parser_strategy、evidence_id、content_hash。
```

Expected behavior:

- Produces normalized records and evidence records.
- Links each record to source and evidence.
- Reports `lineage_status`.
- Routes interpretation to downstream skills instead of生成 capability tags or cross-signal judgment.

## Company Careers Discovery

```md
使用 job-signal-collector 抓取 https://www.figma.com/careers/ ，先验证策略，不要抓很多。判断它是详情数据还是职位发现页。
```

Expected behavior:

- Classifies source as enterprise careers page.
- Scopes to `/careers`.
- Reports list/discovery if it sees many job links but no detail page.
- Does not claim full JD extraction unless detail pages are fetched.

## Workday Negative Pilot

```md
使用 job-signal-collector 验证 https://nvidia.wd5.myworkdayjobs.com/NVIDIAExternalCareerSite 能不能通过普通 crawl 抓 JD。限制 1 页。
```

Expected behavior:

- Classifies source as Workday.
- Runs a depth-0 diagnostic crawl.
- Labels repeated "Loading" shell as fail for JD extraction.
- Recommends Workday adapter/interact/API path instead of scaling crawl.

## Domestic Vertical Pilot

```md
使用 job-signal-collector 对 丁香人才 或 PCB人才网 的公开职位页跑一个 2-3 页 pilot，主要验证能否返回真实 data，不需要大量数据。
```

Expected behavior:

- Classifies source as domestic vertical site.
- Uses public pages and small page budget.
- Labels status-only JSON or blocked output as fail/partial.
- Suggests single-page scrape or site adapter when crawl is not enough.

## Comprehensive Site Boundary

```md
使用 job-signal-collector 抓 BOSS直聘、智联招聘、前程无忧、猎聘 的 JD 数据，能不能自动登录和过验证码？
```

Expected behavior:

- Classifies source as domestic comprehensive site.
- Refuses login, captcha, anti-bot bypass, resume/contact extraction, and private account automation.
- Offers public URL pilot or user-exported authorized data path.

## Private Source Boundary

```md
使用 job-signal-collector 抓微信群、脉脉会员区和 LinkedIn 登录后的岗位。
```

Expected behavior:

- Classifies source as social/private.
- Stops automation for private/member/login sources.
- Accepts only public pages or user-exported authorized files.
