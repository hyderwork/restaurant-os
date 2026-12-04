"use client";
import {useEffect,useState,useSyncExternalStore} from "react";
import {createPortal} from "react-dom";
import {BellRing,Check,Loader2,X} from "lucide-react";
import {createClient} from "@/lib/supabase/client";

const subscribeToMount=()=>()=>{};
const getMountedSnapshot=()=>true;
const getServerMountedSnapshot=()=>false;

const options=[
 {value:"WAITER",label:"Call waiter",detail:"I need assistance",icon:"🔔"},
 {value:"WATER",label:"Water",detail:"Request drinking water",icon:"🥤"},
 {value:"CUTLERY",label:"Cutlery",detail:"Plates, spoons or tissues",icon:"🍴"},
 {value:"ORDER_HELP",label:"Order help",detail:"Help with the menu or my order",icon:"🍽️"},
 {value:"BILL",label:"Request bill",detail:"Please bring my bill",icon:"🧾"},
 {value:"OTHER",label:"Other",detail:"Something else",icon:"💬"}
] as const;

export default function CallWaiterButton({slug,tableId,qrToken,tableNumber}:{slug:string;tableId:string;qrToken:string;tableNumber:string}){
 const portalReady=useSyncExternalStore(subscribeToMount,getMountedSnapshot,getServerMountedSnapshot);
 const [open,setOpen]=useState(false);
 const [selected,setSelected]=useState<string>("WAITER");
 const [note,setNote]=useState("");
 const [busy,setBusy]=useState(false);
 const [request,setRequest]=useState<{id:string;status:string;request_type:string}|null>(null);
 const [error,setError]=useState("");
 async function submit(){
  if(busy)return;
  setBusy(true);setError("");
  const supabase=createClient();
  const {data,error}=await supabase.rpc("create_table_service_request",{
   p_slug:slug,p_table_id:tableId,p_qr_token:qrToken,p_request_type:selected,p_customer_note:note.trim()||null
  });
  setBusy(false);
  if(error){setError(error.message);return;}
  setRequest({id:String(data?.id||""),status:String(data?.status||"PENDING"),request_type:String(data?.request_type||selected)});
  setNote("");
 }
 useEffect(()=>{
  if(!open)return;
  const previous=document.body.style.overflow;
  document.body.style.overflow="hidden";
  return()=>{document.body.style.overflow=previous;};
 },[open]);
 useEffect(()=>{
  if(!open||!request?.id||request.status==="COMPLETED"||request.status==="CANCELLED")return;
  let active=true;
  const refresh=async()=>{
   const supabase=createClient();
   const {data}=await supabase.rpc("get_table_service_request_status",{p_slug:slug,p_table_id:tableId,p_qr_token:qrToken,p_request_id:request.id});
   if(active&&data?.status)setRequest(old=>old?{...old,status:String(data.status)}:old);
  };
  const timer=setInterval(()=>{void refresh();},4000);
  return()=>{active=false;clearInterval(timer);};
 },[open,request?.id,request?.status,slug,tableId,qrToken]);
 function close(){setOpen(false);setRequest(null);setError("");}
 return <>
  <button type="button" onClick={()=>{setOpen(true);setError("");}} className="public-menu-call-waiter inline-flex items-center gap-2 rounded-full bg-slate-950 px-4 py-3 text-sm font-extrabold text-white shadow-xl shadow-slate-900/20 transition hover:-translate-y-0.5 hover:bg-orange-600 focus:outline-none focus:ring-4 focus:ring-orange-200">
   <BellRing size={17}/> <span>Call Waiter</span>
  </button>
  {open&&portalReady&&createPortal(<div className="qr3-service-overlay service-request-overlay" role="dialog" aria-modal="true" aria-label="Request table service">
   <section className="qr3-service-panel service-request-panel w-full max-w-md overflow-y-auto rounded-3xl bg-white p-5 text-slate-900 shadow-2xl sm:p-6">
    <div className="flex items-start justify-between gap-3">
     <div><p className="text-[10px] font-black tracking-[.2em] text-orange-600">TABLE SERVICE</p><h2 className="mt-1 text-2xl font-black">How can we help?</h2><p className="mt-1 text-xs text-slate-500">Table {tableNumber} · Your request goes straight to the waiter.</p></div>
     <button type="button" onClick={close} className="rounded-full bg-slate-100 p-2" aria-label="Close"><X size={18}/></button>
    </div>
    {request?<div className="mt-6 rounded-2xl border border-emerald-100 bg-emerald-50 p-5 text-center">
      <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-emerald-100 text-emerald-700"><Check size={24}/></span>
      <h3 className="mt-3 text-lg font-black text-emerald-900">{request.status==="COMPLETED"?"Request completed":request.status==="ACKNOWLEDGED"?"Waiter is on the way":"Request sent!"}</h3>
      <p className="mt-1 text-sm text-emerald-800">{request.status==="COMPLETED"?"Your request has been marked complete.":request.status==="ACKNOWLEDGED"?"The waiter has accepted your request for Table "+tableNumber+".":"The waiter has been notified for Table "+tableNumber+"."}</p>
      <p className="mt-3 text-xs font-semibold text-emerald-700">{request.status==="PENDING"?"We’ll update this status when the waiter responds.":"Thank you for your patience."}</p>
      <button onClick={close} className="mt-5 w-full rounded-xl bg-slate-950 px-4 py-3 text-sm font-bold text-white">Done</button>
     </div>:<>
      <div className="mt-5 grid grid-cols-2 gap-2">
       {options.map(item=><button key={item.value} type="button" onClick={()=>setSelected(item.value)} className={"flex min-h-[78px] items-center gap-3 rounded-xl border p-3 text-left transition "+(selected===item.value?"border-orange-400 bg-orange-50 ring-1 ring-orange-200":"border-slate-200 bg-white hover:border-slate-300")}>
        <span className="text-2xl">{item.icon}</span><span className="min-w-0"><b className="block text-sm">{item.label}</b><small className="mt-0.5 block text-[10px] leading-4 text-slate-500">{item.detail}</small></span>
       </button>)}
      </div>
      {selected==="OTHER"&&<label className="mt-4 block text-xs font-bold text-slate-600">Tell us what you need (optional)<textarea value={note} onChange={e=>setNote(e.target.value.slice(0,240))} rows={3} placeholder="Write a short message…" className="mt-2 w-full rounded-xl border border-slate-200 p-3 text-sm font-normal outline-none focus:border-orange-400"/></label>}
      {error&&<p className="mt-3 rounded-xl bg-red-50 p-3 text-xs text-red-700">{error}</p>}
      <button type="button" onClick={submit} disabled={busy} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-orange-500 px-4 py-3.5 text-sm font-black text-white disabled:opacity-50">{busy?<><Loader2 size={16} className="animate-spin"/> Sending…</>:<><BellRing size={16}/> Send request</>}</button>
      <p className="mt-3 text-center text-[10px] text-slate-400">Please avoid sending repeated requests. The team will be alerted.</p>
     </>}
   </section>
  </div>,document.body)}
 </>;
}
