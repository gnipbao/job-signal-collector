#!/usr/bin/env node

const fs = require("fs");
const path = require("path");

const files = process.argv.slice(2);

if (files.length === 0) {
  console.error("Usage: node job-signal-collector/scripts/summarize_firecrawl_crawl.js <crawl-json...>");
  process.exit(1);
}

const jdTerms = [
  /responsibilit/i,
  /requirement/i,
  /qualification/i,
  /what you'?ll do/i,
  /you may be a good fit/i,
  /about the role/i,
  /salary/i,
  /compensation/i,
  /岗位职责/,
  /工作职责/,
  /任职要求/,
  /职位要求/,
  /薪资/,
  /经验/,
  /学历/,
  /福利/,
];

const listTerms = [
  /open roles/i,
  /\b\d+\s+jobs?\b/i,
  /job openings/i,
  /search jobs/i,
  /职位列表/,
  /职位搜索/,
  /招聘职位/,
  /在招职位/,
  /所有职位/,
];

const blockTerms = [
  /captcha/i,
  /verify you are human/i,
  /access denied/i,
  /abnormal traffic/i,
  /access verification/i,
  /slide to complete the verification/i,
  /page not found/i,
  /404/,
  /验证码/,
  /访问受限/,
  /异常流量/,
  /滑块验证/,
  /页面不小心走丢/,
];

const loginWallTerms = [
  /please (log in|login|sign in)/i,
  /log in to continue/i,
  /sign in to continue/i,
  /login required/i,
  /sign in required/i,
  /请登录/,
  /需要登录/,
];

function readJson(file) {
  const text = fs.readFileSync(file, "utf8");
  return JSON.parse(text);
}

function getPageUrl(page) {
  const meta = page && page.metadata ? page.metadata : {};
  return meta.sourceURL || meta.url || meta.ogUrl || meta["og:url"] || null;
}

function getTitle(page) {
  const meta = page && page.metadata ? page.metadata : {};
  return meta.title || meta.ogTitle || meta["og:title"] || null;
}

function scoreTerms(markdown, patterns) {
  return patterns.reduce((count, pattern) => count + (pattern.test(markdown) ? 1 : 0), 0);
}

function classifyPage(page) {
  const markdown = String((page && page.markdown) || "");
  const url = getPageUrl(page);
  const title = getTitle(page);
  const firstHeading = (markdown.match(/^#\s+(.+)$/m) || [null, ""])[1];
  const titleText = `${title || ""} ${firstHeading || ""}`;
  const jdScore = scoreTerms(markdown, jdTerms);
  const listScore = scoreTerms(markdown, listTerms);
  const blockScore = scoreTerms(markdown, blockTerms);
  const loginWallScore = scoreTerms(markdown, loginWallTerms);
  const hasHeading = /^#\s+.+/m.test(markdown);
  const hasLocationLikeText = /\b(remote|hybrid|onsite|san francisco|new york|london|beijing|shanghai)\b/i.test(markdown) || /北京|上海|深圳|广州|杭州|远程|地点/.test(markdown);
  const isCareersLanding = /\b(careers at|careers|jobs at|open roles|join us)\b/i.test(titleText) && listScore > 0;
  const hasApplySignal = /apply for this job|submit application|申请职位|立即申请|投递简历/i.test(markdown);
  const hasDetailUrlSignal = /\/jobs?\/[a-z0-9-]+/i.test(url || "") || /\/positions?\//i.test(url || "") || /\/job-detail/i.test(url || "");
  const hasCompanyCareerDetailUrl =
    /\/careers\/[0-9a-f-]{12,}/i.test(url || "") ||
    /\/company\/careers\/[0-9a-f-]{12,}/i.test(url || "") ||
    (/\/careers\/[a-z0-9-]{3,}/i.test(url || "") && !/\b(careers at|careers)\b/i.test(titleText));
  const hasCnJobDetailUrl =
    /liepin\.com\/job\/\d+\.shtml/i.test(url || "") ||
    /zhipin\.com\/job_detail\//i.test(url || "") ||
    /jobs\.51job\.com\/(?!all\/co)[^/]+\/[^/]+\.html/i.test(url || "") ||
    /jobmd\.cn\/work\/\d+/i.test(url || "");
  const isLoadingShell = /\bLoading\b/i.test(markdown) && markdown.length < 2500 && jdScore === 0;
  const isStatusOnly = markdown.length === 0;

  let kind = "unknown";
  if (isStatusOnly) {
    kind = "status_only";
  } else if ((blockScore > 0 || loginWallScore > 0) && jdScore === 0 && listScore === 0) {
    kind = "blocked_or_login";
  } else if (isLoadingShell) {
    kind = "loading_shell";
  } else if (isCareersLanding) {
    kind = "list_or_discovery";
  } else if (hasCompanyCareerDetailUrl && jdScore >= 1 && markdown.length > 4000) {
    kind = "jd_detail";
  } else if (hasCnJobDetailUrl && jdScore >= 2 && markdown.length > 2500) {
    kind = "jd_detail";
  } else if (jdScore >= 3 && hasHeading && (hasLocationLikeText || hasApplySignal || hasDetailUrlSignal)) {
    kind = "jd_detail";
  } else if (listScore > 0) {
    kind = "list_or_discovery";
  }

  return {
    url,
    title,
    chars: markdown.length,
    kind,
    jdScore,
    listScore,
    blockScore,
    loginWallScore,
  };
}

function pagesFromFirecrawl(parsed) {
  if (Array.isArray(parsed.data)) return parsed.data;
  if (Array.isArray(parsed)) return parsed;
  if (parsed.markdown || parsed.metadata) return [parsed];
  if (parsed.url || parsed.content || parsed.title) {
    return [
      {
        markdown: parsed.markdown || parsed.content || "",
        metadata: {
          sourceURL: parsed.url,
          title: parsed.title,
        },
      },
    ];
  }
  return [];
}

function summarizeFile(file) {
  const parsed = readJson(file);
  const rawPages = pagesFromFirecrawl(parsed);
  const pages = rawPages.map(classifyPage);
  const counts = pages.reduce(
    (acc, page) => {
      acc[page.kind] = (acc[page.kind] || 0) + 1;
      return acc;
    },
    {}
  );

  const hasData = rawPages.length > 0;
  const hasJd = (counts.jd_detail || 0) > 0;
  const hasOnlyStatus = !hasData || pages.length === 0;
  const hasFailures = (counts.loading_shell || 0) > 0 || (counts.blocked_or_login || 0) > 0 || hasOnlyStatus;
  let verdict = "partial";
  if (hasJd) {
    verdict = "pass";
  } else if (hasFailures) {
    verdict = "fail";
  }

  return {
    file: path.relative(process.cwd(), file),
    status: parsed.status || null,
    completed: parsed.completed ?? null,
    total: parsed.total ?? null,
    creditsUsed: parsed.creditsUsed ?? null,
    hasData,
    pageCount: pages.length,
    counts,
    verdict,
    pages,
  };
}

const summaries = [];

for (const file of files) {
  try {
    summaries.push(summarizeFile(file));
  } catch (error) {
    summaries.push({
      file: path.relative(process.cwd(), file),
      verdict: "error",
      error: error.message,
    });
  }
}

console.log(JSON.stringify(summaries, null, 2));
