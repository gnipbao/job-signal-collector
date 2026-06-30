# JD Acquisition Ladder

Use this ladder whenever the goal is to collect JD records, especially when a plain Firecrawl crawl returns list pages, shells, or too few records. The target is not "crawl succeeded"; the target is "public JD records were acquired and normalized".

## Boundary

Collect only public job description data. Do not automate login, captcha solving, account creation, member-only pages, recruiter chat, resume databases, private groups, cookies, or session reuse.

微信私域, 微信群, 会员区, 内推系统, and private exports are outside automated acquisition unless the user provides an authorized file.

## Success Definition

A source is successful when it produces the requested number of unique public job signal records, usually 10, each with the SRS MVP essentials:

- `run_id`
- `schema_version`
- `source_url`
- `job_url`
- `title`
- `source_type`
- `parser_strategy`
- `collection_status`

For detail-page records, prefer responsibilities, requirements, qualifications, benefits, or a sufficiently descriptive `description`. If fewer than the requested count is available, report the exact count and the exhausted strategies instead of broadening into unsafe collection.

## Strategy Levels

### L0: Known Public API

Use this first when the platform has a stable public endpoint.

- Greenhouse: board API.
- Lever: postings API.
- Workday: CXS jobs endpoint.
- Company-hosted JSON endpoints when visible from public careers pages.

This is the preferred route for ATS systems because it is cheaper, more stable, and easier to normalize than rendered crawling.

### L1: Official Careers Or ATS Mirror

Use the company careers/jobs page or official ATS board. Crawl only the jobs section and inspect outgoing links. If the official page links to Greenhouse, Lever, Ashby, Workday, or a company detail route, switch to the relevant adapter instead of crawling the whole site.

### L2: Firecrawl Map Or Search Discovery

Use Firecrawl map/search to discover public detail URLs when the entry URL is a landing page or search page. Good queries include:

- `site:<domain> "<company>" "岗位职责"`
- `site:<domain> "<keyword>" "任职要求"`
- `site:<domain> "/job/" "<keyword>"`
- `site:<ats-domain>/<board> jobs`

Discovery is not enough. Every discovered URL still needs detail-page validation.

### L3: Batch Scrape Known Detail URLs

If a platform blocks crawl expansion but public detail pages render, scrape known detail URLs directly. This worked better than crawl for public single pages on BOSS直聘, 前程无忧, and 猎聘 during validation.

Run scrape in small batches and dedupe by normalized URL. Treat a scrape as failed if it returns only a shell, 404, login wall, captcha, or unrelated landing page.

### L4: Link Expansion From Good Public Pages

When a good public detail or company page contains more job links, extract those links, filter them by platform-specific detail patterns, then scrape them as L3. This is often the practical path for domestic comprehensive sites because crawl may not follow dynamic links reliably.

### L5: Direct HTTP Fallback

Use direct HTTP for server-rendered pages or JSON endpoints when Firecrawl credits are exhausted or Firecrawl output is status-only. Keep the same field schema and block/private-page rules.

### L6: Crawlee Public Browser Fallback

If Firecrawl is exhausted and public pages require JavaScript, use a Crawlee crawler that starts HTTP-first and upgrades to Playwright only for public pages. Browser fallback is allowed only for publicly visible pages and must not solve captcha, reuse login cookies, or access private pages.

### L7: Authorized Export Or Stop

If all public strategies fail, ask for an authorized export or stop. Do not claim that a platform can be forced.

## Platform Routing

| Platform family | Preferred levels | Notes |
|---|---|---|
| Enterprise careers | L1, L0, L2, L3 | Start from the official careers page; follow ATS/detail links. |
| Greenhouse | L0 | Use board API when board slug is known. |
| Lever | L0 | Use postings API when company slug is known. |
| Ashby | L1, L2, L3 | Behavior varies by board; company mirrors may work better. |
| Workday | L0 | Use CXS endpoint; plain crawl commonly returns loading shells. |
| 猎聘 | L2, L3, L4 | Public detail pages can work; use search/detail expansion. |
| 前程无忧 | L2, L3, L4 | Company and detail pages may expose many public links. |
| BOSS直聘 | L2, L3 | Some public mobile detail pages scrape; do not automate login/chat. |
| 智联招聘 | L2, L3 | Validate URLs carefully; many indexed or stale URLs become 404/shell pages. |
| PCB/医药/半导体/丁香人才 | L2, L3, L4, L5 | Prefer public detail paths and site-specific filters. |
| LinkedIn/脉脉 | L2 public only, L7 | No login/member automation. |

## Attempt Log

Every acquisition run should preserve an attempt log with:

- level: `L0` through `L7`
- command or endpoint
- input URL/query
- output path
- records found
- failure reason, if any

This prevents retrying the same blocked crawl and makes it clear whether the 10-record target failed because of data absence, stale URLs, platform controls, or tool limits.
