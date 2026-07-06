# Job Signal Collector

[![Verify Skill](https://github.com/gnipbao/job-signal-collector/actions/workflows/verify.yml/badge.svg)](https://github.com/gnipbao/job-signal-collector/actions/workflows/verify.yml)

面向所有 Agent Skills-compatible runtime 的公开职位信号 Source 层 Skill。它把公司招聘页、公开 ATS 和职位详情页转换成可追溯的标准化职位记录与 Evidence Lineage。

它只负责：

`Source Registry → Admission Gate → Adapter → Public Acquisition → Normalized Records → Evidence Lineage`

它不负责信号强弱判断、组织能力推断、报告生成、数据库写入或 staging 晋级。

## 安装

### Codex 快捷安装（runtime-specific）

```bash
curl -fsSL https://raw.githubusercontent.com/gnipbao/job-signal-collector/main/install.sh | bash
```

该安装器默认写入 `${CODEX_HOME:-~/.codex}/skills/job-signal-collector`。安装完成后重新加载对应 runtime，然后可以直接输入：

```text
使用 $job-signal-collector，从这些公司的官方招聘源采集公开职位，并输出 records、evidence 和 run manifest。
```

安装器会：

1. 检查 Node.js、npm、npx。
2. 在装有 Homebrew 的 macOS 上自动安装缺失的 Node.js。
3. 下载并安装到 Codex 的 `${CODEX_HOME:-~/.codex}/skills/job-signal-collector`。
4. 运行语法检查和离线 Admission Gate 回归测试。
5. 更新时先备份已有版本，再原子替换。

## 依赖项

| 依赖 | 要求 | 用途 | 安装策略 |
|---|---|---|---|
| Agent runtime | 支持 Agent Skills / `SKILL.md` | 加载本 Skill | 用户环境提供 |
| Node.js | 18 或更高 | 运行采集器；需要内置 `fetch` | 安装器检查；macOS + Homebrew 自动安装 |
| npm / npx | 随 Node.js 提供 | 按需运行 Firecrawl CLI | 安装器检查 |
| curl + tar | 仅一行安装需要 | 下载 GitHub 源码包 | macOS/Linux 通常预装 |
| Firecrawl CLI | 可选 | search、scrape、crawl 路由 | `npx -y firecrawl-cli@latest` 首次使用时自动获取 |
| Firecrawl 账号/API 凭据 | 可选 | Firecrawl 服务调用 | 仅 Firecrawl 路由需要，按 CLI 提示配置 |

核心 `greenhouse`、`lever`、`workday` 公共 API 和 `direct_http` 路由没有第三方 npm 运行时依赖。Node.js 标准库即可运行。

## 通用与其他安装方式

### 任意 Agent Skills-compatible runtime

将仓库中的 `job-signal-collector/` 目录复制到你的 runtime 所使用的 skills 目录，并确保最终结构为：

```text
<runtime-skills-dir>/job-signal-collector/SKILL.md
```

随后运行离线验证：

```bash
bash verify.sh "<runtime-skills-dir>/job-signal-collector"
```

### Git clone

```bash
git clone https://github.com/gnipbao/job-signal-collector.git
cd job-signal-collector
bash install.sh
```

### Codex 专用：自定义目录（runtime-specific）

```bash
CODEX_HOME="$HOME/my-codex" bash install.sh
```

### 安装指定分支

```bash
JOB_SIGNAL_COLLECTOR_REF=main bash install.sh
```

## 验证安装

```bash
bash verify.sh
```

或在仓库中运行：

```bash
npm run verify
```

验证完全离线，不访问招聘网站。

## 更新

重新执行 Codex 快捷安装命令即可。旧版本会保存在：

```text
~/.codex/skills/job-signal-collector.backup.YYYYMMDDHHMMSS
```

## 网络问题

如果公司代理或本机 DNS 导致 `raw.githubusercontent.com` 出现 `curl: (60)` 证书主机名错误，不要使用 `curl -k` 跳过 TLS 校验。改用 Git clone：

```bash
git -c http.version=HTTP/1.1 clone https://github.com/gnipbao/job-signal-collector.git
cd job-signal-collector
bash install.sh
```

如果普通 Git push/clone 出现 `HTTP2 framing layer`，同样使用单次命令参数 `-c http.version=HTTP/1.1`，无需修改全局 Git 配置。

## 卸载

```bash
bash uninstall.sh
```

卸载脚本不会删除数据，而是把 Skill 移动到带时间戳的 `.removed.*` 目录。重启 Codex 后生效。

## 使用示例

### 公司维度

```text
使用 $job-signal-collector，检查 Figure AI、Agility Robotics 的官方招聘源。
先建立 Source Registry，只抓公开职位，最多每家公司 3 条。
输出 normalized records、evidence records、run log 和 run manifest。
```

### 职位维度

```text
使用 $job-signal-collector，采集人形机器人公司的控制算法岗位。
候选 Source 只做一次诊断，不登录，不绕过验证码。
```

### Source 诊断

```text
使用 $job-signal-collector，判断这个 careers 页面属于 ATS、静态详情页还是动态壳页面，
给出 Source Registry 和 Adapter Factory 状态，不做下游信号判断。
```

## 命令行使用

Skill 的主采集器是：

```bash
node "<runtime-skills-dir>/job-signal-collector/scripts/jd_harvest.js" \
  --config ./source-profiles.json \
  --out ./outputs/job-source-run.json \
  --limit 3
```

最小配置：

```json
{
  "runType": "source_collection",
  "collectionDimension": "company",
  "compatibilityOutputs": false,
  "limit": 3,
  "sourceProfiles": [
    {
      "source_id": "example_greenhouse",
      "company_id": "example_company",
      "company_name": "Example Company",
      "type": "greenhouse",
      "source_type": "ats_job_board",
      "board": "example-board-token",
      "source_url": "https://job-boards.greenhouse.io/example-board-token",
      "validation_status": "confirmed",
      "guard_status": "pass",
      "collector_allowed": true,
      "source_priority": "primary",
      "collection_strategy": "api",
      "parser_strategy": "greenhouse_api",
      "evidence_allowed": "list_and_detail_public",
      "risk_level": "low",
      "status": "active"
    }
  ]
}
```

更多配置模板位于 [`job-signal-collector/examples`](job-signal-collector/examples)。

## Source Admission

| Registry 状态 | 运行行为 |
|---|---|
| `confirmed + pass + true` | 正常、有限量采集 |
| `collector_allowed: diagnostic_only` | 最多访问 1 个页面/记录做诊断 |
| `false`、`blocked`、inactive | 网络请求前终止 |
| 缺少 Admission 字段 | 默认 `unknown + not_checked + diagnostic_only` |

一次 HTTP 200 不会把 candidate 自动提升为 confirmed。

## 输出

每次采集默认生成：

```text
job-source-run.json
job-source-run.records.jsonl
job-source-run.records.csv
job-source-run.evidence-records.jsonl
job-source-run.run-log.json
job-source-run.run-manifest.json
job-source-run.report.md
```

`job-signal-cards` 和 `job-diff` 默认关闭。只有显式设置 `compatibilityOutputs: true` 才会生成。

## Firecrawl 路由

Firecrawl 不是核心强制依赖。只有 `search_scrape`、`url_scrape`、`url_expand_scrape` 或站点诊断需要它。

采集器会使用：

```bash
npx -y firecrawl-cli@latest ...
```

首次调用会自动下载 CLI。需要服务凭据时，根据 Firecrawl CLI 的登录或 API key 提示配置。公共 ATS API 和静态官方职位页不需要 Firecrawl。

## 安全边界

- 只采集公开职位信息。
- 不登录，不复用 Cookie，不绕过验证码、反爬或付费墙。
- 不收集简历、候选人答案、私人联系方式、token 或 session 数据。
- 不写数据库，不推进 staging。
- Candidate Source 不会因为一次成功请求自动晋级。

## 仓库结构

```text
job-signal-collector/
├── README.md
├── install.sh
├── verify.sh
├── uninstall.sh
├── package.json
└── job-signal-collector/
    ├── SKILL.md
    ├── agents/
    ├── examples/
    ├── references/
    └── scripts/
```
