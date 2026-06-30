# Public Platform Adapters

Use these adapter patterns before falling back to broad crawling. They are intended for public JD data only.

## ATS APIs

### Greenhouse

```bash
curl -sL "https://boards-api.greenhouse.io/v1/boards/<board>/jobs?content=true" \
  -o "output/<board>-greenhouse.raw.json"
```

Normalize `jobs[].title`, `jobs[].location.name`, `jobs[].departments[]`, `jobs[].absolute_url`, `jobs[].content`, and `jobs[].first_published`.

### Lever

```bash
curl -sL "https://api.lever.co/v0/postings/<slug>?mode=json" \
  -o "output/<slug>-lever.raw.json"
```

Normalize `text`, `categories.location`, `categories.team`, `categories.commitment`, `hostedUrl`, `descriptionPlain`, and `lists[]`.

### Workday CXS

```bash
curl -sL "https://<tenant>.wd5.myworkdayjobs.com/wday/cxs/<tenant>/<site>/jobs" \
  -H "content-type: application/json" \
  --data '{"appliedFacets":{},"limit":10,"offset":0,"searchText":""}' \
  -o "output/<tenant>-workday.raw.json"
```

Normalize `jobPostings[].title`, `locationsText`, `postedOn`, `externalPath`, and `bulletFields[]`. Fetch detail endpoints only when public detail bodies are required.

## Firecrawl Search And Scrape

Search is useful for stale or dynamic domestic recruiting sites where crawl expansion misses details.

```bash
npx -y firecrawl-cli@latest search "site:m.liepin.com/job AI 任职要求" \
  --limit 20 \
  --json \
  -o ".firecrawl/liepin-search.json"
```

Scrape detail URLs directly.

```bash
npx -y firecrawl-cli@latest scrape "https://m.liepin.com/job/1983351309.shtml" \
  --format markdown \
  --json \
  --pretty \
  -o ".firecrawl/liepin-detail.json"
```

Use small batches or one URL per output file for easier retries and traceability.

## Detail URL Filters

Use URL filters before scraping discovered links:

| Platform | Include pattern |
|---|---|
| 猎聘 | `liepin\\.com/job/\\d+\\.shtml` |
| BOSS直聘 | `zhipin\\.com/job_detail/` |
| 前程无忧 | `51job\\.com/.+` plus JD signal validation |
| 智联招聘 | `zhaopin\\.com/.+` plus strong JD validation |
| 医药人才网 | `jobmd\\.cn/work/\\d+` |
| Greenhouse | `job-boards\\.greenhouse\\.io/.+/jobs/` |
| Lever | `jobs\\.lever\\.co/.+/.+` |
| Ashby | `jobs\\.ashbyhq\\.com/.+/.+` |

Filters reduce noise but do not prove a page is a JD. Always validate the scraped markdown.

## Crawlee Fallback Shape

Use Crawlee only when Firecrawl credits are exhausted or Firecrawl cannot render a public page. Keep the crawler conservative:

- Use `CheerioCrawler` for server-rendered pages.
- Use `PlaywrightCrawler` only for public JavaScript-rendered pages.
- Set low concurrency and explicit URL allowlists.
- Stop on login walls, captcha, abnormal traffic, private/member content, or resume/contact data.
- Write raw markdown/text plus normalized records using `references/field-schema.md`.

## Recommended Order By Source

| Source | First | Then | Stop condition |
|---|---|---|---|
| Greenhouse/Lever/Workday | API | Detail scrape for missing bodies | Empty board or no public jobs |
| Ashby | Official board/company mirror | Search plus detail scrape | Shell-only or no public detail pages |
| Company careers | Careers section crawl | ATS/API or detail scrape | No public job links |
| 猎聘/前程无忧/BOSS/智联 | Search/detail scrape | Link expansion, direct HTTP, Crawlee public fallback | Login/captcha/private/member wall |
| Vertical job sites | Detail-path scrape | Link expansion, direct HTTP | Status-only, blocked, or private |

## 智联 Public List Snippets

智联招聘 public `jobdetail` URLs may return security verification. When detail pages are blocked but public `/zhaopin/<id>/` search pages expose job cards with title, salary, company, location, and description snippets, extract each visible job card as one lower-confidence record instead of pretending the whole search page is one JD.

Use this as a lower-confidence fallback:

- Keep `source_url` as the visible job card link.
- Keep `raw_markdown_path` as the search page that exposed the snippet.
- Set `parser_strategy` to a snippet-specific value such as `firecrawl_search_scrape_list_snippet`.
- Keep missing detail-only fields in `missing_fields`.
- Do not use snippet records when the user explicitly requires full detail-page JD bodies.
