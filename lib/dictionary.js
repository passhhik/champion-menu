// Пользовательский JSON совместим со словарём плагина. Цены и порции сюда не попадают.
const storage="champion.menu.dictionary.v1";
export const emptyDictionary=()=>({dishes:{},merges:{},typos:[],mergeTitles:{}});
export const dictKey=s=>String(s||"").toLowerCase().replace(/ё/g,"е").replace(/[^a-zа-я0-9]+/g," ").trim();
export const literal=s=>s.replace(/\\([.*+?^$()|[\]{}\\])/g,"$1");
export const pattern=s=>s.trim().toLowerCase().replace(/[.*+?^$()|[\]{}\\]/g,"\\$&");
const validKey=s=>s&&s.length<=540&&!Object.hasOwn(Object.prototype,s)&&s!=="prototype";
const record=v=>v&&typeof v==="object"&&!Array.isArray(v);
const str=(s,n)=>typeof s==="string"&&s.length<=n;
const fail=()=>{throw Error("Проверьте формат словаря. Нужен JSON из редактора или плагина «Чемпион».")};
export const limit=2*1024*1024;

export function validate(data){
  if(!record(data)||!["dishes","merges","typos"].some(k=>Object.hasOwn(data,k)))fail();
  const out=emptyDictionary();
  for(const name of ["dishes","merges","mergeTitles"]){
    if(data[name]===undefined)continue;
    if(!record(data[name]))fail();
    for(const [k,v] of Object.entries(data[name])){
      if(!validKey(k))fail();
      if(name==="dishes"){
        if(!/^(?:[a-zA-Z0-9_-]+::)?[a-zа-я0-9]+(?: [a-zа-я0-9]+)*$/u.test(k)||
          !Array.isArray(v)||!str(v[0],220)||!v[0].trim()||!str(v[1]??"",320)||
          (v[2]!=null&&(!str(v[2],60)||!/^[-a-zA-Z0-9_*]*$/.test(v[2]))))fail();
        out.dishes[k]=[v[0].trim(),(v[1]||"").trim(),v[2]||null,Number.isSafeInteger(v[3])?v[3]:1];
      }else{
        if(!/^(breakfast|lunch)\|[^|]+\|[^|]+$/.test(k)||!str(v,name==="merges"?320:220))fail();
        out[name][k]=v.trim();
      }
    }
  }
  // Плагин иногда дублирует одну и ту же запись с ключом раздела и без него.
  for(const [key,value] of Object.entries(out.dishes)){
    if(!key.includes("::")&&value[2]&&JSON.stringify(out.dishes[value[2]+"::"+key])===JSON.stringify(value))
      delete out.dishes[key];
  }
  for(const key of Object.keys(out.mergeTitles))if(!Object.hasOwn(out.merges,key))fail();
  if(data.typos!==undefined){
    if(!Array.isArray(data.typos)||data.typos.length>1000)fail();
    const rules=new Map();
    for(const pair of data.typos){
      if(!Array.isArray(pair)||!str(pair[0],200)||!str(pair[1],120)||!pair[1].trim())fail();
      const from=literal(pair[0]).trim();
      if(!from||from.length>100||pattern(from)!==pair[0].trim().toLowerCase())fail();
      rules.set(pattern(from),pair[1].trim());
    }
    out.typos=[...rules];
  }
  if(new Blob([JSON.stringify(out)]).size>limit)throw Error("Словарь больше 2 МБ. Сократите число записей.");
  return out;
}
let shared=null;
export function useSharedDictionary(adapter){shared=adapter}
export function readDictionary(){
  if(shared)return shared.read();
  return readPersonal();
}
export function readPersonal(){
  const raw=localStorage.getItem(storage);
  if(!raw)return {enabled:true,user:emptyDictionary()};
  const state=JSON.parse(raw);
  return {enabled:state.enabled!==false,user:validate(state.user)};
}
export function writeDictionary({enabled,user}){
  const state={enabled,user:validate(user)};
  if(shared)return shared.write(state);
  localStorage.setItem(storage,JSON.stringify(state));
  return state;
}
export function parseDictionary(text){
  let data;
  try{data=JSON.parse(text.replace(/^\uFEFF/,""))}catch{fail()}
  return validate(data);
}
export function combine(current,incoming,replace=true){
  const [a,b]=replace?[current,incoming]:[incoming,current];
  const mergeTitles={...a.mergeTitles,...b.mergeTitles};
  for(const key of Object.keys(b.merges))if(!b.mergeTitles[key])delete mergeTitles[key];
  return validate({dishes:{...a.dishes,...b.dishes},merges:{...a.merges,...b.merges},
    mergeTitles,typos:[...new Map([...a.typos,...b.typos])]});
}
export function countEntries(d){
  return Object.keys(d.dishes).length+Object.keys(d.merges).length+d.typos.length;
}
// В файлах плагина опечатки — экранированные строки. Меняем целые слова за один проход.
export function spelling(user){
  if(!user.typos.length)return s=>s;
  const rules=new Map(user.typos.map(([k,v])=>[literal(k),v]));
  const keys=user.typos.map(([k])=>k).sort((a,b)=>b.length-a.length);
  const re=new RegExp("(?<![а-яёa-z0-9])(?:"+keys.join("|")+")(?![а-яёa-z0-9])","giu");
  return s=>s.replace(re,m=>rules.get(m.toLowerCase())??m);
}

export function correction(origin,item){
  if(!origin||!item.title.trim())return null;
  const {key,section,merge}=origin;
  if(merge)return {merge,title:item.title.trim(),sub:item.sub.trim()};
  if(!section||!key)return null;
  return {key:section+"::"+key,entry:[item.title.trim(),item.sub.trim(),section,1]};
}
// История хранит только изменённую запись. Поздние правки через словарь имеют приоритет.
function valueOf(user,id){
  return id.merge?[user.merges[id.merge],user.mergeTitles[id.merge]]:user.dishes[id.key];
}
function put(user,id,value){
  const set=(map,k,v)=>{if(v===undefined)delete map[k];else map[k]=v};
  if(id.merge){
    set(user.merges,id.merge,value[0]);
    set(user.mergeTitles,id.merge,value[1]);
  }else set(user.dishes,id.key,value);
}
export function remember(change,{confirmed=false,previous=null}={}){
  if(!change)return;
  const state=readDictionary();
  // Старые копии хранят флаг enabled. Правки названий теперь запоминаются всегда.
  const before=valueOf(state.user,change),after=change.merge?[change.sub,change.title]:change.entry;
  if(JSON.stringify(before)===JSON.stringify(after))return;
  if(confirmed&&(change.merge?before.some(v=>v!==undefined):before!==undefined)){
    const prior=previous&&(change.merge?[previous.sub,previous.title]:previous.entry);
    if(JSON.stringify(before)!==JSON.stringify(prior))
      throw Error("Для этого блюда уже есть другая правка. Проверьте её в словаре.");
  }
  put(state.user,change,after);
  writeDictionary(state);
  return {change,before,after};
}
export function replay(delta,undo){
  if(!delta)return;
  const state=readDictionary();
  const {change,before,after}=delta;
  if(JSON.stringify(valueOf(state.user,change))!==JSON.stringify(undo?after:before))return;
  put(state.user,change,undo?before:after);
  writeDictionary(state);
  return delta;
}
