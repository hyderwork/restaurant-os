import {requireWorkspacePermission} from "@/lib/auth/tenant";
import {updateOrderStatus,markOrderPaid} from "@/app/admin/actions";
import PrintOrderReceipt from "./print-order-receipt";
import {hasStaffPermission} from "@/lib/auth/staff-permissions";

const nextStatuses:Record<string,string[]>={NEW:["ACCEPTED"],ACCEPTED:["COOKING"],COOKING:["READY"],READY:["SERVED"],SERVED:[],CANCELLED:[]};
type Order=any;
export default async function Orders(){
 const m=await requireWorkspacePermission("all_orders");
 const canPayments=hasStaffPermission(String(m.role),(m as any).permissions,"payments");
 const canKitchen=hasStaffPermission(String(m.role),(m as any).permissions,"kitchen");
 const canOrders=hasStaffPermission(String(m.role),(m as any).permissions,"orders");
 const [{data:restaurantSettings},{data:orders,error}]=await Promise.all([
  m.supabase.from("restaurant_settings").select("logo_url").eq("restaurant_id",m.restaurant_id).maybeSingle(),
  m.supabase.from("orders").select("id,order_number,total,status,created_at,order_type,customer_name,customer_phone,notes,delivery_address,delivery_area,delivery_fee,discount_amount,order_source,restaurant_tables(number,name),order_items(product_name,quantity,line_total,is_addon),payments(method,status,verified_at),order_feedback(rating,comment,created_at),order_status_history(to_status,note,created_at,actor_user_id)").eq("restaurant_id",m.restaurant_id).order("created_at",{ascending:false}).limit(100)
 ]);
 if(error)throw new Error(error.message);
 return <section className="min-w-0">
  <h1 className="text-2xl font-black sm:text-3xl">Order management</h1>
  <p className="mt-2 text-sm text-slate-400">Dine-in, takeaway and delivery orders, kitchen progress and fulfilment tracking.</p>
  <div className="mt-7 space-y-3">
   {orders?.map((o:Order)=>{
    const payment=(o.payments||[]).find((p:Order)=>p.status==="SUCCEEDED");
    const feedback=Array.isArray(o.order_feedback)?o.order_feedback[0]:o.order_feedback;
    const tableName=o.order_type==="TAKEAWAY"?"Takeaway":o.order_type==="DELIVERY"?"Delivery":o.restaurant_tables?.name||("Table "+(o.restaurant_tables?.number||"—"));
    const availableStatuses=(nextStatuses[o.status]||[]).filter((status:string)=>["COOKING","READY"].includes(status)?canKitchen:canOrders);
    const cancellation=(o.order_status_history||[]).filter((h:Order)=>h.to_status==="CANCELLED").sort((a:Order,b:Order)=>new Date(b.created_at).getTime()-new Date(a.created_at).getTime())[0];
    return <article key={o.id} className="min-w-0 rounded-2xl border border-white/10 bg-white/[.02] p-4 sm:p-5">
     <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0"><p className="font-bold">Order #{o.order_number} {o.order_type==="TAKEAWAY"&&<span className="ml-2 rounded-full bg-sky-400/10 px-2 py-1 text-[10px] font-black tracking-wider text-sky-300">TAKEAWAY</span>}{o.order_type==="DELIVERY"&&<span className="ml-2 rounded-full bg-violet-400/10 px-2 py-1 text-[10px] font-black tracking-wider text-violet-300">DELIVERY</span>}{o.order_source==="POS"&&<span className="ml-2 rounded-full bg-orange-400/10 px-2 py-1 text-[10px] font-black tracking-wider text-orange-300">POS</span>}</p>
       <p className="mt-1 text-xs text-slate-400">{new Date(o.created_at).toLocaleString("en-PK",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Karachi"})} · {tableName}</p>
       <p className="mt-1 break-words text-xs text-slate-400">{o.customer_name||"Guest"}{o.customer_phone?" · "+o.customer_phone:""}</p>
       {o.order_type==="DELIVERY"&&<p className="mt-2 max-w-xl break-words text-xs text-slate-300">Delivery: {o.delivery_address||"Address not recorded"}{o.delivery_area?" · "+o.delivery_area:""}{Number(o.delivery_fee||0)>0?" · Fee Rs. "+Number(o.delivery_fee).toLocaleString("en-PK"):""}</p>}
       {Number(o.discount_amount||0)>0&&<p className="mt-1 text-xs text-emerald-300">Discount: Rs. {Number(o.discount_amount).toLocaleString("en-PK")}</p>}
      </div>
      <div className="shrink-0 text-right"><p className="font-bold tabular-nums">Rs. {Number(o.total).toLocaleString("en-PK")}</p><p className="text-xs text-orange-300">{o.status}</p></div>
     </div>
     {o.status==="CANCELLED"&&<div className="my-3 rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-xs"><p className="font-bold text-red-300">{cancellation?.actor_user_id?"Order cancelled by restaurant":"Order cancelled by customer"}</p><p className="mt-1 text-red-200/90">Reason: {cancellation?.note||"No reason recorded"}</p></div>}
     {o.status!=="CANCELLED"&&feedback&&<div className="my-3 rounded-xl bg-white/[.04] p-3 text-xs"><span className="font-semibold text-emerald-300">✓ Customer feedback received · {feedback.rating}/5 stars</span>{feedback.comment&&<p className="mt-1 text-slate-400">{feedback.comment}</p>}</div>}
     {o.status==="SERVED"&&o.order_type==="DINE_IN"&&o.order_source!=="POS"&&!feedback&&<div className="my-3 rounded-xl bg-white/[.04] p-3 text-xs"><span className="font-semibold text-amber-300">Awaiting customer feedback · table remains occupied</span></div>}
     <div className="my-4 space-y-2 border-y border-white/5 py-3">{(o.order_items||[]).map((item:Order,index:number)=><div key={index} className="flex min-w-0 justify-between gap-3 text-sm"><span className="min-w-0 break-words">{item.quantity} × {item.product_name} {item.is_addon&&<em className="ml-1 rounded bg-amber-400/10 px-1.5 py-0.5 text-[9px] not-italic text-amber-300">ADD-ON</em>}</span><span className="shrink-0 text-slate-400">Rs. {Number(item.line_total).toLocaleString("en-PK")}</span></div>)}</div>
     {o.notes&&<p className="mb-3 break-words text-xs text-slate-400">Note: {o.notes}</p>}
     {canPayments&&o.status!=="CANCELLED"&&<div className="mb-3 rounded-xl bg-white/[.04] p-3"><p className="text-xs font-semibold text-slate-300">PAYMENT</p>{payment?<p className="mt-1 text-sm font-bold text-emerald-300">✓ Payment received · {payment.method}</p>:<form action={markOrderPaid} className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]"><input type="hidden" name="id" value={o.id}/><select name="method" className="field min-w-0"><option value="CASH">Cash</option><option value="CARD">Card</option><option value="BANK_TRANSFER">Bank transfer</option><option value="EASYPAISA">Easypaisa</option><option value="JAZZCASH">JazzCash</option><option value="OTHER">Other</option></select><button className="min-h-11 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950">Confirm payment received</button></form>}</div>}
     {availableStatuses.length>0&&o.status!=="SERVED"&&o.status!=="CANCELLED"&&<form action={updateOrderStatus} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]"><input type="hidden" name="id" value={o.id}/><select name="status" defaultValue={availableStatuses[0]} className="field min-w-0">{availableStatuses.map((status:string)=><option key={status} value={status}>{status}</option>)}</select><button className="min-h-11 rounded-lg bg-orange-400 px-3 py-2 text-xs font-bold text-slate-950">Update status</button></form>}
     {(o.status==="SERVED"||o.status==="CANCELLED")&&<div className="flex flex-wrap items-center gap-2"><p className={"inline-flex rounded-lg px-3 py-2 text-xs font-bold "+(o.status==="SERVED"?"bg-emerald-500/10 text-emerald-300":"bg-red-500/10 text-red-300")}>{o.status==="SERVED"?"✓ Served":"Cancelled"}</p>{o.status==="SERVED"&&(feedback||(o.order_type!=="DINE_IN"||o.order_source==="POS"))&&<PrintOrderReceipt restaurantName={(m.restaurants as any)?.name||"Restaurant"} logoUrl={restaurantSettings?.logo_url||null} order={{id:o.id,order_number:o.order_number,total:Number(o.total||0),status:o.status,created_at:o.created_at,order_type:o.order_type,customer_name:o.customer_name,customer_phone:o.customer_phone,notes:o.notes,deliveryAddress:o.delivery_address,deliveryArea:o.delivery_area,deliveryFee:Number(o.delivery_fee||0),discountAmount:Number(o.discount_amount||0),items:o.order_items||[],tableName,paymentMethod:payment?.method||null,feedbackRating:feedback?.rating,feedbackComment:feedback?.comment}}/>}{o.status==="SERVED"&&o.order_type==="DINE_IN"&&o.order_source!=="POS"&&!feedback&&<span className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs font-bold text-amber-300">Receipt available after dine-in feedback</span>}</div>}
    </article>;
   })}
   {!orders?.length&&<p className="rounded-2xl border border-white/10 p-10 text-center text-slate-500">No orders received yet. Generate table QR codes to start taking orders.</p>}
  </div>
 </section>;
}
