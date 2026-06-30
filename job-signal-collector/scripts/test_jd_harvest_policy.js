#!/usr/bin/env node

const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "job-signal-policy-"));
const configFile = path.join(tempDir, "blocked-source.json");
const outputFile = path.join(tempDir, "blocked-run.json");
const rawDir = path.join(tempDir, "raw");

const config = {
  runType: "source_collection",
  collectionDimension: "company",
  limit: 3,
  workDir: rawDir,
  sourceProfiles: [
    {
      source_id: "blocked_candidate_fixture",
      company_id: "fixture_company",
      company_name: "Fixture Company",
      type: "greenhouse",
      source_type: "greenhouse",
      board: "must-not-be-fetched",
      validation_status: "candidate",
      guard_status: "not_checked",
      collector_allowed: false,
      source_priority: "candidate",
      collection_strategy: "api",
      parser_strategy: "greenhouse_api",
      evidence_allowed: "list_level_only",
      risk_level: "medium",
      status: "pending_review"
    }
  ]
};

fs.writeFileSync(configFile, JSON.stringify(config, null, 2));

try {
  const result = spawnSync(process.execPath, [path.join(__dirname, "jd_harvest.js"), "--config", configFile, "--out", outputFile], {
    encoding: "utf8",
    timeout: 5000
  });

  assert.strictEqual(result.status, 0, result.stderr || result.stdout);
  const output = JSON.parse(fs.readFileSync(outputFile, "utf8"));
  const runLog = JSON.parse(fs.readFileSync(outputFile.replace(/\.json$/, ".run-log.json"), "utf8"));
  const manifest = JSON.parse(fs.readFileSync(outputFile.replace(/\.json$/, ".run-manifest.json"), "utf8"));
  const report = fs.readFileSync(outputFile.replace(/\.json$/, ".report.md"), "utf8");

  assert.strictEqual(output.record_count, 0);
  assert.strictEqual(output.evidence_record_count, 0);
  assert.strictEqual(output.targets[0].admission_status, "blocked");
  assert.strictEqual(output.targets[0].records_collected, 0);
  assert.strictEqual(output.targets[0].attempts.length, 1);
  assert.strictEqual(output.targets[0].attempts[0].level, "source-admission");
  assert.strictEqual(runLog[0].error_code, "SOURCE_BLOCKED");
  assert.strictEqual(output.compatibility_outputs_enabled, false);
  assert.strictEqual(Object.hasOwn(output, "compatibility_job_signal_cards"), false);
  assert.strictEqual(Object.hasOwn(output, "job_diff"), false);
  assert.strictEqual(Object.hasOwn(output.output_files, "job_signal_cards"), false);
  assert.strictEqual(Object.hasOwn(output.output_files, "job_diff"), false);
  assert.strictEqual(manifest.compatibility_outputs_enabled, false);
  assert.strictEqual(Object.hasOwn(manifest, "compatibility_outputs"), false);
  assert.strictEqual(report.includes("## Compatibility Outputs"), false);
  assert.strictEqual(fs.readdirSync(rawDir).length, 0);
  assert.strictEqual(fs.existsSync(outputFile.replace(/\.json$/, ".job-signal-cards.jsonl")), false);
  assert.strictEqual(fs.existsSync(outputFile.replace(/\.json$/, ".job-diff.json")), false);

  const diagnosticConfigFile = path.join(tempDir, "diagnostic-default.json");
  const diagnosticOutputFile = path.join(tempDir, "diagnostic-run.json");
  fs.writeFileSync(diagnosticConfigFile, JSON.stringify({
    runType: "source_collection",
    limit: 5,
    workDir: path.join(tempDir, "diagnostic-raw"),
    sourceProfiles: [{ source_id: "unknown_fixture", type: "unsupported_fixture" }]
  }, null, 2));
  const diagnosticResult = spawnSync(process.execPath, [path.join(__dirname, "jd_harvest.js"), "--config", diagnosticConfigFile, "--out", diagnosticOutputFile], {
    encoding: "utf8",
    timeout: 5000
  });
  assert.strictEqual(diagnosticResult.status, 0, diagnosticResult.stderr || diagnosticResult.stdout);
  const diagnosticOutput = JSON.parse(fs.readFileSync(diagnosticOutputFile, "utf8"));
  assert.strictEqual(diagnosticOutput.targets[0].admission_status, "diagnostic_only");
  assert.strictEqual(diagnosticOutput.targets[0].requested_limit, 1);
  assert.strictEqual(diagnosticOutput.targets[0].source_profile.validation_status, "unknown");
  assert.strictEqual(diagnosticOutput.targets[0].source_profile.guard_status, "not_checked");
  assert.strictEqual(diagnosticOutput.targets[0].source_profile.collector_allowed, "diagnostic_only");

  const directHtml = `<!doctype html><html><head><title>Hiring: Dexterous Hand Engineer</title><style>.noise{display:none}</style><script>contact = "private@example.com";</script></head><body><main><h1>Dexterous Hand Engineer</h1><p>Apply to build robotic hands for industrial manipulation. You will own mechanical integration, validation, actuator selection, sensing, reliability, and collaboration with controls and manufacturing teams.</p><p>${"This confirmed official job detail contains concrete scope, responsibilities, delivery context, and candidate expectations. ".repeat(6)}</p><p>Questions: recruiter@example.com</p></main></body></html>`;
  const directConfigFile = path.join(tempDir, "confirmed-direct-detail.json");
  const directOutputFile = path.join(tempDir, "confirmed-direct-detail-run.json");
  fs.writeFileSync(directConfigFile, JSON.stringify({
    runType: "source_collection",
    limit: 1,
    workDir: path.join(tempDir, "direct-raw"),
    sourceProfiles: [{
      source_id: "confirmed_direct_detail_fixture",
      company_id: "fixture_company",
      company_name: "Fixture Company",
      type: "direct_http",
      source_type: "company_careers",
      urls: [`data:text/html;charset=utf-8,${encodeURIComponent(directHtml)}`],
      validation_status: "confirmed",
      guard_status: "pass",
      collector_allowed: true,
      source_priority: "primary",
      collection_strategy: "direct_http",
      parser_strategy: "direct_http_job_detail",
      page_kind: "job_detail",
      content_start: "# Dexterous Hand Engineer",
      content_end: "Questions:",
      evidence_allowed: "list_and_detail_public",
      risk_level: "low",
      status: "active"
    }]
  }, null, 2));
  const directResult = spawnSync(process.execPath, [path.join(__dirname, "jd_harvest.js"), "--config", directConfigFile, "--out", directOutputFile], {
    encoding: "utf8",
    timeout: 5000
  });
  assert.strictEqual(directResult.status, 0, directResult.stderr || directResult.stdout);
  const directOutput = JSON.parse(fs.readFileSync(directOutputFile, "utf8"));
  assert.strictEqual(directOutput.record_count, 1);
  assert.strictEqual(directOutput.targets[0].admission_status, "allowed");
  assert.strictEqual(directOutput.records[0].title, "Dexterous Hand Engineer");
  assert.strictEqual(directOutput.records[0].description.includes("private@example.com"), false);
  assert.strictEqual(directOutput.records[0].description.includes("recruiter@example.com"), false);
  assert.strictEqual(directOutput.records[0].description.includes("contact ="), false);
  assert.strictEqual(directOutput.records[0].description.includes("Questions:"), false);
  assert.strictEqual(directOutput.run_manifest.source_profiles[0].source_type, "company_careers");
  assert.strictEqual(directOutput.run_manifest.source_profiles[0].page_kind, "job_detail");

  const compatibilityConfigFile = path.join(tempDir, "compatibility-opt-in.json");
  const compatibilityOutputFile = path.join(tempDir, "compatibility-run.json");
  fs.writeFileSync(compatibilityConfigFile, JSON.stringify({ ...config, compatibilityOutputs: true, workDir: path.join(tempDir, "compatibility-raw") }, null, 2));
  const compatibilityResult = spawnSync(process.execPath, [path.join(__dirname, "jd_harvest.js"), "--config", compatibilityConfigFile, "--out", compatibilityOutputFile], {
    encoding: "utf8",
    timeout: 5000
  });
  assert.strictEqual(compatibilityResult.status, 0, compatibilityResult.stderr || compatibilityResult.stdout);
  const compatibilityOutput = JSON.parse(fs.readFileSync(compatibilityOutputFile, "utf8"));
  assert.strictEqual(compatibilityOutput.compatibility_outputs_enabled, true);
  assert.strictEqual(Array.isArray(compatibilityOutput.compatibility_job_signal_cards), true);
  assert.strictEqual(Object.hasOwn(compatibilityOutput, "job_diff"), true);
  assert.strictEqual(fs.existsSync(compatibilityOutputFile.replace(/\.json$/, ".job-signal-cards.jsonl")), true);
  assert.strictEqual(fs.existsSync(compatibilityOutputFile.replace(/\.json$/, ".job-diff.json")), true);

  console.log(JSON.stringify({
    passed: true,
    admission_status: output.targets[0].admission_status,
    record_count: output.record_count,
    error_code: runLog[0].error_code,
    compatibility_outputs_enabled: output.compatibility_outputs_enabled,
    network_attempts_after_admission: output.targets[0].attempts.length - 1,
    default_admission_status: diagnosticOutput.targets[0].admission_status,
    default_effective_limit: diagnosticOutput.targets[0].requested_limit,
    confirmed_direct_detail_records: directOutput.record_count,
    compatibility_opt_in: compatibilityOutput.compatibility_outputs_enabled
  }, null, 2));
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
