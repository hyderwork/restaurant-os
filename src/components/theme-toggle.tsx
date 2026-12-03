"use client";

import {useEffect,useSyncExternalStore} from "react";
import {usePathname} from "next/navigation";
import {Moon,Sun} from "lucide-react";

type Theme="dark"|"light";
const THEME_EVENT="restaurantos-theme-change";
function subscribeTheme(callback:()=>void){
 window.addEventListener("storage",callback);
 window.addEventListener(THEME_EVENT,callback);
 return ()=>{window.removeEventListener("storage",callback);window.removeEventListener(THEME_EVENT,callback);};
}
function getThemeSnapshot():Theme{
 try{return window.localStorage.getItem("restaurantos-theme")==="light"?"light":"dark";}
 catch{return "dark";}
}
function getServerThemeSnapshot():Theme{return "dark";}

export default function ThemeToggle(){
 const pathname=usePathname();
 const theme=useSyncExternalStore(subscribeTheme,getThemeSnapshot,getServerThemeSnapshot);
 useEffect(()=>{document.documentElement.dataset.theme=theme;},[theme]);
 function toggleTheme(){
  const next:Theme=theme==="dark"?"light":"dark";
  try{window.localStorage.setItem("restaurantos-theme",next);}catch{}
  document.documentElement.dataset.theme=next;
  window.dispatchEvent(new Event(THEME_EVENT));
 }
 if(pathname.startsWith("/menu/"))return null;
 return <button type="button" className="theme-toggle" onClick={toggleTheme} aria-label={theme==="dark"?"Switch to light mode":"Switch to dark mode"} title={theme==="dark"?"Switch to light mode":"Switch to dark mode"}>{theme==="dark"?<Sun size={18} strokeWidth={2.2}/>:<Moon size={18} strokeWidth={2.2}/>}</button>;
}
