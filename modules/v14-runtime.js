import { createLifecycleScope } from "./shared/lifecycle.js";
import { INSTRUMENTS, GATE_CONTRACTS, createSessionQueue } from "./shared/universe-v14.js";
import { mountV14DrawingTools } from "./drawing-tools/v14-drawing-tools.js";
import { createPageLifecycle } from "./shared/page-lifecycle-v14.js";
import { createV14KlineView } from "../kline/v14-kline-view.js";
import { createGateKlineController } from "../kline/gate-kline-controller.js";
import { normalizeGateCardTicker } from "../cards/gate-card-ticker.js";
import { createKlineRotationPause } from "./kline-rotation-pause.js";
import { createV14BackfillSystem } from "../kline/v14-backfill-system.js";
import { createV14MaintenanceCoordinator } from "../kline/v14-maintenance-coordinator.js";

const lifecycle=createLifecycleScope();
const app=document.getElementById("app"),rollingFrame=document.getElementById("rolling-cards-frame"),logoFrame=document.getElementById("logo-frame"),timeframeFrame=document.getElementById("timeframe-frame"),klineHost=document.getElementById("kline-host");
const STORAGE="vegas-wh-selected-timeframe",RANDOM_START="vegas-wh-last-random-start",TIMEFRAMES=["1H","4H","1D"];
let timeframe="4H",destroyed=false,logoIndex=0,rotationTimer=null,transitionTimer=null,interactionResumeTimer=null,userRotationPaused=true,transitionActive=false,activeTarget=null,queuedTarget=null,transitionRun=0,pageLifecycle=null,marketPollTimer=null,marketPollBusy=false,controller=null,backfill=null,maintenance=null,activeUniverse=INSTRUMENTS,universeReady=false,controllerReady=false;
const marketState=new Map();
const interactionLocks=new Set();
let sessionQueue=[...createSessionQueue()],previous="";
try{const saved=localStorage.getItem(STORAGE);if(TIMEFRAMES.includes(saved))timeframe=saved;previous=localStorage.getItem(RANDOM_START)||"";const first=sessionQueue.findIndex(item=>item.symbol!==previous);if(first>0)sessionQueue=[...sessionQueue.slice(first),...sessionQueue.slice(0,first)];else if(first<0&&sessionQueue.length>1)sessionQueue.push(sessionQueue.shift());localStorage.setItem(RANDOM_START,sessionQueue[0]?.symbol||"");}catch{}
const hidden=()=>pageLifecycle?pageLifecycle.isSuspended():document.hidden;
function sendLogoSymbol(index=logoIndex){const item=sessionQueue[index];if(item)logoFrame?.contentWindow?.postMessage({type:"VEGAS_LOGO_SET_SYMBOL",symbol:item.symbol},location.origin);}
function sendLogoTimeframe(value=timeframe){logoFrame?.contentWindow?.postMessage({type:"VEGAS_LOGO_SET_TIMEFRAME",timeframe:value},location.origin);}
function sendLogoCandleStart(){const timestamp=controllerState().latestTimestamp;if(Number.isFinite(timestamp))logoFrame?.contentWindow?.postMessage({type:"VEGAS_LOGO_SET_CANDLE_START",timestamp},location.origin);}
function sendLogoState(index=logoIndex,value=timeframe){sendLogoSymbol(index);sendLogoTimeframe(value);sendLogoCandleStart();}
function sendTimeframeState(value=timeframe){timeframeFrame?.contentWindow?.postMessage({type:"VEGAS_TIMEFRAME_SET",timeframe:value},location.origin);}
function setInteractionLock(source,active){
 if(destroyed)return;
 if(active){interactionLocks.add(source);if(interactionResumeTimer!==null){clearTimeout(interactionResumeTimer);interactionResumeTimer=null;}if(rotationTimer!==null){clearTimeout(rotationTimer);rotationTimer=null;}return;}
 interactionLocks.delete(source);
 if(interactionLocks.size||interactionResumeTimer!==null||transitionActive)return;
 interactionResumeTimer=setTimeout(()=>{interactionResumeTimer=null;if(!destroyed&&!hidden()&&!interactionLocks.size&&!userRotationPaused)scheduleSymbolRotation();},0);
}
const view=createV14KlineView({host:klineHost,onInteractionChange:setInteractionLock,onHistoryEdge:()=>{if(controllerReady&&controller)return controller.loadOlderHistory();}});
const drawingTools=mountV14DrawingTools({app,onModeChange:active=>setInteractionLock("drawing-tools",active)});
let drawingRefresh1=null,drawingRefresh2=null;
function refreshDrawingLayout(){if(destroyed||drawingRefresh1!==null||drawingRefresh2!==null)return;drawingRefresh1=lifecycle.animationFrame(()=>{drawingRefresh1=null;drawingRefresh2=lifecycle.animationFrame(()=>{drawingRefresh2=null;if(!destroyed)drawingTools.refreshLayout();});});}
lifecycle.listen(window,"resize",refreshDrawingLayout,{passive:true});
lifecycle.listen(window,"orientationchange",refreshDrawingLayout,{passive:true});
if(window.screen?.orientation)lifecycle.listen(window.screen.orientation,"change",refreshDrawingLayout,{passive:true});
if(window.visualViewport)lifecycle.listen(window.visualViewport,"resize",refreshDrawingLayout,{passive:true});
function setUserRotationPaused(paused){if(userRotationPaused===paused)return;userRotationPaused=paused;if(paused){if(rotationTimer!==null){clearTimeout(rotationTimer);rotationTimer=null;}if(interactionResumeTimer!==null){clearTimeout(interactionResumeTimer);interactionResumeTimer=null;}return;}if(!destroyed&&!hidden()&&!interactionLocks.size&&!transitionActive)scheduleSymbolRotation();}
const rotationPause=createKlineRotationPause({target:klineHost,onToggle:()=>setUserRotationPaused(!userRotationPaused)});
lifecycle.listen(document,"keydown",event=>{if(event.code!=="Space"||event.repeat)return;const t=event.target;if(t&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))return;event.preventDefault();setUserRotationPaused(!userRotationPaused);},{capture:true,passive:false});
const GATE_INSTRUMENTS=INSTRUMENTS.map(item=>Object.freeze({...item,gateContract:GATE_CONTRACTS[item.symbol]}));
const controllerState=()=>controller?.state||{symbol:"",contract:"",timeframe};
controller=createGateKlineController({view,instruments:GATE_INSTRUMENTS,isHidden:hidden,onState:state=>{
 if(state.status==="latest-resync-repair-needed"&&backfill)void backfill.requestRepair(state.symbol,state.timeframe).catch(error=>console.warn("[WH backfill repair request]",error));
  if(["repair-failed","selection-failed","realtime-gap-repair-failed","realtime-cache-write-failed"].includes(state.status))console.warn("[WH Gate TradFi]",state);
}});
function selectSymbol(symbol){
 const item=activeUniverse.find(x=>x.symbol===symbol),contract=GATE_CONTRACTS[symbol];
 if(!item||!contract)return Promise.resolve(false);
 drawingTools.setSymbol(symbol);return controller.select(symbol,contract,timeframe).then(result=>{sendLogoCandleStart();return result;});
}
function publishCardQuote(symbol,row){
 const quote=normalizeGateCardTicker({...row,symbol}),item=INSTRUMENTS.find(value=>value.symbol===symbol);
 if(!item||!quote)return false;
 if(typeof window.updateQuotes!=="function"){console.error("[WH] window.updateQuotes is unavailable");return false;}
 window.updateQuotes([[item.index,quote.last,quote.open]]);return true;
}
async function fetchGateForexSymbols(){
 const response=await fetch("https://api.gateio.ws/api/v4/tradfi/symbols",{cache:"no-store",headers:{Accept:"application/json"}});
 if(!response.ok)throw new Error("Gate TradFi symbols HTTP "+response.status);
 const body=await response.json(),rows=body?.data?.list;
 if(!Array.isArray(rows))throw new Error("Gate TradFi symbols payload invalid");
 marketState.clear();for(const row of rows)if(row?.symbol)marketState.set(String(row.symbol),row);
 return rows;
}
async function refreshCardQuote(item){
 if(!item||hidden())return false;
 const response=await fetch("https://api.gateio.ws/api/v4/tradfi/symbols/"+encodeURIComponent(item.symbol)+"/tickers",{cache:"no-store",headers:{Accept:"application/json"}});
 if(!response.ok)throw new Error("Gate TradFi ticker HTTP "+response.status);
 const body=await response.json(),row=body?.data;
 if(!row||!publishCardQuote(item.symbol,row))throw new Error("Gate TradFi ticker payload invalid: "+item.symbol);
 return true;
}
async function refreshAllCardQuotes(){
 if(hidden())return;
 await Promise.all(INSTRUMENTS.map(item=>refreshCardQuote(item).catch(error=>console.warn("[WH Gate TradFi ticker]",item.symbol,String(error)))));
}
async function pollForexMarket(){
 if(destroyed||hidden()||marketPollBusy)return;
 marketPollBusy=true;
 try{
  const symbols=await fetchGateForexSymbols();
  const missing=INSTRUMENTS.filter(item=>!marketState.has(item.symbol));
  if(missing.length)throw new Error("Gate TradFi symbols unavailable: "+missing.map(x=>x.symbol).join(","));
  await refreshAllCardQuotes();
  const state=marketState.get(controllerState().symbol);
  if(controllerReady&&state?.status==="open"){await controller.resyncLatest();sendLogoCandleStart();}
  if(state)console.info("[WH market]",state.symbol,state.status,{openTime:state.open_time,closeTime:state.close_time,nextOpenTime:state.next_open_time});
 }catch(error){console.warn("[WH Gate REST poll]",String(error));}
 finally{
  marketPollBusy=false;
  if(!destroyed&&!hidden())marketPollTimer=setTimeout(()=>{marketPollTimer=null;void pollForexMarket();},60000);
 }
}
function startForexPolling(){if(destroyed||hidden()||marketPollTimer!==null||marketPollBusy)return;void pollForexMarket();}
function stopForexPolling(){if(marketPollTimer!==null)clearTimeout(marketPollTimer);marketPollTimer=null;}
function clearRotationTimers(){if(rotationTimer!==null){clearTimeout(rotationTimer);rotationTimer=null;}if(transitionTimer!==null){clearTimeout(transitionTimer);transitionTimer=null;}}
function desiredTarget(){return queuedTarget||activeTarget||{symbolIndex:logoIndex,timeframe};}
async function beginTransition(target){
 if(destroyed||hidden())return;
 const next={symbolIndex:target.symbolIndex,timeframe:target.timeframe};
 if(next.symbolIndex===logoIndex&&next.timeframe===timeframe){scheduleSymbolRotation();return;}
 transitionActive=true;activeTarget=next;const previousState={symbolIndex:logoIndex,timeframe},run=++transitionRun;
 if(rotationTimer!==null){clearTimeout(rotationTimer);rotationTimer=null;}
 const symbolChanged=next.symbolIndex!==logoIndex,timeframeChanged=next.timeframe!==timeframe;
 if(!symbolChanged&&timeframeChanged){
  // V14 timeframe changes are immediate: no fade class and no animation delay.
  timeframe=next.timeframe;try{localStorage.setItem(STORAGE,timeframe)}catch{}if(!queuedTarget||queuedTarget.timeframe===timeframe)sendTimeframeState(timeframe);sendLogoTimeframe(timeframe);
  const item=sessionQueue[logoIndex],previousItem=sessionQueue[previousState.symbolIndex];
  let applied=false;
  try{applied=await controller.select(item.symbol,GATE_CONTRACTS[item.symbol],timeframe);}
  catch(error){console.warn("[V14] timeframe selection failed",error);}
  if(destroyed||hidden()||run!==transitionRun)return;
  const selected=controllerState();
  const committed=applied===true&&selected.symbol===item.symbol&&selected.contract===GATE_CONTRACTS[item.symbol]&&selected.timeframe===timeframe;
  if(!committed){
   console.warn("[V14] timeframe selection not committed; restoring previous timeframe",{
    expected:{symbol:item.symbol,contract:GATE_CONTRACTS[item.symbol],timeframe},
    actual:{symbol:selected.symbol,contract:selected.contract,timeframe:selected.timeframe},
    selectionApplied:applied
   });
   timeframe=previousState.timeframe;try{localStorage.setItem(STORAGE,timeframe)}catch{}
   sendTimeframeState(timeframe);sendLogoTimeframe(timeframe);
   if(previousItem){
    try{
     const restored=await controller.select(previousItem.symbol,GATE_CONTRACTS[previousItem.symbol],timeframe),state=controllerState();
     if(restored!==true||state.symbol!==previousItem.symbol||state.contract!==GATE_CONTRACTS[previousItem.symbol]||state.timeframe!==timeframe){
      console.warn("[V14] previous timeframe restore not committed",{restored,actual:state});
     }
    }catch(error){console.warn("[V14] previous timeframe restore failed",error);}
   }
  }
  if(destroyed||hidden()||run!==transitionRun)return;
  transitionActive=false;activeTarget=null;const queued=queuedTarget;queuedTarget=null;
  if(queued&&(queued.symbolIndex!==logoIndex||queued.timeframe!==timeframe))beginTransition(queued);
  else if(!interactionLocks.size&&!userRotationPaused)scheduleSymbolRotation();
  return;
 }
 app.classList.add("is-symbol-transitioning");
 if(symbolChanged)sendLogoSymbol(next.symbolIndex);
 transitionTimer=setTimeout(async()=>{
  transitionTimer=null;if(destroyed||hidden()||run!==transitionRun)return;
  logoIndex=next.symbolIndex;
  if(timeframeChanged){timeframe=next.timeframe;try{localStorage.setItem(STORAGE,timeframe)}catch{}if(!queuedTarget||queuedTarget.timeframe===timeframe)sendTimeframeState(timeframe);sendLogoTimeframe(timeframe);}
  const item=sessionQueue[logoIndex];
  if(symbolChanged)drawingTools.setSymbol(item.symbol);
  let selected=false;try{selected=await controller.select(item.symbol,GATE_CONTRACTS[item.symbol],timeframe);sendLogoCandleStart();}catch(error){console.warn("[WH] selection failed",error);}
  if(destroyed||hidden()||run!==transitionRun)return;
  const state=controllerState(),selectionCommitted=state.symbol===item.symbol&&state.contract===GATE_CONTRACTS[item.symbol]&&state.timeframe===timeframe;
  if(!selectionCommitted){
   const prior=sessionQueue[previousState.symbolIndex];logoIndex=previousState.symbolIndex;timeframe=previousState.timeframe;try{localStorage.setItem(STORAGE,timeframe)}catch{}sendLogoState(logoIndex,timeframe);sendTimeframeState(timeframe);if(prior)drawingTools.setSymbol(prior.symbol);
   if(prior)await controller.select(prior.symbol,GATE_CONTRACTS[prior.symbol],timeframe);
  }else if(!selected)console.warn("[V14] selected cache displayed, integrity repair remains pending");
  if(destroyed||hidden()||run!==transitionRun)return;
  app.classList.remove("is-symbol-transitioning");
  transitionTimer=setTimeout(()=>{transitionTimer=null;if(run!==transitionRun)return;transitionActive=false;activeTarget=null;const queued=queuedTarget;queuedTarget=null;if(queued&&(queued.symbolIndex!==logoIndex||queued.timeframe!==timeframe))beginTransition(queued);else if(!interactionLocks.size&&!userRotationPaused)scheduleSymbolRotation();},1500);
 },1500);
}
function resolveSupportedIndex(index,direction=1){if(!sessionQueue.length)return -1;let candidate=((index%sessionQueue.length)+sessionQueue.length)%sessionQueue.length;for(let n=0;n<sessionQueue.length;n++){if(activeUniverse.some(item=>item.symbol===sessionQueue[candidate].symbol))return candidate;candidate=(candidate+direction+sessionQueue.length)%sessionQueue.length;}return -1;}
function requestTransition(patch){if(destroyed||hidden()||!sessionQueue.length)return;const next={...desiredTarget(),...patch};if(Object.hasOwn(patch,"symbolIndex")){next.symbolIndex=resolveSupportedIndex(next.symbolIndex,1);if(next.symbolIndex<0)return;}if(transitionActive){queuedTarget=next;return;}if(next.symbolIndex===logoIndex&&next.timeframe===timeframe)return;beginTransition(next);}
function switchTimeframe(next){if(!TIMEFRAMES.includes(next)||next===desiredTarget().timeframe)return;try{localStorage.setItem(STORAGE,next)}catch{}requestTransition({timeframe:next});}
function scheduleSymbolRotation(){if(destroyed||hidden()||interactionLocks.size||userRotationPaused||transitionActive)return;if(rotationTimer!==null)clearTimeout(rotationTimer);rotationTimer=setTimeout(()=>{rotationTimer=null;requestTransition({symbolIndex:(logoIndex+1)%sessionQueue.length});},7000);}
function transitionToIndex(index){if(destroyed||hidden()||interactionLocks.size||!sessionQueue.length)return;const normalized=resolveSupportedIndex(index,index>=desiredTarget().symbolIndex?1:-1);if(normalized<0||normalized===desiredTarget().symbolIndex)return;requestTransition({symbolIndex:normalized});}
lifecycle.listen(document,"keydown",event=>{if(event.key!=="ArrowLeft"&&event.key!=="ArrowRight")return;const t=event.target;if(t&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))return;if(destroyed||hidden()||interactionLocks.size||!sessionQueue.length)return;event.preventDefault();transitionToIndex(desiredTarget().symbolIndex+(event.key==="ArrowRight"?1:-1));},{capture:true,passive:false});
function startSymbolRotation(){if(destroyed||hidden())return;sendLogoState();scheduleSymbolRotation();}
function stopSymbolRotation(){transitionRun++;clearRotationTimers();transitionActive=false;activeTarget=null;queuedTarget=null;app.classList.remove("is-symbol-transitioning");}
function initializeCards(){if(typeof window.setCardOrder!=="function")return false;const ok=window.setCardOrder(sessionQueue.map(x=>x.symbol));if(ok){rollingFrame?.classList.add("is-ready");}return ok;}
if(!initializeCards()&&document.readyState!=="complete")lifecycle.listen(window,"load",initializeCards,{once:true});
function suspendRuntime(){if(destroyed)return;maintenance?.suspend();stopForexPolling();drawingTools.cancelInteractions();interactionLocks.clear();if(interactionResumeTimer!==null){clearTimeout(interactionResumeTimer);interactionResumeTimer=null;}document.documentElement.classList.add("vegas-page-hidden");stopSymbolRotation();}
async function resumeRuntime(){if(destroyed||hidden()||!universeReady)return;document.documentElement.classList.remove("vegas-page-hidden");if(drawingTools.enabled)setInteractionLock("drawing-tools",true);if(!controllerState().contract)await selectSymbol(sessionQueue[logoIndex].symbol);if(maintenance)void maintenance.resume();else void controller.resyncLatest();refreshDrawingLayout();startSymbolRotation();startForexPolling();}
function teardown(){if(destroyed)return;destroyed=true;drawingTools.destroy();if(interactionResumeTimer!==null)clearTimeout(interactionResumeTimer);interactionLocks.clear();pageLifecycle?.destroy();stopForexPolling();maintenance?.destroy();controller?.destroy();stopSymbolRotation();rotationPause.destroy();view.destroy();lifecycle.destroy();}
pageLifecycle=createPageLifecycle({documentRef:document,windowRef:window,onSuspend:suspendRuntime,onResume:resumeRuntime,onPageHideFinal:teardown});
document.documentElement.classList.toggle("vegas-page-hidden",hidden());
lifecycle.listen(window,"beforeunload",teardown,{once:true});
lifecycle.listen(logoFrame,"load",()=>{if(!hidden()){if(transitionActive&&activeTarget)sendLogoState(activeTarget.symbolIndex,timeframe);else sendLogoState();}});
lifecycle.listen(timeframeFrame,"load",()=>sendTimeframeState());
lifecycle.listen(window,"message",event=>{
 if(event.origin!==location.origin)return;
 if(event.source===timeframeFrame?.contentWindow){
  if(event.data?.type==="VEGAS_TIMEFRAME_CHANGE"&&typeof event.data.timeframe==="string"){switchTimeframe(event.data.timeframe);return;}
  if(event.data?.type==="VEGAS_TIMEFRAME_INTERACTION"&&typeof event.data.active==="boolean"){setInteractionLock("timeframe-wheel",event.data.active);return;}
  if(event.data?.type==="VEGAS_KEYBOARD_ACTION"){const key=event.data.key;if(key==="Space"){if(!event.data.repeat&&!destroyed&&!hidden())setUserRotationPaused(!userRotationPaused);return;}if(key==="ArrowLeft"||key==="ArrowRight"){if(destroyed||hidden()||interactionLocks.size)return;transitionToIndex(desiredTarget().symbolIndex+(key==="ArrowRight"?1:-1));return;}}
  return;
 }
 if(event.source!==window)return;
 if(event.data?.type==="VEGAS_CARD_INTERACTION"&&typeof event.data.active==="boolean"){setInteractionLock("rolling-cards",event.data.active);return;}
 if(event.data?.type==="VEGAS_CARD_SELECT"&&typeof event.data.symbol==="string"){const index=sessionQueue.findIndex(item=>item.symbol===event.data.symbol);if(index>=0)transitionToIndex(index);}
});
async function boot(){
 try{
  await controller.initialize();
  const rows=await fetchGateForexSymbols();
  const available=new Set(rows.map(row=>String(row.symbol||"")));
  const unsupported=INSTRUMENTS.filter(item=>!available.has(item.symbol));
  if(unsupported.length)throw new Error("Gate TradFi does not list configured symbols: "+unsupported.map(x=>x.symbol).join(","));
  activeUniverse=INSTRUMENTS.map(item=>Object.freeze({...item,gateContract:GATE_CONTRACTS[item.symbol]}));
  const selectedIndex=sessionQueue.findIndex(item=>item.symbol===controllerState().symbol);
  const initial=selectedIndex>=0?selectedIndex:0;
  logoIndex=initial;
  const item=sessionQueue[initial];
  if(!hidden()){drawingTools.setSymbol(item.symbol);await selectSymbol(item.symbol);}
  controllerReady=true;universeReady=true;
  backfill=createV14BackfillSystem({controller,instruments:activeUniverse,isHidden:hidden,onState:state=>{if(state.status==="backfill-series-retry")console.warn("[WH backfill]",state);else if(state.status==="backfill-complete")console.info("[WH backfill]",state);}});
  maintenance=createV14MaintenanceCoordinator({controller,backfill,isHidden:hidden});
  if(!hidden())void maintenance.start().catch(error=>console.error("[WH backfill start]",error));
  startSymbolRotation();sendLogoState();sendTimeframeState();startForexPolling();
 }catch(error){
  controllerReady=true;universeReady=true;console.error("[WH Gate TradFi boot]",error);
  if(!hidden())startSymbolRotation();
 }
}
window.WHKline=Object.freeze({
 select:selectSymbol,setTimeframe:switchTimeframe,
 refresh:()=>controller.resyncLatest(),
 repairSeries:(symbol,tf)=>{const item=GATE_INSTRUMENTS.find(x=>x.symbol===symbol);if(!item||!TIMEFRAMES.includes(tf))return Promise.reject(new TypeError("Unsupported V14 repair target"));return controller.repairSeries(item,tf,{forceHistory:true});},
 exportDiagnostics:()=>controller.exportDiagnostics(),
 get state(){return controllerState();},
 get maintenanceState(){return controller.maintenanceState;},
 get backfillState(){return backfill?.state||null;}
});
void boot();
console.info("[WH] Gate TradFi REST runtime mounted",INSTRUMENTS.length,"instruments",TIMEFRAMES);
