import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import axios from "axios";

process.env.META_ADS_ACCESS_TOKEN = "test-token";
const { registerDatasetTools, DATASET_QUALITY_FIELDS } = await import("../dist/tools/datasets.js");

function captureTools() {
  const tools = new Map();
  registerDatasetTools({ registerTool: (name, config, handler) => tools.set(name, { config, handler }) });
  return tools;
}

function answerWith(respond) {
  const requests = [];
  axios.defaults.adapter = async config => {
    requests.push(config);
    return respond(config);
  };
  return requests;
}

const ok = data => config => ({ data, status: 200, statusText: "OK", headers: {}, config });

test("every tool only reads", () => {
  for (const [name, { config }] of captureTools()) {
    assert.equal(config.annotations.readOnlyHint, true, name);
    assert.equal(config.annotations.destructiveHint, false, name);
  }
});

test("lists the pixels of an ad account with their firing and matching fields", async () => {
  const requests = answerWith(ok({ data: [{ id: "123", name: "Shop pixel", last_fired_time: "2026-12-18T10:00:00+0000" }] }));
  const result = await captureTools().get("meta_ads_list_ad_account_pixels").handler({ act_id: "act_42", limit: 10 });
  assert.match(requests[0].url, /\/v22\.0\/act_42\/adspixels$/);
  assert.equal(requests[0].params.access_token, "test-token");
  assert.equal(requests[0].params.limit, 10);
  assert.match(requests[0].params.fields, /last_fired_time/);
  assert.match(requests[0].params.fields, /enable_automatic_matching/);
  assert.equal(result.structuredContent.data[0].name, "Shop pixel");
});

test("splits browser and server events of a pixel", async () => {
  const requests = answerWith(ok({ data: [{ aggregation: "event_source", data: [{ value: "SERVER", count: 812 }, { value: "BROWSER", count: 1004 }] }] }));
  await captureTools().get("meta_ads_get_pixel_stats").handler({ pixel_id: "123", aggregation: "event_source", start_time: "1765900000" });
  assert.match(requests[0].url, /\/123\/stats$/);
  assert.equal(requests[0].params.aggregation, "event_source");
  assert.equal(requests[0].params.start_time, "1765900000");
  assert.equal("end_time" in requests[0].params, false);
});

test("reads the dataset quality report with Event Match Quality, coverage and deduplication", async () => {
  const report = {
    web: [
      {
        event_name: "Purchase",
        event_match_quality: { composite_score: 6.2, match_key_feedback: [{ identifier: "email", coverage: { percentage: 41 } }] },
        dedupe_key_feedback: [{ dedupe_key: "event_id", browser_events_with_dedupe_key: { percentage: 100 }, server_events_with_dedupe_key: { percentage: 12 } }],
      },
    ],
  };
  const requests = answerWith(ok(report));
  const result = await captureTools().get("meta_ads_get_dataset_quality").handler({ dataset_id: "123" });
  assert.match(requests[0].url, /\/v22\.0\/dataset_quality$/);
  assert.equal(requests[0].params.dataset_id, "123");
  assert.equal(requests[0].params.fields, DATASET_QUALITY_FIELDS);
  assert.equal("agent_name" in requests[0].params, false);
  assert.equal(result.structuredContent.web[0].event_match_quality.composite_score, 6.2);
});

test("a token without access to the dataset says which permission is missing", async () => {
  answerWith(config => {
    const error = new axios.AxiosError("Forbidden", "ERR_BAD_REQUEST", config, null, {
      status: 403,
      statusText: "Forbidden",
      headers: {},
      config,
      data: { error: { message: "(#200) Missing permission", code: 200 } },
    });
    throw error;
  });
  const result = await captureTools().get("meta_ads_get_dataset_quality").handler({ dataset_id: "123" });
  assert.equal(result.structuredContent, undefined);
  assert.match(result.content[0].text, /Permission denied.*Missing permission/);
});

async function listTools(env) {
  const child = spawn(process.execPath, ["dist/index.js"], { env: { ...process.env, ...env }, stdio: ["pipe", "pipe", "ignore"] });
  const send = message => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
  const tools = await new Promise((resolve, reject) => {
    let buffer = "";
    child.stdout.on("data", chunk => {
      buffer += chunk;
      for (const line of buffer.split("\n")) {
        if (!line.trim()) continue;
        try {
          const message = JSON.parse(line);
          if (message.id === 2) resolve(message.result.tools.map(tool => tool.name));
        } catch {}
      }
    });
    child.on("error", reject);
    send({ id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "0" } } });
    send({ method: "notifications/initialized" });
    send({ id: 2, method: "tools/list" });
  });
  child.kill();
  return tools;
}

const WRITE_VERB = /_(create|update|delete|pause|resume|upload)_/;

test("read only: the dataset tools are there and no tool writes", async () => {
  const tools = await listTools({ META_ADS_ENABLE_WRITE_TOOLS: "" });
  for (const name of ["meta_ads_list_ad_account_pixels", "meta_ads_get_pixel", "meta_ads_get_pixel_stats", "meta_ads_get_dataset_quality"]) assert.ok(tools.includes(name), name);
  assert.deepEqual(tools.filter(name => WRITE_VERB.test(name)), []);
});

test("read and write: the dataset tools sit beside the write tools", async () => {
  const tools = await listTools({ META_ADS_ENABLE_WRITE_TOOLS: "true" });
  assert.ok(tools.includes("meta_ads_get_dataset_quality"));
  assert.equal(tools.filter(name => WRITE_VERB.test(name)).length, 19);
});
