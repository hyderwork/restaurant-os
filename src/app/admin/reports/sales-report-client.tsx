"use client";
import {useMemo,useState} from "react";

type Order={id:string;order_number:number|string;total:number;status:string;created_at:string;order_type?:string|null;payments?:{status:string;amount:number}[]};
const dayKey=(date:Date,timeZone:string)=>new Intl.DateTimeFormat("en-CA",{timeZone,year:"numeric",month:"2-digit",day:"2-digit"}).format(date);
const today=(timeZone:string)=>dayKey(new Date(),timeZone);
function shiftDay(key:string,days:number){const d=new Date(key+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10)}
function startDays(n:number,timeZone:string){return shiftDay(today(timeZone),-n)}
function monthStart(timeZone:string){return today(timeZone).slice(0,7)+"-01"}
const presets=[["Today","today"],["Yesterday","yesterday"],["Last 7 days","7"],["Last 30 days","30"],["This month","month"],["Custom range","custom"]] as const;
export default function SalesReportClient({orders,starter=false,timeZone="Asia/Karachi"}:{orders:Order[];starter?:boolean;timeZone?:string}){
 const [preset,setPreset]=useState("7");
 const [from,setFrom]=useState(startDays(6,timeZone));
 const [to,setTo]=useState(today(timeZone));
 const [customFrom,setCustomFrom]=useState(startDays(6,timeZone));
 const [customTo,setCustomTo]=useState(today(timeZone));
 const [customReady,setCustomReady]=useState(false);
 const availablePresets=starter?presets.filter(([,value])=>["today","yesterday","7"].includes(value)):presets;
 const dateRange=useMemo(()=>{
  const t=today(timeZone);
  if(preset==="today")return [t,t];
  if(preset==="yesterday"){const y=shiftDay(t,-1);return [y,y]}
  if(preset==="7")return [startDays(6,timeZone),t];
  if(preset==="30")return [startDays(29,timeZone),t];
  if(preset==="month")return [monthStart(timeZone),t];
  return [customReady?customFrom:startDays(6,timeZone),customReady?customTo:t];
 },[preset,customFrom,customTo,customReady,timeZone]);
 const [fromDate,toDate]=dateRange;
 const filtered=useMemo(()=>orders.filter(o=>{const d=dayKey(new Date(o.created_at),timeZone);return d>=fromDate&&d<=toDate}),[orders,fromDate,toDate,timeZone]);
 const valid=fromDate<=toDate;
 const completed=filtered.filter(o=>o.status!=="CANCELLED");
 const revenue=completed.reduce((sum,o)=>sum+Number(o.total||0),0);
 const paidRevenue=completed.reduce((sum,o)=>sum+(o.payments||[]).filter(p=>p.status==="SUCCEEDED").reduce((n,p)=>n+Number(p.amount||0),0),0);
 const average=completed.length?revenue/completed.length:0;
 const cancelled=filtered.filter(o=>o.status==="CANCELLED").length;
 const daily=useMemo(()=>{const map=new Map<string,{orders:number;gross:number;paid:number}>();for(const o of completed){const key=dayKey(new Date(o.created_at),timeZone);const v=map.get(key)||{orders:0,gross:0,paid:0};v.orders++;v.gross+=Number(o.total||0);v.paid+=(o.payments||[]).filter(p=>p.status==="SUCCEEDED").reduce((n,p)=>n+Number(p.amount||0),0);map.set(key,v)}return Array.from(map.entries()).sort((a,b)=>a[0].localeCompare(b[0]));},[completed,timeZone]);
 const fmt=(n:number)=>"PKR "+Math.round(n).toLocaleString("en-PK");
 const choose=(value:string)=>{if(starter&&!["today","yesterday","7"].includes(value))return;setPreset(value);const t=today(timeZone);if(value==="custom"){setCustomReady(true);setCustomFrom(from);setCustomTo(to)}else if(value==="today"){setFrom(t);setTo(t)}else if(value==="yesterday"){const y=shiftDay(t,-1);setFrom(y);setTo(y)}else if(value==="7"){setFrom(startDays(6,timeZone));setTo(t)}else if(value==="30"){setFrom(startDays(29,timeZone));setTo(t)}else if(value==="month"){setFrom(monthStart(timeZone));setTo(t)}};
 const updateCustom=()=>{setFrom(customFrom);setTo(customTo);setPreset("custom");setCustomReady(true)};
 const exportCsv=()=>{const headers=["Order number","Order date","Order type","Status","Order value (PKR)","Paid amount (PKR)"];const escapeCell=(v:any)=>'"'+String(v??"").replaceAll('"','""')+'"';const body=filtered.map(o=>[o.order_number,new Date(o.created_at).toLocaleString("en-PK",{timeZone}),o.order_type||"",o.status,Number(o.total||0),(o.payments||[]).filter(p=>p.status==="SUCCEEDED").reduce((n,p)=>n+Number(p.amount||0),0)].map(escapeCell).join(","));const csv=[headers.map(escapeCell).join(","),...body].join("\r\n");const blob=new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="sales-report-"+fromDate+"-to-"+toDate+".csv";document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url)};

 return <><div className="page-heading"><div><p className="eyebrow">BUSINESS INTELLIGENCE</p><h1>Sales analytics</h1><p>Analyze revenue, order volume, and trends for your selected period.</p></div><span className="count-pill">Sales report</span></div>
 <section className="panel mt-6 p-4 sm:p-5"><div className="flex flex-col gap-4"><div className="flex items-center gap-2"><span className="grid h-9 w-9 place-items-center rounded-xl bg-orange-400/10 text-orange-300"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg></span><div><h2 className="text-sm font-extrabold">Date range</h2><p className="text-xs text-slate-500">Filter all report metrics and transactions by date.{starter?" Starter includes the last 7 days only.":""}</p></div></div>
 <div className="flex flex-wrap gap-2">{availablePresets.map(([label,value])=><button key={value} onClick={()=>choose(value)} className={"rounded-xl border px-3 py-2 text-xs font-bold transition "+(preset===value?"border-orange-400/50 bg-orange-400/10 text-orange-300":"border-white/10 bg-white/[.03] text-slate-400 hover:bg-white/[.06]")}>{label}</button>)}</div>
 {preset==="custom"&&<div className="flex flex-col gap-3 sm:flex-row sm:items-end"><div className="flex-1"><label className="field-label mb-1.5">From</label><input className="field" type="date" value={customFrom} max={customTo||today(timeZone)} onChange={e=>setCustomFrom(e.target.value)}/></div><div className="flex-1"><label className="field-label mb-1.5">To</label><input className="field" type="date" value={customTo} min={customFrom} max={today(timeZone)} onChange={e=>setCustomTo(e.target.value)}/></div><button onClick={updateCustom} disabled={!customFrom||!customTo||customFrom>customTo} className="btn-primary disabled:opacity-40">Apply dates</button></div>}
 <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500"><span className="flex items-center gap-1.5"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>{fromDate} — {toDate}</span><span>{filtered.length} orders in range</span><button onClick={exportCsv} className="btn-secondary" disabled={!filtered.length}>Export CSV</button></div>
 </div></section>
 {!valid&&<div className="mt-3 text-sm text-rose-400">Please select a valid date range.</div>}
 <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">{[["Gross order value",fmt(revenue)],["Paid revenue",fmt(paidRevenue)],["Orders",String(completed.length)],["Average order",fmt(average)],["Cancelled",String(cancelled)]].map(([label,v])=><div key={label} className="stat-card"><p>{label}</p><strong>{v}</strong></div>)}</div>
 <section className="panel mt-6 overflow-hidden"><div className="section-heading px-5 py-5"><div><h2>Daily order value</h2><p>Gross order value and successfully collected payments by restaurant-local date.</p></div></div><div className="divide-y divide-white/[.06]">{daily.map(([day,v])=><div key={day} className="flex items-center justify-between gap-4 px-5 py-4 text-sm"><div><p className="font-semibold">{new Date(day+"T12:00:00Z").toLocaleDateString("en-PK",{day:"2-digit",month:"short",year:"numeric",timeZone})}</p><p className="mt-1 text-xs text-slate-500">{v.orders} orders</p></div><div className="text-right"><p className="font-bold">{fmt(v.gross)}</p><p className="mt-1 text-[11px] text-emerald-400">Paid: {fmt(v.paid)}</p></div></div>)}{!daily.length&&<p className="p-10 text-center text-sm text-slate-500">No sales in this period yet.</p>}</div></section>
 <section className="panel mt-6 overflow-hidden"><div className="section-heading px-5 py-5"><div><h2>Transactions</h2><p>Order activity for the selected dates.</p></div></div><div className="divide-y divide-white/[.06]">{filtered.slice().sort((a,b)=>new Date(b.created_at).getTime()-new Date(a.created_at).getTime()).slice(0,100).map(o=><div key={o.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-sm"><div><p className="font-semibold">Order #{o.order_number}</p><p className="mt-1 text-xs text-slate-500">{new Date(o.created_at).toLocaleString("en-PK",{timeZone})}</p></div><span className="count-pill">{o.status}</span><p className="font-bold">{fmt(Number(o.total))}</p></div>)}</div>{filtered.length>100&&<p className="px-5 py-3 text-center text-xs text-slate-500">Showing latest 100 transactions out of {filtered.length}.</p>}</section>
 </>;
}
