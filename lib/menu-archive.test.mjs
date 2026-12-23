import test from "node:test";
import assert from "node:assert/strict";
import {pageData,validDay,daysOf,versionsOf,listArchive,saveArchive,archiveProblem} from "./menu-archive.js";

test("Архив различает годы, проверяет даты и объединяет завтрак с обедом в календаре",()=>{
  assert.ok(validDay("2028-02-29"));
  for(const date of ["2026-02-29","2026-02-30","2026-13-23","2026-02-3","",null])assert.equal(validDay(date),false);
  const rows=["2026-12-31","2027-01-04","2027-01-04","2026-12-31"].map(day=>({day}));
  assert.deepEqual(daysOf(rows),["2027-01-04","2026-12-31"]);
});
test("Смена версии одной страницы не затрагивает соседнюю дату и второй приём пищи",()=>{
  const day="2026-12-23";
  const rows=[{day,meal:"lunch",id:1},{day,meal:"breakfast",id:2},{day:"2026-12-24",meal:"lunch",id:3},{day,meal:"lunch",id:4}];
  assert.deepEqual(versionsOf(rows,day,"lunch").map(x=>x.id),[4,1]);
  assert.deepEqual(versionsOf(rows,day,"breakfast").map(x=>x.id),[2]);
  assert.equal(rows[0].id,1);
});
test("Без служебной ссылки запросы к архиву не уходят",async()=>{
  await assert.rejects(listArchive(),/denied/);
  await assert.rejects(saveArchive({date:"2026-12-03"},[],{}));
  assert.match(archiveProblem(Error("offline")),/Нет связи/);
});

test("Сохраняются только данные для шаблона, обе порции и параметры оформления",()=>{
  const item={title:"Суп",sub:"с гренками",rows:[{weight:"200 г",price:"110",raw:"secret"},{weight:"300 г",price:"150"}],origin:{key:"secret"}};
  const menu={sections:[{key:"soups",title:"Первые блюда",items:[item]}],warnings:["secret"]};
  const data=pageData(menu,"holiday",{lunchTitle:"На обед",filename:"secret"});
  assert.ok(!JSON.stringify(data).includes("secret"));
  assert.deepEqual(Object.keys(data),["sections","theme","info"]);
  assert.equal(data.theme,"holiday");
  assert.equal(data.info.lunchTitle,"На обед");
  item.rows[1].price="250";
  assert.equal(data.sections[0].items[0].rows[1].price,"150");
  assert.throws(()=>pageData(menu,"other",{}));
  assert.throws(()=>pageData({sections:[]},"regular",{}));
});
test("Повторная загрузка Excel не скрывает готовую версию",()=>{
  const day="2026-12-22";
  const records=["import","save","save","import"].map((stage,i)=>({day,meal:"lunch",id:i+1,stage}));
  assert.deepEqual(versionsOf(records,day,"lunch").map(v=>v.id),[3,2,4,1]);
});
