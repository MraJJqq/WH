import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
 normalizeGateCandle, findGateCandleGaps, expectedGateCandleStart, buildGateEmaArrays, createGateKlineController, getClosedGateCandles
} from "../kline/gate-kline-controller.js";

test("Gate TradFi candle objects normalize without synthetic volume fields",()=>{
 const row=normalizeGateCandle({t:1797638400,o:"1.10",h:"1.12",l:"1.09",c:"1.11"});
 assert.deepEqual([row.t,row.o,row.h,row.l,row.c,row.v,row.q],[1797638400,1.1,1.12,1.09,1.11,0,0]);
});
test("controller uses native Gate 1H, 4H and 1D REST endpoints with a 500-row cap",async()=>{
 const source=await readFile(new URL("../kline/gate-kline-controller.js",import.meta.url),"utf8");
 assert.match(source,/\/api\/v4\/tradfi\/symbols\//);
 assert.match(source,/kline_type:KLINE_TYPES\[tf\]/);
 assert.match(source,/begin_time,end_time,limit:PAGE/);
 assert.match(source,/const PAGE=500/);
 assert.doesNotMatch(source,/\/api\/v4\/futures\/usdt\/candlesticks/);
 assert.match(source,/view\.setCandles\(rows\)/);
 assert.match(source,/void prepareEmaDisplay\(/);
});
test("controller uses cache-first display and incremental history edge pagination",async()=>{
 const controller=await readFile(new URL("../kline/gate-kline-controller.js",import.meta.url),"utf8");
 const view=await readFile(new URL("../kline/v14-kline-view.js",import.meta.url),"utf8");
 const runtime=await readFile(new URL("../modules/v14-runtime.js",import.meta.url),"utf8");
 assert.match(controller,/async function loadOlderHistory\(\)/);
 assert.match(controller,/oldest-PAGE\*TF\[tf\]/);
 assert.match(controller,/fetchHistory\(contract,tf,start,end\)/);
 assert.match(controller,/history-edge-loaded/);
 assert.match(view,/function checkHistoryEdge\(\)/);
 assert.match(runtime,/onHistoryEdge:\(\)=>\{if\(controllerReady&&controller\)return controller\.loadOlderHistory\(\);\}/);
});
test("Forex EMA uses the same closed-candle-only pipeline on native periods",()=>{
 const now=Date.parse("2026-12-24T12:34:56Z"),tf="1H",step=3600,marketOffset=2*3600,latest=Math.floor((now/1000+marketOffset)/step)*step-marketOffset-step;
 const rows=Array.from({length:700},(_,i)=>{const c=1+i/10000;return {t:latest-(699-i)*step,o:c,h:c+.001,l:c-.001,c,v:0,q:0};});
 rows.push({t:latest+step,o:1.2,h:1.21,l:1.19,c:1.205,v:0,q:0});
 const result=buildGateEmaArrays(rows,tf,now);
 assert.equal(result.closed.length,700);
 assert.equal(result.values["676"][700],result.values["676"][699]);
});
test("Gate market close_time closes the active Forex candle even before a fixed 24-hour boundary",()=>{
 const now=Date.UTC(2026,11,24,22)/1000,row={t:now-12*3600,o:1.08,h:1.09,l:1.07,c:1.085,v:0,q:0};
 const controller=createGateKlineController({view:{},instruments:[{symbol:"EURUSD",contract:"EURUSD"}]});
 try{
  controller.updateMarketStatus([{symbol:"EURUSD",status:"open",close_time:now+12*3600}]);
  assert.deepEqual(getClosedGateCandles([row],"1D",now*1000,"EURUSD"),[]);
  controller.updateMarketStatus([{symbol:"EURUSD",status:"closed",close_time:now-60}]);
  assert.deepEqual(getClosedGateCandles([row],"1D",now*1000,"EURUSD"),[row]);
 }finally{controller.destroy();}
});
test("Forex gap detection does not create weekend candles",()=>{
 const friday=Date.UTC(2026,11,25,8)/1000,monday=Date.UTC(2026,11,28,8)/1000;
 assert.deepEqual(findGateCandleGaps([{t:friday,o:1,h:1,l:1,c:1},{t:monday,o:1,h:1,l:1,c:1}],"1D"),[]);
});
