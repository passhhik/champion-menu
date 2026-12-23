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
// Keep the editable fields and the printable JPEG in one immutable page version.
// APP15 is an application-specific JPEG segment. Decoders skip these segments.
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
const tag=new TextEncoder().encode("ChampionMenu/1\0");
export function packPage(jpg,day,meal,menu,theme,info){
  const body=new TextEncoder().encode(JSON.stringify({day,meal,theme,sections:sectionData(menu.sections),info:layout(info)}));
  const chunks=Math.ceil(body.length/64000);
  const result=new Uint8Array(jpg.length+body.length+chunks*(4+tag.length));
  // Leave the original JFIF header in its standard position.
  const offset=jpg[2]===255&&jpg[3]===224?4+jpg[4]*256+jpg[5]:2;
  result.set(jpg.subarray(0,offset));
  let p=offset;
  for(let i=0;i<body.length;i+=64000){
    const part=body.subarray(i,i+64000),len=2+tag.length+part.length;
    result.set([255,239,len>>>8,len&255],p);
    result.set(tag,p+4);result.set(part,p+4+tag.length);
    p+=len+2;
  }
  result.set(jpg.subarray(offset),p);
  return result;
}
export function unpackPage(bytes,row){
  if(bytes.length>900000||bytes[0]!==255||bytes[1]!==216)throw Error("invalid");
  const body=new Uint8Array(bytes.length);
  let n=0,p=2;
  while(bytes[p]===255&&bytes[p+1]>=224&&bytes[p+1]<=239){
    const len=bytes[p+2]*256+bytes[p+3],end=p+2+len;
    if(!(len>=2&&end<=bytes.length))throw Error("invalid");
    if(bytes[p+1]===239&&len>2+tag.length&&tag.every((b,i)=>b===bytes[p+4+i])){
      const chunk=bytes.subarray(p+4+tag.length,end);
      body.set(chunk,n);n+=chunk.length;
    }
    p=end;
  }
  if(!n)throw Error("image-only");
  const data=JSON.parse(new TextDecoder().decode(body.subarray(0,n)));
  if(data.day!==row.day||data.meal!==row.meal||!["regular","holiday"].includes(data.theme))throw Error("invalid");
  return {type:row.meal,sections:sectionData(data.sections),warnings:[],theme:data.theme,info:layout(data.info),version:row.id};
}
export async function readPage(row){
  const data=await archiveRequest("page",{page_id:row.id});
  if(typeof data!=="string"||data.length>1300000||!data.startsWith("/9j/"))throw Error("failed");
  const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
  return unpackPage(bytes,row);
}
export async function openDay(rows,day){
  const selected=Object.keys(meals).map(m=>versionsOf(rows,day,m)[0]).filter(Boolean);
  if(!validDay(day)||!selected.length)throw Error("invalid");
  const pages=await Promise.all(selected.map(readPage));
  return {date:day,theme:pages[0].theme,menus:Object.fromEntries(pages.map(page=>[page.type,page])),
    example:false,filename:"Сохранённое меню",archived:true,versions:rows.filter(e=>e.day===day)};
}
// Keep the print resolution but limit archive size. The original download is unchanged.
async function compact(file,model,meal,info){
  const image=await createImageBitmap(file);
  try{
    const canvas=document.createElement("canvas");
    canvas.width=image.width;canvas.height=image.height;
    canvas.getContext("2d").drawImage(image,0,0);
    for(const quality of [.82,.74,.65]){
      const data=canvas.toDataURL("image/jpeg",quality).split(",")[1];
      if(!data)continue;
      const menu=model.menus[meal];
      const packed=packPage(Uint8Array.from(atob(data),c=>c.charCodeAt(0)),model.date,meal,menu,menu.theme??model.theme,menu.info??info);
      if(packed.length>900000)continue;
      let raw="";
      for(let i=0;i<packed.length;i+=16384)raw+=String.fromCharCode(...packed.subarray(i,i+16384));
      return btoa(raw);
    }
    throw Error("failed");
  }finally{image.close()}
}
let pending=Promise.resolve();
export function saveArchive(day,types,files,model,info){
  const job=pending.then(async()=>{
    if(!validDay(day)||day!==model?.date||!types.length||types.length!==files.length)throw Error("failed");
    const pages={};
    for(const [i,meal] of types.entries()){
      if(!Object.hasOwn(meals,meal))throw Error("failed");
      pages[meal]=await compact(files[i],model,meal,info);
    }
    const result=await archiveRequest("save",{menu_day:day,pages});
    if(!result?.saved)throw Error("failed");
  });
  pending=job.catch(()=>{});
  return job;
}
export const waitForArchive=()=>pending;
