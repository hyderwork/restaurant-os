import {requireWorkspacePermission} from "@/lib/auth/tenant";
import {generateTableQR} from "@/app/admin/actions";
import Link from "next/link";
import QRCode from "qrcode";
export default async function QRCodes(){
 const m=await requireWorkspacePermission("qr");
 const [tables,qrs]=await Promise.all([
  m.supabase.from("restaurant_tables").select("id,number,name,floor_id").eq("restaurant_id",m.restaurant_id).order("number"),
  m.supabase.from("qr_codes").select("id,table_id,token_value,active").eq("restaurant_id",m.restaurant_id)
 ]);
 const qrMap=new Map((qrs.data||[]).map((q:any)=>[q.table_id,q]));
 const deploymentHost=process.env.VERCEL_URL?`https://${process.env.VERCEL_URL}`:null;
 const configuredBase=process.env.NEXT_PUBLIC_APP_URL||"https://restaurant-os-custom.vercel.app";
 const base=(process.env.VERCEL_ENV==="preview"&&deploymentHost?deploymentHost:configuredBase).replace(/\/$/,"");
 const restaurantSlug=(m.restaurants as unknown as {slug:string})?.slug;
 const cards=await Promise.all((tables.data||[]).map(async(t:any)=>{
  const qr:any=qrMap.get(t.id);const url=qr?.token_value?base+"/menu/"+restaurantSlug+"?table="+t.id+"&token="+qr.token_value:"";
  const image=url?await QRCode.toDataURL(url,{width:260,margin:1,errorCorrectionLevel:"H"}):"";
  return {table:t,qr,url,image};
 }));
 return <div className="admin-qr-page"><div className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-3xl font-black">Table QR codes</h1><p className="mt-2 text-sm text-slate-400">Generate or rotate a secure QR link for each dining table.</p></div><Link href="/admin/tables" className="rounded-xl border border-white/10 px-4 py-2 text-sm">Manage tables</Link></div><div className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{cards.map(({table:t,qr,url,image})=><article key={t.id} className="rounded-2xl border border-white/10 bg-white/[.025] p-5"><div className="flex items-start justify-between"><div><h2 className="font-bold">{t.name||"Table "+t.number}</h2><p className="mt-1 text-xs text-slate-500">Table {t.number}</p></div><span className={qr?.active?"rounded-full bg-emerald-400/10 px-2 py-1 text-[10px] text-emerald-300":"rounded-full bg-white/5 px-2 py-1 text-[10px] text-slate-400"}>{qr?.active?"ACTIVE":"NOT GENERATED"}</span></div>{url?<div className="mt-4 flex gap-4"><img src={image} alt={"QR code for table "+t.number} width="132" height="132" className="rounded-xl bg-white p-2"/><div className="min-w-0 flex-1"><p className="break-all text-xs text-slate-400">Scan to open menu and place an order.</p><a href={url} target="_blank" rel="noreferrer" className="mt-3 block break-all text-xs text-orange-300 underline">Open menu link</a><a href={image} download={"restaurant-table-"+t.number+"-qr.png"} className="mt-3 inline-block rounded-lg border border-white/10 px-3 py-2 text-xs">Download QR</a></div></div>:<p className="mt-4 rounded-xl bg-white/5 p-5 text-center text-xs text-slate-500">No QR generated for this table.</p>}<form action={generateTableQR} className="mt-4"><input type="hidden" name="table_id" value={t.id}/><button className="w-full rounded-xl bg-orange-400 px-4 py-2.5 text-sm font-bold text-slate-950">{qr?"Rotate QR code":"Generate QR code"}</button></form></article>)}</div>{!cards.length&&<p className="mt-6 rounded-2xl border border-dashed border-white/10 p-10 text-center text-slate-500">Add dining tables first, then generate their QR codes.</p>}<p className="mt-6 text-xs text-slate-500">QR links are bearer links for the physical table. Rotating a QR immediately invalidates its previous link. QR images are generated locally by the app.</p></div>;
}
