import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const read=path=>readFile(new URL("../"+path,import.meta.url),"utf8");

test("WH runtime retains V14 presentation lifecycle and uses Gate TradFi REST only",async()=>{
 const runtime=await read("modules/v14-runtime.js");
 for(const token of ["createV14KlineView","mountV14DrawingTools","createGateKlineController","createV14BackfillSystem","createV14MaintenanceCoordinator","userRotationPaused=true","startForexPolling"])assert.ok(runtime.includes(token),token);
 assert.doesNotMatch(runtime,/createGateWebSocketSubscriptions|api\.gateio\.ws\/api\/v4\/futures|pendingRealtime|Bitget|api\.bitget\.com/);
});
test("WH timeframe switching preserves the V14 immediate timeframe transition behavior",async()=>{
 const runtime=await read("modules/v14-runtime.js");
 const start=runtime.indexOf("if(!symbolChanged&&timeframeChanged){");
 const end=runtime.indexOf("\n }\n app.classList.add",start);
 const branch=runtime.slice(start,end);
 assert.match(runtime,/async function beginTransition\(target\)\{/);
 assert.match(branch,/await controller\.select\(item\.symbol,GATE_CONTRACTS\[item\.symbol\],timeframe\)/);
 assert.doesNotMatch(branch,/is-symbol-transitioning|1500|setTimeout/);
});
test("WH exposes only native Gate Forex periods 1H, 4H and 1D",async()=>{
 const runtime=await read("modules/v14-runtime.js"),wheel=await read("modules/timeframe-switch/index.html"),logo=await read("modules/logo/logo.js"),controller=await read("kline/gate-kline-controller.js");
 assert.match(runtime,/TIMEFRAMES=\["1H","4H","1D"\]/);
 assert.match(wheel,/RAW=\['1H','4H','1D'\]/);
 assert.match(logo,/"1H":3600000/);assert.match(logo,/"4H":14400000/);assert.match(logo,/"1D":86400000/);
 assert.match(controller,/"1H":3600/);assert.match(controller,/"4H":14400/);assert.match(controller,/"1D":86400/);
});
test("WH catalog and cards contain only EURUSD and GBPUSD and remain paused by default",async()=>{
 const cards=await read("cards/rolling-cards.js"),catalog=await read("modules/shared/instrument-catalog.js"),universe=await read("modules/shared/universe-v14.js");
 assert.match(cards,/var paused=true;/);
 assert.match(cards,/asset\.name\|\|name/);
 assert.match(catalog,/\["EURUSD","EURUSD"/);assert.match(catalog,/\["GBPUSD","GBPUSD"/);
 assert.doesNotMatch(catalog,/BTCUSDT|HYPEUSDT|XAUUSDT|NVDAUSDT/);
 assert.match(universe,/\["EURUSD","GBPUSD"\]/);
});
test("WH entry point uses its own release identity and V14 presentation assets",async()=>{
 const html=await read("index.html");
 assert.match(html,/<title>WH · Gate Forex/);
 assert.match(html,/modules\/v14-runtime\.js/);
 assert.match(html,/cards\/rolling-cards\.css/);
 assert.match(html,/full-screen-dynamic\.css/);
});
test("Gate TradFi controller preserves cache-first K-line and background EMA preparation",async()=>{
 const source=await read("kline/gate-kline-controller.js"),scheduler=await read("kline/gate-request-scheduler.js");
 assert.match(source,/\/api\/v4\/tradfi\/symbols\//);
 assert.match(source,/kline_type:KLINE_TYPES\[tf\]/);
 assert.match(source,/begin_time,end_time,limit:PAGE/);
 assert.match(source,/const PAGE=500/);
 assert.match(source,/vegas-wh-gate-forex-cache/);
 assert.match(source,/view\.setCandles\(rows\)/);
 assert.match(source,/void prepareEmaDisplay\(/);
 assert.match(scheduler,/body\?\.data\?\.list/);
 assert.doesNotMatch(source,/\/api\/v4\/futures\/usdt\/candlesticks|gate-usdt:/);
});
test("Gate Forex market polling respects live status and uses one-minute REST cadence",async()=>{
 const runtime=await read("modules/v14-runtime.js");
 assert.match(runtime,/\/api\/v4\/tradfi\/symbols/);
 assert.match(runtime,/\/tickers/);
 assert.match(runtime,/state\?\.status==="open"/);
 assert.match(runtime,/controller\.updateMarketStatus\(rows\)/);
 assert.match(runtime,/},60000\)/);
 assert.match(runtime,/requestGateJSON/);
 assert.match(runtime,/responseType:"data"/);
 assert.doesNotMatch(runtime,/createGateWebSocketSubscriptions|futures\.tickers|futures\.candlesticks/);
});
test("WH history proof accepts only Gate Forex native intervals",async()=>{
 const proof=await read("kline/history-boundary-proof.js");
 assert.match(proof,/"1H":3600/);assert.match(proof,/"4H":14400/);assert.match(proof,/"1D":86400/);
 assert.doesNotMatch(proof,/"2H"|"8H"|"15m"|"30m"/);
});
test("WH backfill uses isolated Gate TradFi cache and task namespaces",async()=>{
 const backfill=await read("kline/v14-backfill-system.js");
 assert.match(backfill,/vegas-wh-forex-backfill-tasks/);
 assert.match(backfill,/vegas-wh-forex-backfill-lifecycle/);
 assert.match(backfill,/gate-tradfi:/);
 assert.match(backfill,/controller\.repairSeries\(instrument,task\.timeframe,\{managed:true\}\)/);
});
