# WH architecture

## System baseline

WH is an independent Gate TradFi Forex market-viewing application. Its presentation and interaction systems are copied from the stable V14 baseline. The data adapter, market calendar, instrument catalog, and native periods are specific to Gate TradFi Forex.

The retained V14 systems are the K-line view and viewport, EMA engine and overlay, drawing tools, logo module, rolling cards, timeframe wheel, lifecycle handling, symbol rotation, transition timing, pause behavior, cache-first rendering, cross-tab coordination, and background EMA preparation.

## Instruments and native periods

- EURUSD
- GBPUSD
- Gate-native 1H, 4H, and 1D candles
- No synthetic period aggregation

## Gate TradFi REST adapter

- Public market status and session fields: `GET /api/v4/tradfi/symbols`.
- Public card ticker: `GET /api/v4/tradfi/symbols/{symbol}/tickers`.
- Public native candle history and latest candle: `GET /api/v4/tradfi/symbols/{symbol}/klines`.
- K-line `kline_type`: `1h`, `4h`, `1d`; maximum 500 rows per request.
- Card quotes and the selected K-line are polled every 60 seconds through the shared REST request scheduler.
- Gate live `status`, `open_time`, `close_time`, and `next_open_time` fields control current market-state handling.
- Gate's public API does not expose a historical holiday-calendar endpoint. Weekend closures and published full-Forex holidays are represented in `kline/gate-forex-calendar.js`; update the holiday list from Gate's monthly CFD holiday schedule.
- No Gate futures/spot WebSocket code or crypto contract mapping is active.

## K-line and EMA lifecycle

1. Read the selected Gate TradFi series from the isolated WH IndexedDB cache.
2. Render available K-line cache immediately; history repair and EMA preparation do not block chart display.
3. Reconcile the latest native REST candles and backfill history in the background.
4. Persist incoming REST candle snapshots asynchronously; detect missing open-market candles and trigger targeted repair.
5. Build EMA from closed candles only; retain the V14 display behavior that carries the last closed EMA value across the forming candle.
6. Keep bounded in-memory K-line, metadata, and EMA hot caches; invalidate them on writes and cross-tab updates.
7. Suspend/resume polling and history repair with page lifecycle events.

## Storage isolation

WH uses separate Gate TradFi market-cache, backfill-task, drawing, request-coordination, and page-state namespaces. V14 presentation and drawing modules remain structurally intact while WH-specific storage keys prevent cache collisions with V14.
