import {test} from "node:test";
import assert from "node:assert/strict";
import {displayMenu} from "./importer.js";
import {emptyDictionary,useSharedDictionary,replay} from "./dictionary.js";
import {applyCheck,checksFor,restoreChecks} from "./approvals.js";

const name="Суп грибной с перловкой, сметаной";
const key="soups::суп грибной с перловкой сметаной";
function load(user,price="100",weight="250 гр"){
  return displayMenu({type:"lunch",sections:[{key:"soups",rows:[{row:2,name,price,weight,extra:""}]}]},user);
}
function fixture(t){
  const state={enabled:false,user:emptyDictionary()};
  useSharedDictionary({read:()=>structuredClone(state),write:s=>Object.assign(state,s)});
  t.after(()=>useSharedDictionary(null));
  return state;
}
test("Подтверждение запоминает текст в разделе без цены и порции, поддерживает отмену",t=>{
  const state=fixture(t);
  const menu=load(state.user);
  const [check]=checksFor(menu);
  assert.match(check.text,/Грибной суп с перловкой и сметаной/);
  menu.warnings.push("Проверьте дату");
  const delta=applyCheck(menu,check);
  assert.deepEqual(menu.warnings,["Проверьте дату"]);
  assert.deepEqual(state.user.dishes[key],["Грибной суп","с перловкой и сметаной","soups",1]);
  assert.equal(state.enabled,false);
  const repeat=load(state.user,"150","350 гр");
  assert.equal(repeat.warnings.length,0);
  assert.deepEqual(repeat.sections[0].items[0].rows,[{price:"150",weight:"350 гр"}]);
  replay(delta,true);
  assert.equal(checksFor(load(state.user)).length,1);
  replay(delta,false);
  assert.equal(checksFor(load(state.user)).length,0);
});
test("Старый черновик связывается с исходным названием, исправление заменяет только текст",t=>{
  const state=fixture(t),menu=load(state.user),item=menu.sections[0].items[0];
  delete item.origin.checks;delete item.origin.raw;
  menu.warnings[0]="Проверьте замену «"+name+"» на «Суп грибной с перловкой и сметаной».";
  restoreChecks(menu);
  applyCheck(menu,checksFor(menu)[0],{title:"Грибной суп с перловкой",sub:"со сметаной"});
  assert.equal(load(state.user).sections[0].items[0].sub,"со сметаной");
  assert.equal(menu.warnings.length,0);
});
test("Чужая более свежая правка сохраняется, предупреждение остаётся",t=>{
  const state=fixture(t),menu=load(state.user);
  state.user.dishes[key]=["Новая версия","","soups",1];
  assert.throws(()=>applyCheck(menu,checksFor(menu)[0]),/другая правка/);
  assert.equal(menu.warnings.length,1);
  assert.equal(state.user.dishes[key][0],"Новая версия");
});
