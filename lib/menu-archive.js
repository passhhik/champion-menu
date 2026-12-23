import {archiveRequest} from "./team.js";
import {jpgName} from "./exports.js";
import {inRange} from "./calendar.js";

export const meals={breakfast:"Завтрак",lunch:"Обед"};
export function validDay(day){
  if(!/^\d{4}-\d\d-\d\d$/.test(day)||!inRange(day))return false;
  const d=new Date(day+"T00:00:00Z");
  return Number.isFinite(+d)&&d.toISOString().startsWith(day);
}
export function daysOf(index){
  return [...new Set(index.map(e=>e.day).filter(validDay))].sort().reverse();
}
export function versionsOf(index,day,meal){
  return index.filter(e=>e.day===day&&e.meal===meal).sort((a,b)=>b.id-a.id);
}
export function archiveProblem(e){
  if(e?.message==="denied")return "Проверьте служебную ссылку.";
  if(e?.message==="offline")return "Нет связи с общим архивом.";
  return "Общий архив недоступен.";
}
export async function listArchive(){
  const rows=await archiveRequest("list");
  if(!Array.isArray(rows))throw Error("failed");
  return rows.filter(e=>validDay(e.day)&&Object.hasOwn(meals,e.meal)&&Number.isSafeInteger(e.id)&&Number.isFinite(e.at));
}
export async function readPage(row){
  const data=await archiveRequest("page",{page_id:row.id});
  if(typeof data!=="string"||data.length>1300000||!data.startsWith("/9j/"))throw Error("failed");
  const raw=atob(data);
  const bytes=new Uint8Array(raw.length);
  for(let i=0;i<bytes.length;i++)bytes[i]=raw.charCodeAt(i);
  return new File([bytes],jpgName(row.meal,row.day),{type:"image/jpeg"});
}
// Keep the print resolution but limit archive size. The original download is unchanged.
async function compact(file){
  const image=await createImageBitmap(file);
  try{
    const canvas=document.createElement("canvas");
    canvas.width=image.width;canvas.height=image.height;
    canvas.getContext("2d").drawImage(image,0,0);
    for(const quality of [.82,.74,.65]){
      const data=canvas.toDataURL("image/jpeg",quality).split(",")[1];
      if(data&&data.length<=1200000)return data;
    }
    throw Error("failed");
  }finally{image.close()}
}
let pending=Promise.resolve();
export function saveArchive(day,types,files){
  const job=pending.then(async()=>{
    if(!validDay(day)||!types.length||types.length!==files.length)throw Error("failed");
    const pages={};
    for(const [i,meal] of types.entries()){
      if(!Object.hasOwn(meals,meal))throw Error("failed");
      pages[meal]=await compact(files[i]);
    }
    const result=await archiveRequest("save",{menu_day:day,pages});
    if(!result?.saved)throw Error("failed");
  });
  pending=job.catch(()=>{});
  return job;
}
export const waitForArchive=()=>pending;
