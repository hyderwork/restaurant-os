"use client";

import {useEffect,useMemo,useState,useSyncExternalStore} from "react";
import {createPortal} from "react-dom";
import {ArrowRight,Clock,Leaf,MapPin,Minus,Plus,Search,ShoppingBag,Utensils,X} from "lucide-react";
import CallWaiterButton from "./call-waiter-button";
import {OrderTracking} from "./public-menu-client";
import {createClient} from "@/lib/supabase/client";
import "./public-menu-v3.css";

const subscribeToMount=()=>()=>{};
const getMountedSnapshot=()=>true;
const getServerMountedSnapshot=()=>false;

type Product={id:string;name:string;description:string|null;image_url:string|null;price:number;vegetarian:boolean;spice_level:number;prep_minutes:number;allergens:string[]};
type Category={id:string;name:string;description:string|null;products:Product[]};
type MenuData={restaurant:{id:string;name:string;slug:string;currency:string;logo_url?:string|null};table:{id:string;number:string;name:string|null;status:string}|null;categories:Category[]};
type CartLine={product:Product;quantity:number;note:string};

export default function PublicMenuClient({slug,tableId,token,mode="DINE_IN"}:{slug:string;tableId:string;token:string;mode?:"DINE_IN"|"TAKEAWAY"}){
 const supabase=useMemo(()=>createClient(),[]);
 const portalReady=useSyncExternalStore(subscribeToMount,getMountedSnapshot,getServerMountedSnapshot);
 const [menu,setMenu]=useState<MenuData|null>(null);
 const [cart,setCart]=useState<Record<string,CartLine>>({});
 const [loading,setLoading]=useState(true);
 const [loadError,setLoadError]=useState("");
 const [orderError,setOrderError]=useState("");
 const [sending,setSending]=useState(false);
 const [done,setDone]=useState<any>(null);
 const [customer,setCustomer]=useState("");
 const [phone,setPhone]=useState("");
 const [notes,setNotes]=useState("");
 const [showCart,setShowCart]=useState(false);
 const [activeCategory,setActiveCategory]=useState("all");
 const [searchTerm,setSearchTerm]=useState("");


 useEffect(()=>{
  let live=true;
  const load=async()=>{
   const {data,error}=mode==="TAKEAWAY"
    ?await supabase.rpc("get_public_takeaway_menu",{p_slug:slug})
    :await supabase.rpc("get_public_menu",{p_slug:slug,p_table_id:tableId,p_token:token});
   if(!live)return;
   if(error){setLoadError(error.message);setLoading(false);return;}
   setMenu(data as MenuData);setLoading(false);setLoadError("");
  };
  void load();
  return()=>{live=false;};
 },[slug,tableId,token,mode,supabase]);

 useEffect(()=>{
  const restaurantId=menu?.restaurant?.id;
  if(!restaurantId)return;
  let live=true;
  const refresh=async()=>{
   const {data,error}=mode==="TAKEAWAY"
    ?await supabase.rpc("get_public_takeaway_menu",{p_slug:slug})
    :await supabase.rpc("get_public_menu",{p_slug:slug,p_table_id:tableId,p_token:token});
   if(live&&!error&&data)setMenu(data as MenuData);
  };
  const channel=supabase.channel("qr-menu-v3:"+restaurantId)
   .on("broadcast",{event:"menu_changed"},()=>{void refresh();})
   .subscribe((status:string)=>{if(live&&status==="SUBSCRIBED")void refresh();});
  return()=>{live=false;void supabase.removeChannel(channel);};
 },[slug,tableId,token,mode,menu?.restaurant?.id,supabase]);

 useEffect(()=>{
  try{const raw=sessionStorage.getItem("restaurantos:last-order:"+slug);if(raw){const saved=JSON.parse(raw);if(saved?.order&&Date.now()-saved.savedAt<4*60*60*1000)setDone(saved.order);else sessionStorage.removeItem("restaurantos:last-order:"+slug);}}catch{}
 },[slug]);
 useEffect(()=>{if(done){try{sessionStorage.setItem("restaurantos:last-order:"+slug,JSON.stringify({order:done,savedAt:Date.now()}));}catch{}}},[done,slug]);
 useEffect(()=>{
  if(!showCart)return;
  const previous=document.body.style.overflow;document.body.style.overflow="hidden";
  return()=>{document.body.style.overflow=previous;};
 },[showCart]);

 const lines=Object.values(cart);
 const subtotal=useMemo(()=>lines.reduce((sum,line)=>sum+Number(line.product.price)*line.quantity,0),[lines]);
 const count=lines.reduce((sum,line)=>sum+line.quantity,0);
 const visibleCategories=(menu?.categories||[]).map(category=>({...category,products:category.products.filter(product=>!searchTerm.trim()||(product.name+" "+(product.description||"")).toLowerCase().includes(searchTerm.trim().toLowerCase()))})).filter(category=>(activeCategory==="all"||category.id===activeCategory)&&category.products.length>0);

 function change(product:Product,delta:number){
  setCart(current=>{
   const next={...current};const quantity=(next[product.id]?.quantity||0)+delta;
   if(quantity<=0)delete next[product.id];
   else next[product.id]={product,quantity:Math.min(quantity,20),note:next[product.id]?.note||""};
   return next;
  });
 }
 async function submitOrder(){
  if(!lines.length)return;
  if(!customer.trim()||!phone.trim()){setOrderError("Please enter your name and mobile number.");return;}
  if(phone.replace(/\\D/g,"").length<7){setOrderError("Please enter a valid mobile number.");return;}
  setSending(true);setOrderError("");
  const payload={p_slug:slug,p_items:lines.map(line=>({product_id:line.product.id,quantity:line.quantity,special_instructions:line.note})),p_customer_name:customer.trim(),p_customer_phone:phone.trim(),p_notes:notes.trim()||null};
  const {data,error}=mode==="TAKEAWAY"
   ?await supabase.rpc("place_public_takeaway_order",payload)
   :await supabase.rpc("place_public_order",{...payload,p_table_id:tableId,p_token:token});
  setSending(false);
  if(error){setOrderError(error.message);return;}
  setDone(data);setCart({});setShowCart(false);
 }

 if(loading)return <main className="qr3-state"><div className="qr3-loader"/><p>Preparing the menu…</p></main>;
 if(loadError&&!menu)return <main className="qr3-state"><section className="qr3-state-card"><span className="qr3-state-icon">!</span><h1>Menu unavailable</h1><p>{loadError}</p><small>Please ask the restaurant team for help.</small></section></main>;
 if(done)return <OrderTracking slug={slug} order={done} menu={menu} tableId={tableId} qrToken={token} onBack={()=>{try{sessionStorage.removeItem("restaurantos:last-order:"+slug);}catch{}setDone(null);}}/>;
 if(mode==="DINE_IN"&&menu?.table&&menu.table.status!=="AVAILABLE"&&menu.table.status!=="RESERVED")return <main className="qr3-state"><section className="qr3-state-card"><span className="qr3-state-icon"><Utensils size={24}/></span><p className="qr3-kicker">TABLE STATUS</p><h1>Table {menu.table.number}</h1><p>{menu.table.status==="CLEANING"?"Our team is preparing this table. Please wait a moment.":"This table is currently unavailable. Please ask a team member for assistance."}</p>{tableId&&token&&<CallWaiterButton slug={slug} tableId={tableId} qrToken={token} tableNumber={menu.table.number}/>}</section></main>;

 return <main className="qr3-menu">
  <header className="qr3-header">
   <div className="qr3-header-inner">
    <div className="qr3-brand">
     <span className="qr3-logo">{menu?.restaurant.logo_url?<img src={menu.restaurant.logo_url} alt=""/>:String(menu?.restaurant.name||"R").slice(0,1).toUpperCase()}</span>
     <span className="qr3-brand-copy"><strong>{menu?.restaurant.name}</strong><small>{mode==="TAKEAWAY"?"ORDER FOR PICKUP":"DIGITAL MENU"}</small></span>
    </div>
    <div className="qr3-header-right">
     <span className="qr3-table-chip"><MapPin size={13}/>{mode==="TAKEAWAY"?"Pickup":menu?.table?.name||"Table "+menu?.table?.number}</span>
     {mode==="DINE_IN"&&tableId&&token&&<CallWaiterButton slug={slug} tableId={tableId} qrToken={token} tableNumber={menu?.table?.number||"Your table"}/>}
    </div>
   </div>
  </header>

  <div className="qr3-content">
   <section className="qr3-welcome">
    <div><p className="qr3-kicker">{mode==="TAKEAWAY"?"FRESHLY PREPARED FOR PICKUP":"WELCOME · MADE FRESH TO ORDER"}</p><h1>Good food.<br/><em>Good moments.</em></h1><p>Explore the menu and find something you'll love.</p></div>
    <div className="qr3-welcome-mark"><Utensils size={34}/><span>MADE WITH CARE</span></div>
   </section>

   <section className="qr3-menu-section">
    <div className="qr3-section-title"><div><p className="qr3-kicker">FROM OUR KITCHEN</p><h2>Explore the menu</h2></div><span className="qr3-live"><i/> Taking orders</span></div>
    <label className="qr3-search"><Search size={18}/><input value={searchTerm} onChange={e=>setSearchTerm(e.target.value)} type="search" placeholder="Search dishes…" aria-label="Search dishes"/>{searchTerm&&<button type="button" onClick={()=>setSearchTerm("")} aria-label="Clear search"><X size={16}/></button>}</label>
    <nav className="qr3-categories" aria-label="Menu categories">
     <button type="button" className={activeCategory==="all"?"active":""} onClick={()=>setActiveCategory("all")}>All items</button>
     {menu?.categories.map(category=><button type="button" key={category.id} className={activeCategory===category.id?"active":""} onClick={()=>setActiveCategory(category.id)}>{category.name}</button>)}
    </nav>
    {visibleCategories.length?visibleCategories.map(category=><section className="qr3-category" key={category.id}>
     <div className="qr3-category-heading"><div><h3>{category.name}</h3>{category.description&&<p>{category.description}</p>}</div><span>{category.products.length} ITEMS</span></div>
     <div className="qr3-products">
      {category.products.map(product=><article className="qr3-product" key={product.id}>
       <div className="qr3-product-image">{product.image_url?<img src={product.image_url} alt={product.name} loading="lazy"/>:<span>✦</span>}</div>
       <div className="qr3-product-info">
        <div className="qr3-product-flags">{product.vegetarian&&<span><Leaf size={11}/> Vegetarian</span>}{product.prep_minutes>0&&<span><Clock size={11}/> {product.prep_minutes} min</span>}</div>
        <h4>{product.name}</h4>{product.description&&<p>{product.description}</p>}
        <div className="qr3-product-bottom"><strong>Rs. {Number(product.price).toLocaleString("en-PK")}</strong>
         {(cart[product.id]?.quantity||0)===0?<button type="button" className="qr3-add" onClick={()=>change(product,1)}>Add <Plus size={14}/></button>:<div className="qr3-quantity"><button type="button" onClick={()=>change(product,-1)} aria-label={"Remove "+product.name}><Minus size={14}/></button><b>{cart[product.id].quantity}</b><button type="button" onClick={()=>change(product,1)} aria-label={"Add "+product.name}><Plus size={14}/></button></div>}
        </div>
       </div>
      </article>)}
     </div>
    </section>):<div className="qr3-empty"><Search size={25}/><h3>No dishes found</h3><p>Try another dish name or clear your filters.</p><button type="button" onClick={()=>{setSearchTerm("");setActiveCategory("all");}}>Clear filters</button></div>}
   </section>
  </div>

  {portalReady&&createPortal(<aside className="qr3-cart-dock" aria-label="Your order summary">
   <div className="qr3-cart-inner"><div className="qr3-cart-summary"><span className="qr3-cart-icon"><ShoppingBag size={19}/></span><span><small>{count} {count===1?"item":"items"} in your order</small><strong>Rs. {subtotal.toLocaleString("en-PK")}</strong></span></div><button type="button" disabled={!count} onClick={()=>setShowCart(true)}>Review order <ArrowRight size={17}/></button></div>
  </aside>,document.body)}

  {showCart&&portalReady&&createPortal(<div className="qr3-checkout-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)setShowCart(false);}}>
   <section className="qr3-checkout" role="dialog" aria-modal="true" aria-labelledby="qr3-checkout-title">
    <div className="qr3-checkout-head"><div><p className="qr3-kicker">ORDER SUMMARY</p><h2 id="qr3-checkout-title">Your order</h2><p>Check your items before sending your order.</p></div><button type="button" onClick={()=>setShowCart(false)} aria-label="Close checkout"><X size={19}/></button></div>
    <div className="qr3-checkout-items">{lines.map(line=><div className="qr3-checkout-line" key={line.product.id}><div className="qr3-checkout-thumb">{line.product.image_url?<img src={line.product.image_url} alt=""/>:<Utensils size={18}/>}</div><div className="qr3-checkout-copy"><strong>{line.product.name}</strong><small>Rs. {Number(line.product.price).toLocaleString("en-PK")} each</small><div className="qr3-quantity"><button type="button" onClick={()=>change(line.product,-1)} aria-label="Decrease"><Minus size={13}/></button><b>{line.quantity}</b><button type="button" onClick={()=>change(line.product,1)} aria-label="Increase"><Plus size={13}/></button></div></div><strong className="qr3-line-total">Rs. {(Number(line.product.price)*line.quantity).toLocaleString("en-PK")}</strong></div>)}</div>
    <div className="qr3-customer-fields"><label>Your name <b>*</b><input value={customer} onChange={event=>setCustomer(event.target.value)} autoComplete="name" maxLength={120} placeholder="Enter your name"/></label><label>Mobile number <b>*</b><input value={phone} onChange={event=>setPhone(event.target.value)} type="tel" inputMode="tel" autoComplete="tel" maxLength={40} placeholder="03XX XXXXXXX"/></label><label>Special request <small>OPTIONAL</small><textarea value={notes} onChange={event=>setNotes(event.target.value)} maxLength={1000} placeholder="Any allergies or special instructions?"/></label></div>
    <div className="qr3-total"><span>Subtotal</span><strong>Rs. {subtotal.toLocaleString("en-PK")}</strong></div>
    {orderError&&<p className="qr3-error" role="alert">{orderError}</p>}
    <button type="button" className="qr3-submit" disabled={sending||!count} onClick={submitOrder}>{sending?"Sending order…":(mode==="TAKEAWAY"?"Place pickup order":"Place order")+" · Rs. "+subtotal.toLocaleString("en-PK")}</button>
    <p className="qr3-payment-note">Payment will be handled at the restaurant.</p>
   </section>
  </div>,document.body)}
 </main>;
}
