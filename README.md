# WH · Gate Forex

WH is an independent Gate TradFi Forex market-viewing application. Its presentation, interaction, K-line, EMA, cache, drawing, card, logo, and lifecycle systems are based on the stable V14 implementation. The market-data adapter is specific to Gate TradFi.

## Instruments and periods

- EURUSD
- GBPUSD
- Native Gate TradFi periods: 1H, 4H, 1D

## Gate market-data rules

- Market status and session times: `GET /api/v4/tradfi/symbols`.
- Latest card quotes: `GET /api/v4/tradfi/symbols/{symbol}/tickers`.
- Native candles and historical backfill: `GET /api/v4/tradfi/symbols/{symbol}/klines`.
- K-line requests use Gate's native `kline_type` values (`1h`, `4h`, `1d`) and a maximum page size of 500.
- REST polling cadence for cards and the selected K-line is 60 seconds. No futures or spot WebSocket subscription is used.
- Gate's live symbol status, `open_time`, `close_time`, and `next_open_time` take precedence for current session state and for deciding when the active candle is closed (including early market closes).
- Weekend and published full-market holiday closures are handled by `kline/gate-forex-calendar.js`. Gate does not expose a public historical holiday-calendar API; update this file from Gate's monthly CFD holiday schedule when a new schedule is published. Current entries cover the published December 2026 schedule and January 1, 2027 closure.

## Data lifecycle

The V14 cache-first display, IndexedDB persistence, history backfill, cross-tab request coordination, K-line rendering, EMA preparation, drawing tools, card rotation, and device lifecycle are retained. Gate TradFi candles remain native; no synthetic timeframe aggregation is performed.

## Validation

Run `npm test` before treating a commit as stable.
