import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyDictionary} from './dictionary.js';
import {displayMenu} from './importer.js';
import {range,changesFor,report} from './journal.js';
function menu(name,weight="",key="hearty",user=emptyDictionary()){
  const m=displayMenu({type:"breakfast",sections:[{key,rows:[{name,price:"75",weight,row:2,extra:""}]}]},user);
  const {title,sub,rows}=m.sections[0].items[0];
  return [title,sub,rows[0].weight,m.warnings];
}
test("Глазунья, количество и явная правка",()=>{
  for(const name of ["Яичница-глазунья 2шт.","Яичница глазунья 2 яйца","Яичница-глазунья из двух яиц"]){
    assert.deepEqual(menu(name).slice(0,2),["Яичница-глазунья","из двух яиц"]);
  }
  assert.match(menu("Яичница-глазунья 3 яйца").join(" "),/3/);
  assert.doesNotMatch(menu("Яичница-глазунья").join(" "),/двух/);
  assert.equal(menu("Омлет из 2 яиц с сыром")[1],"из двух яиц с сыром");
  const d=emptyDictionary();d.dishes["hearty::яичница глазунья 2шт"]=["Глазунья","с зеленью","hearty",1];
  assert.equal(menu("Яичница-глазунья 2шт.","","hearty",d)[1],"с зеленью");
});
test("Сокращение относится к соседнему продукту",()=>{
  assert.deepEqual(menu("Курица б/к с б/к капустой***","","mains").slice(0,2),["Курица без кости","с белокочанной капустой"]);
  assert.equal(menu("Салат из б/к капусты с огурцом","","salads")[0],"Салат из белокочанной капусты");
  assert.equal(menu("Капуста б/к с морковью","","salads")[0],"Белокочанная капуста");
  assert.match(menu("Бедро куриное н/к","","mains").join(" "),/на кости/);
});
test("Порция из названия используется только при пустой колонке",()=>{
  assert.deepEqual(menu("Морс 0,2 л","","drinks").slice(0,3),["Морс","","200 мл"]);
  assert.equal(menu("Суп-пюре томатный 250гр с гренками","","soups")[2],"250 гр");
  const other=menu("Суп-пюре томатный 250гр","200 гр.","soups");
  assert.equal(other[2],"200 гр");assert.ok(other[3].length);
  assert.equal(menu("Блины 2*50 гр")[2],"");
  assert.deepEqual(menu("Сырники 2 шт. (150 гр)").slice(0,3),["Сырники","2 штуки","150 гр"]);
});
test("Прошлая неделя с понедельника и изменения словаря",()=>{
  const {from,to}=range("previous",new Date(2026,11,23));
  assert.equal(from,+new Date(2026,11,14));assert.equal(to,+new Date(2026,11,21));
  const before=emptyDictionary(),after=emptyDictionary();after.typos.push(["имберем","имбирем"]);
  const event=changesFor(before,after,{saved:"2026-12-16T09:00:00Z",revision:4});
  assert.equal(event.data.count,1);
  assert.equal(report({from,to,entries:[event],notes:[]}).события[0].changes[0].after,"имбирем");
});
