import {lunchDefaults,lunchOptions} from "./lunch-layout.js";
import {breakfastDefaults,breakfastOptions} from "./breakfast-layout.js";
// Settings are local to the browser and independent of the current Excel workbook.
const storageKey="champion.menu.stationery.v1";
export const defaults={
  ...breakfastDefaults,...lunchDefaults,
  breakfastTitle:"Утреннее меню",breakfastTime:"С 8:00 до 11:00",
  lunchTitle:"Обеденное меню",lunchTime:"",
  buffetTitle:"График работы буфета:",
  buffetDays1:"Пн–чт",buffetTime1:"8:00–17:00",
  buffetDays2:"Пт",buffetTime2:"8:00–16:00",
  cafeTitle:"График работы\nкорпоративного кафе:",
  cafeDays1:"Пн–пт",cafeTime1:"11:30–15:00",
  caption:"Оставь обратную\nсвязь о посещении кафе!",
  showDate:true,qr:null
};
export const taplink="https://taplink.cc/championcafe";
// Один и тот же вектор для обоих меню, в том числе после сброса настроек.
const defaultQR={src:new URL("./Black.svg",import.meta.url).href};
export const paperColor="#fff6ee";
// Для загруженного SVG меняем только белую подложку, если она есть во всех углах.
export function removeWhiteBackground({data,width,height}){
  const white=i=>data[i]===255&&data[i+1]===255&&data[i+2]===255&&data[i+3]===255;
  if(![0,width-1,width*(height-1),width*height-1].every(i=>white(i*4)))return false;
  for(let i=0;i<data.length;i+=4)if(white(i))data[i+3]=0;
  return true;
}
// Black.svg is red in the source. A previously uploaded copy should follow
// the theme too. Other custom artwork must retain its own palette.
export function redQR(data){
  let red=0,solid=0;
  for(let i=0;i<data.length;i+=4){
    if(data[i+3]<180)continue;
    const r=data[i],g=data[i+1],b=data[i+2];
    if(Math.min(r,g,b)>220)continue;
    solid++;
    if(r>=160&&g<115&&b<115&&r-g>=90&&r-b>=90)red++;
  }
  return solid>0&&red/solid>.9;
}
function qrLayer(image,size,accent,custom=false){
  const layer=document.createElement("canvas");
  layer.width=layer.height=size;
  const paint=layer.getContext("2d");
  paint.drawImage(image,0,0,size,size);
  const pixels=paint.getImageData(0,0,size,size);
  const changed=removeWhiteBackground(pixels);
  if(accent&&(!custom||redQR(pixels.data))){
    const rgb=parseInt(accent.slice(1),16);
    const data=pixels.data;
    for(let i=0;i<data.length;i+=4){
      if(!data[i+3])continue;
      if(changed)data[i+3]=Math.max(0,Math.min(255,(255-Math.min(data[i],data[i+1],data[i+2]))*1.2));
      data[i]=rgb>>16;data[i+1]=(rgb>>8)&255;data[i+2]=rgb&255;
    }
    paint.putImageData(pixels,0,0);
  }else if(changed)paint.putImageData(pixels,0,0);
  return layer;
}
export function drawQR(ctx,image,accent,custom=false){
  // По четыре пункта свободного поля остаются в цвете листа.
  ctx.drawImage(qrLayer(image,Math.ceil(30*ctx.getTransform().a),accent,custom),451,798,30,30);
}
function migrateSchedule(saved,key,rows){
  if(typeof saved[key]!=="string"||key+"Title" in saved)return;
  const lines=saved[key].trim().split(/\r?\n/);
  const start=lines.findIndex(l=>/\d{1,2}[:.]\d{2}/.test(l));
  let cut=start<0?Math.min(lines.length,3-rows):start;
  // В старой форме дни кафе могли стоять строкой выше времени.
  if(key==="cafe"&&start===2&&/^(?:пн|вт|ср|чт|пт|сб|вс|ежедневно)/i.test(lines[1]))cut=1;
  saved[key+"Title"]=lines.slice(0,cut).join("\n");
  const body=lines.slice(cut);
  for(let i=1;i<=rows;i++){
    const line=(i===rows?body.slice(i-1).join(" "):body[i-1]||"").trim();
    const idx=line.search(/\d{1,2}[:.]\d{2}|\s{2,}/);
    saved[key+"Days"+i]=idx<0?line:line.slice(0,idx).trim();
    saved[key+"Time"+i]=idx<0?"":line.slice(idx).trim();
  }
}
export function loadSettings(){
  const values={...defaults};
  try{
    const saved=JSON.parse(localStorage.getItem(storageKey))||{};
    migrateSchedule(saved,"buffet",2);
    migrateSchedule(saved,"cafe",1);
    for(const key of Object.keys(values)){
      if(key!=="qr"&&typeof saved[key]===typeof defaults[key])values[key]=saved[key];
    }
    // До перехода на общий Taplink у каждого листа мог быть свой адрес.
    const qr=saved.qr;
    if(qr?.url===taplink&&typeof qr.svg==="string"&&typeof qr.name==="string"&&qr.svg.length<=600000)
      values.qr={url:taplink,name:qr.name,svg:cleanVector(qr.svg)};
  }catch{/* A damaged preference must not prevent opening the editor. */}
  return {...values,...breakfastOptions(values),...lunchOptions(values)};
}
export function storeSettings(settings){
  localStorage.setItem(storageKey,JSON.stringify(settings));
}

// Accept only static vector geometry. Never insert the uploaded markup into the page.
function cleanVector(text){
  const invalid=()=>{throw Error("Выберите статичный квадратный SVG с векторными контурами QR-кода.")};
  if(/<!ENTITY|<\?xml-stylesheet/i.test(text))invalid();
  const doc=new DOMParser().parseFromString(text,"image/svg+xml");
  const root=doc.documentElement;
  if(root.localName!=="svg"||doc.querySelector("parsererror"))invalid();
  const ns="http://www.w3.org/2000/svg";
  if(!root.namespaceURI&&!root.hasAttribute("xmlns"))return cleanVector(new XMLSerializer().serializeToString(root).replace(/^<svg\b/,'<svg xmlns="'+ns+'"'));
  if(root.namespaceURI!==ns)invalid();
  const nodes=[root,...root.querySelectorAll("*")];
  if(nodes.length>6500)invalid();
  for(const el of nodes){
    if(el.namespaceURI!==ns||!/^(svg|title|desc|defs|g|path|rect|circle|ellipse|polygon|polyline|line|clipPath)$/.test(el.localName))invalid();
    for(const attr of [...el.attributes]){
      if(attr.name==="clip-path"&&/^url\(#[\w.-]+\)$/.test(attr.value))continue;
      if(/^on|href|src/i.test(attr.localName)||/url\s*\(|@import|\\/i.test(attr.value))invalid();
      if(attr.name==='style'){
        for(const rule of attr.value.split(';')){
          const [key,value]=rule.split(':').map(s=>s.trim());
          if(value&&/^(fill|stroke|stroke-width|fill-rule|opacity|stroke-linecap|stroke-linejoin|fill-opacity|stroke-opacity)$/.test(key))el.setAttribute(key,value);
        }
        el.removeAttribute('style');
      }
    }
  }
  if(!root.hasAttribute('viewBox')){
    const w=parseFloat(root.getAttribute('width')),h=parseFloat(root.getAttribute('height'));
    root.setAttribute('viewBox','0 0 '+w+' '+h);
  }
  const box=root.getAttribute('viewBox').trim().split(/[\s,]+/).map(Number);
  if(box.length!==4||!box.every(Number.isFinite)||box[2]<=0||box[2]!==box[3])invalid();
  root.setAttribute("width","768");root.setAttribute("height","768");
  return new XMLSerializer().serializeToString(root);
}
const cache=new WeakMap();
export function vectorImage(qr){
  qr??=defaultQR;
  if(!cache.has(qr)){
    const image=new Image();
    image.src=qr===defaultQR?defaultQR.src:"data:image/svg+xml;charset=utf-8,"+encodeURIComponent(qr.svg);
    cache.set(qr,image.decode().then(()=>image).catch(()=>{
      cache.delete(qr);
      throw Error(qr===defaultQR?"Не удалось загрузить QR-код. Обновите страницу.":"Не удалось открыть QR-код. Выберите другой SVG.");
    }));
  }
  return cache.get(qr);
}
export async function readQR(file){
  if(!/\.svg$/i.test(file.name)||!file.size||file.size>512000)throw Error("Нужен файл SVG размером до 500 КБ.");
  const qr={name:file.name,svg:cleanVector(await file.text())};
  if(qr.svg.length>600000)throw Error("Слишком сложный SVG. Экспортируйте QR-код без лишних слоёв.");
  const image=await vectorImage(qr);
  const {default:decode}=await import("jsqr");
  // Check at print resolution, including the blank margin around the symbol.
  const c=document.createElement("canvas");c.width=c.height=160;
  const ctx=c.getContext("2d");ctx.fillStyle=paperColor;ctx.fillRect(0,0,160,160);
  ctx.imageSmoothingQuality="high";ctx.drawImage(qrLayer(image,124),18,18);
  const result=decode(ctx.getImageData(0,0,160,160).data,160,160,{inversionAttempts:"dontInvert"});
  if(!result)
    throw Error("QR-код не считывается в размере печати. Выберите контрастный SVG с более крупными ячейками.");
  if(result.data!==taplink&&result.data!==taplink+"/")
    throw Error("У этого кода другой адрес. Выберите QR-код для "+taplink);
  return {...qr,url:taplink};
}
