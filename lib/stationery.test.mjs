import {test} from "node:test";
import assert from "node:assert/strict";
import jsQR from "jsqr";
import {drawQR,defaults,loadSettings,taplink} from "./stationery.js";
import {unsupported} from "./menu-title.js";

test("Brand lettering covers Russian names and numbers",()=>{
  for(const text of [defaults.breakfastTitle,defaults.lunchTitle,
    "АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ","Кафе «Чемпион» № 0123456789"])
    assert.equal(unsupported(text),undefined);
});

test("Load legacy schedules without carrying over per-menu QR codes",()=>{
  const data={
    breakfastTitle:"Спортивный завтрак",
    buffet:"График работы буфета:\nПн–чт   8:00–17:00\nПт        8:00–16:00",
    cafe:"График работы\nкорпоративного кафе:\nПн–пт   11:30–15:00",
    breakfastQr:{svg:"obsolete"},lunchQr:{svg:"obsolete"}
  };
  Object.defineProperty(globalThis,"localStorage",{value:{getItem:()=>JSON.stringify(data)},configurable:true});
  try{
    assert.deepEqual(loadSettings(),{...defaults,breakfastTitle:data.breakfastTitle});
    data.cafe="Наше кафе\nЕжедневно\n10:00–19:00";
    data.buffet="";
    const settings=loadSettings();
    assert.equal(settings.cafeDays1,"Ежедневно");
    assert.equal(settings.cafeTime1,"10:00–19:00");
    assert.equal(settings.buffetDays1,"");
  }finally{delete globalThis.localStorage}
});

test("The common QR resolves to the cafe Taplink at preview and print sizes",()=>{
  for(const a of [1.7,2.5,4.17]){
    const d=Math.round(a*842)/842,w=Math.ceil(a*44);
    const pixels=new Uint8ClampedArray(w*w*4).fill(255);
    const ctx={
      getTransform:()=>({a,d}),save(){},restore(){},resetTransform(){},
      fillRect(x,y,width,height){
        if(this.fillStyle==="#fff")return;
        for(let j=y;j<y+height;j++)for(let i=x;i<x+width;i++){
          const p=4*((j-Math.floor(791*d))*w+i-Math.floor(444*a));
          pixels.fill(0,p,p+3);
        }
      }
    };
    drawQR(ctx);
    assert.equal(jsQR(pixels,w,w)?.data,taplink);
  }
});
