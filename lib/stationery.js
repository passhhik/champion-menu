// Settings are local to the browser and independent of the current Excel workbook.
const storageKey="champion.menu.stationery.v1";
export const defaults={
  breakfastTitle:"Утреннее меню",breakfastTime:"С 8:00 до 11:00",
  lunchTitle:"Обеденное меню",lunchTime:"",
  buffet:"График работы буфета:\nПн–чт   8:00–17:00\nПт        8:00–16:00",
  cafe:"График работы\nкорпоративного кафе:\nПн–пт   11:30–15:00",
  caption:"Оставь обратную\nсвязь о посещении кафе!",
  showDate:true,breakfastQr:null,lunchQr:null
};
export function loadSettings(){
  const values={...defaults};
  try{
    const saved=JSON.parse(localStorage.getItem(storageKey));
    for(const key of Object.keys(values)){
      if(key.endsWith('Qr')){
        const qr=saved?.[key];
        if(typeof qr?.svg==='string'&&typeof qr.name==='string'&&qr.svg.length<=600000){
          values[key]={name:qr.name,svg:cleanVector(qr.svg)};
        }
      }else if(typeof saved?.[key]===typeof defaults[key])values[key]=saved[key];
    }
  }catch{/* A damaged preference must not prevent opening the editor. */}
  return values;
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
  if(!decode(ctx.getImageData(0,0,160,160).data,160,160,{inversionAttempts:"dontInvert"}))
    throw Error("QR-код не считывается в размере печати. Выберите контрастный SVG с более крупными ячейками.");
  return qr;
}
