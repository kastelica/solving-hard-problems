"use client";
import {createContext,useCallback,useContext,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {useViewer} from "./viewer";
import type {Goal} from "./goals";
const GoalContext=createContext<{goals:Goal[];ready:boolean;configured:boolean;error:string;refresh:()=>Promise<void>}>({goals:[],ready:false,configured:true,error:"",refresh:async()=>{}});
export function GoalProvider({children}:{children:ReactNode}){
 const viewer=useViewer(),version=useRef(0);
 const [goals,setGoals]=useState<Goal[]>([]),[ready,setReady]=useState(false),[configured,setConfigured]=useState(true),[error,setError]=useState("");
 const refresh=useCallback(async()=>{const current=++version.current;try{const response=await fetch('/api/goals',{cache:'no-store',signal:AbortSignal.timeout(20000)});const payload=await response.json();if(!response.ok)throw new Error(payload.error||"Could not load goals.");if(current!==version.current)return;setGoals(payload.goals);setConfigured(payload.configured);setError("");}catch(e){if(current!==version.current)return;setError(e instanceof Error?e.message:"Could not load goals.");}finally{if(current===version.current)setReady(true);}},[]);
 useEffect(()=>{setGoals([]);setReady(false);void refresh();const focus=()=>{if(document.visibilityState==="visible")void refresh();};window.addEventListener("focus",focus);const timer=setInterval(focus,60000);return()=>{version.current++;window.removeEventListener("focus",focus);clearInterval(timer);};},[refresh,viewer?.id]);
 const value=useMemo(()=>({goals,ready,configured,error,refresh}),[goals,ready,configured,error,refresh]);
 return <GoalContext.Provider value={value}>{children}</GoalContext.Provider>;
}
export function useGoals(){return useContext(GoalContext);}
export async function goalCommand(goalId:number|null,action:string,data:unknown){
 const response=await fetch(goalId===null?'/api/goals':`/api/goals/${goalId}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,data}),signal:AbortSignal.timeout(25000)});
 const payload=await response.json().catch(()=>({}));if(!response.ok||!payload.saved)throw new Error(payload.error||"The change could not be saved. Please retry.");return payload as {goalId:number;id:number|null;saved:true};
}
