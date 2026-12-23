import Dropdown from "./Dropdown.jsx";
import Journal from "./Journal.jsx";
import {Fragment,useLayoutEffect,useMemo} from "react";
import {categories,dishesFor,matchingDishes} from "../lib/catalog.js";
import {useEffect,useSyncExternalStore} from "react";
import {isTeam,subscribe,snapshot} from "../lib/team.js";
import TeamTools from "./TeamTools.jsx";
import {useRef,useState} from "react";
import {ArrowRight,ChevronDown,Download,Filter,X,Plus,Search,SquarePen,Trash2,Upload} from "lucide-react";
import {combine,countEntries,dictKey,limit,literal,parseDictionary,pattern,readDictionary,writeDictionary} from "../lib/dictionary.js";

const tabs={dishes:"Блюда",typos:"Замены слов",merges:"Объединённые позиции"};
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
  return [];
}

function DishRow({dish,edit,remove,expanded,toggle}){
  const first=dish.rules[0];
  return <div className="dish-record">
    <div className="dish-label">
      <button type="button" aria-expanded={expanded} onClick={toggle}>
        <ChevronDown/><span>{dish.title}{dish.sub&&<small>{dish.sub}</small>}</span>
      </button>
      {dish.rules.length>1&&<button className="alias-count" onClick={toggle} title="Варианты написания из Excel">{dish.rules.length} в Excel</button>}
      {dish.rules.length===1&&<>
        <button className="icon" title={first.mine?"Изменить":"Создать свою версию"} aria-label={"Изменить "+first.from} onClick={()=>edit(first)}><SquarePen/></button>
        {first.mine&&<button className="icon" title="Удалить" aria-label={"Удалить "+first.from} onClick={()=>remove(first)}><Trash2/></button>}
      </>}
    </div>
    {expanded&&<div className="dish-aliases">
      {dish.rules.map(r=><div key={String(r.mine)+r.key}>
        <span><small>{r.mine?(isTeam?"Общая запись":"Моя запись"):"Встроено"} · Название из Excel</small>{r.from}</span>
        {dish.rules.length>1&&<>
          <button className="icon" title="Изменить" aria-label={"Изменить "+r.from} onClick={()=>edit(r)}><SquarePen/></button>
          {r.mine&&<button className="icon" title="Удалить" aria-label={"Удалить "+r.from} onClick={()=>remove(r)}><Trash2/></button>}
        </>}
      </div>)}
    </div>}
  </div>
}

export default function Dictionary({catalog,Dialog,close}){
  const [state,setState]=useState(()=>{try{return readDictionary()}catch{return null}});
  const [query,setQuery]=useState(""),[mine,setMine]=useState(false);
  const [edit,setEdit]=useState(null),[remove,setRemove]=useState(null),[pending,setPending]=useState(null);
  const [replace,setReplace]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const file=useRef(),list=useRef(),nav=useRef(),scroll=useRef([0,0]);
  const [openDish,setOpenDish]=useState(null);
  const team=useSyncExternalStore(subscribe,snapshot);
  const [history,setHistory]=useState(null);
  const [journal,setJournal]=useState(false);
  useEffect(()=>{
    if(!state||edit||pending||remove||history||journal)return;
    function openJournal(event){
      if(event.defaultPrevented||event.repeat||event.isComposing||event.ctrlKey||event.metaKey)return;
      if(event.altKey&&event.shiftKey&&event.code==="KeyJ"){
        event.preventDefault();
        rememberView();setJournal(true);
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
  const browsing=!edit&&!remove&&!pending&&!history&&!journal;
  function rememberView(){
    scroll.current=[list.current?.scrollTop||0,nav.current?.scrollTop||0];
  }
  useLayoutEffect(()=>{
    if(browsing&&list.current){
      list.current.scrollTop=scroll.current[0];
      if(nav.current)nav.current.scrollTop=scroll.current[1];
    }
  },[browsing]);
  const dishes=useMemo(()=>state?dishesFor(catalog,state.user):[],[catalog,state]);
  if(!state)return <Dialog title={isTeam?"Архив всех блюд":"Словарь"} close={close}><p role="alert">Не удалось прочитать словарь. Проверьте доступ к хранилищу браузера. Данные сохранены без изменений.</p></Dialog>;
  const {user,enabled}=state;
  if(journal)return <Dialog title="Журнал меню" close={()=>setJournal(false)}>
    {error&&<p className="error" role="alert">{error}</p>}
    <Journal sections={catalog.sections} back={()=>setJournal(false)}/>
    <div className="journal-data">
      <span>{isTeam?"Архив всех блюд":"Словарь"}</span>
      <input ref={file} hidden type="file" accept=".json,application/json" onChange={e=>read(e.currentTarget)}/>
      <button className="link" onClick={()=>file.current.click()}><Upload/>Импорт</button>
      <button className="link" disabled={!countEntries(user)} onClick={download}><Download/>Экспорт</button>
    </div>
  </Dialog>;
  const tab=edit?.kind||remove?.kind||(["typos","merges"].includes(section)?section:"dishes");
  const isDishes=tab==="dishes";
  const words=dictKey(query).split(" ");
  const rules=["typos","merges"].flatMap(kind=>entries(user,catalog,kind).map(r=>({
    ...r,kind,scope:kind,id:kind+":"+!!r.mine+":"+r.key
  })));
  const matched=[...matchingDishes(dishes,query,mine),...rules.filter(r=>{
    const text=dictKey([r.from,r.title,r.sub,r.group,tabs[r.kind]].join(" "));
    return (!mine||r.mine)&&words.every(w=>text.includes(w));
  })];
  const groups=new Map();
  for(const dish of matched)groups.set(dish.scope,(groups.get(dish.scope)||0)+1);
  const rows=section?matched.filter(r=>r.scope===section):matched;
  function category(scope,title){
    const count=scope?groups.get(scope)||0:matched.length;
    return <button type="button" key={scope} aria-label={title} aria-pressed={section===scope}
      onClick={()=>{setOpenDish(null);setSection(scope);setNotice("");list.current.scrollTop=0}}>
      <span>{title}</span><span>{count}</span>
    </button>;
  }
  function clear(){setEdit(null);setRemove(null);setPending(null);setError("");setNotice("")}
  function resetFilter(){scroll.current=[0,0];setOpenDish(null);setSection("");setQuery("");setMine(false);if(list.current)list.current.scrollTop=0}
  function save(next,message){
    try{
      if(JSON.stringify(readDictionary())!==JSON.stringify(state))throw Error("Словарь уже изменился. Откройте его заново.");
      setState(writeDictionary({enabled,user:next}));clear();setNotice(message);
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
      const raw=dictKey(edit.key?from:title);
      if(!raw)return setError(edit.key?"Введите название из Excel.":"Название блюда должно содержать буквы или цифры.");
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
    if(save(next,"Запись сохранена")&&!edit.key){resetFilter();setSection(tab==="dishes"?scope||"*":tab)}
  }
  async function read(input){
    const f=input.files?.[0];input.value="";if(!f)return;
    clear();
    try{
      if(f.size>limit)throw Error("Выберите JSON до 2 МБ.");
      const data=parseDictionary(await f.text());
      if(!countEntries(data))throw Error("В файле нет записей словаря.");
      setReplace(false);setJournal(false);setPending(data);
    }catch(e){setError(e.name==="Error"?e.message:"Не удалось прочитать файл.")}
  }
  function download(){
    clear();
    const link=document.createElement("a");
    link.href=URL.createObjectURL(new Blob([JSON.stringify(user)],{type:"application/json"}));
    link.download="Словарь меню «Чемпион».json";link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }
  const field=(name,label,max,required=true)=><label>{label}
    <textarea rows={2} maxLength={max} autoFocus={name===(tab==="merges"||isDishes&&!edit.key?"title":"from")} required={required}
      value={edit[name]} onChange={e=>setEdit({...edit,[name]:e.target.value})}/></label>;
  const cancel=<button type="button" className="btn" onClick={clear}>Отмена</button>;
  const conflicts=pending?countEntries(user)+countEntries(pending)-countEntries({
    dishes:{...user.dishes,...pending.dishes},merges:{...user.merges,...pending.merges},typos:[...new Map([...user.typos,...pending.typos])]}):0;
  function startEdit(r){rememberView();clear();setEdit({...r,kind:r.kind||"dishes"})}
  function startRemove(r){rememberView();clear();setRemove({...r,kind:r.kind||"dishes"})}
  function updateSearch(value){
    setNotice("");setOpenDish(null);setQuery(value);list.current.scrollTop=0;
  }
  return <Dialog title={edit?(edit.key?"Изменить ":"Добавить ")+(isDishes?"блюдо":tab==="typos"?"замену слова":"объединённую позицию"):remove?"Удалить запись?":pending?(isTeam?"Импорт в архив":"Импорт словаря"):history?"История архива":isTeam?"Архив всех блюд":"Словарь"} close={edit||pending||remove?clear:history?()=>setHistory(null):close}>
    {error&&<p className="error" role="alert">{error}</p>}
    {edit?<form className="form lex-edit" onSubmit={submit}>
      {tab==="dishes"&&<div className="field-block">Раздел
        <Dropdown label="Раздел" value={edit.scope||""} onChange={scope=>setEdit({...edit,scope})}
          options={[{value:"",label:"Все разделы"},...Object.entries(catalog.sections).map(([value,label])=>({value,label}))]}/>
      </div>}
      {tab==="merges"?<p>{edit.group} · {edit.from}</p>:(!isDishes||edit.key)&&field("from",tab==="dishes"?"Название из Excel":"Опечатка",tab==="dishes"?500:100)}
      {field("title",tab==="typos"?"Исправление":"Название в меню",tab==="typos"?120:220)}
      {tab!=="typos"&&field("sub","Подзаголовок или состав",320,false)}
      <small className="muted">{isTeam?"Изменение будет доступно всем сотрудникам. ":""}Правило сработает при следующей загрузке Excel.</small>
      <div className="bottom">{cancel}<button className="btn primary">Сохранить</button></div>
    </form>:remove?<><p>Удалить из {isTeam?"архива всех блюд":"личного словаря"} «{remove.from}»? Текущее меню сохранится.</p>
      <div className="bottom">{cancel}<button className="btn primary" onClick={()=>{const next=structuredClone(user);erase(next,remove);save(next,"Запись удалена")}}>Удалить</button></div></>:
    pending?<div className="form">
      <p>Блюд · {Object.keys(pending.dishes).length}　 Опечаток · {pending.typos.length}　 Вариантов · {Object.keys(pending.merges).length}</p>
      <p className="muted">Новые записи дополнят {isTeam?"архив всех блюд":"словарь"}. Текущее меню останется без изменений.</p>
      {!!conflicts&&<label className="option"><input type="checkbox" checked={replace} onChange={e=>setReplace(e.target.checked)}/>Заменить совпадающие записи ({conflicts}) версиями из файла</label>}
      <div className="bottom">{cancel}<button className="btn primary" onClick={()=>{
        try{if(save(combine(user,pending,replace),"Словарь импортирован")){resetFilter();setMine(!isTeam);setSection(Object.keys(pending.dishes).length?"":pending.typos.length?"typos":"merges")}}
        catch(e){setError(errorText(e))}
      }}>Импортировать</button></div></div>:
    <div className={history?"lex":"lex lex-browser"}>
      {isTeam&&<TeamTools team={team} history={history} setHistory={value=>{if(value&&!history)rememberView();setHistory(value)}}/>}
      {!history&&<>
      <div className="lex-tools">
        <label><Search/><input type="search" aria-label={isTeam?"Поиск в архиве":"Поиск в словаре"} placeholder={isDishes?"Поиск по названию, составу или тексту из Excel":isTeam?"Поиск в архиве":"Поиск в словаре"} value={query}
          onChange={e=>updateSearch(e.target.value)} onKeyDown={e=>{if(e.key==="Escape"&&query){e.preventDefault();updateSearch("")}}}/>
          {query&&<button type="button" className="icon" aria-label="Очистить поиск" onClick={()=>updateSearch("")}><X/></button>}
        </label>
        {!isTeam&&<button className="btn lex-filter" aria-pressed={mine} title="Скрыть встроенные правила" onClick={()=>{setMine(!mine);updateSearch(query)}}>
            <Filter/>Только мои</button>}
          {tab!=="merges"&&<button className="btn primary" onClick={()=>startEdit({kind:tab,from:"",title:"",sub:"",scope:section==="*"?"":section})}><Plus/>{isDishes?"Добавить блюдо":"Добавить замену"}</button>}
      </div>
      <div className="catalog-grid">
      <nav ref={nav} className="catalog-nav" aria-label="Категории блюд">
        {category("","Все записи")}
        {categories.map(([label,keys])=>{
          const present=keys.filter(k=>dishes.some(r=>r.scope===k)||k===section);
          return present.length?<Fragment key={label}><h4>{label}</h4>{present.map(k=>category(k,catalog.sections[k]||"Без категории"))}</Fragment>:null;
        })}
        <h4>Правила</h4>
        {category("typos",tabs.typos)}
        {(rules.some(r=>r.kind==="merges")||section==="merges")&&category("merges",tabs.merges)}
      </nav>
      <div className="lex-list" ref={list}>{rows.map((r,i)=><Fragment key={r.id}>
        {rows[i-1]?.scope!==r.scope&&<h3 className="lex-section">{r.kind?tabs[r.kind]:r.group}<span>{groups.get(r.scope)}</span></h3>}
        {!r.kind?<DishRow dish={r} expanded={openDish===r.id} toggle={()=>setOpenDish(openDish===r.id?null:r.id)} edit={startEdit} remove={startRemove}/>
        :<div className="lex-row">
        <div>{r.from}<small>{[r.group,r.mine?(isTeam?"Общая запись":"Моя запись"):"Встроено"].filter(Boolean).join(" · ")}</small></div><ArrowRight/>
        <div>{r.title}{r.sub&&<small>{r.sub}</small>}</div>
        <div>{!r.built&&<button className="icon" title={r.mine?"Изменить":"Создать свою версию"} aria-label={"Изменить "+r.from} onClick={()=>startEdit(r)}><SquarePen/></button>}
        {r.mine&&<button className="icon" title="Удалить" aria-label={"Удалить "+r.from} onClick={()=>startRemove(r)}><Trash2/></button>}</div>
      </div>}</Fragment>)}
      {!rows.length&&<div className="lex-empty">
        <strong>{query||section||mine?"Ничего не найдено":"Пока нет записей"}</strong>
        {query||section||mine?<button className="link" onClick={()=>{resetFilter();setNotice("")}}>Показать все записи</button>:
          tab==="merges"&&<p>Здесь появятся исправления объединённых позиций, например вариантов чая или компота.</p>}
      </div>}</div>
      </div>
      <div className="lex-foot"><small role="status">{notice||(query||section||mine?"Найдено · "+rows.length:isTeam?"":"Хранится в этом браузере")}</small><button className="btn primary" onClick={close}>Готово</button></div>
      </>}
    </div>}
  </Dialog>
}
