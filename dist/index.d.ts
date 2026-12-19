#!/usr/bin/env node
/**
 * Meta Ads MCP Server
 *
 * MCP server for the Meta (Facebook) Ads API. Provides 39 read tools to
 * manage and analyze ad accounts, campaigns, ad sets, ads, creatives, media
 * assets, insights, activity logs, targeting catalog (interests/behaviors/
 * geo/demographics + audience-size estimation), Facebook Pages, Pixels and
 * datasets (event stats, Event Match Quality, deduplication, Conversions API),
 * plus a pure image-crops utility — via the Meta Graph API v22.0.
 *
 * Opt-in: setting META_ADS_ENABLE_WRITE_TOOLS=true also registers 19
 * write/lifecycle tools — create/update/delete/pause/resume at the
 * campaign/ad set/ad levels, create/update for ad creatives, image upload,
 * and campaign budget schedules. Off by default — these operations are
 * destructive or hard to reverse.
 *
 * Usage (stdio):
 *   node dist/index.js --access-token <YOUR_META_ACCESS_TOKEN>
 *   META_ADS_ACCESS_TOKEN=<token> node dist/index.js
 *
 * Usage (remote HTTP):
 *   TRANSPORT=http META_ADS_ACCESS_TOKEN=<token> node dist/index.js
 *   TRANSPORT=http META_ADS_ACCESS_TOKEN=<token> PORT=3000 node dist/index.js
 */
export {};
//# sourceMappingURL=index.d.ts.map