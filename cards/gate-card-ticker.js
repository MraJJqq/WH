export function normalizeGateCardTicker(row){
 const contract=String(row?.symbol||row?.contract||""),last=Number(row?.last_price??row?.last);
 const open=Number(row?.today_open_price??row?.open);
 if(!contract||!Number.isFinite(last)||last<=0||!Number.isFinite(open)||open<=0)return null;
 return Object.freeze({contract,last,open});
}
