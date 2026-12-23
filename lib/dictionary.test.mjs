import {test} from "node:test";
import assert from "node:assert/strict";
import {combine,correction,countEntries,emptyDictionary,parseDictionary,pattern,readDictionary,
  remember,replay,spelling,validate,writeDictionary} from "./dictionary.js";

const key="mains::биточки свин гов";
const merge="lunch|чай|зеленый+черный с лимоном";
const entry=["Биточки","из свинины и говядины","mains",1];
const sample={dishes:{[key]:entry,"биточки свин гов":entry},merges:{[merge]:"два сорта"},typos:[["сендвич","сэндвич"],["карт\\.","картофель"]]};

test("Словарь плагина и обратный перенос через JSON",()=>{
  const user=parseDictionary("\uFEFF"+JSON.stringify(sample));
  assert.equal(countEntries(user),4);
  assert.deepEqual(user.dishes[key],entry);
  assert.deepEqual(parseDictionary(JSON.stringify(user)),user);
  assert.equal(spelling(user)("Сендвич с карт. и сендвичем"),"сэндвич с картофель и сендвичем");
  assert.equal(spelling(user)("картX"),"картX");
});

test("Совпадения разрешаются для всех типов без потери других записей",()=>{
  const a=validate(sample),b=validate({dishes:{[key]:["Котлеты","","mains",1]},
    merges:{[merge]:"на выбор"},typos:[["сендвич","бутерброд"]]});
  assert.deepEqual(combine(a,b,false),a);
  const c=combine(a,b,true);
  assert.deepEqual(c.dishes,b.dishes);
  assert.equal(c.merges[merge],"на выбор");
  assert.equal(c.typos.length,2);
  assert.equal(spelling(c)("Сендвич"),"бутерброд");
});

test("Ошибки JSON и исполняемые шаблоны не добавляются в словарь",()=>{
  for(const s of ['{','{}','{"dishes":{"__proto__":["X",""]}}','{"dishes":{"abc":2}}',
    '{"typos":[["(.*)+","X"]]}','{"typos":[["","x"]]}','{"merges":{"lunch":12}}'])
    assert.throws(()=>parseDictionary(s));
  assert.equal(spelling(validate({typos:[[pattern("а+б"),"в"]]}))("а+б ааб"),"в ааб");
});

test("Автозапоминание, независимость от цен и порций, история и старые настройки",()=>{
  let stored;
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{
    getItem:()=>stored,setItem:(_,v)=>{stored=v}
  }});
  try{
    const origin={section:"mains",key:"биточки свин гов"};
    const change=correction(origin,{title:entry[0],sub:entry[1],rows:[{price:"237",weight:"159 гр"}]});
    const delta=remember(change);
    assert.deepEqual(readDictionary().user.dishes[key],entry);
    assert.ok(!stored.includes("237")&&!stored.includes("159"));
    replay(delta,true);
    assert.deepEqual(readDictionary().user,emptyDictionary());
    replay(delta,false);
    const other=remember(correction({merge},{title:"Чай",sub:"на выбор"}));
    const user=readDictionary().user;
    assert.equal(user.mergeTitles[merge],"Чай");
    assert.equal(user.merges[merge],"на выбор");
    replay(other,true);
    assert.deepEqual(readDictionary().user.dishes[key],entry);
    writeDictionary({enabled:false,user});
    const legacy=remember(correction(origin,{title:"Биточки",sub:"с соусом"}));
    assert.equal(readDictionary().user.dishes[key][1],"с соусом");
    replay(legacy,true);
    assert.deepEqual(readDictionary().user,user);
    assert.equal(correction(null,{title:"Дубликат"}),null);
  }finally{delete globalThis.localStorage}
});
