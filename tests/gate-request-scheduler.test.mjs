import test from "node:test";
import assert from "node:assert/strict";
import { requestGateJSON, gateRequestSchedulerState } from "../kline/gate-request-scheduler.js";
import { withKlineSeriesLock } from "../kline/series-coordinator.js";

const response=()=>({ok:true,status:200,headers:{get:()=>null},json:async()=>({timestamp:1797638400000,data:{list:[{t:1,c:2}]}})});
test("Gate TradFi scheduler unwraps data.list and coalesces identical in-flight requests",async()=>{
 let calls=0;
 const fetchImpl=async()=>{calls++;await new Promise(resolve=>setTimeout(resolve,15));return response();};
 const url="https://api.gateio.ws/api/v4/tradfi/symbols/EURUSD/klines?kline_type=1h&limit=500";
 const [a,b]=await Promise.all([
  requestGateJSON(url,{seriesKey:"gate-tradfi:EURUSD:1H",fetchImpl}),
  requestGateJSON(url,{seriesKey:"gate-tradfi:EURUSD:1H",fetchImpl})
 ]);
 assert.equal(calls,1);
 assert.deepEqual(a.rows,[{t:1,c:2}]);
 assert.deepEqual(b.rows,[{t:1,c:2}]);
 assert.equal(a.serverTimestamp,1797638400000);
 assert.equal(gateRequestSchedulerState().active,0);
});
test("Gate TradFi scheduler supports ticker object responses",async()=>{
 const fetchImpl=async()=>({ok:true,status:200,headers:{get:()=>null},json:async()=>({timestamp:1797638400000,data:{last_price:"1.08542",today_open_price:"1.08310",status:"open"}})});
 const result=await requestGateJSON("https://api.gateio.ws/api/v4/tradfi/symbols/EURUSD/tickers",{seriesKey:"gate-tradfi:EURUSD:ticker",responseType:"data",fetchImpl});
 assert.equal(result.data.last_price,"1.08542");
 assert.equal(result.data.today_open_price,"1.08310");
 assert.equal(result.serverTimestamp,1797638400000);
});

test("Gate scheduler enforces its three-request concurrency ceiling",async()=>{
 let active=0,maxActive=0;
 const fetchImpl=async()=>{active++;maxActive=Math.max(maxActive,active);await new Promise(resolve=>setTimeout(resolve,15));active--;return response();};
 const requests=Array.from({length:7},(_,i)=>requestGateJSON("https://api.gateio.ws/candles?series="+i,{seriesKey:"series-"+i,fetchImpl}));
 await Promise.all(requests);
 assert.ok(maxActive<=3,"observed concurrency "+maxActive);
 assert.equal(gateRequestSchedulerState().active,0);
});
test("Gate series lock serializes writes for the same series",async()=>{
 let active=0,maxActive=0;
 const work=()=>withKlineSeriesLock("same-series",async()=>{active++;maxActive=Math.max(maxActive,active);await new Promise(resolve=>setTimeout(resolve,10));active--;});
 await Promise.all([work(),work(),work()]);
 assert.equal(maxActive,1);
});
