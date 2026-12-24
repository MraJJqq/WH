import test from "node:test";
import assert from "node:assert/strict";
import { EMA_PERIODS } from "../kline/ema-engine.js";
import { buildGateEmaArrays, expectedGateCandleStart } from "../kline/gate-kline-controller.js";
const TIMEFRAMES=["1H","4H","1D"];
const STEP={"1H":3600,"4H":14400,"1D":86400};

test("unfinished Gate Forex candles are excluded from EMA input for all native periods",()=>{
 const now=Date.parse("2026-12-24T12:34:56Z");
 for(const tf of TIMEFRAMES){
  const step=STEP[tf],marketOffset=2*3600,latestClosed=Math.floor((now/1000+marketOffset)/step)*step-marketOffset-step;
  const closed=Array.from({length:700},(_,i)=>{const c=100+i;return {t:latestClosed-(699-i)*step,o:c,h:c+2,l:c-1,c,v:0,q:0};});
  const forming={t:latestClosed+step,o:800,h:805,l:799,c:804,v:0,q:0};
  const rows=[...closed,forming],result=buildGateEmaArrays(rows,tf,now);
  assert.equal(result.closed.length,700,tf);
  for(const period of EMA_PERIODS){
   assert.equal(result.values[String(period)].length,701,tf+" EMA "+period);
   assert.ok(Number.isFinite(result.values[String(period)][699]),tf+" closed EMA "+period);
   assert.equal(result.values[String(period)][700],result.values[String(period)][699],tf+" forming candle carry "+period);
  }
 }
});
