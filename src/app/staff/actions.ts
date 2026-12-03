"use server";import {revalidatePath} from "next/cache";import {requireStaff} from "@/lib/auth/tenant";const v=(f:FormData,k:string)=>String(f.get(k)||"").trim();
export async function staffUpdateOrder(f:FormData){const m=await requireStaff();const status=v(f,"status"),id=v(f,"id"),role=String(m.role);const allowed:Record<string,string[]>={CHEF:["COOKING","READY"],WAITER:["ACCEPTED","SERVED"],CASHIER:[],MANAGER:["ACCEPTED","COOKING","READY","SERVED","CANCELLED"]};if(!id||!(allowed[role]||[]).includes(status))throw new Error("Your role cannot perform this order action.");const {data:old,error:readError}=await m.supabase.from("orders").select("status").eq("id",id).eq("restaurant_id",m.restaurant_id).maybeSingle();if(readError||!old)throw new Error(readError?.message||"Order not found");const transitions:Record<string,string[]>={NEW:["ACCEPTED","CANCELLED"],ACCEPTED:["COOKING","CANCELLED"],COOKING:["READY","CANCELLED"],READY:["SERVED","CANCELLED"],SERVED:[],CANCELLED:[]};if(!(transitions[String(old.status)]||[]).includes(status))throw new Error("Invalid order status transition. Move the order to its next stage.");const {error}=await m.supabase.from("orders").update({status,updated_at:new Date().toISOString()}).eq("id",id).eq("restaurant_id",m.restaurant_id);if(error)throw new Error(error.message);const {error:he}=await m.supabase.from("order_status_history").insert({order_id:id,from_status:old.status,to_status:status,actor_user_id:m.user.id,note:status==="CANCELLED"?"Menu not available":"Updated from staff app"});if(he)throw new Error(he.message);revalidatePath("/staff");}
export async function staffConfirmPayment(f:FormData){const m=await requireStaff();if(!["CASHIER","MANAGER"].includes(String(m.role)))throw new Error("Only cashier or manager can confirm payment.");const method=v(f,"method");if(!["CASH","CARD","BANK_TRANSFER","EASYPAISA","JAZZCASH","OTHER"].includes(method))throw new Error("Invalid payment method.");const {error}=await m.supabase.rpc("mark_order_payment_received",{p_order_id:v(f,"id"),p_method:method});if(error)throw new Error(error.message);revalidatePath("/staff");}
export async function staffUpdateServiceRequest(f:FormData){
 const m=await requireStaff();
 const role=String(m.role),id=v(f,"id"),status=v(f,"status");
 if(!["WAITER","MANAGER"].includes(role))throw new Error("Only waiters or managers can manage service requests.");
 if(!id||!["ACKNOWLEDGED","COMPLETED"].includes(status))throw new Error("Invalid service request action.");
 const now=new Date().toISOString();
 const update=status==="ACKNOWLEDGED"
  ?{status,acknowledged_by:m.user.id,acknowledged_at:now,updated_at:now}
  :{status,completed_at:now,updated_at:now};
 const allowedPrevious=status==="ACKNOWLEDGED"?["PENDING"]:["ACKNOWLEDGED"];
 const {data,error}=await m.supabase.from("service_requests").update(update).eq("id",id).eq("restaurant_id",m.restaurant_id).in("status",allowedPrevious).select("id,status").maybeSingle();
 if(error||!data)throw new Error(error?.message||"This request has already been handled or is no longer available.");
 revalidatePath("/staff");
}
