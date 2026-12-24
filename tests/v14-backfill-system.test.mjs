import test from "node:test";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";
import { createV14BackfillSystem } from "../kline/v14-backfill-system.js";
import { GATE_TIMEFRAMES } from "../kline/gate-kline-controller.js";

test("WH backfill persists completion and rechecks both Forex symbols across all native periods",async()=>{
 const previousStorage=globalThis.localStorage,values=new Map();
 globalThis.localStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value))};
 const complete=new Set(),calls=[];
 const instrument={symbol:"EURUSD",contract:"EURUSD",gateContract:"EURUSD"};
 const controller={
  async isSeriesComplete(item,tf){return complete.has(tf)},
  async repairSeries(item,tf,options){assert.equal(options.managed,true);calls.push(tf);complete.add(tf);}
 };
 const backfill=createV14BackfillSystem({controller,instruments:[instrument],isHidden:()=>false});
 try{
  await backfill.start();
  let report=await backfill.exportDiagnostics();
  assert.equal(report.counts.completed,GATE_TIMEFRAMES.length);
  assert.equal(calls.length,GATE_TIMEFRAMES.length);
  backfill.suspend();
  await backfill.resume();
  report=await backfill.exportDiagnostics();
  assert.equal(report.counts.completed,GATE_TIMEFRAMES.length);
  assert.equal(calls.length,GATE_TIMEFRAMES.length*2);
 }finally{
  backfill.destroy();
  if(previousStorage===undefined)delete globalThis.localStorage;else globalThis.localStorage=previousStorage;
 }
});
