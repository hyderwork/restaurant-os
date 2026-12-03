"use server";
import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";
import {requirePlatformAdmin} from "@/lib/auth/tenant";
import {ensureAccountForInvitation} from "@/lib/auth/provisioning";
const v=(f:FormData,k:string)=>String(f.get(k)||"").trim();

export async function createRestaurant(f:FormData){
 const {supabase}=await requirePlatformAdmin();
 const name=v(f,"name"),rawSlug=v(f,"slug")||v(f,"name"),slug=rawSlug.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
 const email=v(f,"owner_email").toLowerCase(),plan=v(f,"plan_id"),ownerName=v(f,"owner_name"),phone=v(f,"phone"),address=v(f,"address");
 const trialDays=Number(v(f,"trial_days")||14);
 if(!name||!email||!plan) redirect("/superadmin?error="+encodeURIComponent("Restaurant name, owner email and package are required."));
 if(name.length>120||ownerName.length>120||phone.length>40||address.length>500) redirect("/superadmin?error="+encodeURIComponent("Restaurant or owner details exceed the allowed length."));
 if(!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)||email.length>254) redirect("/superadmin?error="+encodeURIComponent("Enter a valid owner email address."));
 if(slug.length<2||slug.length>80||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) redirect("/superadmin?error="+encodeURIComponent("Use an English URL slug with letters, numbers and hyphens."));
 if(!Number.isInteger(trialDays)||trialDays<0||trialDays>90) redirect("/superadmin?error="+encodeURIComponent("Trial days must be between 0 and 90."));
 const {data:existingRestaurant,error:slugError}=await supabase.from("restaurants").select("id").eq("slug",slug).maybeSingle();
 if(slugError) redirect("/superadmin?error="+encodeURIComponent(slugError.message));
 if(existingRestaurant) redirect("/superadmin?error="+encodeURIComponent("This restaurant URL slug is already in use."));
 const {data:packageRow,error:planError}=await supabase.from("subscription_plans").select("id").eq("id",plan).eq("active",true).maybeSingle();
 if(planError||!packageRow) redirect("/superadmin?error="+encodeURIComponent(planError?.message||"Selected package is unavailable."));

 const {error}=await supabase.rpc("platform_create_restaurant",{p_name:name,p_slug:slug,p_owner_email:email,p_owner_name:ownerName,p_plan_id:plan,p_phone:phone||null,p_address:address||null,p_trial_days:trialDays});
 if(error) redirect("/superadmin?error="+encodeURIComponent(error.message));

 // Create the pending owner invite first; email delivery can then be retried without orphaning an auth account.
 let inviteSent=false;
 let inviteWarning="";
 try {
  const invitation=await ensureAccountForInvitation({email,fullName:ownerName});
  inviteSent=invitation.emailSent;
 } catch(error) {
  inviteWarning=error instanceof Error?error.message:"Invitation email could not be sent.";
 }
 revalidatePath("/superadmin");
 const message=inviteSent
  ? `Restaurant created. Owner invitation email sent to ${email}.`
  : `Restaurant created successfully. Owner access is pending email verification for ${email}. Once this email is registered and verified, the OWNER account will be linked automatically. ${inviteWarning ? "Email delivery note: "+inviteWarning : "Email sending is unavailable right now; you can resend setup later."}`;
 redirect("/superadmin?success="+encodeURIComponent(message));
}

export async function resendOwnerSetupEmail(f:FormData){
 const {supabase}=await requirePlatformAdmin();
 const restaurantId=v(f,"restaurant_id"),email=v(f,"owner_email").toLowerCase();
 if(!restaurantId||!email||!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)||email.length>254) redirect("/superadmin?error="+encodeURIComponent("A valid restaurant owner email is required."));
 const {data:restaurant,error}=await supabase.from("restaurants").select("id,email,memberships(role,users(email))").eq("id",restaurantId).maybeSingle();
 if(error||!restaurant) redirect("/superadmin?error="+encodeURIComponent(error?.message||"Restaurant not found."));
 if((restaurant.email||"").toLowerCase()!==email) redirect("/superadmin?error="+encodeURIComponent("Owner email verification failed. Refresh the page and try again."));
 try {
  await ensureAccountForInvitation({email});
 } catch(error) {
  const message=error instanceof Error?error.message:"Could not send the password setup email.";
  redirect("/superadmin?error="+encodeURIComponent(message));
 }
 revalidatePath("/superadmin");
 redirect("/superadmin?success="+encodeURIComponent("Password setup email requested for "+email+". Check the recipient inbox and spam folder."));
}

export async function updateRestaurantAccess(f:FormData){const {supabase}=await requirePlatformAdmin();const {error}=await supabase.rpc("platform_update_restaurant",{p_restaurant_id:v(f,"restaurant_id"),p_status:v(f,"status"),p_plan_id:v(f,"plan_id")||null,p_subscription_status:v(f,"subscription_status")});if(error)throw new Error(error.message);revalidatePath("/superadmin");}
export async function platformLogout(){const {supabase}=await requirePlatformAdmin();await supabase.auth.signOut();redirect("/");}

export async function savePackage(f:FormData){const {supabase}=await requirePlatformAdmin();const id=v(f,"plan_id"),name=v(f,"plan_name");const price=Number(v(f,"monthly_price")),tables=Number(v(f,"max_tables")),staff=Number(v(f,"max_staff"));if(!name||!Number.isFinite(price)||price<0||!Number.isInteger(tables)||tables<1||!Number.isInteger(staff)||staff<1)throw new Error("Enter valid package limits and price.");const payload={name,monthly_price:price,max_tables:tables,max_staff:staff,active:v(f,"active")!=="false",features:{qr_ordering:true,menu_management:true,staff_roles:true,advanced_reports:name!=="Starter",priority_support:name==="Enterprise"}};const q=id?supabase.from("subscription_plans").update(payload).eq("id",id):supabase.from("subscription_plans").insert(payload);const {error}=await q;if(error)throw new Error(error.message);revalidatePath("/superadmin");}

export async function deleteRestaurant(f:FormData){
 const {supabase}=await requirePlatformAdmin();
 const id=v(f,"restaurant_id");
 if(!id) redirect("/superadmin?error="+encodeURIComponent("Restaurant ID is missing. Please refresh the page and try again."));
 const {data,error}=await supabase.rpc("platform_delete_restaurant",{p_restaurant_id:id});
 if(error) redirect("/superadmin?error="+encodeURIComponent(error.message));
 revalidatePath("/superadmin");
 const deletedUsers=Number((data as {deleted_user_accounts?:number}|null)?.deleted_user_accounts||0);
 const message=deletedUsers>0
  ? `Restaurant, all orders/payments and restaurant data permanently deleted. ${deletedUsers} login account(s) with no other restaurant access were also permanently deleted from Supabase Auth.`
  : "Restaurant, all orders/payments and restaurant data permanently deleted. Any login accounts still linked to another restaurant or platform admin were preserved.";
 redirect("/superadmin?success="+encodeURIComponent(message));
}
