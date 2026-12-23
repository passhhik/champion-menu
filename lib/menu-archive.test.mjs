import test from "node:test";
import assert from "node:assert/strict";
import {packPage,unpackPage,validDay,daysOf,versionsOf,listArchive,saveArchive,archiveProblem} from "./menu-archive.js";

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
  await assert.rejects(saveArchive("2026-12-03",[],[]));
  assert.match(archiveProblem(Error("offline")),/Нет связи/);
});

test("Страница возвращает позиции без исходных служебных полей, сохраняет тему, шапку и все порции",()=>{
  const item={title:"Суп",sub:"с гренками",rows:[{weight:"200 г",price:"110",raw:"secret"},{weight:"300 г",price:"150"}],origin:{key:"secret"}};
  const menu={sections:[{key:"soups",title:"Первые блюда",items:[item]}],warnings:["secret"]};
  const row={day:"2026-12-22",meal:"lunch",id:4};
  const jpg=Uint8Array.of(255,216,255,224,0,4,0,0,255,219,0,2,255,217);
  const packed=packPage(jpg,row.day,row.meal,menu,"holiday",{lunchTitle:"На обед",filename:"secret"});
  assert.ok(!new TextDecoder().decode(packed).includes("secret"));
  assert.deepEqual(packed.slice(0,8),jpg.slice(0,8));
  assert.deepEqual(packed.slice(-6),jpg.slice(-6));
  const result=unpackPage(packed,row);
  assert.equal(result.info.lunchTitle,"На обед");
  assert.equal(result.theme,"holiday");
  assert.equal(result.sections[0].items[0].rows[1].price,"150");
  assert.throws(()=>unpackPage(packed,{...row,meal:"breakfast"}));
  assert.throws(()=>unpackPage(packed.slice(0,15),row));
  assert.throws(()=>unpackPage(jpg,row),/image-only/);
  menu.sections[0].items=Array.from({length:700},()=>item);
  assert.equal(unpackPage(packPage(jpg,row.day,row.meal,menu,"regular",{}),row).sections[0].items.length,700);
});
