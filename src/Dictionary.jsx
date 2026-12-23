import Journal from "./Journal.jsx";
import {Fragment} from "react";
import {useEffect,useSyncExternalStore} from "react";
import {isTeam,subscribe,snapshot} from "../lib/team.js";
import TeamTools from "./TeamTools.jsx";
import {useRef,useState} from "react";
import {ArrowRight,Download,Plus,Search,SquarePen,Trash2,Upload} from "lucide-react";
import {combine,countEntries,dictKey,limit,literal,parseDictionary,pattern,readDictionary,writeDictionary} from "../lib/dictionary.js";

const tabs={dishes:"Блюда",typos:"Опечатки",merges:"Варианты"};
const errorText=e=>e.name==="QuotaExceededError"?"В браузере нет места. Экспортируйте словарь и освободите место.":e.name==="Error"?e.message:"Не удалось сохранить словарь в этом браузере.";
function entries(user,catalog,tab){
  if(tab==="typos")return [
    ...user.typos.map(([key,title])=>({key,from:literal(key),title,mine:true})),
    ...catalog.typos.map((label,i)=>{const [from,title]=label.split(" → ");return {key:String(i),from,title,built:true}})
  ];
  if(tab==="merges")return Object.entries(user.merges).map(([key,sub])=>{
    const [meal,name,variants]=key.split("|");
    return {key,from:name+" · "+variants.split("+").join(" / "),title:user.mergeTitles[key]||name[0].toUpperCase()+name.slice(1),
      sub,group:meal==="lunch"?"Обед":"Завтрак",mine:true};
  });
  function dishes(map,mine){
    return Object.entries(map).map(([key,[title,sub,section]])=>{
      const parts=key.split("::");
      const scope=parts.length>1?parts[0]:section;
      return {key,title,sub:sub||"",from:parts.at(-1),scope,group:catalog.sections[scope]||"Все разделы",mine};
    });
  }
  return [...dishes(user.dishes,true),...dishes(catalog.dishes,false).filter(r=>
    !Object.hasOwn(user.dishes,r.key)&&!Object.hasOwn(user.dishes,r.scope+"::"+r.from))];
}

export default function Dictionary({catalog,Dialog,close}){
  const [state,setState]=useState(()=>{try{return readDictionary()}catch{return null}});
  const [tab,setTab]=useState("dishes"),[query,setQuery]=useState(""),[mine,setMine]=useState(false);
  const [edit,setEdit]=useState(null),[remove,setRemove]=useState(null),[pending,setPending]=useState(null);
  const [replace,setReplace]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const file=useRef(),list=useRef();
  const team=useSyncExternalStore(subscribe,snapshot);
  const [history,setHistory]=useState(null);
  const [journal,setJournal]=useState(false);
  useEffect(()=>{
    if(!state||edit||pending||remove||history||journal)return;
    function openJournal(event){
      if(event.defaultPrevented||event.repeat||event.isComposing||event.ctrlKey||event.metaKey)return;
      if(event.altKey&&event.shiftKey&&event.code==="KeyJ"){
        event.preventDefault();
        setJournal(true);
      }
    }
    window.addEventListener("keydown",openJournal);
    return ()=>window.removeEventListener("keydown",openJournal);
  },[!!state,edit,pending,remove,history,journal]);
  const [section,setSection]=useState("");
  useEffect(()=>{
    if(isTeam&&!edit&&!pending&&!remove){
      try{setState(readDictionary())}catch{setError("Не удалось прочитать локальную копию.")}
    }
  },[team,edit,pending,remove]);
  if(!state)return <Dialog title="Словарь" close={close}><p role="alert">Не удалось прочитать словарь. Проверьте доступ к хранилищу браузера. Данные сохранены без изменений.</p></Dialog>;
  const {user,enabled}=state;
  if(journal)return <Dialog title="Журнал меню" close={()=>setJournal(false)}><Journal sections={catalog.sections} back={()=>setJournal(false)}/></Dialog>;
  const matched=entries(user,catalog,tab).filter(r=>(!mine||r.mine)&&
    dictKey([r.from,r.title,r.sub,r.group].join(" ")).includes(dictKey(query)));
  const groups=new Map();
  const rows=tab!=="dishes"?matched:matched.filter(r=>{
    groups.set(r.group,(groups.get(r.group)||0)+1);
    return !section||r.group===section;
  }).sort((a,b)=>a.group.localeCompare(b.group,"ru")||a.title.localeCompare(b.title,"ru")||a.from.localeCompare(b.from,"ru"));
  function clear(){setEdit(null);setRemove(null);setPending(null);setError("");setNotice("")}
  function resetFilter(){setSection("");setQuery("");setMine(false);if(list.current)list.current.scrollTop=0}
  function save(next,message,on=enabled){
    try{
      if(JSON.stringify(readDictionary())!==JSON.stringify(state))throw Error("Словарь уже изменился. Откройте его заново.");
      setState(writeDictionary({enabled:on,user:next}));clear();setNotice(message);
      return true;
    }catch(e){setError(errorText(e));return false}
  }
  function erase(next,row){
    if(!row.mine)return;
    if(tab==="typos")next.typos=next.typos.filter(t=>t[0]!==row.key);
    else if(tab==="merges"){delete next.merges[row.key];delete next.mergeTitles[row.key]}
    else delete next.dishes[row.key];
  }
  function submit(e){
    e.preventDefault();
    const next=structuredClone(user);
    erase(next,edit);
    const {from,title,sub,scope}=edit;
    if(!title.trim())return setError("Укажите исправленный текст.");
    if(tab==="dishes"){
      const raw=dictKey(from);
      if(!raw)return setError("Введите название из Excel.");
      const key=(scope&&scope!=="*"?scope+"::":"")+raw;
      if(Object.hasOwn(next.dishes,key))return setError("Такая запись уже есть. Измените её в списке.");
      next.dishes[key]=[title.trim(),sub.trim(),scope||null,1];
    }else if(tab==="typos"){
      const key=pattern(from);
      if(!key||key===pattern(title))return setError("Введите разные исходное и исправленное слова.");
      if(next.typos.some(t=>t[0]===key))return setError("Замена уже есть в списке.");
      next.typos.unshift([key,title.trim()]);
    }else{
      next.merges[edit.key]=sub.trim();next.mergeTitles[edit.key]=title.trim();
    }
    if(save(next,"Запись сохранена"))resetFilter();
  }
  async function read(input){
    const f=input.files?.[0];input.value="";if(!f)return;
    clear();
    try{
      if(f.size>limit)throw Error("Выберите JSON до 2 МБ.");
      const data=parseDictionary(await f.text());
      if(!countEntries(data))throw Error("В файле нет личных записей.");
      setReplace(false);setPending(data);
    }catch(e){setError(e.name==="Error"?e.message:"Не удалось прочитать файл.")}
  }
  function download(){
    clear();
    const link=document.createElement("a");
    link.href=URL.createObjectURL(new Blob([JSON.stringify(user)],{type:"application/json"}));
    link.download="Словарь меню «Чемпион».json";link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }
  const field=(name,label,max,required=true)=><label>{label}
    <textarea rows={2} maxLength={max} autoFocus={name===(tab==="merges"?"title":"from")} required={required}
      value={edit[name]} onChange={e=>setEdit({...edit,[name]:e.target.value})}/></label>;
  const cancel=<button type="button" className="btn" onClick={clear}>Отмена</button>;
  const conflicts=pending?countEntries(user)+countEntries(pending)-countEntries({
    dishes:{...user.dishes,...pending.dishes},merges:{...user.merges,...pending.merges},typos:[...new Map([...user.typos,...pending.typos])]}):0;
  return <Dialog title={edit?tabs[tab]+" · "+(edit.mine?"Изменить":"Новая запись"):remove?"Удалить запись?":pending?"Импорт словаря":isTeam?"Общий словарь":"Словарь"} close={edit||pending||remove?clear:history?()=>setHistory(null):close}>
    {error&&<p className="error" role="alert">{error}</p>}
    {edit?<form className="form lex-edit" onSubmit={submit}>
      {tab==="dishes"&&<label>Раздел<select value={edit.scope||""} onChange={e=>setEdit({...edit,scope:e.target.value})}>
        <option value="">Все разделы</option>
        {Object.entries(catalog.sections).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>}
      {tab==="merges"?<p>{edit.group} · {edit.from}</p>:field("from",tab==="dishes"?"Название из Excel":"Опечатка",tab==="dishes"?500:100)}
      {field("title",tab==="typos"?"Исправление":"Название в меню",tab==="typos"?120:220)}
      {tab!=="typos"&&field("sub","Описание",320,false)}
      <div className="bottom">{cancel}<button className="btn primary">Сохранить</button></div>
    </form>:remove?<><p>Удалить из {isTeam?"общего":"личного"} словаря «{remove.from}»? Текущее меню сохранится.</p>
      <div className="bottom">{cancel}<button className="btn primary" onClick={()=>{const next=structuredClone(user);erase(next,remove);save(next,"Запись удалена")}}>Удалить</button></div></>:
    pending?<div className="form">
      <p>Блюд · {Object.keys(pending.dishes).length}　 Опечаток · {pending.typos.length}　 Вариантов · {Object.keys(pending.merges).length}</p>
      <p className="muted">Новые записи дополнят {isTeam?"общий словарь для всех сотрудников":"словарь"}. Текущее меню останется без изменений.</p>
      {!!conflicts&&<label className="option"><input type="checkbox" checked={replace} onChange={e=>setReplace(e.target.checked)}/>Заменить совпадающие записи ({conflicts}) версиями из файла</label>}
      <div className="bottom">{cancel}<button className="btn primary" onClick={()=>{
        try{if(save(combine(user,pending,replace),"Словарь импортирован")){resetFilter();setMine(true);setTab(Object.keys(pending.dishes).length?"dishes":pending.typos.length?"typos":"merges")}}
        catch(e){setError(errorText(e))}
      }}>Импортировать</button></div></div>:
    <div className="lex">
      {isTeam&&<TeamTools team={team} history={history} setHistory={setHistory}/>}
      {!history&&<>
      <div className="lex-top">
        <label title="Запоминать названия и описания после редактирования"><input type="checkbox" checked={enabled}
          onChange={e=>save(user,e.target.checked?"Запоминание включено":"Новые правки не запоминаются",e.target.checked)}/>Запоминать исправления</label>
        <div><input ref={file} hidden type="file" accept=".json,application/json" onChange={e=>read(e.currentTarget)}/>
        <button className="link" onClick={()=>file.current.click()}><Upload/>Импорт</button>
        <button className="link" disabled={!countEntries(user)} title="Скачать записи в JSON" onClick={download}><Download/>Экспорт</button></div>
      </div>
      <p className="muted">{isTeam?"Изменения видны всем сотрудникам со ссылкой.":"Личный словарь хранится в этом браузере."} Замены применяются при следующей загрузке Excel.</p>
      <div className="info-toolbar"><div className="info-tabs">{Object.entries(tabs).map(([k,v])=>
        <button key={k} aria-pressed={tab===k} onClick={()=>{clear();resetFilter();setTab(k)}}>{v}</button>)}</div>
        {tab!=="merges"&&<label><input type="checkbox" checked={mine} onChange={e=>{setMine(e.target.checked);list.current.scrollTop=0}}/>{isTeam?"Только общие":"Только мои"}</label>}
      </div>
      <div className="lex-tools">{tab==="dishes"&&<select aria-label="Группа блюд" value={section} onChange={e=>{setSection(e.target.value);list.current.scrollTop=0}}><option value="">Все разделы · {matched.length}</option>{[...new Set([...Object.values(catalog.sections),"Все разделы",section])].filter(k=>k&&(groups.has(k)||section===k)).sort((a,b)=>a.localeCompare(b,"ru")).map(k=><option value={k} key={k}>{k==="Все разделы"?"Без привязки":k} · {groups.get(k)||0}</option>)}</select>}<label><Search/><input type="search" aria-label="Поиск в словаре" placeholder="Поиск в словаре" value={query} onChange={e=>{setQuery(e.target.value);list.current.scrollTop=0}}/></label>
        {tab!=="merges"&&<button className="btn" onClick={()=>{clear();setEdit({from:"",title:"",sub:"",scope:Object.keys(catalog.sections).find(k=>catalog.sections[k]===section)||""})}}><Plus/>Добавить</button>}
      </div>
      <div className="lex-list" ref={list}>{rows.map((r,i)=><Fragment key={String(!!r.mine)+r.key}>{tab==="dishes"&&rows[i-1]?.group!==r.group&&<h3 className="lex-section">{r.group==="Все разделы"?"Без привязки":r.group}<span>{groups.get(r.group)}</span></h3>}<div className="lex-row">
        <div>{r.from}<small>{[r.group,r.mine?(isTeam?"Общая запись":"Моя запись"):"Встроено"].filter(Boolean).join(" · ")}</small></div><ArrowRight/>
        <div>{r.title}{r.sub&&<small>{r.sub}</small>}</div>
        <div>{!r.built&&<button className="icon" title={r.mine?"Изменить":"Создать свою версию"} aria-label={"Изменить "+r.from} onClick={()=>{clear();setEdit(r)}}><SquarePen/></button>}
        {r.mine&&<button className="icon" title="Удалить" aria-label={"Удалить "+r.from} onClick={()=>{clear();setRemove(r)}}><Trash2/></button>}</div>
      </div></Fragment>)}
      {!rows.length&&<p className="muted">{query||section?"Ничего не найдено":tab==="merges"?"Здесь появятся исправления объединённых позиций, например вариантов чая или компота.":"Личных записей пока нет"}</p>}</div>
      <div className="lex-foot"><small role="status">{notice||"Записей в списке · "+rows.length}</small><button className="btn primary" onClick={close}>Готово</button></div>
      </>}
    </div>}
  </Dialog>
}
