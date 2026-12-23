import {archiveRequest} from "./team.js";
import {defaults,taplink,cleanVector} from "./stationery.js";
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
  return index.filter(e=>e.day===day&&e.meal===meal).sort((a,b)=>Number(a.stage==="import")-Number(b.stage==="import")||b.id-a.id);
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
// Only print fields are stored. Never include workbook names, suggestions or source rows.
function sectionData(sections){
  if(!Array.isArray(sections)||!sections.length||sections.length>64)throw Error("invalid");
  const str=v=>{
    if(typeof v!=="string"||v.length>2048)throw Error("invalid");
    return v;
  };
  return sections.map(s=>({
    key:str(s.key??""),title:str(s.title),
    items:s.items.map(i=>{
      if(!Array.isArray(i.rows)||!i.rows.length||i.rows.length>64)throw Error("invalid");
      return {title:str(i.title),sub:str(i.sub??""),rows:i.rows.map(r=>({weight:str(r.weight),price:str(r.price)}))};
    })
  }));
}
function layout(info){
  const values={...defaults};
  for(const [key,value] of Object.entries(defaults)){
    if(typeof value==="string"&&typeof info[key]==="string"&&info[key].length<=1024)values[key]=info[key];
  }
  if(typeof info.showDate==="boolean")values.showDate=info.showDate;
  if(info.qr?.svg&&info.qr.svg.length<=600000)values.qr={name:"QR.svg",url:taplink,svg:cleanVector(info.qr.svg)};
  return values;
}
export function pageData(menu,theme,info){
  if(!["regular","holiday"].includes(theme))throw Error("invalid");
  return {sections:sectionData(menu.sections),theme,info:layout(info)};
}
export async function readPage(row){
  const data=await archiveRequest("page",{page_id:row.id});
  return {...pageData(data,data.theme,data.info),type:row.meal,warnings:[],version:row.id};
}
export async function openDay(rows,day){
  const selected=Object.keys(meals).map(m=>versionsOf(rows,day,m)[0]).filter(Boolean);
  if(!validDay(day)||!selected.length)throw Error("invalid");
  const pages=await Promise.all(selected.map(readPage));
  return {date:day,theme:pages[0].theme,menus:Object.fromEntries(pages.map(page=>[page.type,page])),
    example:false,filename:"Сохранённое меню",archived:true,versions:rows.filter(e=>e.day===day)};
}
let pending=Promise.resolve();
export function saveArchive(model,types,info,stage="save"){
  // Copy synchronously so edits during the network request never change the import.
  let pages;
  try{
    if(model.example||!validDay(model.date)||!types.length||!["import","save"].includes(stage))throw Error("invalid");
    pages=Object.fromEntries(types.map(meal=>{
      if(!Object.hasOwn(meals,meal))throw Error("invalid");
      const menu=model.menus[meal];
      return [meal,pageData(menu,menu.theme??model.theme,menu.info??info)];
    }));
  }catch(e){return Promise.reject(e)}
  const day=model.date;
  const job=pending.then(async()=>{
    const result=await archiveRequest(stage,{menu_day:day,pages});
    if(!result?.saved)throw Error("failed");
  });
  pending=job.catch(()=>{});
  return job;
}
export const waitForArchive=()=>pending;
