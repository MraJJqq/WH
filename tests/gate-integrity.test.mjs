import test from "node:test";
import assert from "node:assert/strict";
import {
 normalizeGateCandle, findGateCandleGaps, expectedGateCandleStart,
 alignGateCandleBoundary, countMisalignedGateCandles, checkGateSeriesIntegrity
} from "../kline/gate-kline-controller.js";
await import("../modules/shared/instrument-catalog.js");
const { INSTRUMENTS, GATE_CONTRACTS } = await import("../modules/shared/universe-v14.js");

test("WH catalog contains only EURUSD and GBPUSD with native Gate TradFi symbols",()=>{
 assert.deepEqual(INSTRUMENTS.map(x=>x.symbol),["EURUSD","GBPUSD"]);
 for(const item of INSTRUMENTS)assert.equal(GATE_CONTRACTS[item.symbol],item.symbol);
});
test("Gate TradFi candle objects normalize seconds and OHLC",()=>{
 const row=normalizeGateCandle({t:"1797638400",o:"1.08",h:"1.09",l:"1.07",c:"1.085"});
 assert.deepEqual([row.t,row.o,row.h,row.l,row.c,row.v,row.q],[1797638400,1.08,1.09,1.07,1.085,0,0]);
 assert.equal(normalizeGateCandle({t:"1797638400",o:"1.08",h:"1.07",l:"1.09",c:"1.085"}),null);
});
test("Gate native Forex periods are 1H, 4H and 1D",()=>{
 const now=Date.UTC(2026,11,24,12,34,56),marketOffset=2*3600;
 for(const tf of ["1H","4H","1D"]){
  const step={"1H":3600,"4H":14400,"1D":86400}[tf];
  const closedStart=Math.floor((now/1000+marketOffset)/step)*step-marketOffset-step;
  const rows=[{t:closedStart,o:1,h:1.1,l:.9,c:1.05,v:0,q:0}];
  assert.equal((alignGateCandleBoundary(now,tf)/1000)%1,0);
  assert.equal(expectedGateCandleStart(tf,now,rows),closedStart);
 }
});
test("internal weekday gap detector identifies missing native candles",()=>{
 const rows=[{t:Date.UTC(2026,11,22,8)/1000,o:1,h:1,l:1,c:1,v:0,q:0},{t:Date.UTC(2026,11,22,12)/1000,o:1,h:1,l:1,c:1,v:0,q:0}];
 assert.deepEqual(findGateCandleGaps(rows,"1H"),[{from:Date.UTC(2026,11,22,9)/1000,to:Date.UTC(2026,11,22,11)/1000,count:3}]);
});
test("weekend and Gate holiday closures are excluded from expected Forex gaps",()=>{
 const friday=Date.UTC(2026,11,24,22)/1000,monday=Date.UTC(2026,11,27,22)/1000;
 assert.deepEqual(findGateCandleGaps([{t:friday,o:1,h:1,l:1,c:1},{t:monday,o:1,h:1,l:1,c:1}],"1D"),[]);
});
test("Gate Forex calendar applies weekend and published full-market holidays in Gate time",async()=>{
 const {isGateForexClosedBar,gateForexMarketDate}=await import("../kline/gate-forex-calendar.js");
 assert.equal(gateForexMarketDate(Date.UTC(2026,11,24,22)/1000),"2026-12-25");
 assert.equal(isGateForexClosedBar(Date.UTC(2026,11,24,22)/1000),true);
 assert.equal(isGateForexClosedBar(Date.UTC(2026,11,23,22)/1000),false);
 assert.equal(isGateForexClosedBar(Date.UTC(2026,11,26,22)/1000),true);
});
test("Gate Forex calendar applies the Gate Europe trading timezone and seasonal DST offset",async()=>{
 const {isGateForexClosedBar,gateForexMarketDate}=await import("../kline/gate-forex-calendar.js");
 const summerMonday=Date.UTC(2026,2,29,21)/1000;
 assert.equal(gateForexMarketDate(summerMonday),"2026-03-30");
 const christmasMidnight=Date.UTC(2026,11,24,22)/1000;
 assert.equal(gateForexMarketDate(christmasMidnight),"2026-12-25");
 assert.equal(isGateForexClosedBar(christmasMidnight),true);
});
test("series integrity does not impose crypto UTC+8 alignment on Gate-native timestamps",()=>{
 const rows=[{t:1797638400,o:1,h:1.1,l:.9,c:1.05,v:0,q:0}];
 assert.equal(countMisalignedGateCandles(rows,"1D"),0);
 assert.equal(checkGateSeriesIntegrity(rows,"1D",Date.now()).misaligned,0);
});
