import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {drawQR,defaults,loadSettings,vectorImage} from "./stationery.js";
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

test("The default and reset use Black.svg with the same print margins as a custom QR",async()=>{
  const original=globalThis.Image;
  globalThis.Image=class { async decode(){} };
  try{
    const image=await vectorImage(defaults.qr);
    const file=new URL("./Black.svg",import.meta.url);
    assert.equal(image.src,file.href);
    assert.match(readFileSync(file,"utf8"),/viewBox="0 0 29 29"/);
    const custom=await vectorImage({svg:"<svg/>"});
    assert.ok(custom.src.startsWith("data:image/svg+xml"));
    assert.equal(await vectorImage(null),image);
    for(const qr of [image,custom]){
      const calls=[];
      drawQR({fillRect(...args){calls.push([this.fillStyle,...args])},
        drawImage(...args){calls.push(args)}},qr);
      assert.deepEqual(calls,[["#fff",447,794,38,38],[qr,451,798,30,30]]);
    }
  }finally{
    if(original===undefined)delete globalThis.Image;
    else globalThis.Image=original;
  }
});

test("The QR mask follows the accent at print resolution and never tints uploaded artwork",()=>{
  const svg={},calls=[];
  const paint={
    drawImage(...args){calls.push(args)},
    fillRect(...args){calls.push([this.globalCompositeOperation,this.fillStyle,...args])}
  };
  const mask={getContext:()=>paint};
  const ctx={canvas:{ownerDocument:{createElement:()=>mask}},getTransform:()=>({a:4.17}),
    fillRect(){},drawImage(...args){calls.push(args)}};
  for(const accent of ["#ff8e00","#e1382c"]){
    drawQR(ctx,svg,accent);
    assert.deepEqual(calls.splice(0),[[svg,0,0,126,126],["source-in",accent,0,0,126,126],[mask,451,798,30,30]]);
    drawQR(ctx,svg,null);
    assert.deepEqual(calls.splice(0),[[svg,451,798,30,30]]);
  }
});
