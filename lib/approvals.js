import {dictKey,correction,remember} from "./dictionary.js";

// Old drafts only stored text. Bind an old replacement to a unique Excel key.
export function restoreChecks(menu){
  const items=menu.sections.flatMap(s=>s.items);
  for(const message of menu.warnings){
    if(!message.startsWith("Проверьте замену «")||items.some(i=>i.origin?.checks?.includes(message)))continue;
    const match=/^Проверьте замену «(.+?)» на «.+»\.$/su.exec(message);
    if(!match)continue;
    const candidates=items.filter(i=>i.origin?.review==="fuzzy"&&i.origin.key===dictKey(match[1]));
    if(candidates.length===1&&!candidates[0].origin.checks){
      const origin=candidates[0].origin;
      origin.checks=[message];origin.raw=match[1];
    }
  }
}

export function checksFor(menu){
  const checks=[];
  for(const [si,section] of menu.sections.entries()){
    for(const [ii,item] of section.items.entries()){
      const {checks:messages,raw}=item.origin||{};
      if(!messages?.length)continue;
      const value=[item.title,item.sub].filter(Boolean).join(" ");
      const text=messages.map(m=>m.startsWith("Проверьте замену «")?
        "Проверьте замену «"+raw+"» на «"+value+"».":m).join(" ");
      checks.push({si,ii,item,messages,text:messages[0].startsWith("Проверьте замену «")?
        text:text+" В меню — «"+value+"»."});
    }
  }
  const bound=new Set(checks.flatMap(c=>c.messages));
  return [...menu.warnings.filter(m=>!bound.has(m)).map(text=>({text})),...checks];
}

export function applyCheck(menu,check,fields=check.item){
  const item=menu.sections[check.si].items[check.ii];
  const origin=item.origin;
  const title=fields.title.trim(),sub=fields.sub.trim();
  if(!title)throw Error("Укажите название блюда.");
  const change=correction(origin,{title,sub});
  if(!change||!origin.checks?.length)throw Error("Не удалось определить исходную строку.");
  const delta=remember(change,{confirmed:true,previous:correction(origin,item)});
  for(const row of menu.sections.flatMap(s=>s.items)){
    const o=row.origin;
    if(!o?.checks||o.key!==origin.key||o.section!==origin.section||o.merge!==origin.merge)continue;
    if(row!==item&&(row.title!==check.item.title||row.sub!==check.item.sub))continue;
    row.title=title;row.sub=sub;
    menu.warnings=menu.warnings.filter(m=>!o.checks.includes(m));
    delete o.checks;delete o.raw;delete o.review;
  }
  return delta;
}
