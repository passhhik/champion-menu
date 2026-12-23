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
// QR уровня M для taplink. Оставляем четыре пустых модуля по периметру.
const matrix=[
  "11111110000010100111001111111",
  "10000010101001000111101000001",
  "10111010010000010000101011101",
  "10111010011001001011001011101",
  "10111010111101001001001011101",
  "10000010010010111101001000001",
  "11111110101010101010101111111",
  "00000000001000010101000000000",
  "10101010000000001101100010010",
  "01011100101111011000111001001",
  "00101110111010111010000010111",
  "00011000111011101110000010010",
  "11000011010000110100111001011",
  "11010100011100110000111001001",
  "00110011011101000100010011011",
  "00011100011010010110111101010",
  "01010110011100001101111101011",
  "01010000101101011000011001101",
  "10000110010100111100000110011",
  "01011100000111101100001101010",
  "10010011010000111100111110000",
  "00000000110100110101100010111",
  "11111110000101000111101011011",
  "10000010010000011110100011001",
  "10111010100000001100111110010",
  "10111010011011001100110110100",
  "10111010100001001010100111001",
  "10000010011100101111101100010",
  "11111110101011001101100111011"
];
export function drawQR(ctx,custom){
  ctx.fillStyle="#fff";ctx.fillRect(447,794,38,38);
  if(custom){ctx.drawImage(custom,451,798,30,30);return}
  ctx.save();
  const {a,d}=ctx.getTransform();
  ctx.resetTransform();
  const pos=(i,offset,scale)=>Math.round((offset+(i+4)*38/(matrix.length+8))*scale);
  ctx.fillStyle="#332720";
  matrix.forEach((row,j)=>{
    const y=pos(j,794,d);
    for(let i=0;i<row.length;i++)if(row[i]==="1"){
      const x=pos(i,447,a);
      ctx.fillRect(x,y,pos(i+1,447,a)-x,pos(j+1,794,d)-y);
    }
  });
  ctx.restore();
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
  if(!cache.has(qr)){
    const image=new Image();
    image.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(qr.svg);
    cache.set(qr,image.decode().then(()=>image).catch(()=>{throw Error("Не удалось открыть QR-код. Выберите другой SVG.")}));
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
  const ctx=c.getContext("2d");ctx.fillStyle="white";ctx.fillRect(0,0,160,160);
  ctx.imageSmoothingQuality="high";ctx.drawImage(image,18,18,124,124);
  const result=decode(ctx.getImageData(0,0,160,160).data,160,160,{inversionAttempts:"dontInvert"});
  if(!result)
    throw Error("QR-код не считывается в размере печати. Выберите контрастный SVG с более крупными ячейками.");
  if(result.data!==taplink&&result.data!==taplink+"/")
    throw Error("У этого кода другой адрес. Выберите QR-код для "+taplink);
  return {...qr,url:taplink};
}
