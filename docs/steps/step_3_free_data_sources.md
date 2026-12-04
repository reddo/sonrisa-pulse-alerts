# Step 3: Free Data Source Research by Event Domain

## 1. Breaking News

- **Candidate Free Sources:** Direct publisher/wire RSS/Atom feeds, GDELT Project, free-tier news APIs, and permitted public/social wire feeds.
- **Latency & Quotas:** Typically ~1–15 minutes depending on poll cadence and indexing lag; RSS feeds rely on polite polling (`ETag` / `If-Modified-Since`) and backoff, while free news APIs enforce request caps and sometimes delay latest items.
- **Fields & Licensing:** Title, summary, canonical URL, timestamp, source name, and optional topic/geo/entities; full-text redistribution or commercial resale is often restricted, so track `attribution_required`, `link_back_only`, and `commercial_use_allowed`.
- **Reliability & Confirmation Fit:** High noise and duplicate syndication make multi-source clustering and source `weight` tuning important.

## 2. Market Movements

- **Candidate Free Sources:** SEC EDGAR API (with required `User-Agent` declaration), public crypto/FX spot endpoints, free equity/market quote feeds, and financial news feeds.
- **Latency & Quotas:** Ranges from seconds/minutes on active crypto/filing endpoints to 15+ minutes or end-of-day on free equity feeds; subject to rate limits and fair-use rules.
- **Fields & Licensing:** Ticker/symbol, asset class, price, percentage/absolute move, filing/event type, and timestamps; watch display delays and redistribution rules (`data_delay_minutes`, `non_display_only`, `redistribution_permitted`).
- **Reliability & Confirmation Fit:** Free quote feeds can experience delays, gaps, or 429s during market spikes; cross-checking sources or pairing price moves with filings/news improves confidence.

## 3. Natural Disasters

- **Candidate Free Sources:** USGS Earthquake Hazards Program (GeoJSON/FDSN), GDACS, NOAA/NWS API & CAP feeds, and NASA EONET.
- **Latency & Quotas:** Often ~1–5 minutes for key seismic and hazard feeds; keyless or open feeds still benefit from fair-use headers, caching, and sensible poll intervals.
- **Fields & Licensing:** Coordinates, region names, hazard type, magnitude/alert level, timestamps, and links; seismic magnitudes often revise over time, so `dedup_group_id` updates are essential.
- **Reliability & Confirmation Fit:** Authoritative agency feeds provide strong anchors for multi-source confirmation while allowing `Critical` threshold events to move quickly when urgency demands.

## Summary Comparison

| Domain | Best Free Source Types | Typical Latency | Main Risk / Constraint |
| --- | --- | --- | --- |
| Breaking News | Publisher/wire RSS, GDELT, free news APIs | ~1–15 min | Noise, duplicates, full-text limits |
| Market Movements | SEC EDGAR, crypto/FX endpoints, free quote feeds | Seconds to 15+ min | Delayed quotes, rate limits, licensing |
| Natural Disasters | USGS, NOAA/NWS, GDACS, NASA EONET | ~1–5 min (key feeds) | Magnitude/status revisions, geo matching |
