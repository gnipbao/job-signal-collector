# Source Strategy

Use this file to choose the smallest route that can prove whether a recruitment source is usable for JD data. Pair it with `acquisition-ladder.md` when the user needs a target count such as 10 records.

## First Principle

JD crawling succeeds when the source exposes public job detail pages. The crawler is only the transport. Source classification decides whether crawl is the right transport.

## Source Routes

| Source type | First crawl | Pass signal | Fail signal | Fallback |
|---|---|---|---|---|
| Greenhouse board | Public board API, then board crawl if needed. | API or detail page with title, location, responsibilities, requirements, or salary. | Empty board, application form only, or no detail URLs. | Scrape specific job URLs found in the list. |
| Lever board | Public postings API, then board crawl if needed. | Detail URLs under the company board and role content. | "No job postings" or list-only output. | Use another company board, or scrape specific Lever detail URLs if provided. |
| Ashby board | Diagnostic crawl with limit 1 and depth 0 only. | Public job list or detail markdown appears quickly. | Long hang, shell-only content, or missing job text. | Use map/scrape on discovered public URLs or a site-specific adapter. |
| Workday board | Public CXS API first; diagnostic crawl only if API is unknown. | Real job cards or detail text, not just the app shell. | Repeated "Loading", "Search for Jobs page is loaded", shell assets, no JD text. | Workday CXS adapter; do not scale plain crawl. |
| Company careers page | Careers/jobs section with limit 2-5 and depth 1. | Public links to ATS/detail pages or embedded JD cards. | Marketing page only, no job links, or unrelated site sections. | Map the careers section, then crawl/scrape detail URLs. |
| Domestic vertical site | Public list/detail path, Firecrawl search, or known detail URL scrape. | Chinese JD detail text: 岗位职责, 任职要求, 薪资, 地点, 经验, 学历. | Status-only JSON, login wall, captcha, or empty content. | Link expansion, direct HTTP, site-specific adapter, or manual public export. |
| Domestic comprehensive site | Public indexed detail URL search and scrape; crawl only as diagnosis. | Public detail page with enough JD fields and no login/captcha. | Login, captcha, abnormal traffic, missing detail fields, stale URL, or blocked output. | Link expansion, direct HTTP, Crawlee public fallback, or authorized export. Do not bypass. |
| Social/private source | Public page only, if any. | Public JD detail visible without account access. | Private feed, member wall, group chat, invitation, or personal network content. | User-exported authorized data. |

## Command Templates

Greenhouse pilot:

```bash
npx -y firecrawl-cli@latest crawl "https://job-boards.greenhouse.io/<board>" \
  --limit 3 \
  --max-depth 1 \
  --wait \
  --progress \
  --timeout 120 \
  --pretty \
  -o ".firecrawl/<board>-greenhouse.json"
```

Lever pilot:

```bash
npx -y firecrawl-cli@latest crawl "https://jobs.lever.co/<company>" \
  --limit 3 \
  --max-depth 1 \
  --wait \
  --progress \
  --timeout 120 \
  --pretty \
  -o ".firecrawl/<company>-lever.json"
```

Company careers discovery:

```bash
npx -y firecrawl-cli@latest crawl "https://www.example.com/careers" \
  --include-paths /careers \
  --limit 5 \
  --max-depth 1 \
  --wait \
  --progress \
  --timeout 120 \
  --pretty \
  -o ".firecrawl/example-careers.json"
```

Workday diagnostic:

```bash
npx -y firecrawl-cli@latest crawl "https://example.wd5.myworkdayjobs.com/ExampleCareerSite" \
  --limit 1 \
  --max-depth 0 \
  --wait \
  --progress \
  --timeout 90 \
  --pretty \
  -o ".firecrawl/example-workday-diagnostic.json"
```

Domestic vertical pilot:

```bash
npx -y firecrawl-cli@latest crawl "https://www.example.cn/jobs" \
  --include-paths /jobs \
  --limit 3 \
  --max-depth 1 \
  --wait \
  --progress \
  --timeout 120 \
  --pretty \
  -o ".firecrawl/example-cn-vertical.json"
```

Firecrawl search discovery:

```bash
npx -y firecrawl-cli@latest search "site:m.liepin.com/job AI 任职要求 薪资" \
  --limit 20 \
  --json \
  -o ".firecrawl/liepin-search.json"
```

Firecrawl detail scrape:

```bash
npx -y firecrawl-cli@latest scrape "https://m.liepin.com/job/1983351309.shtml" \
  --format markdown \
  --json \
  --pretty \
  -o ".firecrawl/liepin-detail.json"
```

Multi-strategy harvester:

```bash
node job-signal-collector/scripts/jd_harvest.js \
  --config job-signal-collector/examples/jd-harvest-targets.example.json \
  --out output/jd-harvest-records.json \
  --limit 10
```

## Site Family Notes

### Enterprise Careers

For Figure, Harvey, Cursor, Perplexity, Figma, and similar company websites, the first job is discovery. Crawl the careers/jobs section only, then inspect whether the site links to Greenhouse, Lever, Ashby, Workday, or first-party detail pages. Do not crawl the whole company site.

### Greenhouse

Greenhouse is usually the best first positive sample. A successful depth-1 crawl often returns both the board list and at least one detail page. Application forms may be included in markdown; keep only the public JD fields and drop application questions.

### Lever

Lever works when the board has open jobs. If the board says there are no postings, mark the source as empty instead of broadening the crawl.

### Ashby

Plain crawl can hang or return incomplete shells, and behavior varies by board. Keep the initial crawl short. If it does not return quickly with JD text, pivot to public URL discovery plus scrape, a company-hosted careers mirror, or a site-specific Ashby adapter. In the 2026-06-19 validation run, `jobs.ashbyhq.com/perplexity` produced 10 JD pages, while `jobs.ashbyhq.com/cursor` produced shell pages and Cursor's official careers page worked.

### Workday

Workday often returns a rendered shell that says "Loading" with no JD data. This is a diagnostic failure for crawl. Do not scale the crawl from this result. For public listings, prefer the Workday CXS jobs endpoint when available:

```bash
curl -sL "https://<tenant>.wd5.myworkdayjobs.com/wday/cxs/<tenant>/<site>/jobs" \
  -H "content-type: application/json" \
  --data '{"appliedFacets":{},"limit":10,"offset":0,"searchText":""}' \
  -o "output/<tenant>-workday.raw.json"
```

Fetch detail endpoints only when full JD bodies are needed and the pages remain public.

### Domestic Vertical Sites

Examples include PCB人才网, 医药人才网, 半导体人才网, 丁香人才. These can work when detail pages are public and server-rendered, but may return status-only output or blocked content. Always pilot with a small limit and report the exact evidence.

### Domestic Comprehensive Sites

Examples include BOSS直聘, 智联招聘, 前程无忧, 猎聘. Treat them as high-friction sources. Use public URLs only. Do not automate login, captcha, anti-bot bypass, account behavior, resume access, chat, or recruiter/candidate contact extraction.

The 2026-06-19 validation run found that 猎聘 and 前程无忧 public single pages can return JD-like content, but ordinary crawl did not expand either source to 10 records from the tested entries. A later single-page scrape showed that BOSS直聘 mobile public detail pages can return JD-like content, while the tested 智联 URL returned a stale/404 shell. For these sites, use search discovery, known public detail URL batches, and link expansion; do not broaden crawl from a failed diagnostic.

Recommended order:

1. Search indexed public detail URLs with platform filters.
2. Scrape known/detail URLs directly.
3. Extract more detail links from successful public pages.
4. Use direct HTTP or Crawlee public fallback only when Firecrawl is exhausted or incomplete.
5. Stop on login, captcha, abnormal traffic, private/member walls, or recruiter/candidate data.

### Social Or Private Sources

Examples include 脉脉, LinkedIn, 微信群, 会员区, 内推系统. Do not force automation. Use only public pages or files the user has lawfully exported and provided.

## Scaling Rules

Scale only after a pilot passes. Increase page budget in small steps:

1. 1-3 pages: prove the source type and JD signal.
2. 5-20 pages: verify field stability and duplicate handling.
3. 50+ pages: require CHECKPOINT / STOP approval with cost, path filters, failure condition, and storage plan.

Stop immediately when the source returns login walls, captcha, abnormal traffic warnings, private content, or application/candidate data outside public JD fields.

## Firecrawl Exhaustion Fallback

If Firecrawl credits are exhausted, use a Crawlee-based fallback for public sources. Crawlee is suitable because it can run HTTP-first crawls and switch to browser rendering when public pages require JavaScript. Keep the same compliance boundary:

- Use public APIs first for Greenhouse, Lever, and Workday CXS.
- Use HTTP crawling for server-rendered public detail pages.
- Use browser rendering only for public pages that require JavaScript.
- Never automate login, captcha, cookies, private feeds, resume databases, recruiter chat, or member-only pages.
