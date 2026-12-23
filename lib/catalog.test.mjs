import test from "node:test";
import assert from "node:assert/strict";
import {categories,dishesFor,matchingDishes,printedIndex} from "./catalog.js";
import {emptyDictionary} from "./dictionary.js";
import {catalog,displayMenu} from "./importer.js";

const publicList=dishesFor(catalog,emptyDictionary());

test("every published dish has a category and can be imported without changing its wording",()=>{
  const byId=new Map(publicList.map(d=>[d.id,d]));
  assert.equal(byId.size,publicList.length);
  assert.equal(printedIndex.size,755);
  const sections=new Set(publicList.map(d=>d.scope));
  assert.equal(sections.size,13);
  for(const scope of sections)assert.ok(categories.some(([,keys])=>keys.includes(scope)));
  for(const [id,{title,sub}] of printedIndex){
    const dish=byId.get(id);
    assert.ok(dish,id);
    const row={name:[title,sub].join(" ").trim(),price:"100",weight:"120 гр",extra:"",row:2};
    const result=displayMenu({type:"lunch",sections:[{key:dish.scope,rows:[row]}]},emptyDictionary());
    const item=result.sections[0].items[0];
    assert.deepEqual([item.title,item.sub],[title,sub],id);
  }
});
test("different ingredients remain separate, spelling variants are grouped",()=>{
  const salads=matchingDishes(publicList,"весенний").filter(d=>d.scope==="salads");
  assert.equal(new Set(salads.map(d=>d.sub)).size,3);
  const stews=matchingDishes(publicList,"сотэ кабачков");
  assert.equal(stews.length,1);
  assert.equal(stews[0].title,"Соте из кабачков");
});
test("a personal correction takes priority and stays in its section",()=>{
  const user=emptyDictionary();
  user.dishes["soups::мисо суп с креветкой"]=["Суп по рецепту повара","с креветкой","soups",1];
  const dishes=dishesFor(catalog,user);
  const mine=matchingDishes(dishes,"повара креветкой",true);
  assert.equal(mine.length,1);
  assert.equal(mine[0].scope,"soups");
  assert.ok(!dishes.some(d=>d.id==="soups::мисо суп с креветкой"));
});
