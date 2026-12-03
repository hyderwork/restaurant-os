"use server";
import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRestaurant, requirePOS, requireUser } from "@/lib/auth/tenant";
const val=(fd:FormData,key:string)=>String(fd.get(key)??"").trim();
const slugify=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||"item";
const refresh=(...p:string[])=>p.forEach((path)=>revalidatePath(path));
function manager(m:any){if(!["OWNER","ADMIN","MANAGER"].includes(String(m.role)))throw new Error("Only an owner or manager can change workspace settings.");}
export async function createCategory(fd:FormData){const m=await requireRestaurant();manager(m);const name=val(fd,"name");if(!name||name.length>70)throw new Error("Enter a valid category name.");const {error}=await m.supabase.from("menu_categories").insert({restaurant_id:m.restaurant_id,name,slug:slugify(name)+"-"+randomBytes(2).toString("hex"),sort_order:0,active:true});if(error)throw new Error(error.message);refresh("/admin/menu");}
export async function updateCategory(fd:FormData){const m=await requireRestaurant();manager(m);const id=val(fd,"id"),name=val(fd,"name");if(!id||!name)throw new Error("Category details are invalid.");const {error}=await m.supabase.from("menu_categories").update({name,active:val(fd,"active")==="true"}).eq("id",id).eq("restaurant_id",m.restaurant_id);if(error)throw new Error(error.message);refresh("/admin/menu");}
export async function deleteCategory(fd:FormData){const m=await requireRestaurant();manager(m);const id=val(fd,"id");const {count,error:ce}=await m.supabase.from("menu_products").select("id",{count:"exact",head:true}).eq("restaurant_id",m.restaurant_id).eq("category_id",id);if(ce)throw new Error(ce.message);if((count||0)>0)throw new Error("Move or archive products before deleting this category.");const {error}=await m.supabase.from("menu_categories").delete().eq("id",id).eq("restaurant_id",m.restaurant_id);if(error)throw new Error(error.message);refresh("/admin/menu");}
export async function createProduct(fd:FormData){const m=await requireRestaurant();manager(m);const name=val(fd,"name"),category=val(fd,"category"),price=Number(val(fd,"price")),prep=Number(val(fd,"prep_minutes")||15),spice=Number(val(fd,"spice_level")||0);if(!name||!category||!Number.isFinite(price)||price<0||!Number.isInteger(prep)||prep<1||!Number.isInteger(spice)||spice<0||spice>5)throw new Error("Enter valid product details.");const {data:cat}=await m.supabase.from("menu_categories").select("id").eq("id",category).eq("restaurant_id",m.restaurant_id).maybeSingle();if(!cat)throw new Error("Select a valid category.");const {error}=await m.supabase.from("menu_products").insert({restaurant_id:m.restaurant_id,category_id:category,name,slug:slugify(name)+"-"+randomBytes(2).toString("hex"),description:val(fd,"description")||null,image_url:val(fd,"image_url")||null,base_price:price,status:"ACTIVE",vegetarian:fd.get("vegetarian")==="on",prep_minutes:prep,spice_level:spice});if(error)throw new Error(error.message);refresh("/admin/menu","/admin");}
export async function updateProduct(fd:FormData){const m=await requireRestaurant();manager(m);const id=val(fd,"id"),name=val(fd,"name"),category=val(fd,"category"),price=Number(val(fd,"price")),prep=Number(val(fd,"prep_minutes")||15),spice=Number(val(fd,"spice_level")||0),status=val(fd,"status");if(!id||!name||!category||!Number.isFinite(price)||price<0||!["DRAFT","ACTIVE","ARCHIVED"].includes(status)||!Number.isInteger(prep)||prep<1||!Number.isInteger(spice)||spice<0||spice>5)throw new Error("Product details are invalid.");const {data:cat}=await m.supabase.from("menu_categories").select("id").eq("id",category).eq("restaurant_id",m.restaurant_id).maybeSingle();if(!cat)throw new Error("Select a valid category.");const {error}=await m.supabase.from("menu_products").update({name,category_id:category,base_price:price,description:val(fd,"description")||null,image_url:val(fd,"image_url")||null,status,vegetarian:fd.get("vegetarian")==="on",prep_minutes:prep,spice_level:spice,updated_at:new Date().toISOString()}).eq("id",id).eq("restaurant_id",m.restaurant_id);if(error)throw new Error(error.message);refresh("/admin/menu","/admin");}
export async function archiveProduct(fd:FormData){const m=await requireRestaurant();manager(m);const {error}=await m.supabase.from("menu_products").update({status:"ARCHIVED",updated_at:new Date().toISOString()}).eq("id",val(fd,"id")).eq("restaurant_id",m.restaurant_id);if(error)throw new Error(error.message);refresh("/admin/menu");}
export async function createFloor(fd:FormData){const m=await requireRestaurant();manager(m);const name=val(fd,"name");if(!name)throw new Error("Floor name is required.");const [{count,error:countError},{data:sub,error:subError}]=await Promise.all([m.supabase.from("floors").select("id",{count:"exact",head:true}).eq("restaurant_id",m.restaurant_id),m.supabase.from("subscriptions").select("subscription_plans(name)").eq("restaurant_id",m.restaurant_id).in("status",["ACTIVE","TRIALING"]).maybeSingle()]);if(countError)throw new Error(countError.message);if(subError)throw new Error(subError.message);const planName=(sub?.subscription_plans as any)?.name||"Starter";if(planName==="Starter"&&(count||0)>=1)throw new Error("Starter package includes one floor only. Upgrade to Professional to create multiple floors.");const {error}=await m.supabase.from("floors").insert({restaurant_id:m.restaurant_id,name});if(error)throw new Error(error.message);refresh("/admin/tables");}
export async function updateFloor(fd:FormData){const m=await requireRestaurant();manager(m);const {error}=await m.supabase.from("floors").update({name:val(fd,"name")}).eq("id",val(fd,"id")).eq("restaurant_id",m.restaurant_id);if(error)throw new Error(error.message);refresh("/admin/tables");}
export async function deleteFloor(fd:FormData){const m=await requireRestaurant();manager(m);const id=val(fd,"id");const {count,error:ce}=await m.supabase.from("restaurant_tables").select("id",{count:"exact",head:true}).eq("restaurant_id",m.restaurant_id).eq("floor_id",id);if(ce)throw new Error(ce.message);if((count||0)>0)throw new Error("Move or delete tables on this floor first.");const {error}=await m.supabase.from("floors").delete().eq("id",id).eq("restaurant_id",m.restaurant_id);if(error)throw new Error(error.message);refresh("/admin/tables");}
export async function createTable(fd:FormData){const m=await requireRestaurant();manager(m);const number=val(fd,"label"),floor=val(fd,"floor"),capacity=Number(val(fd,"capacity")||2);if(!number||!floor||!Number.isInteger(capacity)||capacity<1||capacity>100)throw new Error("Enter a valid table and capacity.");const [{count,error:countError},{data:sub,error:subError}]=await Promise.all([m.supabase.from("restaurant_tables").select("id",{count:"exact",head:true}).eq("restaurant_id",m.restaurant_id),m.supabase.from("subscriptions").select("subscription_plans(max_tables)").eq("restaurant_id",m.restaurant_id).in("status",["ACTIVE","TRIALING"]).maybeSingle()]);if(countError)throw new Error(countError.message);if(subError)throw new Error(subError.message);const maxTables=(sub?.subscription_plans as any)?.max_tables??(sub?.subscription_plans as any)?.[0]?.max_tables??0;if(!maxTables)throw new Error("No active table allowance found. Please contact support.");if((count||0)>=maxTables)throw new Error("Your package table limit has been reached. Upgrade your package to add more tables.");const {data:f}=await m.supabase.from("floors").select("id").eq("id",floor).eq("restaurant_id",m.restaurant_id).maybeSingle();if(!f)throw new Error("Select a valid floor.");const {error}=await m.supabase.from("restaurant_tables").insert({restaurant_id:m.restaurant_id,floor_id:floor,number,name:"Table "+number,capacity,status:"AVAILABLE"});if(error)throw new Error(error.message);refresh("/admin/tables","/admin/qr","/admin");}
export async function updateTable(fd:FormData){
 const m=await requireRestaurant();
 manager(m);
 const id=val(fd,"id"),number=val(fd,"number"),floor=val(fd,"floor");
 const capacity=Number(val(fd,"capacity")),status=val(fd,"status");
 if(!id||!number||!floor||!Number.isInteger(capacity)||capacity<1||capacity>100||!["AVAILABLE","OCCUPIED","RESERVED","CLEANING"].includes(status)){
  throw new Error("Table details are invalid.");
 }
 const {data:f,error:floorError}=await m.supabase.from("floors").select("id").eq("id",floor).eq("restaurant_id",m.restaurant_id).maybeSingle();
 if(floorError) throw new Error(floorError.message);
 if(!f) throw new Error("Select a valid floor.");
 const {data:updated,error}=await m.supabase.from("restaurant_tables")
  .update({number,name:val(fd,"name")||"Table "+number,floor_id:floor,capacity,status,updated_at:new Date().toISOString()})
  .eq("id",id).eq("restaurant_id",m.restaurant_id)
  .select("id,status").maybeSingle();
 if(error) throw new Error(error.message);
 if(!updated) throw new Error("Table was not updated. Check your workspace permissions and try again.");
 refresh("/admin/tables","/admin/qr","/admin");
}export async function deleteTable(fd:FormData){const m=await requireRestaurant();manager(m);const id=val(fd,"id");const {count,error:ce}=await m.supabase.from("orders").select("id",{count:"exact",head:true}).eq("restaurant_id",m.restaurant_id).eq("table_id",id);if(ce)throw new Error(ce.message);if((count||0)>0)throw new Error("This table has order history and cannot be deleted. Rename it or mark it unavailable.");const {error:qe}=await m.supabase.from("qr_codes").delete().eq("table_id",id).eq("restaurant_id",m.restaurant_id);if(qe)throw new Error(qe.message);const {error}=await m.supabase.from("restaurant_tables").delete().eq("id",id).eq("restaurant_id",m.restaurant_id);if(error)throw new Error(error.message);refresh("/admin/tables","/admin/qr");}
export async function generateTableQR(fd:FormData){const m=await requireRestaurant();manager(m);const tableId=val(fd,"table_id");const {data:table}=await m.supabase.from("restaurant_tables").select("id").eq("id",tableId).eq("restaurant_id",m.restaurant_id).maybeSingle();if(!table)throw new Error("Table not found.");const token=randomBytes(32).toString("hex"),tokenHash=createHash("sha256").update(token).digest("hex");const {error}=await m.supabase.from("qr_codes").upsert({restaurant_id:m.restaurant_id,table_id:tableId,token_hash:tokenHash,token_value:token,active:true,rotated_at:new Date().toISOString()},{onConflict:"table_id"});if(error)throw new Error(error.message);refresh("/admin/qr");}
export async function updateOrderStatus(fd:FormData){const m=await requireRestaurant();manager(m);const id=val(fd,"id"),status=val(fd,"status");if(!id||!["NEW","ACCEPTED","COOKING","READY","SERVED","CANCELLED"].includes(status))throw new Error("Invalid order status.");const {data:current,error:readError}=await m.supabase.from("orders").select("status").eq("id",id).eq("restaurant_id",m.restaurant_id).maybeSingle();if(readError)throw new Error(readError.message);if(!current)throw new Error("Order not found.");const allowed:Record<string,string[]>={NEW:["ACCEPTED","CANCELLED"],ACCEPTED:["COOKING","CANCELLED"],COOKING:["READY","CANCELLED"],READY:["SERVED","CANCELLED"],SERVED:[],CANCELLED:[]};if(!(allowed[String(current.status)]||[]).includes(status))throw new Error("Invalid order status transition. Move the order to its next stage.");const {error}=await m.supabase.from("orders").update({status,updated_at:new Date().toISOString()}).eq("id",id).eq("restaurant_id",m.restaurant_id);if(error)throw new Error(error.message);const {error:historyError}=await m.supabase.from("order_status_history").insert({order_id:id,from_status:current.status,to_status:status,actor_user_id:m.user.id,note:status==="CANCELLED"?"Menu not available":"Updated from restaurant dashboard"});if(historyError)throw new Error(historyError.message);refresh("/admin/orders","/admin/kitchen","/admin","/admin/reports");}
export async function updateRestaurant(fd:FormData){const m=await requireRestaurant();if(!["OWNER","ADMIN"].includes(String(m.role)))throw new Error("Only an owner or admin can update restaurant identity.");const name=val(fd,"name"),email=val(fd,"email"),phone=val(fd,"phone"),address=val(fd,"address"),timezone=val(fd,"timezone")||"Asia/Karachi";if(!name||name.length>120)throw new Error("Restaurant name is required (maximum 120 characters).");if(email&&(!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)||email.length>254))throw new Error("Enter a valid contact email.");if(phone.length>40||address.length>500)throw new Error("Phone or address is too long.");if(!["Asia/Karachi","Asia/Dubai","Europe/London","America/New_York"].includes(timezone))throw new Error("Select a supported restaurant timezone.");const {error}=await m.supabase.from("restaurants").update({name,phone:phone||null,email:email||null,address:address?{line1:address}:null,timezone,updated_at:new Date().toISOString()}).eq("id",m.restaurant_id);if(error)throw new Error(error.message);refresh("/admin/settings","/admin");}
export async function updateRestaurantSettings(fd:FormData){const m=await requireRestaurant();manager(m);const tax=Number(val(fd,"tax_rate")||0),service=Number(val(fd,"service_charge_rate")||0),logo=val(fd,"logo_url");if(!Number.isFinite(tax)||tax<0||tax>100||!Number.isFinite(service)||service<0||service>100)throw new Error("Tax and service charge must be between 0 and 100.");if(logo){if(logo.length>2048)throw new Error("Logo URL is too long.");let parsed:URL;try{parsed=new URL(logo);}catch{throw new Error("Enter a valid HTTPS logo URL.");}if(parsed.protocol!=="https:")throw new Error("Logo URL must use HTTPS.");}const {error}=await m.supabase.from("restaurant_settings").upsert({restaurant_id:m.restaurant_id,tax_rate:tax,service_charge_rate:service,tax_inclusive:fd.get("tax_inclusive")==="on",logo_url:logo||null,updated_at:new Date().toISOString()},{onConflict:"restaurant_id"});if(error)throw new Error(error.message);refresh("/admin/settings","/admin");}
export async function logout(){const {supabase}=await requireUser();await supabase.auth.signOut();redirect("/");}

export async function markOrderPaid(fd:FormData){
 const m=await requireRestaurant();if(!["OWNER","ADMIN","MANAGER","CASHIER"].includes(String(m.role)))throw new Error("Only authorised payment staff can confirm payments.");
 const id=val(fd,"id"),method=val(fd,"method");
 if(!id||!["CASH","CARD","BANK_TRANSFER","EASYPAISA","JAZZCASH","OTHER"].includes(method))throw new Error("Select a valid payment method.");
 const {error}=await m.supabase.rpc("mark_order_payment_received",{p_order_id:id,p_method:method});
 if(error)throw new Error(error.message);
 refresh("/admin/orders","/admin/reports","/admin");
}


export async function createPosOrder(input: {
  restaurantId: string;
  orderType: "DINE_IN" | "TAKEAWAY" | "DELIVERY";
  tableId: string | null;
  customerName: string;
  customerPhone: string;
  notes: string;
  deliveryAddress: string;
  deliveryArea: string;
  deliveryFee: number;
  discount: number;
  items: { productId: string; quantity: number }[];
  paid: boolean;
  paymentMethod: string;
}) {
  try {
    const m = await requirePOS();
    const allowed = ["OWNER", "ADMIN", "MANAGER", "CASHIER", "WAITER"];
    if (!allowed.includes(String(m.role))) return { success: false, error: "Aapke account ko POS order create karne ki permission nahi hai." };
    if (input.restaurantId !== m.restaurant_id) return { success: false, error: "Invalid restaurant workspace." };
    if (!["DINE_IN", "TAKEAWAY", "DELIVERY"].includes(input.orderType)) return { success: false, error: "Invalid order type." };
    if (!Array.isArray(input.items) || input.items.length < 1 || input.items.length > 30) return { success: false, error: "Cart mein 1 se 30 product lines honi chahiye." };
    if (input.items.some((item) => !/^[0-9a-f-]{36}$/i.test(item.productId) || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 20)) return { success: false, error: "Cart item details invalid hain." };
    if (input.customerName.trim().length < 2 || input.customerName.trim().length > 120) return { success: false, error: "Customer name required hai." };
    if (input.customerPhone.replace(/[^0-9]/g, "").length < 7 || input.customerPhone.length > 40) return { success: false, error: "Valid phone number required hai." };
    if (input.orderType === "DINE_IN" && !input.tableId) return { success: false, error: "Dine-in ke liye table select karein." };
    if (input.orderType === "DELIVERY" && input.deliveryAddress.trim().length < 6) return { success: false, error: "Complete delivery address required hai." };
    if (!Number.isFinite(input.deliveryFee) || input.deliveryFee < 0 || !Number.isFinite(input.discount) || input.discount < 0) return { success: false, error: "Delivery fee ya discount invalid hai." };
    if (input.paid && !["OWNER", "ADMIN", "MANAGER", "CASHIER"].includes(String(m.role))) return { success: false, error: "Payment confirm karne ki permission nahi hai." };
    const { data, error } = await m.supabase.rpc("create_staff_order", {
      p_restaurant_id: m.restaurant_id,
      p_order_type: input.orderType,
      p_table_id: input.tableId,
      p_customer_name: input.customerName.trim(),
      p_customer_phone: input.customerPhone.trim(),
      p_notes: input.notes.trim(),
      p_delivery_address: input.deliveryAddress.trim(),
      p_delivery_area: input.deliveryArea.trim(),
      p_delivery_fee: input.deliveryFee,
      p_discount: input.discount,
      p_items: input.items.map((item) => ({ product_id: item.productId, quantity: item.quantity })),
      p_paid: input.paid,
      p_payment_method: input.paid ? input.paymentMethod : null,
    });
    if (error) return { success: false, error: error.message };
    refresh("/admin/orders", "/admin/kitchen", "/admin", "/admin/reports", "/admin/tables");
    return { success: true, orderNumber: data?.order_number, orderId: data?.order_id };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : "Order create nahi ho saka." };
  }
}


export async function adminUpdateServiceRequest(f:FormData){
 const m=await requireRestaurant();
 if(!["OWNER","ADMIN","MANAGER"].includes(String(m.role)))throw new Error("Only owners, admins or managers can manage service requests here.");
 const id=val(f,"id"),status=val(f,"status");
 if(!id||!["ACKNOWLEDGED","COMPLETED"].includes(status))throw new Error("Invalid service request action.");
 const now=new Date().toISOString();
 const update=status==="ACKNOWLEDGED"?{status,acknowledged_by:m.user.id,acknowledged_at:now,updated_at:now}:{status,completed_at:now,updated_at:now};
 const previous=status==="ACKNOWLEDGED"?["PENDING"]:["ACKNOWLEDGED"];
 const {data,error}=await m.supabase.from("service_requests").update(update).eq("id",id).eq("restaurant_id",m.restaurant_id).in("status",previous).select("id,status").maybeSingle();
 if(error||!data)throw new Error(error?.message||"This request has already been handled or is no longer available.");
 refresh("/admin","/staff");
}
