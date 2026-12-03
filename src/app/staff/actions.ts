"use server";
import {revalidatePath} from "next/cache";
import {requireStaffPermission} from "@/lib/auth/tenant";
const v=(f:FormData,k:string)=>String(f.get(k)||"").trim();
export async function staffUpdateOrder(f:FormData){
 const id=v(f,"id"),status=v(f,"status");
 if(!id)throw new Error("Order is missing.");
 const permission=["COOKING","READY"].includes(status)?"kitchen":"orders";
 const m=await requireStaffPermission(permission);
 const role=String(m.role);
 const allowed:Record<string,string[]>={CHEF:["COOKING","READY"],WAITER:["ACCEPTED","SERVED"],CASHIER:[],MANAGER:["ACCEPTED","COOKING","READY","SERVED","CANCELLED"]};
 if(!(allowed[role]||[]).includes(status))throw new Error("Your assigned role cannot perform this order action.");
 const db=m.supabase as any;
 const {data:old,error:readError}=await db.from("orders").select("status,order_type,table_id").eq("id",id).eq("restaurant_id",m.restaurant_id).maybeSingle();
 if(readError||!old)throw new Error(readError?.message||"Order not found.");
 if(role==="WAITER"&&(old.order_type!=="DINE_IN"||!old.table_id))throw new Error("Waiters can only update dine-in table orders.");
 const transitions:Record<string,string[]>={NEW:["ACCEPTED","CANCELLED"],ACCEPTED:["COOKING","CANCELLED"],COOKING:["READY","CANCELLED"],READY:["SERVED","CANCELLED"],SERVED:[],CANCELLED:[]};
 if(!(transitions[String(old.status)]||[]).includes(status))throw new Error("Invalid order status transition.");
 if(status==="SERVED"&&role==="WAITER"){
  const {data:payments,error:paymentError}=await db.from("payments").select("id").eq("order_id",id).eq("restaurant_id",m.restaurant_id).eq("status","SUCCEEDED").limit(1);
  if(paymentError)throw new Error(paymentError.message);
  if(!payments?.length)throw new Error("Receive and record the guest’s payment before marking this order as served.");
 }
 const {error}=await db.from("orders").update({status,updated_at:new Date().toISOString()}).eq("id",id).eq("restaurant_id",m.restaurant_id);
 if(error)throw new Error(error.message);
 const {error:historyError}=await db.from("order_status_history").insert({order_id:id,from_status:old.status,to_status:status,actor_user_id:m.user.id,note:status==="CANCELLED"?"Menu not available":"Updated from staff app"});
 if(historyError)throw new Error(historyError.message);
 ["/staff","/admin","/admin/orders","/admin/kitchen","/admin/tables"].forEach(revalidatePath);
}
export async function staffConfirmPayment(f:FormData){
 const m=await requireStaffPermission("payments");
 const id=v(f,"id"),method=v(f,"method"),role=String(m.role);
 if(!id||!["CASH","CARD","BANK_TRANSFER","EASYPAISA","JAZZCASH","OTHER"].includes(method))throw new Error("Invalid payment details.");
 const db=m.supabase as any;
 if(role==="WAITER"){
  const {data:order,error}=await db.from("orders").select("id,order_type,table_id,status").eq("id",id).eq("restaurant_id",m.restaurant_id).maybeSingle();
  if(error||!order)throw new Error(error?.message||"Order not found.");
  if(order.order_type!=="DINE_IN"||!order.table_id||order.status==="CANCELLED")throw new Error("Waiters can only collect payment for active dine-in table orders.");
 }
 const {error}=await db.rpc("mark_order_payment_received",{p_order_id:id,p_method:method});
 if(error)throw new Error(error.message);
 ["/staff","/admin","/admin/orders","/admin/reports","/admin/tables"].forEach(revalidatePath);
}
export async function staffUpdateServiceRequest(f:FormData){
 const m=await requireStaffPermission("service_requests");
 const id=v(f,"id"),status=v(f,"status");
 if(!id||!["ACKNOWLEDGED","COMPLETED"].includes(status))throw new Error("Invalid service request action.");
 const now=new Date().toISOString();
 const update=status==="ACKNOWLEDGED"?{status,acknowledged_by:m.user.id,acknowledged_at:now,updated_at:now}:{status,completed_at:now,updated_at:now};
 const allowedPrevious=status==="ACKNOWLEDGED"?["PENDING"]:["ACKNOWLEDGED"];
 const db=m.supabase as any;
 const {data,error}=await db.from("service_requests").update(update).eq("id",id).eq("restaurant_id",m.restaurant_id).in("status",allowedPrevious).select("id,status").maybeSingle();
 if(error||!data)throw new Error(error?.message||"This request has already been handled or is no longer available.");
 revalidatePath("/staff");
}
