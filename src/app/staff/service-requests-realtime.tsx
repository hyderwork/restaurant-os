"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {BellRing,Check,Clock3,Volume2,VolumeX,Loader2} from "lucide-react";
import {createClient} from "@/lib/supabase/client";

type Request=any;
type Props={restaurantId:string;initialRequests:Request[];updateRequest:(formData:FormData)=>void|Promise<void>};
const labels:Record<string,string>={WAITER:"Call waiter",WATER:"Water required",CUTLERY:"Cutlery required",ORDER_HELP:"Order assistance",BILL:"Bill requested",OTHER:"Other assistance"};

export default function ServiceRequestsRealtime({restaurantId,initialRequests,updateRequest}:Props){
 const [requests,setRequests]=useState<Request[]>(initialRequests||[]);
 const [incoming,setIncoming]=useState<Request|null>(null);
 const [busyId,setBusyId]=useState<string|null>(null);
 const [error,setError]=useState("");
 const [audioReady,setAudioReady]=useState(false);
 const [muted,setMuted]=useState(false);
 const audio=useRef<AudioContext|null>(null);
 const timer=useRef<ReturnType<typeof setInterval>|null>(null);
 const seen=useRef(new Set<string>((initialRequests||[]).map(r=>r.id)));
 const supabase=useRef(createClient());

 const stop=useCallback(()=>{if(timer.current){clearInterval(timer.current);timer.current=null;}},[]);
 const ring=useCallback(()=>{
  const ctx=audio.current;if(!ctx||ctx.state!=="running"||muted)return;
  const play=(freq:number,at:number)=>{const osc=ctx.createOscillator();const gain=ctx.createGain();osc.type="sine";osc.frequency.setValueAtTime(freq,at);gain.gain.setValueAtTime(.0001,at);gain.gain.exponentialRampToValueAtTime(.18,at+.025);gain.gain.exponentialRampToValueAtTime(.0001,at+.34);osc.connect(gain);gain.connect(ctx.destination);osc.start(at);osc.stop(at+.36);};
  const now=ctx.currentTime;play(740,now);play(988,now+.2);play(1174,now+.4);
 },[muted]);
 const start=useCallback(()=>{stop();ring();timer.current=setInterval(ring,1600);},[ring,stop]);

 useEffect(()=>{
  let active=true;
  const unlock=async()=>{
   try{const Ctx=window.AudioContext||(window as any).webkitAudioContext;if(!Ctx)return;if(!audio.current)audio.current=new Ctx();await audio.current.resume();if(audio.current.state==="running"){setAudioReady(true);window.removeEventListener("pointerdown",unlock);window.removeEventListener("keydown",unlock);}}
   catch{/* Retry after the next user interaction. */}
  };
  window.addEventListener("pointerdown",unlock);window.addEventListener("keydown",unlock);
  const channel=supabase.current.channel("service-requests:"+restaurantId)
   .on("postgres_changes",{event:"INSERT",schema:"public",table:"service_requests",filter:"restaurant_id=eq."+restaurantId},async(payload:any)=>{
    const id=String(payload.new?.id||"");if(!id||seen.current.has(id))return;
    const {data}=await supabase.current.from("service_requests").select("id,restaurant_id,table_id,request_type,customer_note,status,created_at,restaurant_tables(number,name)").eq("id",id).eq("restaurant_id",restaurantId).maybeSingle();
    if(!active||!data||seen.current.has(id))return;
    seen.current.add(id);setRequests(old=>[data,...old.filter(r=>r.id!==id)]);
    setIncoming(data);
   })
   .on("postgres_changes",{event:"UPDATE",schema:"public",table:"service_requests",filter:"restaurant_id=eq."+restaurantId},(payload:any)=>{
    const row=payload.new as Request;
    setRequests(old=>row.status==="COMPLETED"||row.status==="CANCELLED"?old.filter(r=>r.id!==row.id):old.map(r=>r.id===row.id?{...r,...row}:r));
    setIncoming((old:Request|null)=>old?.id===row.id&&row.status!=="PENDING"?null:old);
   })
   .subscribe();
  return()=>{active=false;stop();window.removeEventListener("pointerdown",unlock);window.removeEventListener("keydown",unlock);void supabase.current.removeChannel(channel);};
 },[restaurantId,stop]);
 useEffect(()=>{if(incoming&&audioReady&&!muted)start();else stop();return()=>stop();},[incoming,audioReady,muted,start,stop]);

 async function move(id:string,status:"ACKNOWLEDGED"|"COMPLETED"){
  if(busyId)return;setBusyId(id);setError("");
  const fd=new FormData();fd.set("id",id);fd.set("status",status);
  try{await updateRequest(fd);setRequests(old=>status==="COMPLETED"?old.filter(r=>r.id!==id):old.map(r=>r.id===id?{...r,status}:r));setIncoming((old:Request|null)=>old?.id===id?null:old);}
  catch(e){setError(e instanceof Error?e.message:"Could not update request.");}
  finally{setBusyId(null);}
 }
 const acknowledge=()=>{stop();setIncoming(null);};
 return <section className="mb-6 rounded-2xl border border-orange-400/25 bg-orange-500/[.06] p-4 sm:p-5">
  <div className="flex flex-wrap items-center justify-between gap-3">
   <div><p className="text-[10px] font-black tracking-[.2em] text-orange-300">LIVE TABLE SERVICE</p><h2 className="mt-1 text-lg font-black">Service requests <span className="ml-1 rounded-full bg-orange-500/15 px-2 py-1 text-xs text-orange-300">{requests.length} open</span></h2><p className="mt-1 text-xs text-slate-400">Customer requests from table QR codes appear here instantly.</p></div>
   <button type="button" onClick={()=>setMuted(v=>!v)} className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-xs font-bold text-slate-300">{muted?<VolumeX size={15}/>:<Volume2 size={15}/>} {muted?"Sound off":"Sound on"}</button>
  </div>
  {error&&<p className="mt-3 rounded-lg bg-red-500/10 p-3 text-xs text-red-300">{error}</p>}
  <div className="mt-4 grid gap-3 md:grid-cols-2">
   {requests.map(r=><article key={r.id} className="rounded-xl border border-white/10 bg-[#0d1524] p-4">
    <div className="flex items-start justify-between gap-2"><div><p className="text-lg font-black">{r.restaurant_tables?.name||"Table "+(r.restaurant_tables?.number||"—")}</p><p className="mt-1 text-sm font-bold text-orange-300">{labels[r.request_type]||"Service request"}</p></div><span className={"rounded-full px-2 py-1 text-[9px] font-black "+(r.status==="PENDING"?"bg-red-400/10 text-red-300":"bg-amber-400/10 text-amber-300")}>{r.status}</span></div>
    {r.customer_note&&<p className="mt-2 rounded-lg bg-white/5 p-2 text-xs text-slate-300">{r.customer_note}</p>}
    <p className="mt-3 flex items-center gap-1 text-[10px] text-slate-500"><Clock3 size={12}/>{new Date(r.created_at).toLocaleTimeString("en-PK",{hour:"2-digit",minute:"2-digit"})}</p>
    <div className="mt-3 flex gap-2">{r.status==="PENDING"?<button type="button" disabled={!!busyId} onClick={()=>move(r.id,"ACKNOWLEDGED")} className="btn-primary flex flex-1 items-center justify-center gap-2 disabled:opacity-50">{busyId===r.id?<Loader2 size={14} className="animate-spin"/>:<Check size={14}/>} Accept request</button>:<button type="button" disabled={!!busyId} onClick={()=>move(r.id,"COMPLETED")} className="btn-primary flex flex-1 items-center justify-center gap-2 disabled:opacity-50">{busyId===r.id?<Loader2 size={14} className="animate-spin"/>:<Check size={14}/>} Mark completed</button>}</div>
   </article>)}
   {!requests.length&&<p className="rounded-xl border border-dashed border-white/10 p-7 text-center text-xs text-slate-500 md:col-span-2">No pending service requests. You’ll be alerted when a guest calls.</p>}
  </div>
  {incoming&&<div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" role="alertdialog" aria-modal="true"><div className="w-full max-w-sm rounded-3xl border border-orange-400/30 bg-[#101827] p-6 text-center shadow-2xl"><span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-orange-500/15 text-orange-300"><BellRing size={30}/></span><p className="mt-4 text-[10px] font-black tracking-[.2em] text-orange-300">NEW SERVICE REQUEST</p><h3 className="mt-2 text-2xl font-black text-white">{incoming.restaurant_tables?.name||"Table "+(incoming.restaurant_tables?.number||"—")}</h3><p className="mt-2 text-lg font-bold text-orange-200">{labels[incoming.request_type]||"Customer needs assistance"}</p>{incoming.customer_note&&<p className="mt-2 text-sm text-slate-300">{incoming.customer_note}</p>}<button type="button" onClick={acknowledge} className="mt-6 w-full rounded-xl bg-orange-500 px-4 py-3 text-sm font-black text-white">View request</button></div></div>}
 </section>;
}
