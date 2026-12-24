import test from "node:test";
import assert from "node:assert/strict";
import {acceptUpload,swapUpload} from "./upload-versions.js";

const day="2026-12-25";
function book(price,date=day){
  return {date,filename:"Ежедневное меню.xlsx",theme:"holiday",menus:{
    breakfast:{sections:[{title:"Каши",items:[{title:"Каша",rows:[{price,weight:"200 г"}]}]}]},
    lunch:{sections:[{title:"Гарниры",items:[]}]}
  }};
}
test("Первое меню открывается без демонстрационного примера в истории",()=>{
  const next=book(120);
  assert.equal(acceptUpload(next,{example:true},"lunch"),next);
});
test("Обновление на тот же день сохраняет правки и обе страницы после перезапуска",()=>{
  const old=book(173),next=book(190);
  const result=JSON.parse(JSON.stringify(acceptUpload(next,old,"lunch")));
  assert.deepEqual(result.menus,next.menus);
  const back=swapUpload(result,"breakfast",0);
  assert.deepEqual(back.model.menus,old.menus);
  assert.equal(back.meal,"lunch");
  assert.deepEqual(swapUpload(back.model,"lunch",0).model.menus,next.menus);
  assert.deepEqual(acceptUpload(next,result,"lunch").previous,result.previous);
});
test("Одинаковый файл с другой датой, без даты или после смены года можно вернуть",()=>{
  for(const date of ["2026-12-28","2027-01-11",""]){
    const result=acceptUpload(book(110,date),book(110),"breakfast");
    assert.equal(result.date,date);
    assert.equal(swapUpload(result,"lunch",0).model.date,day);
  }
});
test("Черновик и незавершённая работа из календаря сохраняются отдельно",()=>{
  const prior=book(155),archive={...book(177),archived:true,dirty:true};
  const result=acceptUpload(book(190),archive,"lunch",{model:prior,meal:"breakfast"});
  assert.equal(swapUpload(result,"breakfast",0).model.dirty,true);
  assert.deepEqual(swapUpload(result,"breakfast",1).model.menus,prior.menus);
});
test("Новые загрузки не вкладывают прежнюю историю в каждую копию",()=>{
  let current=book(1);
  for(let i=2;i<60;i++)current=acceptUpload(book(i),current,"breakfast");
  assert.deepEqual(current.previous,[{meal:"breakfast",model:book(58)}]);
});
