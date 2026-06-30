#!/usr/bin/env node

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");

const args = process.argv.slice(2);

function usage() {
  console.error(`Usage:
  node job-signal-collector/scripts/jd_harvest.js --config <targets.json> --out <records.json> [--limit 10] [--work-dir .firecrawl/harvest] [--run-id job_signal_...] [--baseline <previous-records.json>]

Target types:
  greenhouse        { "board": "anthropic", "company": "Anthropic" }
  lever             { "slug": "fieldnation", "company": "Field Nation" }
  workday           { "tenant": "nvidia", "site": "NVIDIAExternalCareerSite", "company": "NVIDIA", "host": "nvidia.wd5.myworkdayjobs.com" }
  search_scrape     { "query": "site:m.liepin.com/job AI 任职要求", "includeUrlRegex": "liepin\\\\.com/job/\\\\d+\\\\.shtml" }
  url_scrape        { "urls": ["https://..."], "includeUrlRegex": "..." }
  url_expand_scrape { "url": "https://...", "includeUrlRegex": "..." }
  direct_http       { "urls": ["https://..."], "includeUrlRegex": "..." }

Source admission:
  normal collection requires validation_status=confirmed, guard_status=pass, collector_allowed=true
  diagnostic_only forces limit=1; false or blocked states make no network request

Compatibility outputs:
  set "compatibilityOutputs": true in config to emit legacy signal-card and diff files
`);
  process.exit(1);
}

function getArg(name, fallback = null) {
  const idx = args.indexOf(name);
  if (idx === -1) return fallback;
  return args[idx + 1] || fallback;
}

function parseBooleanFlag(value, fallback = false) {
  if (value === undefined || value === null || value === "") return fallback;
  if (value === true || value === "true" || value === 1 || value === "1") return true;
  if (value === false || value === "false" || value === 0 || value === "0") return false;
  return fallback;
}

if (args.includes("--help") || args.includes("-h")) usage();

const configPath = getArg("--config");
const outPath = getArg("--out");
const limitOverride = getArg("--limit");
const workDirOverride = getArg("--work-dir");
const runIdOverride = getArg("--run-id");
const baselineOverride = getArg("--baseline");

if (!configPath || !outPath) usage();

const runStartedAt = new Date().toISOString();
const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
const globalLimit = Number(limitOverride || config.limit || 10);
const workDir = workDirOverride || config.workDir || ".firecrawl/harvest";
const requestDelayMs = Number(config.requestDelayMs ?? 6500);
const firecrawlDisabled = Boolean(config.firecrawlDisabled);
const outDir = path.dirname(outPath);
const schemaVersion = config.schemaVersion || "job_signal_v1.0";
const evidenceSchemaVersion = config.evidenceSchemaVersion || config.evidence_schema_version || "evidence_record_v0.1";
const signalCardSchemaVersion = config.signalCardSchemaVersion || config.signal_card_schema_version || "job_signal_card_v0.1";
const baselineFile = baselineOverride || config.baselineFile || config.baseline_file || config.previousRecordsFile || config.previous_records_file || null;
const writeMode = config.writeMode || config.write_mode || "files_only_no_db_no_staging";
const compatibilityOutputsEnabled = parseBooleanFlag(config.compatibilityOutputs ?? config.compatibility_outputs, false);
const defaultHumanReviewRequired = Boolean(config.humanReviewRequired ?? config.human_review_required ?? false);
const runId = runIdOverride || config.runId || buildRunId(config, runStartedAt);

fs.mkdirSync(workDir, { recursive: true });
if (outDir && outDir !== ".") fs.mkdirSync(outDir, { recursive: true });

const jdTerms = [
  /responsibilit/i,
  /requirement/i,
  /qualification/i,
  /what you'?ll do/i,
  /about the role/i,
  /职位描述/,
  /职位信息/,
  /岗位职责/,
  /工作职责/,
  /任职要求/,
  /职位要求/,
  /工作内容/,
  /薪资/,
  /经验/,
  /学历/,
  /福利/,
];

const blockTerms = [
  /captcha/i,
  /verify you are human/i,
  /access denied/i,
  /abnormal traffic/i,
  /access verification/i,
  /slide to complete the verification/i,
  /please (log in|login|sign in)/i,
  /sign in to continue/i,
  /login required/i,
  /404/i,
  /page not found/i,
  /页面不小心走丢/,
  /验证码/,
  /访问受限/,
  /异常流量/,
  /滑块验证/,
  /请登录/,
  /需要登录/,
];

const capabilityTaxonomy = [
  {
    tag: "controls",
    function_area: "robotics_controls",
    patterns: [/control(s)?\b/i, /motion control/i, /stability/i, /locomotion/i, /运动控制/, /控制算法/, /稳定性/],
    organization_signal: "strengthening_robotics_control_stack",
  },
  {
    tag: "manipulation",
    function_area: "robotics_manipulation",
    patterns: [/manipulation/i, /grasp/i, /dexterous/i, /robotic hand/i, /操作能力/, /抓取/, /灵巧手/],
    organization_signal: "strengthening_robotic_manipulation_capability",
  },
  {
    tag: "simulation",
    function_area: "simulation_data_loop",
    patterns: [/simulation/i, /sim-to-real/i, /simulator/i, /mujoco/i, /isaac sim/i, /仿真/, /模拟器/],
    organization_signal: "building_simulation_and_training_loop",
  },
  {
    tag: "teleoperation",
    function_area: "teleoperation",
    patterns: [/teleoperation/i, /\bteleop\b/i, /remote operation/i, /遥操作/, /远程操作/],
    organization_signal: "collecting_real_world_operation_data",
  },
  {
    tag: "autonomy_stack",
    function_area: "autonomy_software",
    patterns: [/autonom(y|ous)/i, /planning/i, /perception/i, /localization/i, /\bslam\b/i, /navigation/i, /自主/, /感知/, /规划/, /定位/, /导航/],
    organization_signal: "strengthening_autonomy_stack",
  },
  {
    tag: "robotics_ai",
    function_area: "robotics_ai",
    patterns: [/robotics?/i, /foundation model/i, /\bvlm\b/i, /\bllm\b/i, /机器人/, /具身智能/, /大模型/],
    organization_signal: "strengthening_ai_native_robotics_capability",
  },
  {
    tag: "manufacturing_scale",
    function_area: "manufacturing",
    patterns: [/manufactur/i, /production/i, /factory/i, /\bnpi\b/i, /yield/i, /量产/, /制造/, /工厂/, /生产导入/],
    organization_signal: "preparing_manufacturing_scale_up",
  },
  {
    tag: "field_deployment",
    function_area: "deployment_field_engineering",
    patterns: [/field/i, /deployment/i, /customer site/i, /site reliability/i, /onsite/i, /现场/, /部署/, /交付/, /客户现场/],
    organization_signal: "moving_toward_customer_deployment",
  },
  {
    tag: "safety_compliance",
    function_area: "safety_compliance",
    patterns: [/safety/i, /compliance/i, /certification/i, /regulatory/i, /安全/, /合规/, /认证/],
    organization_signal: "strengthening_real_world_risk_control",
  },
  {
    tag: "supply_chain",
    function_area: "supply_chain",
    patterns: [/supply chain/i, /procurement/i, /supplier/i, /logistics/i, /供应链/, /采购/, /供应商/, /物流/],
    organization_signal: "preparing_supply_chain_scale_up",
  },
  {
    tag: "commercial_gtm",
    function_area: "gtm_customer_success",
    patterns: [/sales/i, /account executive/i, /customer success/i, /solutions?/i, /business development/i, /\bgtm\b/i, /销售/, /客户成功/, /解决方案/, /商务拓展/],
    organization_signal: "strengthening_gtm_and_customer_success",
  },
  {
    tag: "ai_infra_data",
    function_area: "ai_infrastructure_data",
    patterns: [/data infrastructure/i, /data platform/i, /ml platform/i, /\bmlops\b/i, /data engineer/i, /数据平台/, /数据工程/, /基础设施/],
    organization_signal: "building_data_and_model_infrastructure",
  },
  {
    tag: "research",
    function_area: "research",
    patterns: [/research scientist/i, /\bscientist\b/i, /applied scientist/i, /研究科学家/, /算法研究/, /研究员/],
    organization_signal: "investing_in_research_capability",
  },
  {
    tag: "hardware_systems",
    function_area: "hardware_systems",
    patterns: [/hardware/i, /mechanical/i, /electrical/i, /firmware/i, /embedded/i, /mechatronics/i, /硬件/, /机械/, /电气/, /固件/, /嵌入式/, /机电/],
    organization_signal: "strengthening_physical_system_engineering",
  },
];

function clean(text) {
  return String(text || "")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanRecordText(text) {
  return clean(text)
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[redacted email]");
}

function short(text, len = 900) {
  return cleanRecordText(text).slice(0, len);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function slugify(value) {
  return String(value || "target")
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "target";
}

function rel(file) {
  return path.relative(process.cwd(), file);
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function writeJson(file, value) {
  const dir = path.dirname(file);
  if (dir && dir !== ".") fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2));
}

function compactTimestamp(iso) {
  return String(iso).replace(/[-:]/g, "").replace(/\..+$/, "").replace("T", "_").replace("Z", "");
}

function stableHash(value, len = 12) {
  return crypto.createHash("sha1").update(String(value || "")).digest("hex").slice(0, len);
}

function buildRunId(parsedConfig, startedAt) {
  const dimension = parsedConfig.collectionDimension || parsedConfig.collection_dimension || parsedConfig.mode || "source_collection";
  return `job_source_${compactTimestamp(startedAt)}_${slugify(dimension).slice(0, 32)}`;
}

function normalizeCollectionDimension(value) {
  const text = String(value || "").toLowerCase();
  if (["position", "role", "keyword", "职位", "岗位"].includes(text)) return "position";
  return "company";
}

function normalizeTargetConfig(target) {
  const sourceType = target.type || target.source_type || target.sourceType || "unknown";
  const companyName = target.company_name || target.companyName || target.company || null;
  const companyId = target.company_id || target.companyId || (companyName ? slugify(companyName) : null);
  const sourceUrl = target.source_url || target.sourceUrl || target.url || firstUrl(target.urls) || platformSourceUrl(target);
  const sourceId =
    target.source_id ||
    target.sourceId ||
    target.id ||
    companyId ||
    slugify([sourceType, target.board, target.slug, target.tenant, target.query, sourceUrl].filter(Boolean).join("-"));
  const collectionStrategy =
    target.collection_strategy ||
    target.collectionStrategy ||
    target.strategy ||
    inferCollectionStrategy(sourceType, target);

  return {
    ...target,
    id: target.id || sourceId,
    source_id: sourceId,
    type: sourceType,
    company: companyName || target.company || null,
    company_id: companyId,
    company_name: companyName,
    sector: target.sector || target.industry || null,
    industry: target.industry || target.sector || null,
    source_url: sourceUrl,
    source_type: target.source_type || target.sourceType || sourceType,
    ats_type: target.ats_type || target.atsType || inferAtsType(sourceType, target),
    ats_platform: target.ats_platform || target.atsPlatform || target.platform || inferAtsType(sourceType, target),
    source_priority: target.source_priority || target.sourcePriority || "primary",
    validation_status: target.validation_status || target.validationStatus || "unknown",
    guard_status: target.guard_status || target.guardStatus || "not_checked",
    collector_allowed: target.collector_allowed ?? target.collectorAllowed ?? "diagnostic_only",
    collection_strategy: collectionStrategy,
    risk_level: target.risk_level || target.riskLevel || inferRiskLevel(sourceType, target),
    status: target.status || "active",
    parser_strategy: target.parser_strategy || target.parserStrategy || inferParserStrategy(sourceType, target),
    evidence_allowed: target.evidence_allowed || target.evidenceAllowed || "list_and_detail_public",
    notes: target.notes || null,
    collection_dimension: normalizeCollectionDimension(target.collection_dimension || target.collectionDimension || config.collectionDimension || config.collection_dimension),
    target_role: target.target_role || target.targetRole || target.keyword || target.query || null,
  };
}

function firstUrl(urls) {
  return Array.isArray(urls) && urls.length > 0 ? urls[0] : null;
}

function platformSourceUrl(target) {
  if (target.board) return `https://job-boards.greenhouse.io/${target.board}`;
  if (target.slug) return `https://jobs.lever.co/${target.slug}`;
  if (target.tenant && target.site) {
    const host = target.host || `${target.tenant}.wd5.myworkdayjobs.com`;
    return `https://${host}/${target.site}`;
  }
  return null;
}

function inferAtsType(sourceType, target) {
  if (/greenhouse/i.test(sourceType)) return "Greenhouse";
  if (/lever/i.test(sourceType)) return "Lever";
  if (/workday/i.test(sourceType)) return "Workday";
  if (/ashby/i.test(sourceType) || /ashbyhq/i.test(target.source_url || target.url || "")) return "Ashby";
  return target.platform || null;
}

function inferParserStrategy(sourceType, target) {
  if (/greenhouse/i.test(sourceType)) return "greenhouse_api";
  if (/lever/i.test(sourceType)) return "lever_api";
  if (/workday/i.test(sourceType)) return "workday_cxs";
  if (/search_scrape/i.test(sourceType)) return "firecrawl_search_scrape";
  if (/url_expand_scrape/i.test(sourceType)) return "firecrawl_url_expand_scrape";
  if (/url_scrape/i.test(sourceType)) return "firecrawl_url_scrape";
  if (/direct_http/i.test(sourceType)) return "direct_http";
  return target.parser_strategy || target.parserStrategy || "custom";
}

function inferCollectionStrategy(sourceType, target) {
  if (/greenhouse|lever|workday/i.test(sourceType)) return "api";
  if (/search_scrape|url_scrape|url_expand_scrape/i.test(sourceType)) return "html";
  if (/direct_http/i.test(sourceType)) return "html";
  if (target.manual_review) return "manual_review";
  return "html";
}

function inferRiskLevel(sourceType, target) {
  if (target.risk_level || target.riskLevel) return target.risk_level || target.riskLevel;
  if (/greenhouse|lever|workday/i.test(sourceType)) return "low";
  if (/search_scrape|url_scrape|url_expand_scrape/i.test(sourceType)) return "medium";
  return "medium";
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      accept: "application/json",
      ...(options.headers || {}),
    },
  });
  const body = await response.text();
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText}: ${body.slice(0, 240)}`);
  }
  return JSON.parse(body);
}

async function fetchText(url) {
  const response = await fetch(url, {
    headers: {
      accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "user-agent": "Mozilla/5.0 public-jd-harvest/1.0",
    },
  });
  const body = await response.text();
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText}: ${body.slice(0, 180)}`);
  }
  return body;
}

function pageUrl(page) {
  const meta = page.metadata || {};
  return meta.sourceURL || meta.url || meta.ogUrl || meta["og:url"] || page.url || "";
}

function rawTitle(page) {
  const meta = page.metadata || {};
  const markdown = String(page.markdown || page.content || "");
  const heading = markdown.match(/^#\s+(.+)$/m)?.[1] || "";
  return clean(heading || meta.title || meta.ogTitle || meta["og:title"] || page.title || "");
}

function normalizeTitle(page) {
  let title = rawTitle(page)
    .replace(/^Job Application for\s+/i, "")
    .replace(/^Hiring:\s*/i, "")
    .replace(/\s+at\s+Anthropic$/i, "")
    .replace(/\s*-\s*Harvey$/i, "")
    .replace(/\s*[_-]\s*BOSS直聘.*$/i, "")
    .replace(/\s*[_-]\s*前程无忧.*$/i, "")
    .replace(/\s*[_-]\s*智联招聘.*$/i, "")
    .trim();

  title = title.replace(/^BOSS直聘\s*/i, "").trim();

  const bossInner = title.match(/「([^」]{2,90}?)招聘/);
  if (bossInner) title = clean(bossInner[1]);

  const quoted = title.match(/「([^」]{2,90})」/);
  if (quoted) title = clean(quoted[1]);

  if (/找工作，就上智联招聘|页面不小心走丢|page not found/i.test(title)) return "";
  if (/招聘信息|公司介绍|在招职位|官方招聘网站/.test(title) && !/工程师|经理|运营|销售|产品|算法|开发|设计|顾问|专员|总监|实习|主管/.test(title)) {
    return "";
  }

  return title.slice(0, 160);
}

function inferPlatform(url, target = {}) {
  if (target.platform) return target.platform;
  if (/greenhouse/i.test(url)) return "Greenhouse";
  if (/lever\.co/i.test(url)) return "Lever";
  if (/ashbyhq/i.test(url)) return "Ashby";
  if (/workdayjobs/i.test(url)) return "Workday";
  if (/zhipin\.com/i.test(url)) return "BOSS直聘";
  if (/liepin\.com/i.test(url)) return "猎聘";
  if (/51job\.com/i.test(url)) return "前程无忧";
  if (/zhaopin\.com/i.test(url)) return "智联招聘";
  if (/jobmd\.cn/i.test(url)) return "医药人才网";
  if (/pcbjob/i.test(url)) return "PCB人才网";
  if (/healthr/i.test(url)) return "医疗人才网";
  if (/linkedin\.com/i.test(url)) return "LinkedIn";
  if (/maimai\.cn/i.test(url)) return "脉脉";
  return target.source_type || "unknown";
}

function inferSourceType(platform, url, target = {}) {
  if (target.source_type) return target.source_type;
  if (/Greenhouse|Lever|Ashby|Workday/.test(platform)) return platform.toLowerCase();
  if (/BOSS直聘|智联招聘|前程无忧|猎聘/.test(platform)) return "domestic_comprehensive";
  if (/人才网|JobMD|医药|PCB|半导体|医疗/.test(platform)) return "domestic_vertical";
  if (/LinkedIn|脉脉/.test(platform)) return "social_private_public_only";
  if (/careers|jobs/i.test(url)) return "company_careers";
  return "unknown";
}

function inferCompany(url, title, target = {}) {
  if (target.company) return target.company;
  if (/anthropic/i.test(url) || /anthropic/i.test(title)) return "Anthropic";
  if (/harvey\.ai/i.test(url) || /harvey/i.test(title)) return "Harvey";
  if (/cursor\.com/i.test(url) || /ashbyhq\.com\/cursor/i.test(url) || /cursor/i.test(title)) return "Cursor";
  if (/figure\.ai/i.test(url) || /figure/i.test(title)) return "Figure";
  if (/perplexity/i.test(url) || /perplexity/i.test(title)) return "Perplexity";
  return null;
}

function inferLocation(markdown) {
  const lines = String(markdown || "")
    .split(/\n+/)
    .map((line) => clean(line))
    .filter(Boolean);

  for (const line of lines.slice(0, 90)) {
    if (/首页|搜索职位|消息|职位推荐|猜你喜欢|招聘·/.test(line)) continue;
    if (/^(Location|Office|地点|工作地点|城市|工作城市)[:：]/i.test(line)) {
      return clean(line.replace(/^(Location|Office|地点|工作地点|城市|工作城市)[:：]/i, "")).slice(0, 140);
    }
    if (/\b(Remote|Hybrid|Onsite|San Francisco|New York|London|Tokyo|Singapore|Sydney|EMEA|APJ|ANZ)\b/i.test(line) && line.length < 140) {
      return line;
    }
    if (/(北京|上海|深圳|广州|杭州|武汉|南京|成都|苏州|西安|远程|全国)/.test(line) && line.length < 140) {
      return line;
    }
  }
  return null;
}

function inferSalary(markdown) {
  const text = clean(markdown);
  const match = text.match(/(\d+(?:\.\d+)?\s*[kK万千]-\s*\d+(?:\.\d+)?\s*[kK万千](?:\s*[·xX]\s*\d+薪?)?|\d+(?:\.\d+)?-\d+(?:\.\d+)?万\/年|\$\s?\d[\d,]+(?:\s?-\s?\$?\d[\d,]+)?)/);
  return match ? match[1] : null;
}

function inferExperience(markdown) {
  const text = clean(markdown);
  const match = text.match(/(\d+\s*-\s*\d+\s*年经验|\d+\s*年以上经验|经验不限|应届|不限经验)/);
  return match ? match[1] : null;
}

function inferEducation(markdown) {
  const text = clean(markdown);
  const match = text.match(/(博士|硕士|本科|大专|中专|学历不限|不限学历)/);
  return match ? match[1] : null;
}

function scoreTerms(text, patterns) {
  return patterns.reduce((count, pattern) => count + (pattern.test(text) ? 1 : 0), 0);
}

function looksBlocked(markdown, title) {
  const text = `${title || ""}\n${markdown || ""}`;
  return scoreTerms(text, blockTerms) > 0 && scoreTerms(text, jdTerms) === 0;
}

function isConfirmedJobDetailTarget(target = {}) {
  return target.page_kind === "job_detail" &&
    String(target.validation_status || "").toLowerCase() === "confirmed" &&
    String(target.guard_status || "").toLowerCase() === "pass" &&
    normalizeCollectorAllowed(target.collector_allowed) === "true";
}

function isLikelyDetailUrl(url) {
  return /\/job\/\d+\.shtml/i.test(url) ||
    /\/job_detail\//i.test(url) ||
    /jobs\.51job\.com\/[^/]+\/\d+\.html/i.test(url) ||
    /\/jobs?\/[a-z0-9_-]+/i.test(url) ||
    /\/postings\//i.test(url) ||
    /\/work\/\d+/i.test(url) ||
    /\/company\/careers\/[0-9a-f-]{12,}/i.test(url) ||
    /\/careers\/[0-9a-f-]{12,}/i.test(url);
}

function normalizeMarkdownRecord(page, target, rawPath, strategy) {
  const markdown = String(page.markdown || page.content || "");
  const url = pageUrl(page);
  const title = normalizeTitle(page);
  if (!url || !title) return null;
  if (/zhaopin\.com\/zhaopin\//i.test(url)) return null;
  if (looksBlocked(markdown, title)) return null;

  const jdScore = scoreTerms(markdown, jdTerms);
  const textLength = clean(markdown).length;
  const hasDetailUrl = isLikelyDetailUrl(url);
  const hasApplyOrContext = /apply|申请|投递|职位|岗位|招聘|location|department|薪资|经验|学历/i.test(markdown);
  const confirmedJobDetail = isConfirmedJobDetailTarget(target);

  if (textLength < 700 && !(hasDetailUrl && jdScore >= 3 && textLength > 450) && !(confirmedJobDetail && textLength > 450)) return null;
  if (jdScore < 2 && !(hasDetailUrl && jdScore >= 1 && hasApplyOrContext) && !(confirmedJobDetail && hasApplyOrContext)) return null;

  const platform = inferPlatform(url, target);
  return {
    source_url: url,
    source_type: inferSourceType(platform, url, target),
    platform,
    company: inferCompany(url, title, target),
    title,
    location: inferLocation(markdown),
    department: null,
    salary: inferSalary(markdown),
    employment_type: null,
    experience: inferExperience(markdown),
    education: inferEducation(markdown),
    language: page.metadata?.language || target.language || null,
    raw_markdown_path: rawPath ? rel(rawPath) : null,
    fetched_at: runStartedAt,
    description: cleanRecordText(markdown),
    summary_text: short(markdown, 900),
    validation_source: `${strategy}:${target.id || target.type || "target"}`,
    record_granularity: "detail_page",
    fields_confidence: {
      title: "medium",
      location: inferLocation(markdown) ? "medium" : "missing",
      body: jdScore >= 3 ? "high" : "medium",
    },
  };
}

function extractListingRecords(page, target, rawPath, strategy) {
  const markdown = String(page.markdown || page.content || "");
  const url = pageUrl(page);
  const platform = inferPlatform(url, target);
  if (platform !== "智联招聘" || !/zhaopin\.com\/zhaopin\//i.test(url)) return [];

  const rawLines = markdown
    .split(/\n+/)
    .map((line) => String(line || "").trim())
    .filter(Boolean);

  const records = [];
  const jobLinkPattern = /^\[([^\]]{2,120})\]\((https?:\/\/(?:m\.)?zhaopin\.com\/(?:jobs|jobdetail)\/[^)]+)\)/i;

  for (let i = 0; i < rawLines.length && records.length < Number(target.listSnippetLimit || 10); i += 1) {
    const match = rawLines[i].match(jobLinkPattern);
    if (!match) continue;

    const title = clean(match[1]);
    const sourceUrl = normalizeUrl(match[2]);
    if (!title || /首页|登录|注册|招聘官网|智联招聘/.test(title)) continue;

    const segmentRaw = [];
    for (let j = i + 1; j < rawLines.length && segmentRaw.length < 35; j += 1) {
      if (jobLinkPattern.test(rawLines[j])) break;
      segmentRaw.push(rawLines[j]);
    }

    const segment = segmentRaw.map((line) => clean(line)).filter(Boolean);
    const summary = segment.join(" ");
    if (scoreTerms(summary, jdTerms) < 1 && !/岗位|职责|经验|本科|大专|硕士|薪|人工智能|机器学习|算法|开发|工程师/i.test(summary)) {
      continue;
    }

    const salary = segment.find((line) => /(\d+(?:\.\d+)?\s*-\s*\d+(?:\.\d+)?\s*[万千kK]|元|薪资面议)/.test(line)) || null;
    const experience = segment.find((line) => /(\d+\s*-\s*\d+\s*年|\d+\s*年以上|经验不限|无经验|不限经验)/.test(line)) || null;
    const education = segment.find((line) => /(博士|硕士|本科|大专|中专|学历不限|不限学历)/.test(line)) || null;
    const companyLine = segmentRaw.find((line) => /zhaopin\.com\/company\//i.test(line));
    const companyMatch = companyLine
      ? companyLine.match(/\[([^\]]+)\]\(https?:\/\/(?:m\.)?zhaopin\.com\/company\//i) ||
        companyLine.match(/^([^\]\(]{2,80})\]?\(https?:\/\/(?:m\.)?zhaopin\.com\/company\//i)
      : null;
    const company = companyMatch ? clean(companyMatch[1]) : null;
    const location = segment.find((line) =>
      /(北京|上海|深圳|广州|杭州|武汉|南京|成都|苏州|西安|重庆|天津|长沙|郑州|厦门|青岛|大连|沈阳|长春|济南|宁波)/.test(line) &&
      line.length <= 60 &&
      (!company || !line.includes(company)) &&
      !/岗位|职责|开发|算法|人工智能|机器学习|软件\/IT服务|有限公司|集团|科技|咨询|文化传媒/.test(line)
    ) || null;

    records.push({
      source_url: sourceUrl,
      source_type: "domestic_comprehensive",
      platform: "智联招聘",
      company,
      title,
      location,
      department: null,
      salary,
      employment_type: null,
      experience,
      education,
      language: page.metadata?.language || target.language || null,
      raw_markdown_path: rawPath ? rel(rawPath) : null,
      fetched_at: runStartedAt,
      description: summary,
      summary_text: short(summary, 900),
      validation_source: `${strategy}-list-snippet:${target.id || target.type || "target"}`,
      record_granularity: "list_snippet",
      fields_confidence: {
        title: "medium",
        location: location ? "medium" : "missing",
        body: "low",
      },
    });
  }

  return records;
}

function normalizeGreenhouse(raw, target, rawPath, limit) {
  return (raw.jobs || []).slice(0, limit).map((job) => ({
    source_url: job.absolute_url || null,
    source_type: "greenhouse",
    platform: "Greenhouse",
    company: job.company_name || target.company || null,
    title: job.title || null,
    location: job.location?.name || null,
    department: (job.departments || []).map((item) => item.name).filter(Boolean).join(", ") || null,
    salary: null,
    employment_type: null,
    experience: null,
    education: null,
    posted_at: job.first_published || null,
    language: null,
    raw_markdown_path: rel(rawPath),
    fetched_at: runStartedAt,
    description: clean(job.content),
    summary_text: short(job.content),
    validation_source: `L0-greenhouse:${target.board}`,
    fields_confidence: { title: "high", location: job.location?.name ? "high" : "missing", body: job.content ? "high" : "missing" },
  }));
}

function normalizeLever(raw, target, rawPath, limit) {
  const jobs = Array.isArray(raw) ? raw : [];
  return jobs.slice(0, limit).map((job) => ({
    source_url: job.hostedUrl || job.applyUrl || null,
    source_type: "lever",
    platform: "Lever",
    company: target.company || null,
    title: job.text || null,
    location: job.categories?.location || null,
    department: job.categories?.team || job.categories?.department || null,
    salary: null,
    employment_type: job.categories?.commitment || null,
    experience: null,
    education: null,
    posted_at: job.createdAt ? new Date(job.createdAt).toISOString() : null,
    language: null,
    raw_markdown_path: rel(rawPath),
    fetched_at: runStartedAt,
    description: clean([job.descriptionPlain, ...(job.lists || []).map((item) => `${item.text || ""} ${clean(item.content)}`)].join(" ")),
    summary_text: short([job.descriptionPlain, ...(job.lists || []).map((item) => `${item.text || ""} ${clean(item.content)}`)].join(" ")),
    validation_source: `L0-lever:${target.slug}`,
    fields_confidence: { title: "high", location: job.categories?.location ? "high" : "missing", body: job.descriptionPlain || job.lists?.length ? "high" : "missing" },
  }));
}

function normalizeWorkday(raw, target, rawPath, limit, detailsByExternalPath = {}) {
  const host = target.host || `${target.tenant}.wd5.myworkdayjobs.com`;
  return (raw.jobPostings || []).slice(0, limit).map((job) => ({
    source_url: detailsByExternalPath[job.externalPath]?.raw?.jobPostingInfo?.externalUrl || (job.externalPath ? `https://${host}/${target.site}${job.externalPath}` : null),
    source_type: "workday",
    platform: "Workday",
    company: target.company || null,
    title: detailsByExternalPath[job.externalPath]?.raw?.jobPostingInfo?.title || job.title || null,
    location: detailsByExternalPath[job.externalPath]?.raw?.jobPostingInfo?.location || job.locationsText || null,
    department: null,
    salary: null,
    employment_type: detailsByExternalPath[job.externalPath]?.raw?.jobPostingInfo?.timeType || null,
    experience: null,
    education: null,
    posted_at: detailsByExternalPath[job.externalPath]?.raw?.jobPostingInfo?.postedOn || job.postedOn || null,
    language: null,
    raw_markdown_path: rel(detailsByExternalPath[job.externalPath]?.file || rawPath),
    fetched_at: runStartedAt,
    description: clean(detailsByExternalPath[job.externalPath]?.raw?.jobPostingInfo?.jobDescription || [job.title, job.locationsText, job.postedOn, ...(job.bulletFields || [])].join(" ")),
    summary_text: short(detailsByExternalPath[job.externalPath]?.raw?.jobPostingInfo?.jobDescription || [job.title, job.locationsText, job.postedOn, ...(job.bulletFields || [])].join(" ")),
    validation_source: `L0-workday:${target.tenant}/${target.site}`,
    fields_confidence: {
      title: "high",
      location: (detailsByExternalPath[job.externalPath]?.raw?.jobPostingInfo?.location || job.locationsText) ? "high" : "missing",
      body: detailsByExternalPath[job.externalPath]?.raw?.jobPostingInfo?.jobDescription ? "high" : job.bulletFields?.length ? "medium" : "missing",
    },
  }));
}

function pagesFromFirecrawlJson(parsed) {
  if (Array.isArray(parsed)) return parsed;
  if (Array.isArray(parsed.data)) return parsed.data;
  if (parsed.markdown || parsed.metadata) return [parsed];
  if (parsed.url || parsed.content || parsed.title) {
    return [{ markdown: parsed.markdown || parsed.content || "", metadata: { sourceURL: parsed.url, title: parsed.title } }];
  }
  return [];
}

function searchUrlsFromJson(parsed, target) {
  const items = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed.data)
      ? parsed.data
      : Array.isArray(parsed.data?.web)
        ? parsed.data.web
        : Array.isArray(parsed.results)
          ? parsed.results
          : Array.isArray(parsed.web)
            ? parsed.web
            : [];
  const regex = target.includeUrlRegex ? new RegExp(target.includeUrlRegex, "i") : null;
  return dedupe(items
    .map((item) => item.url || item.link || item.sourceURL || item.metadata?.sourceURL || "")
    .filter(Boolean)
    .filter((url) => !regex || regex.test(url))
    .map(normalizeUrl)
    .filter(Boolean));
}

function normalizeUrl(url) {
  try {
    const parsed = new URL(url);
    parsed.hash = "";
    const removable = ["utm_source", "utm_medium", "utm_campaign", "spm", "from"];
    for (const key of removable) parsed.searchParams.delete(key);
    return parsed.toString();
  } catch {
    return "";
  }
}

function dedupe(values) {
  const seen = new Set();
  return values.filter((value) => {
    const key = typeof value === "string" ? value : value.source_url;
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function extractLinksFromMarkdown(markdown, target) {
  const text = String(markdown || "");
  const regex = target.includeUrlRegex ? new RegExp(target.includeUrlRegex, "i") : null;
  const candidates = new Set();
  const absolute = text.match(/https?:\/\/[^\s)\]"'<>]+/gi) || [];
  for (const url of absolute) candidates.add(url.replace(/[),.;]+$/g, ""));

  const markdownLinks = [...text.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)].map((match) => match[1]);
  for (const url of markdownLinks) candidates.add(url.replace(/[),.;]+$/g, ""));

  return [...candidates]
    .map(normalizeUrl)
    .filter(Boolean)
    .filter((url) => !regex || regex.test(url));
}

function runFirecrawl(kind, fcArgs, outputFile, attempts, target) {
  if (firecrawlDisabled || target.firecrawlDisabled) {
    attempts.push({ level: kind, target: target.id, command: "firecrawl disabled", output_file: rel(outputFile), records_found: 0, failure_reason: "firecrawl_disabled" });
    return false;
  }

  const command = { bin: "npx", args: ["-y", "firecrawl-cli@latest", ...fcArgs] };
  try {
    const stdout = execFileSync(command.bin, command.args, {
      cwd: process.cwd(),
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      timeout: Number(target.timeoutMs || config.timeoutMs || 180000),
    });
    attempts.push({ level: kind, target: target.id, command: [command.bin, ...command.args].join(" "), output_file: rel(outputFile), records_found: null, stdout: stdout.slice(-500) });
    return true;
  } catch (error) {
    const output = `${error.stdout || ""}\n${error.stderr || ""}\n${error.message || ""}`;
    let reason = "firecrawl_command_failed";
    if (/credit/i.test(output)) reason = "firecrawl_credits_exhausted";
    if (/rate limit|too many requests|429/i.test(output)) reason = "firecrawl_rate_limited";
    attempts.push({ level: kind, target: target.id, command: [command.bin, ...command.args].join(" "), output_file: rel(outputFile), records_found: 0, failure_reason: reason, stderr: output.slice(-900) });
    return false;
  }
}

async function scrapeUrls(urls, target, attempts, limit) {
  const records = [];
  const links = [];
  const maxUrls = Math.min(urls.length, Number(target.maxScrapeUrls || Math.max(limit * 3, limit)));

  for (let i = 0; i < maxUrls && records.length < limit; i += 1) {
    const url = urls[i];
    target.__scrapeFileCounter = (target.__scrapeFileCounter || 0) + 1;
    const outputFile = path.join(workDir, `${slugify(target.id || target.type)}-scrape-${String(target.__scrapeFileCounter).padStart(3, "0")}.json`);
    const beforeCount = records.length;
    const ok = runFirecrawl("L3-scrape", ["scrape", url, "--format", "markdown", "--json", "--pretty", "-o", outputFile], outputFile, attempts, target);
    if (!ok) {
      if (target.allowDirectHttp || config.allowDirectHttp) {
        const direct = await directHttpUrls([url], target, attempts, limit - records.length, `direct-fallback-${i + 1}`);
        records.push(...direct.records);
        links.push(...direct.links);
      }
      await sleep(requestDelayMs);
      continue;
    }

    try {
      const pages = pagesFromFirecrawlJson(readJson(outputFile));
      for (const page of pages) {
        const record = normalizeMarkdownRecord(page, target, outputFile, "L3-scrape");
        if (record) records.push(record);
        records.push(...extractListingRecords(page, target, outputFile, "L3-scrape"));
        links.push(...extractLinksFromMarkdown(page.markdown || page.content || "", target));
      }
      attempts.push({ level: "L3-scrape-parse", target: target.id, input_url: url, output_file: rel(outputFile), records_found: records.length - beforeCount });
    } catch (error) {
      attempts.push({ level: "L3-scrape-parse", target: target.id, input_url: url, output_file: rel(outputFile), records_found: 0, failure_reason: error.message });
    }

    if (i + 1 < maxUrls && records.length < limit) await sleep(Number(target.requestDelayMs ?? requestDelayMs));
  }

  return { records: dedupeRecords(records).slice(0, limit), links: dedupe(links) };
}

async function directHttpUrls(urls, target, attempts, limit, label = "direct-http") {
  const records = [];
  const links = [];
  const maxUrls = Math.min(urls.length, Number(target.maxDirectUrls || Math.max(limit * 2, limit)));

  for (let i = 0; i < maxUrls && records.length < limit; i += 1) {
    const url = urls[i];
    const outputFile = path.join(workDir, `${slugify(target.id || target.type)}-${slugify(label)}-${String(i + 1).padStart(2, "0")}.json`);
    try {
      const html = await fetchText(url);
      const page = {
        markdown: htmlToTextishMarkdown(html),
        metadata: { sourceURL: url, title: html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "" },
      };
      writeJson(outputFile, page);
      const recordPage = { ...page, markdown: selectConfiguredPageContent(page.markdown, target) };
      const record = normalizeMarkdownRecord(recordPage, target, outputFile, `L5-${label}`);
      if (record) records.push(record);
      links.push(...extractLinksFromMarkdown(html, target));
      attempts.push({ level: `L5-${label}`, target: target.id, input_url: url, output_file: rel(outputFile), records_found: record ? 1 : 0 });
    } catch (error) {
      attempts.push({ level: `L5-${label}`, target: target.id, input_url: url, output_file: rel(outputFile), records_found: 0, failure_reason: error.message });
    }
  }

  return { records: dedupeRecords(records).slice(0, limit), links: dedupe(links) };
}

function selectConfiguredPageContent(markdown, target = {}) {
  let selected = String(markdown || "");
  const startMarker = target.content_start || target.contentStart || null;
  const endMarker = target.content_end || target.contentEnd || null;

  if (startMarker) {
    const start = selected.indexOf(startMarker);
    if (start >= 0) selected = selected.slice(start);
  }
  if (endMarker) {
    const end = selected.indexOf(endMarker);
    if (end >= 0) selected = selected.slice(0, end);
  }
  return selected;
}

function htmlToTextishMarkdown(html) {
  return String(html || "")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|template|svg)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, "# $1\n")
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, "## $1\n")
    .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, "### $1\n")
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, "- $1\n")
    .replace(/<\/(p|div|section|article|main)>/gi, "\n")
    .replace(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, "[$2]($1)")
    .replace(/<[^>]*>/g, " ")
    .replace(/\n{3,}/g, "\n\n");
}

function dedupeRecords(records) {
  const seen = new Set();
  return records.filter((record) => {
    if (!record || !record.source_url || !record.title) return false;
    const key = normalizeUrl(record.source_url) || `${record.company}:${record.title}:${record.location}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function extractJobId(jobUrl) {
  const url = String(jobUrl || "");
  const patterns = [
    /\/jobs\/([A-Za-z0-9_-]+)/,
    /\/jobdetail\/([^/?#]+)/i,
    /\/job_detail\/([^/?#]+)/i,
    /\/job\/([^/?#]+)/i,
    /\/postings\/([^/?#]+)/i,
    /\/work\/(\d+)/i,
    /\/(\d{6,})\.html/i,
    /jobs\/([A-Z0-9]+J\d+)\.htm/i,
  ];
  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match) return match[1].replace(/\.shtml$/i, "");
  }
  return url ? stableHash(url, 16) : null;
}

function inferWorkplaceType(location, description) {
  const text = `${location || ""} ${description || ""}`;
  if (/office[- ]based|on[- ]site|onsite|现场办公|坐班/i.test(text)) return "onsite";
  if (/hybrid|混合办公/i.test(text)) return "hybrid";
  if (/remote|远程|居家办公/i.test(text)) return "remote";
  if (/onsite|现场|办公室|工作地址|工作地点/i.test(text)) return "onsite";
  return "unknown";
}

function extractKeywordSection(text, startPatterns, endPatterns = []) {
  const lines = String(text || "")
    .split(/\n+|(?=(?:岗位职责|工作职责|任职要求|职位要求|Qualifications|Requirements|Responsibilities|Benefits)[:：]?)/i)
    .map((line) => clean(line))
    .filter(Boolean);

  for (let i = 0; i < lines.length; i += 1) {
    if (!startPatterns.some((pattern) => pattern.test(lines[i]))) continue;
    const block = [lines[i]];
    for (let j = i + 1; j < lines.length && block.join(" ").length < 1200; j += 1) {
      if (endPatterns.some((pattern) => pattern.test(lines[j]))) break;
      block.push(lines[j]);
    }
    return block.join(" ").slice(0, 1200);
  }
  return null;
}

function recordMissingFields(record) {
  const schemaFields = [
    "record_id",
    "source_id",
    "company_id",
    "company_name",
    "sector",
    "source_url",
    "job_id",
    "job_url",
    "title",
    "department",
    "location",
    "employment_type",
    "workplace_type",
    "posted_at",
    "updated_at",
    "description",
    "responsibilities",
    "requirements",
    "qualifications",
    "benefits",
    "source_type",
    "parser_strategy",
    "collection_status",
    "evidence_level",
    "collected_at",
    "run_id",
    "schema_version",
  ];
  return schemaFields.filter((field) => record[field] === null || record[field] === undefined || record[field] === "");
}

function requiredMissingFields(record) {
  const required = [
    "record_id",
    "source_url",
    "job_url",
    "title",
    "source_type",
    "parser_strategy",
    "collection_status",
    "collected_at",
    "run_id",
    "schema_version",
  ];
  return required.filter((field) => record[field] === null || record[field] === undefined || record[field] === "");
}

function toJobSignalRecord(raw, target, result) {
  const jobUrl = raw.source_url || raw.job_url || null;
  const companyName = raw.company || target.company_name || target.company || null;
  const companyId = target.company_id || (companyName ? slugify(companyName) : null);
  const description = raw.description || raw.summary_text || null;
  const sourceUrl = target.source_url || raw.source_url || null;
  const record = {
    record_id: null,
    source_id: target.source_id || null,
    company_id: companyId,
    company_name: companyName,
    sector: target.sector || target.industry || null,
    source_url: sourceUrl,
    job_id: raw.job_id || extractJobId(jobUrl),
    job_url: jobUrl,
    title: raw.title || null,
    department: raw.department || null,
    location: raw.location || null,
    employment_type: raw.employment_type || null,
    workplace_type: raw.workplace_type || inferWorkplaceType(raw.location, description),
    posted_at: raw.posted_at || null,
    updated_at: raw.updated_at || null,
    description,
    responsibilities: raw.responsibilities || extractKeywordSection(description, [/responsibilit/i, /岗位职责/, /工作职责/, /工作内容/], [/requirement/i, /qualification/i, /任职要求/, /职位要求/, /福利/]),
    requirements: raw.requirements || extractKeywordSection(description, [/requirement/i, /任职要求/, /职位要求/], [/benefits/i, /福利/, /公司信息/, /温馨提示/, /安全提醒/, /职场助手/]),
    qualifications: raw.qualifications || extractKeywordSection(description, [/qualification/i, /任职资格/, /资格要求/], [/benefits/i, /福利/, /公司信息/, /温馨提示/, /安全提醒/, /职场助手/]),
    benefits: raw.benefits || extractKeywordSection(description, [/benefits/i, /福利/, /薪酬福利/], [/公司信息/, /工作地址/, /温馨提示/, /安全提醒/, /职场助手/]),
    source_type: target.source_type || raw.source_type || null,
    parser_strategy: target.parser_strategy || raw.validation_source || null,
    collection_status: raw.collection_status || "success",
    evidence_level: null,
    missing_fields: [],
    collected_at: raw.fetched_at || runStartedAt,
    run_id: result.run_id || runId,
    schema_version: schemaVersion,
  };
  record.evidence_level = inferEvidenceLevel(record, target);
  record.record_id = `jsr_${stableHash([record.company_id, record.job_url, record.title, record.location, record.run_id].join("|"), 20)}`;
  record.missing_fields = recordMissingFields(record);
  return record;
}

function dedupeJobSignalRecords(records) {
  const seen = new Set();
  const deduped = [];
  for (const record of records) {
    const key =
      (record.company_id && record.job_url && `${record.company_id}|url|${normalizeUrl(record.job_url)}`) ||
      (record.company_id && record.job_id && `${record.company_id}|id|${record.job_id}`) ||
      [record.company_id, record.title, record.location, record.department].filter(Boolean).join("|") ||
      record.record_id;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    deduped.push(record);
  }
  return deduped;
}

function validateJobSignalRecords(records) {
  const issues = [];
  const urlPattern = /^https?:\/\//i;
  const enums = {
    workplace_type: new Set(["onsite", "remote", "hybrid", "unknown"]),
    collection_status: new Set(["success", "partial_success", "failed"]),
  };

  records.forEach((record, index) => {
    for (const field of requiredMissingFields(record)) {
      issues.push({ index, record_id: record.record_id, code: "REQUIRED_FIELD_MISSING", field });
    }
    if (record.job_url && !urlPattern.test(record.job_url)) {
      issues.push({ index, record_id: record.record_id, code: "INVALID_JOB_URL", field: "job_url" });
    }
    if (record.source_url && !urlPattern.test(record.source_url)) {
      issues.push({ index, record_id: record.record_id, code: "INVALID_SOURCE_URL", field: "source_url" });
    }
    if (!enums.workplace_type.has(record.workplace_type)) {
      issues.push({ index, record_id: record.record_id, code: "INVALID_ENUM", field: "workplace_type" });
    }
    if (!enums.collection_status.has(record.collection_status)) {
      issues.push({ index, record_id: record.record_id, code: "INVALID_ENUM", field: "collection_status" });
    }
    if (!record.description || clean(record.description).length < 40) {
      issues.push({ index, record_id: record.record_id, code: "EMPTY_CONTENT", field: "description" });
    }
  });

  const status = issues.some((issue) => issue.code === "REQUIRED_FIELD_MISSING" && ["record_id", "job_url", "title"].includes(issue.field))
    ? "fail"
    : issues.length > 0
      ? "warn"
      : "pass";

  return { status, issue_count: issues.length, issues };
}

function textForSignal(record) {
  return clean([
    record.title,
    record.department,
    record.location,
    record.description,
    record.responsibilities,
    record.requirements,
    record.qualifications,
    record.benefits,
  ].filter(Boolean).join(" "));
}

function primaryTextForSignal(record) {
  return clean([record.title, record.department].filter(Boolean).join(" "));
}

function isCommercialRole(record) {
  return /account executive|sales|customer success|solutions?|business development|\bgtm\b|marketing|marketer|市场|销售|客户成功|解决方案|商务拓展/i.test(primaryTextForSignal(record));
}

function detectCapabilityMatches(record) {
  const primaryText = primaryTextForSignal(record);
  const text = textForSignal(record);
  const commercialRole = isCommercialRole(record);
  const matches = [];
  const commercialItem = capabilityTaxonomy.find((item) => item.tag === "commercial_gtm");
  for (const item of capabilityTaxonomy) {
    const primaryHit = item.patterns.some((pattern) => pattern.test(primaryText));
    const bodyHit = item.patterns.some((pattern) => pattern.test(text));
    if (primaryHit || (!commercialRole && bodyHit)) matches.push(item);
  }
  if (commercialRole && commercialItem && !matches.some((item) => item.tag === commercialItem.tag)) {
    matches.unshift(commercialItem);
  }
  const seen = new Set();
  return matches.filter((item) => {
    if (seen.has(item.tag)) return false;
    seen.add(item.tag);
    return true;
  });
}

function detectCapabilityTags(record) {
  const tags = detectCapabilityMatches(record).map((item) => item.tag);
  if (tags.length > 0) return [...new Set(tags)];
  const text = textForSignal(record);
  if (/engineer|工程师|developer|开发/i.test(text)) return ["general_engineering"];
  if (/product|产品/i.test(text)) return ["product"];
  if (/sales|销售|business/i.test(text)) return ["commercial_gtm"];
  return ["general_hiring_signal"];
}

function inferFunctionArea(record) {
  const matches = detectCapabilityMatches(record);
  if (matches.length > 0) return matches[0].function_area;
  const text = textForSignal(record);
  const primaryText = primaryTextForSignal(record);
  if (/marketing|marketer|市场/i.test(primaryText)) return "gtm_customer_success";
  if (/product/i.test(primaryText) && !/technical|engineer|developer|robotics?|hardware|software|技术|工程|机器人|硬件|软件/i.test(primaryText)) return "product";
  if (/engineer|工程师|developer|开发/i.test(text)) return "engineering";
  if (/product|产品/i.test(text)) return "product";
  if (/sales|销售|business|客户/i.test(text)) return "gtm_customer_success";
  if (/operation|运营/i.test(text)) return "operations";
  return "unknown";
}

function inferSeniorityLevel(record) {
  const text = primaryTextForSignal(record);
  if (/\b(vp|vice president|chief|cxo|cto|cro|coo|cfo)\b|副总裁|首席/i.test(text)) return "vp_or_cxo";
  if (/director|head of|负责人|总监/i.test(text)) return "director_or_head";
  if (/manager|lead|主管|经理|负责人/i.test(text)) return "manager_or_lead";
  if (/principal|staff|architect|首席工程师|架构师/i.test(text)) return "principal_or_staff";
  if (/senior|sr\.|高级|资深/i.test(text)) return "senior";
  if (/intern|实习/i.test(text)) return "intern";
  return "ic_or_unknown";
}

function inferOrganizationSignals(record) {
  const signals = detectCapabilityMatches(record).map((item) => item.organization_signal);
  if (signals.length > 0) return [...new Set(signals)];
  const area = inferFunctionArea(record);
  if (area === "engineering") return ["expanding_engineering_capacity"];
  if (area === "product") return ["strengthening_product_execution"];
  if (area === "operations") return ["strengthening_operational_execution"];
  if (area === "gtm_customer_success") return ["strengthening_gtm_and_customer_success"];
  return ["general_headcount_signal"];
}

function inferEvidenceLevel(record, profile = {}) {
  const parser = String(record.parser_strategy || profile.parser_strategy || "");
  const source = String(record.source_type || profile.source_type || "");
  if (/snippet/i.test(parser)) return "public_snippet";
  if (/greenhouse|lever|workday|ashby/i.test(source) || /api|cxs/i.test(parser)) return "primary_source";
  if (/company_careers|official/i.test(source)) return "official_source";
  if (/domestic|search|scrape|direct_http/i.test(source) || /firecrawl|direct/i.test(parser)) return "public_page";
  return "public_source";
}

function inferConfidenceScore(record, evidenceLevel) {
  const descriptionLength = clean(record.description).length;
  if (evidenceLevel === "primary_source" && descriptionLength >= 300) return "high";
  if (evidenceLevel === "official_source" && descriptionLength >= 300) return "high";
  if (evidenceLevel === "public_snippet") return "low";
  if (descriptionLength >= 120 && requiredMissingFields(record).length === 0) return "medium";
  return "low";
}

function profileForRecord(record, targetResults) {
  return targetResults.find((target) =>
    (target.company_id && target.company_id === record.company_id) ||
    (target.company_name && target.company_name === record.company_name) ||
    (target.source_url && target.source_url === record.source_url)
  )?.source_profile || {};
}

function requiresHumanReview(record, evidenceLevel, profile = {}) {
  if (defaultHumanReviewRequired) return true;
  if (profile.human_review_required || profile.humanReviewRequired) return true;
  if (profile.risk_level === "high") return true;
  if (evidenceLevel === "public_snippet") return true;
  if (record.collection_status !== "success") return true;
  if (requiredMissingFields(record).length > 0) return true;
  return false;
}

function buildEvidenceRecords(records, targetResults) {
  return records.map((record) => {
    const profile = profileForRecord(record, targetResults);
    const evidenceLevel = inferEvidenceLevel(record, profile);
    const humanReviewRequired = requiresHumanReview(record, evidenceLevel, profile);
    return {
      evidence_id: `evd_${stableHash([record.record_id, record.job_url, record.run_id].join("|"), 20)}`,
      schema_version: evidenceSchemaVersion,
      run_id: record.run_id,
      signal_type: "job",
      source_record_id: record.record_id,
      source_id: record.source_id || profile.source_id || null,
      company_id: record.company_id,
      company_name: record.company_name,
      sector: record.sector,
      source_url: record.source_url,
      job_url: record.job_url,
      source_type: record.source_type,
      parser_strategy: record.parser_strategy,
      evidence_level: evidenceLevel,
      confidence_score: inferConfidenceScore(record, evidenceLevel),
      evidence_status: record.collection_status === "success" ? "validated" : "needs_review",
      content_hash: stableHash(record.description || record.job_url || record.title, 40),
      evidence_summary: short([record.title, record.company_name, record.location, record.department].filter(Boolean).join(" | "), 240),
      missing_fields: record.missing_fields || [],
      collected_at: record.collected_at,
      human_review_required: humanReviewRequired,
      review_status: humanReviewRequired ? "pending" : "not_required",
    };
  });
}

function nextActionForCard(functionArea, organizationSignals) {
  const joined = `${functionArea} ${organizationSignals.join(" ")}`;
  if (/deployment|field|manufacturing|supply_chain/.test(joined)) return "compare_with_industry_deployment_customer_and_manufacturing_signals";
  if (/robotics|autonomy|simulation|teleoperation|controls|manipulation/.test(joined)) return "compare_with_product_technical_route_and_research_signals";
  if (/gtm|customer|commercial/.test(joined)) return "compare_with_customer_revenue_and_partnership_signals";
  return "monitor_next_run_and_compare_with_industry_or_talent_signals";
}

function buildJobSignalCards(records, evidenceRecords, changeByRecordId) {
  const evidenceByRecordId = new Map(evidenceRecords.map((evidence) => [evidence.source_record_id, evidence]));
  return records.map((record) => {
    const evidence = evidenceByRecordId.get(record.record_id);
    const functionArea = inferFunctionArea(record);
    const capabilityTags = detectCapabilityTags(record);
    const organizationSignals = inferOrganizationSignals(record);
    const confidenceScore = evidence?.confidence_score || inferConfidenceScore(record, "public_source");
    const changeStatus = changeByRecordId.get(record.record_id) || "new_without_baseline";
    return {
      signal_card_id: `jsc_${stableHash([record.record_id, record.run_id, signalCardSchemaVersion].join("|"), 20)}`,
      schema_version: signalCardSchemaVersion,
      signal_type: "job",
      run_id: record.run_id,
      source_record_id: record.record_id,
      evidence_ids: evidence ? [evidence.evidence_id] : [],
      company_id: record.company_id,
      company_name: record.company_name,
      sector: record.sector,
      job_title: record.title,
      department: record.department,
      location: record.location,
      seniority_level: inferSeniorityLevel(record),
      function_area: functionArea,
      capability_tag: capabilityTags,
      organization_signal: organizationSignals,
      change_status: changeStatus,
      evidence_level: evidence?.evidence_level || "public_source",
      confidence_score: confidenceScore,
      interpretation: {
        organization_capability_signal: organizationSignals.join("; "),
        hiring_focus: capabilityTags.join(", "),
        caution: confidenceScore === "low" ? "low-confidence signal; use for staging or review before cross-signal judgment" : null,
      },
      next_action: nextActionForCard(functionArea, organizationSignals),
      human_review_required: evidence?.human_review_required || false,
      review_status: evidence?.review_status || "not_required",
      source_url: record.source_url,
      job_url: record.job_url,
      collected_at: record.collected_at,
    };
  });
}

function recordKey(record) {
  const company = record.company_id || record.company_name || "unknown_company";
  if (record.job_url) return `${company}|url|${normalizeUrl(record.job_url)}`;
  if (record.job_id) return `${company}|id|${record.job_id}`;
  return [company, record.title, record.location, record.department].filter(Boolean).join("|");
}

function recordsFromPayload(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload.records)) return payload.records;
  if (Array.isArray(payload.data)) return payload.data;
  return [];
}

function loadBaselineRecords() {
  if (!baselineFile) return { file: null, records: [], status: "not_configured", error: null };
  try {
    const payload = readJson(baselineFile);
    return { file: baselineFile, records: recordsFromPayload(payload), status: "loaded", error: null };
  } catch (error) {
    return { file: baselineFile, records: [], status: "missing_or_unreadable", error: error.message };
  }
}

function countBy(records, selector) {
  const counts = {};
  for (const record of records) {
    const key = selector(record) || "unknown";
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

function densityDelta(currentCounts, baselineCounts) {
  const keys = [...new Set([...Object.keys(currentCounts), ...Object.keys(baselineCounts)])].sort();
  return keys.map((key) => ({
    key,
    current_count: currentCounts[key] || 0,
    baseline_count: baselineCounts[key] || 0,
    delta: (currentCounts[key] || 0) - (baselineCounts[key] || 0),
  }));
}

function compactRecordForDiff(record) {
  return {
    record_id: record.record_id || null,
    company_id: record.company_id || null,
    company_name: record.company_name || null,
    title: record.title || null,
    job_url: record.job_url || null,
    location: record.location || null,
    department: record.department || null,
    function_area: inferFunctionArea(record),
    capability_tag: detectCapabilityTags(record),
  };
}

function buildJobDiff(records, baselineContext) {
  const changeByRecordId = new Map();
  if (baselineContext.status !== "loaded") {
    for (const record of records) changeByRecordId.set(record.record_id, "new_without_baseline");
    const currentFunctionCounts = countBy(records, inferFunctionArea);
    return {
      changeByRecordId,
      publicDiff: {
        baseline_file: baselineContext.file ? rel(baselineContext.file) : null,
        baseline_status: baselineContext.status,
        baseline_error: baselineContext.error,
        current_record_count: records.length,
        baseline_record_count: 0,
        new_without_baseline_count: records.length,
        added_count: null,
        removed_count: null,
        unchanged_count: null,
        added_records: [],
        removed_records: [],
        density_by_function_area: currentFunctionCounts,
        density_delta_by_function_area: [],
      },
    };
  }

  const baselineByKey = new Map();
  for (const record of baselineContext.records) {
    const key = recordKey(record);
    if (key) baselineByKey.set(key, record);
  }

  const currentByKey = new Map();
  for (const record of records) {
    const key = recordKey(record);
    if (key) currentByKey.set(key, record);
  }

  const added = [];
  const unchanged = [];
  for (const [key, record] of currentByKey.entries()) {
    if (baselineByKey.has(key)) {
      unchanged.push(record);
      changeByRecordId.set(record.record_id, "unchanged");
    } else {
      added.push(record);
      changeByRecordId.set(record.record_id, "added");
    }
  }

  const removed = [];
  for (const [key, record] of baselineByKey.entries()) {
    if (!currentByKey.has(key)) removed.push(record);
  }

  const currentFunctionCounts = countBy(records, inferFunctionArea);
  const baselineFunctionCounts = countBy(baselineContext.records, inferFunctionArea);

  return {
    changeByRecordId,
    publicDiff: {
      baseline_file: rel(baselineContext.file),
      baseline_status: baselineContext.status,
      baseline_error: null,
      current_record_count: records.length,
      baseline_record_count: baselineContext.records.length,
      new_without_baseline_count: 0,
      added_count: added.length,
      removed_count: removed.length,
      unchanged_count: unchanged.length,
      added_records: added.slice(0, 100).map(compactRecordForDiff),
      removed_records: removed.slice(0, 100).map(compactRecordForDiff),
      density_by_function_area: currentFunctionCounts,
      density_delta_by_function_area: densityDelta(currentFunctionCounts, baselineFunctionCounts),
    },
  };
}

function buildRunManifest(payload, evidenceRecords, signalCards, jobDiff, outputFiles) {
  const lineageStatus =
    payload.record_count === 0
      ? "warn"
      : evidenceRecords.length >= payload.record_count && evidenceRecords.every((evidence) => evidence.source_url && evidence.job_url && evidence.parser_strategy)
        ? "pass"
        : "warn";
  const sourceProfiles = payload.targets.map((target) => ({
    source_id: target.source_profile?.source_id || target.target || null,
    company_id: target.company_id || null,
    company_name: target.company_name || null,
    sector: target.sector || null,
    source_url: target.source_url || null,
    source_type: target.source_profile?.source_type || target.source_type || null,
    ats_platform: target.source_profile?.ats_platform || target.source_profile?.ats_type || null,
    source_priority: target.source_profile?.source_priority || null,
    validation_status: target.source_profile?.validation_status || null,
    guard_status: target.source_profile?.guard_status || null,
    collector_allowed: target.source_profile?.collector_allowed ?? null,
    parser_strategy: target.parser_strategy || null,
    page_kind: target.source_profile?.page_kind || null,
    evidence_allowed: target.source_profile?.evidence_allowed || null,
  }));

  return {
    run_id: payload.run_id,
    system: "FOXNEX Signal Intelligence Skill System",
    subsystem: "Public Job Source Collector",
    workflow_stage: [
      "Source Registry",
      "Public Acquisition",
      "Normalized Public Job Records",
      "Evidence Records",
      "Source Run Manifest",
    ],
    source_layer_write_mode: "files_only_no_db_no_staging",
    compatibility_outputs_enabled: compatibilityOutputsEnabled,
    ...(compatibilityOutputsEnabled ? { compatibility_write_mode: writeMode } : {}),
    collection_dimension: payload.collection_dimension,
    schema_versions: {
      normalized_job_record: payload.schema_version,
      evidence_record: evidenceSchemaVersion,
    },
    source_profiles: sourceProfiles,
    counts: {
      targets: payload.target_count,
      records: payload.record_count,
      evidence_records: evidenceRecords.length,
      human_review_required_records: evidenceRecords.filter((evidence) => evidence.human_review_required).length,
    },
    lineage_status: lineageStatus,
    downstream_contract: {
      raw_signal_pool_input: outputFiles.json,
      evidence_validation_input: outputFiles.evidence_records,
      signal_card_builder_input: "downstream_optional",
      cross_signal_judgment_input: "downstream_optional",
      storage_writer_input: "downstream_optional",
    },
    ...(compatibilityOutputsEnabled
      ? {
          compatibility_outputs: {
            job_signal_cards: outputFiles.job_signal_cards,
            job_diff: outputFiles.job_diff,
            note: "Compatibility artifacts only; source-layer MVP does not interpret them.",
          },
        }
      : {}),
    output_files: outputFiles,
    compliance_boundary: "public_job_source_data_only_no_login_no_captcha_no_private_or_candidate_data_no_db_no_staging",
    human_review_required: evidenceRecords.some((evidence) => evidence.human_review_required),
  };
}

function csvEscape(value) {
  if (value === null || value === undefined) return "";
  const text = Array.isArray(value) ? value.join("; ") : String(value);
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function writeJsonl(file, records) {
  const dir = path.dirname(file);
  if (dir && dir !== ".") fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, records.map((record) => JSON.stringify(record)).join("\n") + (records.length ? "\n" : ""));
}

function writeCsv(file, records) {
  const fields = [
    "record_id",
    "source_id",
    "company_id",
    "company_name",
    "sector",
    "source_url",
    "job_id",
    "job_url",
    "title",
    "department",
    "location",
    "employment_type",
    "workplace_type",
    "posted_at",
    "updated_at",
    "description",
    "responsibilities",
    "requirements",
    "qualifications",
    "benefits",
    "source_type",
    "parser_strategy",
    "collection_status",
    "evidence_level",
    "missing_fields",
    "collected_at",
    "run_id",
    "schema_version",
  ];
  const rows = [fields.join(",")];
  for (const record of records) {
    rows.push(fields.map((field) => csvEscape(record[field])).join(","));
  }
  const dir = path.dirname(file);
  if (dir && dir !== ".") fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, rows.join("\n") + "\n");
}

function outputSibling(outFile, suffix) {
  const ext = path.extname(outFile);
  const base = ext ? outFile.slice(0, -ext.length) : outFile;
  return `${base}${suffix}`;
}

async function runGreenhouse(target, attempts, limit) {
  const outputFile = path.join(workDir, `${slugify(target.id || target.board)}-greenhouse.raw.json`);
  const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(target.board)}/jobs?content=true`;
  try {
    const raw = await fetchJson(url);
    writeJson(outputFile, raw);
    const records = normalizeGreenhouse(raw, target, outputFile, limit);
    attempts.push({ level: "L0-greenhouse-api", target: target.id, endpoint: url, output_file: rel(outputFile), records_found: records.length });
    return { records, links: [] };
  } catch (error) {
    attempts.push({ level: "L0-greenhouse-api", target: target.id, endpoint: url, output_file: rel(outputFile), records_found: 0, failure_reason: error.message });
    return { records: [], links: [] };
  }
}

async function runLever(target, attempts, limit) {
  const outputFile = path.join(workDir, `${slugify(target.id || target.slug)}-lever.raw.json`);
  const url = `https://api.lever.co/v0/postings/${encodeURIComponent(target.slug)}?mode=json`;
  try {
    const raw = await fetchJson(url);
    writeJson(outputFile, raw);
    const records = normalizeLever(raw, target, outputFile, limit);
    attempts.push({ level: "L0-lever-api", target: target.id, endpoint: url, output_file: rel(outputFile), records_found: records.length });
    return { records, links: [] };
  } catch (error) {
    attempts.push({ level: "L0-lever-api", target: target.id, endpoint: url, output_file: rel(outputFile), records_found: 0, failure_reason: error.message });
    return { records: [], links: [] };
  }
}

async function runWorkday(target, attempts, limit) {
  const outputFile = path.join(workDir, `${slugify(target.id || target.tenant)}-workday.raw.json`);
  const host = target.host || `${target.tenant}.wd5.myworkdayjobs.com`;
  const url = `https://${host}/wday/cxs/${encodeURIComponent(target.tenant)}/${encodeURIComponent(target.site)}/jobs`;
  const body = {
    appliedFacets: target.appliedFacets || {},
    limit,
    offset: Number(target.offset || 0),
    searchText: target.searchText || "",
  };

  try {
    const raw = await fetchJson(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    writeJson(outputFile, raw);
    const detailsByExternalPath = {};
    if (target.fetchDetails !== false) {
      for (const [index, job] of (raw.jobPostings || []).slice(0, limit).entries()) {
        if (!job.externalPath) continue;
        const detailUrl = `https://${host}/wday/cxs/${target.tenant}/${target.site}${job.externalPath}`;
        const detailFile = path.join(workDir, `${slugify(target.id || target.tenant)}-workday-detail-${String(index + 1).padStart(2, "0")}.raw.json`);
        try {
          const detailRaw = await fetchJson(detailUrl);
          writeJson(detailFile, detailRaw);
          detailsByExternalPath[job.externalPath] = { raw: detailRaw, file: detailFile };
          attempts.push({ level: "L0-workday-detail", target: target.id, endpoint: detailUrl, output_file: rel(detailFile), records_found: detailRaw.jobPostingInfo ? 1 : 0 });
        } catch (detailError) {
          attempts.push({ level: "L0-workday-detail", target: target.id, endpoint: detailUrl, output_file: rel(detailFile), records_found: 0, failure_reason: detailError.message });
        }
      }
    }
    const records = normalizeWorkday(raw, target, outputFile, limit, detailsByExternalPath);
    attempts.push({ level: "L0-workday-cxs", target: target.id, endpoint: url, output_file: rel(outputFile), records_found: records.length });
    return { records, links: [] };
  } catch (error) {
    attempts.push({ level: "L0-workday-cxs", target: target.id, endpoint: url, output_file: rel(outputFile), records_found: 0, failure_reason: error.message });
    return { records: [], links: [] };
  }
}

async function runSearchScrape(target, attempts, limit) {
  const searchLimit = Number(target.searchLimit || Math.max(limit * 3, 10));
  const outputFile = path.join(workDir, `${slugify(target.id || target.type)}-search.json`);
  const ok = runFirecrawl("L2-search", ["search", target.query, "--limit", String(searchLimit), "--json", "-o", outputFile], outputFile, attempts, target);
  if (!ok) return { records: [], links: [], fallback: "crawlee_or_direct_http" };

  let urls = [];
  try {
    urls = searchUrlsFromJson(readJson(outputFile), target);
    attempts.push({ level: "L2-search-parse", target: target.id, output_file: rel(outputFile), urls_found: urls.length });
  } catch (error) {
    attempts.push({ level: "L2-search-parse", target: target.id, output_file: rel(outputFile), urls_found: 0, failure_reason: error.message });
  }

  const firstPass = await scrapeUrls(urls, target, attempts, limit);
  if (firstPass.records.length >= limit || target.noExpansion) return firstPass;

  const expansionUrls = dedupe(firstPass.links)
    .filter((url) => !urls.includes(url))
    .slice(0, Number(target.maxExpansion || Math.max(limit * 2, 10)));
  if (expansionUrls.length === 0) return firstPass;

  const secondPass = await scrapeUrls(expansionUrls, target, attempts, limit - firstPass.records.length);
  return {
    records: dedupeRecords([...firstPass.records, ...secondPass.records]).slice(0, limit),
    links: dedupe([...firstPass.links, ...secondPass.links]),
  };
}

async function runUrlScrape(target, attempts, limit) {
  const urls = dedupe([...(target.urls || []), target.url].filter(Boolean).map(normalizeUrl));
  return scrapeUrls(urls, target, attempts, limit);
}

async function runUrlExpandScrape(target, attempts, limit) {
  const seed = await runUrlScrape(target, attempts, limit);
  if (seed.records.length >= limit || target.noExpansion) return seed;

  const seedUrls = dedupe([...(target.urls || []), target.url].filter(Boolean).map(normalizeUrl));
  const expansionUrls = dedupe(seed.links)
    .filter((url) => !seedUrls.includes(url))
    .slice(0, Number(target.maxExpansion || Math.max(limit * 3, 15)));
  attempts.push({ level: "L4-link-expansion", target: target.id, seed_urls: seedUrls.length, expansion_urls: expansionUrls.length, records_found: seed.records.length });

  if (expansionUrls.length === 0) return seed;
  const expanded = await scrapeUrls(expansionUrls, target, attempts, limit - seed.records.length);
  return {
    records: dedupeRecords([...seed.records, ...expanded.records]).slice(0, limit),
    links: dedupe([...seed.links, ...expanded.links]),
  };
}

async function runDirectHttp(target, attempts, limit) {
  const urls = dedupe([...(target.urls || []), target.url].filter(Boolean).map(normalizeUrl));
  return directHttpUrls(urls, target, attempts, limit);
}

function normalizeCollectorAllowed(value) {
  if (value === true || value === "true") return "true";
  if (value === "diagnostic_only") return "diagnostic_only";
  return "false";
}

function sourceAdmissionDecision(target) {
  const validationStatus = String(target.validation_status || "unknown").toLowerCase();
  const guardStatus = String(target.guard_status || "not_checked").toLowerCase();
  const sourcePriority = String(target.source_priority || "candidate").toLowerCase();
  const sourceStatus = String(target.status || "pending_review").toLowerCase();
  const collectorAllowed = normalizeCollectorAllowed(target.collector_allowed);

  if (
    sourcePriority === "blocked" ||
    sourceStatus === "inactive" ||
    validationStatus === "blocked_by_guard" ||
    guardStatus === "blocked"
  ) {
    return {
      action: "blocked",
      error_code: "SOURCE_BLOCKED",
      reason: `source blocked by registry state: validation=${validationStatus}, guard=${guardStatus}, priority=${sourcePriority}, status=${sourceStatus}`,
    };
  }

  if (collectorAllowed === "false") {
    return {
      action: "blocked",
      error_code: "SOURCE_BLOCKED",
      reason: `collector_allowed=false for validation=${validationStatus}, guard=${guardStatus}`,
    };
  }

  if (validationStatus === "confirmed" && guardStatus === "pass" && collectorAllowed === "true") {
    return { action: "allowed", error_code: null, reason: "confirmed public source" };
  }

  if (collectorAllowed === "diagnostic_only") {
    return {
      action: "diagnostic_only",
      error_code: null,
      reason: `diagnostic-only source: validation=${validationStatus}, guard=${guardStatus}`,
    };
  }

  return {
    action: "blocked",
    error_code: "ADAPTER_CANDIDATE_ONLY",
    reason: `source admission combination is not allowed: validation=${validationStatus}, guard=${guardStatus}, collector_allowed=${collectorAllowed}`,
  };
}

async function runTarget(target) {
  const configuredLimit = Number(target.limit || globalLimit);
  const attempts = [];
  let result = { records: [], links: [] };

  if (!target.id) target.id = slugify([target.type, target.board, target.slug, target.tenant, target.query, target.url].filter(Boolean).join("-"));

  const admission = sourceAdmissionDecision(target);
  const limit = admission.action === "diagnostic_only" ? Math.min(configuredLimit, 1) : configuredLimit;
  attempts.push({
    level: "source-admission",
    target: target.id,
    decision: admission.action,
    configured_limit: configuredLimit,
    effective_limit: limit,
    records_found: 0,
    ...(admission.error_code ? { error_code: admission.error_code, failure_reason: admission.reason } : { note: admission.reason }),
  });

  if (admission.action === "blocked") {
    return {
      run_id: runId,
      target: target.id,
      source_type: target.type,
      source_profile: target,
      configured_limit: configuredLimit,
      requested_limit: limit,
      records_collected: 0,
      verdict: "fail",
      remaining_gap: limit,
      admission_status: admission.action,
      attempts,
      records: [],
    };
  }

  switch (target.type) {
    case "greenhouse":
      result = await runGreenhouse(target, attempts, limit);
      break;
    case "lever":
      result = await runLever(target, attempts, limit);
      break;
    case "workday":
      result = await runWorkday(target, attempts, limit);
      break;
    case "search_scrape":
      result = await runSearchScrape(target, attempts, limit);
      break;
    case "url_scrape":
      result = await runUrlScrape(target, attempts, limit);
      break;
    case "url_expand_scrape":
      result = await runUrlExpandScrape(target, attempts, limit);
      break;
    case "direct_http":
      result = await runDirectHttp(target, attempts, limit);
      break;
    default:
      attempts.push({ level: "route", target: target.id, records_found: 0, failure_reason: `unsupported target type: ${target.type}` });
  }

  const records = dedupeRecords(result.records).slice(0, limit);
  return {
    run_id: runId,
    target: target.id,
    source_type: target.type,
    source_profile: target,
    configured_limit: configuredLimit,
    requested_limit: limit,
    records_collected: records.length,
    verdict: records.length >= limit ? "pass" : records.length > 0 ? "partial" : "fail",
    remaining_gap: Math.max(0, limit - records.length),
    admission_status: admission.action,
    attempts,
    records,
  };
}

function runStatusFromVerdict(verdict) {
  if (verdict === "pass") return "success";
  if (verdict === "partial") return "partial_success";
  return "failed";
}

function primaryFailureReason(attempts) {
  const failed = attempts.find((attempt) => attempt.failure_reason);
  return failed ? failed.failure_reason : null;
}

function errorCodeFromAttempts(attempts, target) {
  const codedAttempt = attempts.find((attempt) => attempt.error_code);
  if (codedAttempt) return codedAttempt.error_code;
  const reason = primaryFailureReason(attempts);
  if (!reason && target.risk_level === "high") return "HIGH_RISK_SOURCE";
  if (!reason) return null;
  if (/rate/i.test(reason)) return "RATE_LIMITED";
  if (/unsupported/i.test(reason)) return "UNSUPPORTED_SOURCE_TYPE";
  if (/fetch|unreachable|ENOTFOUND|HTTP/i.test(reason)) return "SOURCE_UNREACHABLE";
  if (/schema/i.test(reason)) return "SCHEMA_VALIDATION_FAILED";
  if (/parse/i.test(reason)) return "PARSER_FAILED";
  if (/detail|scrape|firecrawl/i.test(reason)) return "DETAIL_FETCH_FAILED";
  return "PARSER_FAILED";
}

function buildRunLogs(targetResults, records, validation, outputFiles, endedAt) {
  return targetResults.map((targetResult) => {
    const profile = targetResult.source_profile;
    const detailSuccessCount = targetResult.records_collected;
    const detailFailedCount = Math.max(0, targetResult.requested_limit - detailSuccessCount);
    return {
      run_id: runId,
      run_type: config.runType || config.run_type || "source_collection",
      started_at: runStartedAt,
      ended_at: endedAt,
      duration_seconds: Math.max(0, Math.round((new Date(endedAt) - new Date(runStartedAt)) / 1000)),
      source_id: profile.source_id || targetResult.target || null,
      company_id: profile.company_id || null,
      company_name: profile.company_name || profile.company || null,
      source_url: profile.source_url || null,
      source_type: profile.source_type || profile.type || null,
      validation_status: profile.validation_status || null,
      guard_status: profile.guard_status || null,
      collector_allowed: profile.collector_allowed ?? null,
      admission_status: targetResult.admission_status || null,
      collection_strategy: profile.collection_strategy || null,
      status: runStatusFromVerdict(targetResult.verdict),
      list_job_count: targetResult.records_collected,
      detail_success_count: detailSuccessCount,
      detail_failed_count: detailFailedCount,
      duplicate_count: 0,
      final_record_count: detailSuccessCount,
      schema_validation_status: validation.status,
      lineage_status: validation.status === "fail" ? "warn" : "pass",
      error_code: errorCodeFromAttempts(targetResult.attempts, profile),
      failure_reason: primaryFailureReason(targetResult.attempts),
      output_files: Object.values(outputFiles),
    };
  });
}

function writeMarkdownReport(file, payload, runLogs, validation, outputFiles, evidenceRecords, signalCards, jobDiff) {
  const lines = [];
  lines.push(`# Public Job Source Collection Report`);
  lines.push("");
  lines.push(`- run_id: ${payload.run_id}`);
  lines.push(`- started_at: ${payload.started_at}`);
  lines.push(`- ended_at: ${payload.ended_at}`);
  lines.push(`- collection_dimension: ${payload.collection_dimension}`);
  lines.push(`- schema_version: ${payload.schema_version}`);
  lines.push(`- record_count: ${payload.record_count}`);
  lines.push(`- evidence_record_count: ${evidenceRecords.length}`);
  lines.push(`- schema_validation_status: ${validation.status}`);
  lines.push(`- validation_issues: ${validation.issue_count}`);
  lines.push(`- lineage_status: ${payload.run_manifest?.lineage_status || "pending"}`);
  lines.push("");
  lines.push(`## Targets`);
  lines.push("");
  lines.push(`| source | company | source_type | validation | guard | strategy | status | records | gap |`);
  lines.push(`|---|---|---|---|---|---|---:|---:|---:|`);
  for (const target of payload.targets) {
    const profile = target.source_profile || {};
    lines.push(`| ${profile.source_id || target.target} | ${target.company_name || ""} | ${target.source_type || ""} | ${profile.validation_status || ""} | ${profile.guard_status || ""} | ${target.collection_strategy || ""} | ${target.verdict} | ${target.records_collected} | ${target.remaining_gap} |`);
  }
  lines.push("");
  lines.push(`## Run Logs`);
  lines.push("");
  for (const log of runLogs) {
    lines.push(`- ${log.company_id || log.company_name || "position_target"}: ${log.status}, final=${log.final_record_count}, failed=${log.detail_failed_count}, error=${log.error_code || "none"}`);
  }
  lines.push("");
  lines.push(`## Validation Issues`);
  lines.push("");
  for (const issue of validation.issues.slice(0, 20)) {
    lines.push(`- ${issue.code}: ${issue.field || ""} record=${issue.record_id || issue.index}`);
  }
  if (validation.issues.length === 0) lines.push("- none");
  lines.push("");
  lines.push(`## Source Handoff`);
  lines.push("");
  lines.push(`- evidence_records: ${evidenceRecords.length}`);
  lines.push(`- human_review_required_records: ${evidenceRecords.filter((evidence) => evidence.human_review_required).length}`);
  lines.push(`- downstream_handoff: evidence_validation, signal_card_builder`);
  lines.push(`- source_layer_boundary: no_db_no_staging_no_cross_signal_judgment`);
  if (compatibilityOutputsEnabled) {
    lines.push("");
    lines.push(`## Compatibility Outputs`);
    lines.push("");
    lines.push(`- job_signal_cards: ${signalCards.length} (downstream compatibility only)`);
    lines.push(`- job_diff_baseline_status: ${jobDiff?.baseline_status || "not_configured"} (downstream compatibility only)`);
  }
  lines.push("");
  lines.push(`## Output Files`);
  lines.push("");
  for (const [key, value] of Object.entries(outputFiles)) {
    lines.push(`- ${key}: ${value}`);
  }
  lines.push("");
  fs.writeFileSync(file, lines.join("\n"));
}

(async () => {
  const targets = (config.sourceProfiles || config.source_profiles || config.targets || []).map((target) => normalizeTargetConfig(target));
  const targetResults = [];
  const allRecords = [];
  const collectionDimension = normalizeCollectionDimension(config.collectionDimension || config.collection_dimension || config.mode);

  for (const target of targets) {
    const result = await runTarget({ ...target });
    const signalRecords = result.records.map((record) => toJobSignalRecord(record, target, result));
    targetResults.push({
      run_id: runId,
      target: result.target,
      company_id: target.company_id || null,
      company_name: target.company_name || target.company || null,
      sector: target.sector || null,
      source_url: target.source_url || null,
      source_type: result.source_type,
      source_registry_status: target.validation_status || null,
      guard_status: target.guard_status || null,
      collector_allowed: target.collector_allowed ?? null,
      collection_strategy: target.collection_strategy || null,
      parser_strategy: target.parser_strategy || null,
      admission_status: result.admission_status,
      configured_limit: result.configured_limit,
      requested_limit: result.requested_limit,
      records_collected: signalRecords.length,
      verdict: result.verdict,
      remaining_gap: Math.max(0, result.requested_limit - signalRecords.length),
      attempts: result.attempts,
      source_profile: target,
    });
    allRecords.push(...signalRecords);
  }

  const records = dedupeJobSignalRecords(allRecords);
  const validation = validateJobSignalRecords(records);
  const endedAt = new Date().toISOString();
  const outputFiles = {
    json: rel(outPath),
    jsonl: rel(outputSibling(outPath, ".records.jsonl")),
    csv: rel(outputSibling(outPath, ".records.csv")),
    evidence_records: rel(outputSibling(outPath, ".evidence-records.jsonl")),
    run_log: rel(outputSibling(outPath, ".run-log.json")),
    run_manifest: rel(outputSibling(outPath, ".run-manifest.json")),
    report: rel(outputSibling(outPath, ".report.md")),
  };
  if (compatibilityOutputsEnabled) {
    outputFiles.job_signal_cards = rel(outputSibling(outPath, ".job-signal-cards.jsonl"));
    outputFiles.job_diff = rel(outputSibling(outPath, ".job-diff.json"));
  }
  const baselineContext = compatibilityOutputsEnabled ? loadBaselineRecords() : { file: null, records: [], status: "disabled", error: null };
  const diffContext = compatibilityOutputsEnabled ? buildJobDiff(records, baselineContext) : { changeByRecordId: new Map(), publicDiff: null };
  const evidenceRecords = buildEvidenceRecords(records, targetResults);
  const signalCards = compatibilityOutputsEnabled ? buildJobSignalCards(records, evidenceRecords, diffContext.changeByRecordId) : [];
  const runLogs = buildRunLogs(targetResults, records, validation, outputFiles, endedAt);
  const output = {
    run_id: runId,
    run_type: config.runType || config.run_type || "source_collection",
    started_at: runStartedAt,
    ended_at: endedAt,
    collection_dimension: collectionDimension,
    source_layer_write_mode: "files_only_no_db_no_staging",
    compatibility_outputs_enabled: compatibilityOutputsEnabled,
    ...(compatibilityOutputsEnabled ? { compatibility_write_mode: writeMode } : {}),
    schema_version: schemaVersion,
    evidence_schema_version: evidenceSchemaVersion,
    config_file: rel(configPath),
    work_dir: rel(workDir),
    ...(compatibilityOutputsEnabled ? { baseline_file: baselineContext.file ? rel(baselineContext.file) : null } : {}),
    target_count: targets.length,
    record_count: records.length,
    evidence_record_count: evidenceRecords.length,
    ...(compatibilityOutputsEnabled ? { compatibility_job_signal_card_count: signalCards.length } : {}),
    schema_validation: validation,
    output_files: outputFiles,
    targets: targetResults,
    run_logs: runLogs,
    evidence_records: evidenceRecords,
    ...(compatibilityOutputsEnabled
      ? {
          job_diff: diffContext.publicDiff,
          compatibility_job_signal_cards: signalCards,
        }
      : {}),
    records,
  };
  const runManifest = buildRunManifest(output, evidenceRecords, signalCards, diffContext.publicDiff, outputFiles);
  output.run_manifest = runManifest;

  writeJsonl(outputSibling(outPath, ".records.jsonl"), records);
  writeCsv(outputSibling(outPath, ".records.csv"), records);
  writeJsonl(outputSibling(outPath, ".evidence-records.jsonl"), evidenceRecords);
  if (compatibilityOutputsEnabled) {
    writeJsonl(outputSibling(outPath, ".job-signal-cards.jsonl"), signalCards);
    writeJson(outputSibling(outPath, ".job-diff.json"), diffContext.publicDiff);
  }
  writeJson(outputSibling(outPath, ".run-log.json"), runLogs);
  writeJson(outputSibling(outPath, ".run-manifest.json"), runManifest);
  writeMarkdownReport(outputSibling(outPath, ".report.md"), output, runLogs, validation, outputFiles, evidenceRecords, signalCards, diffContext.publicDiff);
  writeJson(outPath, output);
  console.log(JSON.stringify({
    run_id: runId,
    output: outPath,
    target_count: targets.length,
    record_count: records.length,
    evidence_record_count: evidenceRecords.length,
    lineage_status: runManifest.lineage_status,
    compatibility_outputs_enabled: compatibilityOutputsEnabled,
    ...(compatibilityOutputsEnabled ? { compatibility_job_signal_card_count: signalCards.length } : {}),
    schema_validation_status: validation.status,
    output_files: outputFiles,
    summary: targetResults.map((item) => ({
      target: item.target,
      verdict: item.verdict,
      records_collected: item.records_collected,
      remaining_gap: item.remaining_gap,
    })),
  }, null, 2));
})().catch((error) => {
  console.error(error.stack || error.message);
  process.exit(1);
});
