import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {redQR,removeWhiteBackground,defaults,loadSettings,vectorImage} from "./stationery.js";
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

test("The default and reset use Black.svg independently of a custom QR",async()=>{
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

  }finally{
    if(original===undefined)delete globalThis.Image;
    else globalThis.Image=original;
  }
});

test("White backgrounds become transparent without changing colored modules",()=>{
  const white=[255,255,255,255],blue=[18,52,160,255];
  const data=new Uint8ClampedArray([white,white,white,blue,white,blue,white,white,white].flat());
  assert.ok(removeWhiteBackground({data,width:3,height:3}));
  assert.equal(data[3],0);assert.equal(data[19],0);
  assert.deepEqual([...data.slice(12,16)],blue);
  data.set(white,16);
  assert.equal(removeWhiteBackground({data,width:3,height:3}),false);
  assert.equal(data[19],255);
});

test("Red copies of the logo follow the theme, other custom colors are preserved",()=>{
  assert.ok(redQR([207,71,55,255,225,56,44,255,255,255,255,255]));
  assert.equal(redQR([18,52,160,255,255,255,255,255]),false);
  assert.equal(redQR([225,56,44,255,0,0,0,255]),false);
});
