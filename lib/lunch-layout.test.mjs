import {test} from "node:test";
import assert from "node:assert/strict";
import {lunchDefaults,lunchOptions,lunchLayout} from "./lunch-layout.js";

const heights={salads:130,soups:70,mains:130,garnish:80,extras:145,drinks:80,bakery:145};
const page=(info={},change={})=>lunchLayout({base:80,pictureScale:1,scale:1,info,
  heights:{...heights,...change}});

test("Настройки обеда независимы от завтрака и ограничены диапазоном ползунков",()=>{
  assert.deepEqual(lunchOptions({breakfastMin:27,breakfastFooter:55}),lunchDefaults);
  assert.deepEqual(lunchOptions({lunchMin:35,lunchMax:4,lunchFooter:Infinity}),
    {lunchMin:28,lunchMax:28,lunchFooter:26});
  assert.deepEqual(page(),page({breakfastMin:28,breakfastMax:44,breakfastFooter:12}));
});

test("Отступы зависят от высоты обеих колонок и сохраняют запас над подвалом",()=>{
  for(const garnish of [80,131,141,156]){
    const {gap,y,cardTop,cardBottom,footerGap}=page({},{garnish});
    const near=(a,b)=>assert.ok(Math.abs(a-b)<.001);
    near(y.soups-y.salads-heights.salads,gap);
    near(y.mains-y.soups-heights.soups,gap);
    near(y.mains,y.garnish);
    near(y.extras-y.mains-Math.max(garnish,heights.mains),gap);
    near(y.drinks-y.extras-heights.extras,gap);
    near(y.drinks,y.bakery);
    assert.ok(cardTop+4>=y.mains+heights.mains+gap-.001);
    assert.ok(cardBottom-4<=y.drinks-gap+.001);
    assert.ok(footerGap>=26&&footerGap<26.41);
  }
});

test("Минимум, максимум и запас меняют интервал без пустых пропущенных секций",()=>{
  assert.equal(page({lunchMax:12}).gap,12);
  assert.equal(page({lunchMin:22}).gap,22);
  assert.ok(page({lunchFooter:40}).gap<page().gap);
  const {gap,y,end}=page({},{soups:0,extras:0});
  assert.equal(y.drinks,y.mains+heights.mains+gap);
  assert.equal(end,y.bakery+heights.bakery);
  assert.ok(y.garnish>=95+177+gap);
  const short=page({},{drinks:0,bakery:0});
  assert.equal(short.end,short.y.extras+heights.extras);
});
