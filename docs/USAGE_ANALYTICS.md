# Usage analytics

The Analytics entry in the application sidebar opens `/admin`, a dedicated workspace with its own navigation. It preserves the owner's existing public access policy. No wallet connection is needed to read the dashboard or request its supported record operations.

## Reports

- Overview: page views, browser sessions, feature events, reported failures, daily trends, popular pages, and a UTC activity heatmap.
- Product usage: feature counts, deployment stages, environments, templates, and normalized routes.
- Audience: countries, device categories, browser families, and referring hosts.
- Operations: a recent observation timeline and the existing bounded evidence-maintenance actions.

Choose 7, 30, or 60 inclusive UTC calendar days. Refresh manually, enable a one-minute refresh interval, or export the displayed daily series as CSV. Charts have readable counts and a daily data table. Empty, unavailable, and partial datasets are distinct states.

## Definitions and limitations

Page views count observed route visits. Query-string changes are not separate visits. The dashboard excludes its own page views. Browser sessions are distinct valid identifiers stored per browser tab; they do not identify unique people. Feature events include requests and outcomes, so one workflow can emit several events. Deployment stages are independent counts, not a conversion funnel or verified on-chain totals.

The report reads existing first-party events through `/api/admin/usage`. Queries are limited to 50,000 records and report truncation explicitly. A narrower range can avoid the limit. The endpoint is rate limited, does not cache responses, and does not return session identifiers, wallet hashes, raw user agents, or contract addresses. Maintenance continues to use independently checked RPC evidence rather than analytics counts.

Country is the hosting network's approximate country code, when supplied. Device and browser categories are derived from request headers. Referrals store only a bounded hostname, without credentials, paths, queries, or fragments. These new dimensions are not backfilled or inferred for historical events. Unknown categories remain visible. Missing or blocked client tracking can reduce counts; client events can also be simulated and do not establish chain evidence.

The existing analytics schema already provides metadata and session columns, so no database migration is required. The privacy page describes the added coarse dimensions and existing storage practices. The application keeps the existing retention process.

## Visual system

The dashboard uses the shared font, text-size preference, light and dark themes, and monochrome surfaces. Red is limited to link underlines, selected navigation indicators, and the trend line. Dividers and bar charts remain neutral.
