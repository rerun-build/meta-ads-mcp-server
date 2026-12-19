import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
export declare const PIXEL_FIELDS: string[];
export declare const PIXEL_STATS_AGGREGATIONS: readonly ["event", "event_total_counts", "event_source", "event_processing_results", "event_detection_method", "event_value_count", "match_keys", "had_pii", "pixel_fire", "browser_type", "device_os", "device_type", "host", "url", "url_by_rule", "custom_data_field"];
export declare const DATASET_QUALITY_FIELDS = "web{event_name,event_match_quality{composite_score,match_key_feedback,diagnostics},event_coverage,dedupe_key_feedback,data_freshness,event_delay}";
export declare function registerDatasetTools(server: McpServer): void;
//# sourceMappingURL=datasets.d.ts.map