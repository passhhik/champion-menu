import {test} from "node:test";
import assert from "node:assert/strict";
import {breakfastLayout,breakfastOptions,breakfastDefaults} from "./breakfast-layout.js";

const page={
  columns:[[{height:87,rows:2},{height:162,rows:5}],
    [{height:240,rows:7},{height:170,rows:7}]],
  lower:[90,130],photoHeight:226.5,scale:1
};

test("Открытки центрируются между бутербродами и напитками",()=>{
  for(const height of [121,145,162,176,185]){
    const input=structuredClone(page);
    input.columns[0][1].height=height;
    const p=breakfastLayout(input);
    const {gap,extra}=p.slots[0];
    const above=p.photoY-(p.top+87+gap+height+5*extra);
    const below=p.bottom-p.photoY-page.photoHeight;
    assert.ok(Math.abs(above-below)<.01);
    assert.ok(gap>=10&&gap<=28);
    assert.ok(p.footerGap>=26);
  }
});

test("Поля и интервалы зависят от настроек, позиции соседней колонки не пересекаются",()=>{
  const p=breakfastLayout({...page,info:{breakfastMin:12,breakfastMax:16,breakfastFooter:40}});
  assert.equal(p.slots[0].gap,16);
  assert.equal(p.footerGap,40);
  const {gap,extra,slack}=p.slots[1];
  assert.ok(p.top+410+12*extra+gap+slack/2<=p.bottom-gap+.001);
});

test("Старые и повреждённые настройки безопасно ограничены",()=>{
  assert.deepEqual(breakfastOptions({}),breakfastDefaults);
  assert.deepEqual(breakfastOptions({breakfastMin:55,breakfastMax:4,breakfastFooter:-2}),
    {breakfastMin:28,breakfastMax:28,breakfastFooter:12});
});
