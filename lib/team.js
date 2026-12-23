import {emptyDictionary,validate,useSharedDictionary} from "./dictionary.js";

const endpoint="https://hyeyvcmvbzvqeookktra.supabase.co/rest/v1/rpc/champion_dictionary";
const apikey="sb_publishable_k3_Qp49p0UtCmjr1-muOTQ_JfiQ4qhm";
const hash=typeof location==="undefined"?"":location.hash;
const token=hash.match(/^#team=([a-f0-9]{64})$/)?.[1];
export const isTeam=hash.startsWith("#team=");
const key="champion.team.v1."+(token?.slice(0,16)||"invalid");
export const journalScope=isTeam?key:"personal";
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const listeners=new Set();
let status={phase:"loading",revision:-1,conflicts:[]};
export const snapshot=()=>status;
export function subscribe(f){listeners.add(f);return ()=>listeners.delete(f)}
function update(phase,revision=status.revision,conflicts=[]){
  status={phase,revision,conflicts};
  for(const fn of listeners)fn();
}
export const messages={
  loading:"Подключаемся",sync:"Синхронизация",queued:"Правки в очереди",ready:"Синхронизировано",
  conflict:"Выберите версию",offline:"Нет связи с базой",denied:"Проверьте служебную ссылку",
  failed:"Ошибка словаря"
};

function entries(d){
  const map=new Map();
  for(const [k,v] of Object.entries(d.dishes))map.set("d"+k,v);
  for(const [k,v] of Object.entries(d.merges))map.set("m"+k,[d.mergeTitles[k]??null,v]);
  for(const [k,v] of d.typos)map.set("t"+k,v);
  return map;
}
export function differences(a,b){
  const first=entries(a),last=entries(b);
  return [...new Set([...first.keys(),...last.keys()])].filter(id=>!equal(first.get(id),last.get(id)))
    .map(id=>({id,before:first.get(id),after:last.get(id)}));
}
function apply(d,id,value){
  const k=id.slice(1);
  if(id[0]==="t"){
    d.typos=d.typos.filter(([a])=>a!==k);
    if(value!==undefined)d.typos.push([k,value]);
  }else if(id[0]==="d"){
    if(value===undefined)delete d.dishes[k];else d.dishes[k]=value;
  }else{
    delete d.mergeTitles[k];
    if(value===undefined)delete d.merges[k];
    else{d.merges[k]=value[1];if(value[0])d.mergeTitles[k]=value[0]}
  }
}
// Сравнение с последней согласованной копией. Удаление тоже считается правкой.
export function reconcile(base,local,remote){
  const merged=structuredClone(remote),other=entries(remote),conflicts=[];
  for(const {id,before,after} of differences(base,local)){
    const server=other.get(id);
    if(equal(server,after))continue;
    if(!equal(server,before))conflicts.push({id,local:after,server});
    apply(merged,id,after);
  }
  return {merged:validate(merged),conflicts};
}

function cache(){
  const raw=localStorage.getItem(key);
  if(!raw)return {revision:-1,enabled:true,user:emptyDictionary(),base:null};
  const d=JSON.parse(raw);
  return {...d,user:validate(d.user),base:d.base?validate(d.base):null};
}
function store(d){localStorage.setItem(key,JSON.stringify(d))}
function read(){const {enabled,user}=cache();return {enabled,user}}
let timer,running;
function queue(){
  clearTimeout(timer);
  timer=setTimeout(syncNow,420);
}
function write({enabled,user}){
  const prev=cache();
  if(!token||status.phase==="denied"||prev.revision<0)throw Error("Для первого подключения откройте служебную ссылку при наличии сети.");
  if(!equal(prev.user,user)){
    prev.base??=prev.user;
    prev.user=user;
  }
  store({...prev,enabled});
  if(prev.base){update("queued",prev.revision);queue()}
  return {enabled,user};
}
export function archiveRequest(operation,params={}){
  return rpc(operation,params,true);
}
async function rpc(operation,params={},archive=false){
  if(!token)throw Error("denied");
  let response;
  try{
    response=await fetch(archive?endpoint.replace("champion_dictionary","champion_menu_archive"):endpoint,{method:"POST",headers:{apikey,"Content-Type":"application/json"},
      credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",redirect:"error",
      body:JSON.stringify({operation,access_code:token,...params}),signal:AbortSignal.timeout(archive?18000:4500)});
  }catch{throw Error("offline")}
  if(response.status===401||response.status===403)throw Error("denied");
  if(!response.ok)throw Error(response.status>=500||response.status===429?"offline":"failed");
  return response.json();
}
function report(e){
  update(["denied","offline"].includes(e.message)?e.message:"failed");
}
async function exchange(){
  try{
    if(status.phase!=="ready")update("sync");
    for(let attempt=0;attempt<5;attempt++){
      const sent=cache();
      const res=await rpc(sent.base?"write":"read",sent.base?
        {known:sent.revision,content:sent.user}:{known:sent.revision});
      const now=cache();
      if(now.revision!==sent.revision)continue;
      if(!Number.isSafeInteger(res.revision)||res.revision<sent.revision)throw Error("failed");
      if(!sent.base&&res.user==null){
        if(now.base)continue;
        update("ready",now.revision);return;
      }
      const remote=validate(res.user??sent.user);
      const base=sent.base&&!res.conflict?sent.user:(now.base??sent.user);
      const {merged,conflicts}=reconcile(base,now.user,remote);
      if(conflicts.length){update("conflict",res.revision,conflicts);return}
      const pending=differences(remote,merged).length>0;
      store({revision:res.revision,user:merged,enabled:now.enabled,base:pending?remote:null});
      if(!pending){update("ready",res.revision);return}
    }
    update("queued");queue();
  }catch(e){report(e)}
}
export function syncNow(){
  if(!isTeam)return Promise.resolve();
  if(!running){
    clearTimeout(timer);
    running=(navigator.locks?navigator.locks.request(key,exchange):exchange()).finally(()=>{running=null});
  }
  return running;
}
export async function resolveConflict(row,keepLocal){
  const cur=cache(),reply=await rpc("read");
  const remote=validate(reply.user);
  if(!cur.base||reply.revision!==status.revision||!equal(cur,cache())||
    !equal(entries(cur.user).get(row.id),row.local)||!equal(entries(remote).get(row.id),row.server))return syncNow();
  apply(cur.base,row.id,row.server);
  if(!keepLocal)apply(cur.user,row.id,row.server);
  store(cur);await syncNow();
}
export function listHistory(){return rpc("history")}
export async function previewVersion(target){return validate((await rpc("preview",{target})).user)}
export async function restoreVersion(target,known){
  const prev=cache();
  if(prev.base||known!==prev.revision||status.phase!=="ready")return false;
  const res=await rpc("restore",{known,target});
  await syncNow();
  return !res.conflict;
}
if(isTeam)useSharedDictionary({read,write});
export function startTeam(){
  if(location.hash!==hash)location.reload();
  const changed=()=>{if(location.hash!==hash)location.reload()};
  window.addEventListener("hashchange",changed);
  const off=()=>window.removeEventListener("hashchange",changed);
  if(!isTeam)return off;
  if(import.meta.env?.PROD&&navigator.serviceWorker)navigator.serviceWorker.register("./sw.js").catch(()=>{});
  try{update("loading",cache().revision)}catch{}
  function refresh(){if(!document.hidden)syncNow()}
  const storage=e=>{if(e.key===key)queue()};
  const interval=setInterval(refresh,30000);
  window.addEventListener("online",refresh);
  window.addEventListener("focus",refresh);
  window.addEventListener("storage",storage);
  document.addEventListener("visibilitychange",refresh);
  syncNow();
  return ()=>{
    off();clearInterval(interval);
    window.removeEventListener("online",refresh);
    window.removeEventListener("focus",refresh);
    window.removeEventListener("storage",storage);
    document.removeEventListener("visibilitychange",refresh);
  }
}
