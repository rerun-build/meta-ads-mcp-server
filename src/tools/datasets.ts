import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { FB_GRAPH_URL } from "../constants.js";
import { getAccessToken, makeGraphApiCall, handleApiError, prepareParams } from "../services/graph-api.js";
import { FieldsSchema, PaginationSchema } from "../schemas/common.js";

// Pixels and datasets are one object in the Graph API: a dataset ID is a pixel ID. Every tool here
// only reads, so they are registered whatever META_ADS_ENABLE_WRITE_TOOLS says.

const READ_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
} as const;

export const PIXEL_FIELDS = [
  "id",
  "name",
  "creation_time",
  "last_fired_time",
  "is_unavailable",
  "is_created_by_business",
  "owner_business",
  "data_use_setting",
  "enable_automatic_matching",
  "automatic_matching_fields",
  "first_party_cookie_status",
];

export const PIXEL_STATS_AGGREGATIONS = [
  "event",
  "event_total_counts",
  "event_source",
  "event_processing_results",
  "event_detection_method",
  "event_value_count",
  "match_keys",
  "had_pii",
  "pixel_fire",
  "browser_type",
  "device_os",
  "device_type",
  "host",
  "url",
  "url_by_rule",
  "custom_data_field",
] as const;

export const DATASET_QUALITY_FIELDS =
  "web{event_name,event_match_quality{composite_score,match_key_feedback,diagnostics},event_coverage,dedupe_key_feedback,data_freshness,event_delay}";

type ToolResult = { content: { type: "text"; text: string }[]; structuredContent?: Record<string, unknown> };

async function read(url: string, params: Record<string, unknown>): Promise<ToolResult> {
  try {
    const data = await makeGraphApiCall(url, { access_token: getAccessToken(), ...params });
    return {
      content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      structuredContent: data as Record<string, unknown>,
    };
  } catch (error) {
    return { content: [{ type: "text", text: handleApiError(error) }] };
  }
}

export function registerDatasetTools(server: McpServer): void {
  server.registerTool(
    "meta_ads_list_ad_account_pixels",
    {
      title: "List Meta Pixels and Datasets of an Ad Account",
      description: `List the Pixels (datasets) an ad account can use, with when each last received an event.

A dataset ID is the pixel ID: pass it to meta_ads_get_pixel_stats and meta_ads_get_dataset_quality.

Args:
  - act_id (string): Ad account ID prefixed with 'act_', e.g., 'act_1234567890'
  - fields (string[]): Defaults to ${PIXEL_FIELDS.join(", ")}
  - limit / after / before: Pagination

Returns:
  { data: [{ id, name, last_fired_time, is_unavailable, enable_automatic_matching, automatic_matching_fields, first_party_cookie_status, ... }], paging }

Examples:
  - Use when: "Which pixels does this ad account have, and are they firing?"`,
      inputSchema: z
        .object({
          act_id: z.string().describe("Ad account ID prefixed with 'act_', e.g., 'act_1234567890'"),
          fields: FieldsSchema.describe(`Fields to retrieve. Defaults to ${PIXEL_FIELDS.join(", ")}`),
        })
        .merge(PaginationSchema),
      annotations: READ_ANNOTATIONS,
    },
    async ({ act_id, fields, limit, after, before }) =>
      read(`${FB_GRAPH_URL}/${act_id}/adspixels`, prepareParams({}, { fields: fields ?? PIXEL_FIELDS, limit, after, before }))
  );

  server.registerTool(
    "meta_ads_get_pixel",
    {
      title: "Get a Meta Pixel (Dataset)",
      description: `Read one Pixel (dataset): its name, owner, last event received, automatic advanced matching and first-party cookie settings.

Args:
  - pixel_id (string): Pixel or dataset ID
  - fields (string[]): Defaults to ${PIXEL_FIELDS.join(", ")}

Examples:
  - Use when: "Is automatic advanced matching on for this pixel?"`,
      inputSchema: z.object({
        pixel_id: z.string().describe("Pixel or dataset ID"),
        fields: FieldsSchema.describe(`Fields to retrieve. Defaults to ${PIXEL_FIELDS.join(", ")}`),
      }),
      annotations: READ_ANNOTATIONS,
    },
    async ({ pixel_id, fields }) => read(`${FB_GRAPH_URL}/${pixel_id}`, prepareParams({}, { fields: fields ?? PIXEL_FIELDS }))
  );

  server.registerTool(
    "meta_ads_get_pixel_stats",
    {
      title: "Get Meta Pixel Event Stats",
      description: `Count the events a Pixel (dataset) received, grouped by an aggregation. Data goes back seven days at most.

Conversions API status: aggregation 'event_source' splits browser (Pixel) events from server (Conversions API) events. With event_source 'SERVER_ONLY' and aggregation 'event', it lists the events the Conversions API sends. No server events means the Conversions API is not set up or not sending.

Args:
  - pixel_id (string): Pixel or dataset ID
  - aggregation (string): One of ${PIXEL_STATS_AGGREGATIONS.join(", ")}. Default 'event' (top 100 events by hour). 'event_total_counts' totals each event over the whole span, 'match_keys' counts the customer information keys sent.
  - start_time / end_time (string): Unix timestamp or ISO 8601. end_time defaults to now
  - event_source (string): 'WEB_ONLY' or 'SERVER_ONLY'
  - event (string): Event name, for aggregation 'custom_data_field'

Returns:
  { data: [{ aggregation, start_time, data: [{ value, count }] }] }`,
      inputSchema: z.object({
        pixel_id: z.string().describe("Pixel or dataset ID"),
        aggregation: z.enum(PIXEL_STATS_AGGREGATIONS).optional().describe("How to group the counts. Default 'event'"),
        start_time: z.string().optional().describe("Unix timestamp or ISO 8601, at most seven days ago"),
        end_time: z.string().optional().describe("Unix timestamp or ISO 8601. Defaults to now"),
        event_source: z.enum(["WEB_ONLY", "SERVER_ONLY"]).optional().describe("Only browser events, or only server (Conversions API) events"),
        event: z.string().optional().describe("Event name, used with aggregation 'custom_data_field'"),
      }),
      annotations: READ_ANNOTATIONS,
    },
    async ({ pixel_id, aggregation, start_time, end_time, event_source, event }) =>
      read(`${FB_GRAPH_URL}/${pixel_id}/stats`, prepareParams({}, { aggregation, start_time, end_time, event_source, event }))
  );

  server.registerTool(
    "meta_ads_get_dataset_quality",
    {
      title: "Get Meta Dataset Quality (Event Match Quality, Deduplication, Conversions API)",
      description: `Read the quality report Events Manager shows for a dataset's web events sent through the Conversions API.

Per event:
  - event_match_quality.composite_score: Event Match Quality, out of 10
  - event_match_quality.match_key_feedback: share of events carrying each customer information key (email, phone, fbp, fbc, external_id, ip, user agent...)
  - event_match_quality.diagnostics: problems found, with how many events they affect and how to fix them
  - event_coverage: share of the Pixel's events the Conversions API also sends
  - dedupe_key_feedback: share of browser and server events carrying each deduplication key (event_id, external_id, fbp)
  - data_freshness: how often server events arrive (real_time, hourly...)
  - event_delay: share of events sent more than 2 h and 24 h late

Meta computes it for web events received through the Conversions API only. An empty 'web' list means the dataset receives no server events.

Args:
  - dataset_id (string): Dataset (Pixel) ID
  - agent_name (string, optional): Only the events a partner sent with this partner_agent
  - fields (string, optional): Graph fields expression. Defaults to ${DATASET_QUALITY_FIELDS}`,
      inputSchema: z.object({
        dataset_id: z.string().describe("Dataset (Pixel) ID"),
        agent_name: z.string().optional().describe("Only the events sent with this partner_agent"),
        fields: z.string().optional().describe(`Graph fields expression. Defaults to ${DATASET_QUALITY_FIELDS}`),
      }),
      annotations: READ_ANNOTATIONS,
    },
    async ({ dataset_id, agent_name, fields }) =>
      read(`${FB_GRAPH_URL}/dataset_quality`, { dataset_id, fields: fields ?? DATASET_QUALITY_FIELDS, ...(agent_name ? { agent_name } : {}) })
  );
}
