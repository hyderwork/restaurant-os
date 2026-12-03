import {requireStaff} from "@/lib/auth/tenant";
import {hasStaffPermission} from "@/lib/auth/staff-permissions";
import {staffUpdateOrder,staffConfirmPayment,staffUpdateServiceRequest} from "./actions";
import KitchenRealtime from "@/app/admin/kitchen/kitchen-realtime";
import ServiceRequestsRealtime from "./service-requests-realtime";
import {ClipboardList,Clock3,Receipt,Wallet,Utensils} from "lucide-react";

type Order=any;
const money=(value:number)=>"Rs. "+Number(value||0).toLocaleString("en-PK");
const paid=(order:Order)=>(order.payments||[]).some((payment:Order)=>payment.status==="SUCCEEDED");
export default async function StaffHome(){
 const m=await requireStaff(),role=String(m.role),perms=m.permissions||{};
 const can=(key:any)=>hasStaffPermission(role,perms,key);
 const db=m.supabase as any;
 const canOrders=can("orders"),canKitchen=can("kitchen"),canPayments=can("payments"),canRequests=can("service_requests");
 let orders:Order[]=[];
 if(canOrders||canKitchen){
  let q=db.from("orders").select("id,table_id,order_type,order_number,total,status,created_at,customer_name,customer_phone,notes,restaurant_tables(number,name),order_items(product_name,quantity,special_instructions,is_addon),payments(method,status,amount)").eq("restaurant_id",m.restaurant_id).not("status","in",'("SERVED","CANCELLED")').order("created_at",{ascending:true}).limit(80);
  if(role==="WAITER")q=q.eq("order_type","DINE_IN").not("table_id","is",null);
  if(role==="CHEF"||(!canOrders&&canKitchen))q=q.in("status",["NEW","ACCEPTED","COOKING","READY"]);
  const {data,error}=await q;if(error)throw new Error(error.message);orders=data||[];
 }
 if(canKitchen&&!canOrders){
  return <section className="min-w-0"><div className="mb-5"><p className="text-[10px] font-black tracking-[.2em] text-orange-300">KITCHEN WORKSPACE</p><h2 className="mt-2 text-2xl font-black sm:text-3xl">Kitchen tickets</h2><p className="mt-2 text-sm text-slate-400">Incoming orders and preparation status.</p></div><KitchenRealtime restaurantId={m.restaurant_id} initialOrders={orders} updateOrderStatus={staffUpdateOrder} mode="CHEF"/></section>;
 }
 let serviceRequests:Order[]=[];
 if(canRequests){
  const {data,error}=await db.from("service_requests").select("id,restaurant_id,table_id,request_type,customer_note,status,created_at,restaurant_tables(number,name)").eq("restaurant_id",m.restaurant_id).in("status",["PENDING","ACKNOWLEDGED"]).order("created_at",{ascending:false}).limit(50);
  if(error)throw new Error(error.message);serviceRequests=data||[];
 }
 const unpaid=orders.filter(o=>!paid(o));
 const outstanding=unpaid.reduce((sum,o)=>sum+Number(o.total||0),0);
 const title=role==="WAITER"?"Floor service":role==="CASHIER"?"Cashier desk":role==="MANAGER"?"Restaurant operations":"Staff workspace";
 const orderActions=(order:Order)=>{
  if(role==="WAITER")return order.status==="NEW"&&canOrders?["ACCEPTED"]:order.status==="READY"&&canOrders?["SERVED"]:[];
  if(role==="MANAGER")return order.status==="NEW"&&canOrders?["ACCEPTED","CANCELLED"]:order.status==="ACCEPTED"&&canKitchen?["COOKING","CANCELLED"]:order.status==="COOKING"&&canKitchen?["READY","CANCELLED"]:order.status==="READY"&&canOrders?["SERVED","CANCELLED"]:[];
  return [];
 };
 return <section className="min-w-0">
  <div className="mb-5"><p className="text-[10px] font-black tracking-[.2em] text-orange-300">{role} WORKSPACE</p><h2 className="mt-2 text-2xl font-black sm:text-3xl">{title}</h2><p className="mt-2 max-w-2xl text-sm text-slate-400">Your dashboard shows only the tools and actions assigned by your restaurant admin.</p></div>
  <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-3">
   {canOrders||canKitchen?<article className="rounded-2xl border border-white/10 bg-white/[.03] p-4 sm:p-5"><div className="flex items-center gap-2 text-xs font-semibold text-slate-400"><ClipboardList size={15}/> Active orders</div><strong className="mt-3 block text-2xl font-black sm:text-3xl">{orders.length}</strong><p className="mt-1 text-[11px] text-slate-500">Currently in progress</p></article>:null}
   {canPayments?<article className="rounded-2xl border border-white/10 bg-white/[.03] p-4 sm:p-5"><div className="flex items-center gap-2 text-xs font-semibold text-slate-400"><Wallet size={15}/> Outstanding bills</div><strong className="mt-3 block break-words text-xl font-black sm:text-3xl">{money(outstanding)}</strong><p className="mt-1 text-[11px] text-slate-500">{unpaid.length} unpaid orders</p></article>:null}
   {canRequests?<article className="col-span-2 rounded-2xl border border-white/10 bg-white/[.03] p-4 sm:p-5 xl:col-span-1"><div className="flex items-center gap-2 text-xs font-semibold text-slate-400"><Utensils size={15}/> Guest requests</div><strong className="mt-3 block text-2xl font-black sm:text-3xl">{serviceRequests.length}</strong><p className="mt-1 text-[11px] text-slate-500">Waiting for staff</p></article>:null}
  </div>
  {canRequests&&<ServiceRequestsRealtime restaurantId={m.restaurant_id} initialRequests={serviceRequests} updateRequest={staffUpdateServiceRequest}/>}
  {(canOrders||canKitchen)&&<div className="mb-3 flex flex-wrap items-end justify-between gap-2"><div><h3 className="text-lg font-black">{role==="WAITER"?"Your dine-in tables":role==="CASHIER"?"Bills & payments":"Active orders"}</h3><p className="mt-1 text-xs text-slate-500">{role==="WAITER"?"Table service and guest bill collection":"Orders available under your assigned access"}</p></div><span className="rounded-full border border-white/10 bg-white/[.04] px-3 py-1.5 text-[10px] font-bold text-slate-400">{orders.length} active</span></div>}
  <div className="grid min-w-0 gap-3 xl:grid-cols-2">
   {(canOrders||canKitchen)&&orders.map((order:Order)=>{
    const isPaid=paid(order),options=orderActions(order),table=order.restaurant_tables?.name||("Table "+(order.restaurant_tables?.number||"—"));
    return <article key={order.id} className="min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-white/[.025] p-4 sm:p-5">
     <div className="flex min-w-0 items-start justify-between gap-3"><div className="min-w-0"><p className="text-[10px] font-bold tracking-wider text-slate-500">ORDER #{order.order_number}</p><h4 className="mt-1 truncate text-lg font-black">{role==="WAITER"?table:order.order_type==="DINE_IN"?table:order.order_type}</h4><p className="mt-1 truncate text-xs text-slate-400">{order.customer_name||"Guest"}{order.customer_phone?" · "+order.customer_phone:""}</p></div><div className="shrink-0 text-right"><p className="text-base font-black tabular-nums">{money(order.total)}</p><span className="mt-1 inline-flex rounded-full bg-orange-400/10 px-2 py-1 text-[9px] font-black uppercase text-orange-300">{String(order.status).replaceAll("_"," ")}</span></div></div>
     <div className="my-4 space-y-2 border-y border-white/10 py-3">{(order.order_items||[]).map((item:Order,index:number)=><div key={index} className="flex min-w-0 justify-between gap-3 text-sm"><span className="min-w-0 break-words text-slate-200">{item.quantity} × {item.product_name}{item.is_addon?" · Added later":""}</span>{item.special_instructions&&<span className="max-w-[42%] shrink-0 break-words text-right text-[10px] text-slate-500">{item.special_instructions}</span>}</div>)}{order.notes&&<p className="rounded-lg bg-white/[.04] p-2 text-xs text-slate-400">Note: {order.notes}</p>}</div>
     {canPayments&&<div className="rounded-xl border border-white/10 bg-black/10 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-bold text-slate-300">Payment status</span><span className={"rounded-full px-2.5 py-1 text-[10px] font-black "+(isPaid?"bg-emerald-400/10 text-emerald-300":"bg-amber-400/10 text-amber-300")}>{isPaid?"Received":"Awaiting collection"}</span></div>{isPaid?<p className="mt-2 text-[11px] text-slate-500">Method: {(order.payments||[]).find((p:Order)=>p.status==="SUCCEEDED")?.method||"Recorded"}</p>:<form action={staffConfirmPayment} className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto]"><input type="hidden" name="id" value={order.id}/><label className="sr-only" htmlFor={"payment-"+order.id}>Payment method</label><select id={"payment-"+order.id} name="method" className="field min-w-0"><option value="CASH">Cash</option><option value="CARD">Card</option><option value="EASYPAISA">Easypaisa</option><option value="JAZZCASH">JazzCash</option><option value="BANK_TRANSFER">Bank transfer</option><option value="OTHER">Other</option></select><button className="btn-primary min-h-11 w-full whitespace-nowrap sm:w-auto">Receive payment</button></form>}</div>}
     {options.length>0&&<form action={staffUpdateOrder} className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto]"><input type="hidden" name="id" value={order.id}/><label className="sr-only" htmlFor={"status-"+order.id}>Next order status</label><select id={"status-"+order.id} name="status" className="field min-w-0">{options.map(status=><option key={status} value={status}>{status==="ACCEPTED"?"Accept order":status==="SERVED"?"Mark served":status==="CANCELLED"?"Cancel order":status}</option>)}</select><button className="btn-secondary min-h-11 w-full sm:w-auto">Update order</button></form>}
     <div className="mt-3 flex items-center gap-1.5 text-[10px] text-slate-500"><Clock3 size={12}/>{new Date(order.created_at).toLocaleString("en-PK",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Karachi"})}</div>
    </article>;
   })}
   {!canOrders&&!canKitchen&&!canPayments&&!canRequests&&<div className="rounded-2xl border border-dashed border-white/10 p-8 text-center sm:p-12 xl:col-span-2"><h4 className="font-bold">No workspace access assigned</h4><p className="mt-1 text-xs text-slate-500">Ask your restaurant admin to enable the tools you need.</p></div>}
   {(canOrders||canKitchen)&&!orders.length&&<div className="rounded-2xl border border-dashed border-white/10 p-8 text-center sm:p-12 xl:col-span-2"><span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-white/[.04] text-slate-500"><ClipboardList size={20}/></span><h4 className="mt-4 font-bold">You’re all caught up</h4><p className="mt-1 text-xs text-slate-500">New orders and assigned tasks will appear here.</p></div>}
  </div>
 </section>;
}
