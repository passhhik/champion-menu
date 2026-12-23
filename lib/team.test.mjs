import test from "node:test";
import assert from "node:assert/strict";
import {reconcile,differences} from "./team.js";
import {emptyDictionary} from "./dictionary.js";

const dish=title=>[title,"","soups",1];
const key="soups::борщ";
const entry=title=>({...emptyDictionary(),dishes:{[key]:dish(title)}});
test("Independent edits survive rebase",()=>{
  const server={...emptyDictionary(),typos:[["борш","борщ"]]};
  const {merged,conflicts}=reconcile(emptyDictionary(),entry("Борщ"),server);
  assert.deepEqual(merged,{...entry("Борщ"),typos:server.typos});
  assert.equal(conflicts.length,0);
});
test("Concurrent deletion and correction require a decision",()=>{
  const {merged,conflicts}=reconcile(entry("Борщ"),emptyDictionary(),entry("Борщ постный"));
  assert.deepEqual(merged,emptyDictionary());
  assert.deepEqual(conflicts,[{id:"d"+key,local:undefined,server:dish("Борщ постный")}]);
});
test("Matching edits and deletions converge",()=>{
  const a=entry("Борщ"),b=entry("Борщ постный");
  assert.deepEqual(reconcile(a,b,b),{merged:b,conflicts:[]});
  assert.deepEqual(reconcile(a,emptyDictionary(),a),{merged:emptyDictionary(),conflicts:[]});
  assert.deepEqual(differences(a,a),[]);
});
