# Validation Matrix 2026-06-19

This reference records a real validation run against the recruitment sources discussed with the user. Use it as evidence for routing and fallback decisions; do not treat it as a permanent guarantee because sites change.

## Passed 10-Record Targets

| Source | Working path | Method | Notes |
|---|---|---|---|
| Harvey careers | `https://www.harvey.ai/company#company-careers` | Firecrawl crawl limit 12 depth 1 | Produced 10 company-hosted JD pages. |
| Cursor careers | `https://www.cursor.com/careers` | Firecrawl crawl limit 12 depth 1 | Produced 10 company-hosted JD pages. |
| Perplexity Ashby | `https://jobs.ashbyhq.com/perplexity` | Firecrawl crawl limit 12 depth 1 | Produced 10 Ashby JD pages. |
| Greenhouse | Anthropic board | Public Greenhouse API | Produced 10 records with full content. |
| Lever | Field Nation board | Public Lever API | Produced 10 records with full content. |
| Workday | NVIDIA CXS endpoint | Public Workday CXS POST plus detail fetch | Produced 10 job listing records; the optimized harvester can fetch public CXS detail bodies for full JD text. |
| 猎聘 | `site:m.liepin.com/job AI 任职要求 薪资` | Firecrawl search plus detail scrape | Produced 10 public detail-page records after fixing Firecrawl search parsing. |
| BOSS直聘 | `site:m.zhipin.com/job_detail AI 招聘 经验 学历` | Firecrawl search plus detail scrape and link expansion | Produced 10 public detail-page records. Some candidate URLs still return non-JD pages and are filtered. |
| 前程无忧 | `site:jobs.51job.com AI 人工智能 职位描述 任职要求` | Firecrawl search plus detail scrape | Produced 10 public detail-page records after expanding the candidate pool and accepting short but strong JD pages. |
| 智联招聘 | `site:zhaopin.com/zhaopin AI 工程师 招聘信息` | Firecrawl search plus public list-snippet extraction | Produced 10 public `list_snippet` records from visible job cards. Public `jobdetail` pages may return security verification, so these are lower-confidence than full detail pages. |

## Partial Or Failed Targets

| Source | Tested path | Result | Recommended next route |
|---|---|---|---|
| Figure careers | `https://www.figure.ai/careers` | Discovery shell only, no 10 JD pages. | Search for a hidden API or ask for official source/export. |
| Perplexity hub careers | `https://www.perplexity.ai/hub/careers` | Location/list pages; use Ashby instead. | Route to `jobs.ashbyhq.com/perplexity`. |
| Cursor Ashby direct | `https://jobs.ashbyhq.com/cursor` | Shell pages under plain crawl. | Use Cursor official careers page or browser fallback. |
| 丁香人才 | JobMD list/detail URLs | 0 pages or no parseable detail text. | Site-specific adapter or authorized export. |
| PCB人才网 | `https://www.pcbjob.com/` | 208-character shell. | Site-specific adapter or authorized export. |
| 医药英才网 | `healthr.com` search results | News pages, not JD pages. | Find current job endpoint before crawling. |
| 半导体人才网 | `https://www.icjob.com/` | Firecrawl hung and was interrupted. | Short timeout diagnostic; do not scale without adapter. |
| 猎聘 | `m.liepin.com` detail | Single JD page works; crawl did not expand to 10. | Use search-result URL batch or site adapter, low rate. |
| 脉脉 | `https://maimai.cn/jobs` | 0 pages. | Public export only. |
| LinkedIn | public jobs search | Firecrawl reports site unsupported. | Public export or official API/partner path only. |
| 微信群/会员区/内推系统 | no public URL | Not attempted. | User-provided authorized export only. |

## Rules Learned

- Firecrawl credit was not the limiting factor; per-minute rate limiting was. Run crawls sequentially or in small batches.
- Company career pages may outperform ATS-hosted pages when the company mirrors ATS data into its own route.
- Workday plain crawl returning `Loading` is a failure. Use CXS POST for public listings.
- Ashby is inconsistent: some boards render enough for Firecrawl; others return shell pages. Validate each board.
- For Chinese comprehensive sites, do not scale from a failed single-page diagnostic. If one public detail page works, batch known detail URLs instead of broad crawling a search page.
- Firecrawl `scrape` can outperform `crawl` for BOSS直聘, 猎聘, and 前程无忧 public detail pages. Treat company pages as expansion seeds unless they contain one clear role.
- Social/private platforms remain out of automation scope unless the user provides authorized exported data.
