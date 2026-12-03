import {NextResponse} from "next/server";

export const runtime="nodejs";

export async function POST(request:Request){
 try{
  if(!request.headers.get("content-type")?.toLowerCase().includes("application/json")){
   return NextResponse.json({error:"Send the inquiry as JSON."},{status:415});
  }
  const raw=await request.text();
  if(raw.length>16000)return NextResponse.json({error:"Inquiry is too large."},{status:413});
  const body=JSON.parse(raw);
  if(!body||typeof body!=="object"||Array.isArray(body)){
   return NextResponse.json({error:"Invalid inquiry details."},{status:400});
  }
  const name=String(body.name??"").trim();
  const restaurant=String(body.restaurant??"").trim();
  const email=String(body.email??"").trim().toLowerCase();
  const phone=String(body.phone??"").trim();
  const plan=String(body.plan??"Not specified").trim().slice(0,60);
  const message=String(body.message??"").trim().slice(0,1500);
  const validEmail=/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email);
  const validPhone=/^[+0-9() .-]{6,30}$/.test(phone);
  if(name.length<2||name.length>100||restaurant.length<2||restaurant.length>120||!validEmail||email.length>254||!validPhone){
   return NextResponse.json({error:"Please complete all required fields with valid details."},{status:400});
  }
  const apiKey=process.env.RESEND_API_KEY;
  const from=process.env.RESEND_FROM_EMAIL;
  if(!apiKey||!from)return NextResponse.json({error:"The inquiry email service is not configured yet. Please contact us directly for now."},{status:503});
  const html="<h2>New RestaurantOS pricing inquiry</h2><p><b>Plan:</b> "+escapeHtml(plan)+"</p><p><b>Name:</b> "+escapeHtml(name)+"</p><p><b>Restaurant:</b> "+escapeHtml(restaurant)+"</p><p><b>Email:</b> "+escapeHtml(email)+"</p><p><b>Phone:</b> "+escapeHtml(phone)+"</p><p><b>Message:</b><br/>"+escapeHtml(message||"Not provided").replaceAll(String.fromCharCode(10),"<br/>")+"</p>";
  const response=await fetch("https://api.resend.com/emails",{
   method:"POST",
   headers:{"Authorization":`Bearer ${apiKey}`,"Content-Type":"application/json"},
   body:JSON.stringify({from,to:["hyder1.work@gmail.com"],reply_to:email,subject:`RestaurantOS ${plan} pricing inquiry — ${restaurant}`,html})
  });
  if(!response.ok){
   const detail=await response.text();
   console.error("Pricing inquiry email failed",response.status,detail);
   return NextResponse.json({error:"We couldn't send your inquiry right now. Please try again later."},{status:502});
  }
  return NextResponse.json({ok:true});
 }catch{
  return NextResponse.json({error:"Invalid request. Please try again."},{status:400});
 }
}

function escapeHtml(value:string){
 return value.replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char] as string));
}
