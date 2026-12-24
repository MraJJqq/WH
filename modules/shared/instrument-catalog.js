(function(root){
"use strict";
if(root.V14_INSTRUMENT_CATALOG)return;
const DEFINITIONS=[
 ["EURUSD","EURUSD","EURUSD","eurusd","Forex"],["GBPUSD","GBPUSD","GBPUSD","gbpusd","Forex"]
];
root.V14_INSTRUMENT_CATALOG=Object.freeze(DEFINITIONS.map(([symbol,contract,name,logo,logoGroup],index)=>Object.freeze({symbol,contract,name,logo,logoGroup,index,category:"外汇",signalSymbol:symbol})));
})(globalThis);