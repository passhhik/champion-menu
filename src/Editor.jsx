import {checksFor,applyCheck,restoreChecks} from "../lib/approvals.js";
import {dishesFor} from "../lib/catalog.js";
import {logMenu,logEdit,record} from "../lib/journal.js";
import {isTeam,messages,snapshot as teamSnapshot,startTeam,subscribe,syncNow} from "../lib/team.js";
import {useSyncExternalStore} from "react";

import {useState,useRef,useEffect,useLayoutEffect} from "react";
import {
  Upload,Download,Send,Plus,Minus,ChevronDown,CalendarDays,Sunrise,Sun,Check,
  Undo2,Redo2,GripVertical,Ellipsis,Maximize2,Minimize2,CircleCheck,LoaderCircle,FileSpreadsheet,
  X,Trash2,SquarePen,Paperclip,FileText,Image as ImageIcon,
  Snowflake,ChevronRight,ArrowUp,ArrowDown,Mail,Copy,AlertCircle,Search,PanelTop,SlidersHorizontal,BookOpen
} from "lucide-react";
import {cleanPortion,normalizePortions} from "../lib/portions.js";
import Dictionary from "./Dictionary.jsx";
import {readDictionary,correction,remember,replay,dictKey} from "../lib/dictionary.js";
import MenuSpacing from "./MenuSpacing.jsx";
import MenuSettings from "./MenuSettings.jsx";
import {loadSettings} from "../lib/stationery.js";
import initial from "./example.js";
import {defaultTheme,openMenu} from "../lib/season.js";
import {renderMenu} from "../lib/menu-render.js";
import {makeFiles,makeDraft,jpgName} from "../lib/exports.js";

const labels={breakfast:"Завтрак",lunch:"Обед"};
const themes={regular:"Обычное",holiday:"Новогоднее"};
const storageKey=isTeam?"champion.menu.staff.v1":"champion.menu.github.v2";
const blankItem=()=>({title:"",sub:"",rows:[{weight:"",price:""}]});

const count=menu=>menu.sections.reduce((sum,s)=>sum+s.items.length,0);
const displayDate=date=>date?new Date(date+"T12:00:00").toLocaleDateString("ru-RU",{day:"numeric",month:"long",year:"numeric"}).replace(/ г\.$/,""):"Выберите дату";
const errorMessage=e=>e instanceof Error?e.message:"Повторите попытку.";
const monetary=value=>/^\d+([.,]\d{1,2})?\s*(?:₽|руб\.?)?$/iu.test(value.trim());
function validation(model,ids){
  if(!model.date)return "Выберите дату меню.";
  for(const id of ids){
    const m=model.menus[id];
    if(!count(m))return labels[id]+". Добавьте хотя бы одно блюдо.";
    for(const s of m.sections)for(const item of s.items){
      if(!item.title.trim())return labels[id]+". В разделе «"+s.title+"» есть блюдо без названия.";
      if(item.rows.some(r=>!monetary(r.price)||!r.weight.trim()))return "Проверьте цену и порцию у позиции «"+item.title+"».";
    }
  }
}
function download(file){
  const url=URL.createObjectURL(file);
  const a=document.createElement("a");
  a.href=url;a.download=file.name;document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
function IconButton({title,children,className="",...props}){
  return <button type="button" className={"icon "+className} aria-label={title} title={title} {...props}>{children}</button>;
}
function Dialog({title,close,children,busy=false}){
  const ref=useRef(null);
  useEffect(()=>{const d=ref.current;d.showModal();return ()=>d.close()},[]);
  return <dialog ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();if(!busy)close()}}
    onClick={e=>{if(e.target===ref.current&&!busy)close()}}>
    <div className="modal"><div className="modal-head"><h2>{title}</h2><IconButton title="Закрыть" disabled={busy} onClick={close}><X/></IconButton></div>{children}</div>
  </dialog>;
}
function AutoText({value,onChange,...attrs}){
  const ref=useRef(null);
  // При смене шрифта или ширины столбца меняется число строк.
  useLayoutEffect(()=>{
    if(CSS.supports("field-sizing","content"))return;
    const el=ref.current;
    function fit(){
      if(!el.isConnected)return;
      el.style.height="auto";
      el.style.height=el.scrollHeight+"px";
    }
    fit();
    let width=el.clientWidth;
    const observer=new ResizeObserver(()=>{
      if(width===el.clientWidth)return;
      width=el.clientWidth;
      fit();
    });
    observer.observe(el);
    document.fonts.addEventListener("loadingdone",fit);
    return ()=>{
      observer.disconnect();
      document.fonts.removeEventListener("loadingdone",fit);
    };
  },[value]);
  return <textarea rows={1} ref={ref} value={value} onChange={e=>onChange(e.target.value)} {...attrs}/>;
}
function EntryEditor({params,menus,close,save}){
  const [item,setItem]=useState(()=>structuredClone(params.item||blankItem()));
  const [section,setSection]=useState(params.si);
  const [choices,setChoices]=useState([]);
  useEffect(()=>{
    if(params.item)return;
    let current=true;
    import("../lib/importer.js").then(({catalog})=>{
      if(current)setChoices(dishesFor(catalog,readDictionary().user));
    }).catch(()=>{if(current)setProblem("Словарь недоступен. Введите название вручную.")});
    return ()=>{current=false};
  },[params.item]);
  const options=choices.filter(d=>d.scope===menus.sections[section]?.key||d.scope==="*");
  const [selected,setSelected]=useState("");
  const [problem,setProblem]=useState("");
  const change=(i,field,value)=>setItem({...item,rows:item.rows.map((r,n)=>i===n?{...r,[field]:value}:r)});
  function submit(e){
    e.preventDefault();
    if(!item.title.trim()) return setProblem("Введите название блюда.");
    if(item.rows.some(r=>!monetary(r.price)||!r.weight.trim()))return setProblem("Укажите размер порции и цену числом.");
    save({...item,title:item.title.trim(),sub:item.sub.trim()},section);
  }
  return <Dialog title={params.item?"Изменить позицию":"Добавить позицию"} close={close}>
    <form onSubmit={submit} className="form">
      <label>Раздел<select value={section} onChange={e=>{setSection(+e.target.value);setSelected("")}}>{menus.sections.map((s,i)=><option key={i} value={i}>{s.title}</option>)}</select></label>
      {!params.item&&options.length>0&&<label>Из словаря<select aria-label="Из словаря" value={selected} onChange={e=>{
        const choice=options.find(d=>d.id===e.target.value);setSelected(e.target.value);
        if(choice)setItem({...item,title:choice.title,sub:choice.sub});
      }}><option value="" disabled>Выбрать блюдо из категории</option>
      {options.map(d=><option key={d.id} value={d.id}>{[d.title,d.sub].filter(Boolean).join(" · ")}</option>)}</select></label>}
      <label>Название<textarea required autoFocus value={item.title} maxLength={220} onChange={e=>{setSelected("");setItem({...item,title:e.target.value})}}/></label>
      <label>Описание<textarea placeholder="Состав или способ приготовления" maxLength={320} value={item.sub} onChange={e=>{setSelected("");setItem({...item,sub:e.target.value})}}/></label>
      {item.rows.map((r,i)=><div className="variant" key={i}>
        <label>Порция<input placeholder="200 г" required maxLength={32} value={r.weight} onChange={e=>change(i,"weight",portionValue(e))}/></label>
        <label>Цена, ₽<input placeholder="150" required maxLength={14} inputMode="decimal" value={r.price} onChange={e=>change(i,"price",e.target.value)}/></label>
        {item.rows.length>1&&<IconButton title="Удалить порцию" onClick={()=>setItem({...item,rows:item.rows.filter((_,n)=>n!==i)})}><Trash2/></IconButton>}
      </div>)}
      <button type="button" className="link" onClick={()=>setItem({...item,rows:[...item.rows,{price:"",weight:""}]})}><Plus/>Ещё одна порция</button>
      {problem&&<p className="error">{problem}</p>}
      <div className="bottom"><button type="button" className="btn" onClick={close}>Отмена</button><button className="btn primary">{params.item?"Сохранить":"Добавить"}</button></div>
    </form>
  </Dialog>;
}

function ThemeSwitch({theme,change}){
  const holiday=theme==="holiday";
  return <div className="theme-switch">
    <button type="button" tabIndex={-1} className={holiday?"":"chosen"} onClick={()=>{if(holiday) change("regular")}}>Обычное</button>
    <button type="button" role="switch" aria-checked={holiday} aria-label="Новогоднее оформление" className="theme-track"
      title={holiday?"Включить обычное оформление":"Включить новогоднее оформление"}
      onClick={()=>change(holiday?"regular":"holiday")}><span/></button>
    <button type="button" tabIndex={-1} className={holiday?"chosen":""} onClick={()=>{if(!holiday) change("holiday")}}><Snowflake/>Новогоднее</button>
  </div>
}

function SaveState({state,at,retry}){
  const title=state==="failed"?"Не удалось сохранить изменения. Проверьте свободное место и разрешение на хранение данных.":state==="saving"?"Сохраняем изменения…":"Сохранено на этом устройстве"+(at?" в "+at:"");
  return state==="failed"?<button className="save-failed" title={title} onClick={retry}><AlertCircle/>Не сохранено · Повторить</button>:
    <span className={"save-indicator "+state} role="status" aria-label={title} tabIndex={0} data-tip={title}>
      {state==="saving"?<LoaderCircle className="spinner"/>:<CircleCheck/>}
    </span>
}

function portionValue(e) {
  const value=e.target.value;
  if(e.nativeEvent?.data==="." && /\d\.$/.test(value))return cleanPortion(value.slice(0,-1))+",";
  return cleanPortion(value);
}

function Welcome({info,open,reading,theme,setTheme}){
  const tray=useRef(null);
  const [failed,setFailed]=useState(false);
  const [loading,setLoading]=useState(true);
  useEffect(()=>{
    let cancelled=false;
    setFailed(false);setLoading(true);
    Promise.all(["lunch","breakfast"].map(k=>renderMenu(initial.menus[k],k,initial.date,theme,1.7,info))).then(pages=>{
      if(cancelled)return;
      tray.current.replaceChildren(...pages.map(p=>p.canvas));
    }).catch(()=>{if(!cancelled)setFailed(true)}).finally(()=>{if(!cancelled)setLoading(false)});
    return ()=>{cancelled=true};
  },[theme,info]);
  return <section className="welcome">
    <div className="intro">
      <div className="intro-inner">
        <h2>Меню на день</h2>
        <p>Загрузите расчёт из Excel. Проверьте блюда и цены, затем сохраните готовое меню в PDF или JPG.</p>
        <button className="upload-card" aria-busy={reading} onClick={open} disabled={reading}>
          <span className="xlsx">{reading?<LoaderCircle className="spinner"/>:<FileSpreadsheet/>}</span>
          <strong>{reading?"Читаю файл…":"Перетащите файл Excel сюда"}</strong>
          <span className="subtle">Формат .xlsx, до 12 МБ</span>
          <span className="btn primary">{reading?"Обрабатываем меню…":<><Upload/>Выбрать файл</>}</span>
        </button>
      </div>
    </div>
    <div className="showcase">
      <div className="intro-themes"><ThemeSwitch theme={theme} change={setTheme}/></div>
      {failed&&<div className="muted">Предпросмотр недоступен. Обновите страницу.</div>}
      {loading&&<div className="preview-loading" role="status"><LoaderCircle className="spinner"/>Готовим макеты…</div>}
      <div className="samples" style={{display:failed?"none":undefined}} role="img" aria-label="Макеты завтрака и обеда" ref={tray}/>
    </div>
  </section>;
}

function issuesFor(menu) {
  const problems=[];
  menu.sections.forEach((section,si)=>section.items.forEach((item,ii)=>{
    const name=item.title.trim()||section.title;
    const add=(field,message)=>problems.push({si,ii,field,message:name+" — "+message});
    if(!item.title.trim())add("name","укажите название");
    item.rows.forEach((r,index)=>{
      if(!r.weight.trim())add("weight-"+index,"укажите порцию");
      if(!monetary(r.price))add("price-"+index,"проверьте цену");
    });
  }));
  return problems;
}

function Summary({model}){
  return <div className="summary"><strong>{displayDate(model.date)}</strong>
    <span>{Object.keys(labels).filter(k=>model.menus[k]).map(k=>labels[k]+" · "+count(model.menus[k])).join("     ")}</span>
  </div>
}

// A separate, authenticated delivery service can be connected without embedding secrets in the page.
const mailService=import.meta.env.VITE_MENU_MAIL_URL;
const mailURL=mailService && /^https:\/\//.test(mailService)?mailService:"";
function FixDish({check,save,close}){
  const [title,setTitle]=useState(check.item.title);
  const [sub,setSub]=useState(check.item.sub);
  const [error,setError]=useState("");
  return <Dialog title="Исправить блюдо" close={close}>
    <form className="form" onSubmit={e=>{e.preventDefault();setError(save(check,{title,sub})||"")}}>
      <p className="muted">В Excel — {check.item.origin.raw}</p>
      <label>Название в меню<input required autoFocus maxLength={220} value={title} onChange={e=>setTitle(e.target.value)}/></label>
      <label>Описание<textarea maxLength={320} value={sub} onChange={e=>setSub(e.target.value)}/></label>
      <small>Исправление сохранится в {isTeam?"общем":"личном"} словаре для этого раздела.</small>
      {error&&<p role="alert" className="error">{error}</p>}
      <div className="bottom"><button type="button" className="btn" onClick={close}>Отмена</button>
        <button className="btn primary" disabled={!title.trim()}>Сохранить</button></div>
    </form>
  </Dialog>
}
function Output({info,mode,model,close,notify,locate}){
  const send=mode==="send";
  const meals=Object.keys(labels).filter(k=>model.menus[k]);
  const [chosen,setChosen]=useState(meals);
  const [format,setFormat]=useState(send?"pdf":"jpg");
  const [busy,setBusy]=useState(false);
  const [problem,setProblem]=useState("");
  const [done,setDone]=useState(false);
  const [jpg,setJpg]=useState(null);
  const [requested,setRequested]=useState([]);
  const types=meals.filter(k=>chosen.includes(k));
  const issueType=types.find(k=>issuesFor(model.menus[k]).length);
  const warning=types.length?validation(model,types):"";
  const stamp=model.date.split("-").reverse().join(".");
  const filename=types.length===1?labels[types[0]]:"Меню";
  const filenames=format==="pdf"?[filename+" "+stamp+".pdf"]:model.date?types.map(t=>jpgName(t,model.date)):[];
  async function start(draft=false){
    if(busy||!types.length||warning)return;
    setBusy(true);setProblem("");
    try{
      const pages=[];
      for(const type of types){
        const page=await renderMenu(model.menus[type],type,model.date,model.theme,format==="jpg"?3:4.17,info);
        if(page.issues.length)throw Error(labels[type]+". "+page.issues[0]);
        pages.push(page);
      }
      const files=await makeFiles(pages,format,model.date);
      if(!model.example)record("Выгрузка",{date:model.date,meal:types.map(k=>labels[k]).join(", "),message:"Подготовлено · "+format.toUpperCase(),theme:model.theme});
      if(draft){
        download(await makeDraft(files,model.date));
        notify("Откройте скачанное письмо в почтовой программе и нажмите «Отправить».");
      }else if(send){
        const form=new FormData();
        form.set("date",model.date);
        for(const file of files)form.append("menu",file);
        const res=await fetch(mailURL,{method:"POST",credentials:"include",headers:{"X-Menu-Action":"send"},body:form,signal:AbortSignal.timeout(30000)});
        if(!res.ok||!(await res.json()).accepted)throw Error("Почтовый сервис не подтвердил отправку.");
        setDone(true);return;
      }else if(files.length>1){
        files.forEach(download);
        setJpg(files);
        return;
      }else{
        download(files[0]);
        notify("Готов файл «"+files[0].name+"»");
      }
      close();
    }catch(e){setProblem(e.name==="TypeError"||e.name==="TimeoutError"?"Нет подтверждения. Проверьте соединение и статус письма.":errorMessage(e))}
    finally{setBusy(false)}
  }
  const direct=send&&mailURL;
  return <Dialog busy={busy} title={send?direct?"Отправить меню":"Подготовить письмо":"Скачать меню"} close={close}>
    {done?<><p className="success"><Check/>Почтовый сервис принял письмо для press@fcpsr.ru.</p><div className="bottom"><button className="btn primary" onClick={close}>Готово</button></div></>:
    jpg?<div className="form"><p>Если браузер заблокировал загрузку, скачайте недостающий файл отдельно.</p>{jpg.map(f=><button key={f.name} onClick={()=>{download(f);setRequested(prev=>[...new Set([...prev,f.name])])}} className="btn">{requested.includes(f.name)?<CircleCheck className="download-check"/>:<Download/>}{f.name}</button>)}<div className="bottom"><button className="btn" onClick={close}>Закрыть</button></div></div>:
    <div className="form">
      {send&&<div className="address"><Mail/>press@fcpsr.ru</div>}
      <div className="muted">{displayDate(model.date)} · {themes[model.theme]} оформление</div>
      <fieldset disabled={busy}><legend>Меню</legend>
        {meals.map(k=><label className="option" key={k}><input type="checkbox" checked={chosen.includes(k)} onChange={e=>setChosen(e.target.checked?[...chosen,k]:chosen.filter(n=>n!==k))}/>{labels[k]}<span>{count(model.menus[k])} поз.</span></label>)}
      </fieldset>
      <fieldset disabled={busy}><legend>Формат</legend><div className="formats">{["jpg","pdf"].map(f=><button aria-pressed={format===f} className={"btn "+(format===f?"picked":"")} key={f} onClick={()=>setFormat(f)}>{f==="pdf"?<FileText/>:<ImageIcon/>}{f==="jpg"?"JPG ×3":"PDF"}{format===f&&<Check/>}</button>)}</div></fieldset>
      {!chosen.length&&<div role="status" className="notice">Выберите хотя бы один приём пищи.</div>}
      {!!filenames.length&&<small>{filenames.map((name,i)=><span key={name}>{i>0&&<br/>}{name}</span>)}{chosen.length===2&&format==="pdf"?" · 2 страницы А4":""}</small>}
      {send&&!direct&&<p className="notice">Скачайте письмо с вложением, откройте его в почтовой программе и нажмите «Отправить».</p>}
      {warning?<div className="error" role="alert">{warning} <button className="link" onClick={()=>{close();locate(issueType||types[0])}}>Исправить</button></div>:problem&&<p className="error" role="alert">{problem}</p>}
      <div className="bottom">
        <button className="btn" disabled={busy} onClick={close}>Отмена</button>
        {direct&&<button className="btn" disabled={busy||!chosen.length||!!warning} onClick={()=>start(true)}>Скачать .eml</button>}
        <button className="btn primary" disabled={busy||!chosen.length||!!warning} onClick={()=>start(send&&!direct)}>
          {busy?<><LoaderCircle className="spinner"/>Подготовка…</>:send?direct?<><Send/>Отправить</>:<><Paperclip/>Скачать письмо .eml</>:<><Download/>{format==="jpg"&&chosen.length>1?"Скачать 2 JPG":"Скачать "+format.toUpperCase()}</>}
        </button>
      </div>
    </div>}
  </Dialog>
}
function Preview({info,openSpacing,model,meal,change,onPick,selected}){
  const [zoom,setZoom]=useState(0);
  const [fit,setFit]=useState(.8);
  const [full,setFull]=useState(false);
  const [result,setResult]=useState(null);
  const [problem,setProblem]=useState("");
  const stage=useRef(null),mount=useRef(null);
  const [waiting,setWaiting]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const k=zoom||fit;
  const menu=model.menus[meal];
  useEffect(()=>{
    let current=true;
    setProblem("");
    const show=setTimeout(()=>{if(current)setWaiting(true)},320);
    const timer=setTimeout(async()=>{
      try{
        const page=await renderMenu(menu,meal,model.date,model.theme,2.5,info);
        if(!current)return;
        if(!model.example&&(page.issues.length||page.compact))record("Макет",{date:model.date,meal:labels[meal],message:page.issues.join(" ")||"Плотная верстка",theme:model.theme});
        setResult(page);
        mount.current.replaceChildren(page.canvas);
      }catch(e){
        if(!current)return;
        if(!model.example)record("Макет",{date:model.date,meal:labels[meal],message:errorMessage(e),theme:model.theme});
        setResult(null);mount.current.replaceChildren();setProblem(errorMessage(e));
      }finally{
        clearTimeout(show);if(current)setWaiting(false);
      }
    },65);
    return ()=>{current=false;clearTimeout(timer);clearTimeout(show)};
  },[menu,meal,model.date,model.theme,attempt,info]);
  useEffect(()=>{
    const observer=new ResizeObserver(([{contentRect:b}])=>setFit(Math.max(.3,Math.min((b.width-64)/595,(b.height-56)/842,1.55))));
    observer.observe(stage.current);
    return ()=>observer.disconnect();
  },[]);
  useEffect(()=>{
    const escape=e=>{if(e.key==="Escape"){setFull(false);setZoom(0)}};
    document.addEventListener("keydown",escape);
    return ()=>document.removeEventListener("keydown",escape);
  },[]);
  const region=result?.hit.find(r=>selected===r.si+"-"+r.ii);
  const locate=e=>{
    const b=mount.current.getBoundingClientRect();
    const x=(e.clientX-b.left)/b.width*595,y=(e.clientY-b.top)/b.height*842;
    return result?.hit.find(r=>x>=r.x&&x<r.x+r.width&&y>=r.y&&y<r.y+r.height);
  };
  return <section className={"preview"+(full?" full":"")} aria-label="Предпросмотр">
    <div className="preview-tools">
      <ThemeSwitch theme={model.theme} change={change}/>
      <button type="button" className="space-open" aria-label={meal==="breakfast"?"Отступы завтрака":"Отступы обеда"}
        title={meal==="breakfast"?"Отступы завтрака":"Отступы обеда"} onClick={openSpacing}><SlidersHorizontal/><span>Отступы</span></button>
      <div className="zoom">
        <IconButton title="Уменьшить" disabled={k<=.35} onClick={()=>setZoom(Math.max(.35,k-.1))}><Minus/></IconButton>
        <button className="percentage" onClick={()=>setZoom(0)} title="Вписать в окно">{Math.round(k*100)}%</button>
        <IconButton title="Увеличить" disabled={k>=2} onClick={()=>setZoom(Math.min(2,k+.1))}><Plus/></IconButton>
        <span className="rule"/>
        <IconButton title={full?"Вернуться в редактор":"Развернуть предпросмотр"} onClick={()=>{setFull(!full);setZoom(0)}}>{full?<Minimize2/>:<Maximize2/>}</IconButton>
      </div>
    </div>
    <div className="stage" ref={stage}>
      {waiting&&<div className="preview-loading" role="status"><LoaderCircle className="spinner"/>Обновляем макет…</div>}
      {problem&&<div className="render-problem" role="alert">{problem}<button className="link" onClick={()=>setAttempt(n=>n+1)}>Повторить</button></div>}
      <div style={{width:k*595,height:k*842,display:problem?"none":undefined}} className="paper" onMouseMove={e=>{e.currentTarget.style.cursor=locate(e)?"pointer":"default"}}
        onClick={e=>{const r=locate(e);if(r){setFull(false);onPick(r.si,r.ii)}}}>
        <div className="print" ref={mount} role="img" aria-label={labels[meal]+" на "+displayDate(model.date)}/>
        {region&&<div className="spot" style={{left:k*region.x-3,top:k*region.y-2,width:k*region.width+6,height:k*region.height+4}}/>}
      </div>
    </div>
    {result&&(result.issues[0]||result.compact)&&<div className="compact-info">{result.issues[0]||"Компактная вёрстка для всех позиций"}</div>}
  </section>;
}
export default function Editor(){
  const team=useSyncExternalStore(subscribe,teamSnapshot);
  useEffect(startTeam,[]);
  const [info,setInfo]=useState(loadSettings);
  const [model,setModel]=useState(()=>openMenu(initial));
  const uploadTheme=useRef(null);
  const [welcome,setWelcome]=useState(true);
  const [find,setFind]=useState("");
  const [searching,setSearching]=useState(false);
  const searchRef=useRef(null);
  const [meal,setMeal]=useState("breakfast");
  const [modal,setModal]=useState(null);
  const pendingWord=useRef(null);
  function flushWord(){
    const pending=pendingWord.current;
    pendingWord.current=null;
    if(!pending||!pending.history)return;
    const {item,original,history}=pending;
    if(item.title.trim()===original.title.trim()&&item.sub.trim()===original.sub.trim())return;
    try{
      logEdit(pending.date||model.date,pending.meal||meal,original,item);
      const delta=remember(correction(item.origin,item));
      if(delta){history.delta=delta;notify(isTeam?"Правка записана на устройстве": "Исправление сохранено в словаре")}
    }catch{notify("Меню изменено, но запись в словарь не сохранилась.","warn")}
  }
  useEffect(()=>{
    function hidden(){if(document.hidden)flushWord()}
    window.addEventListener("pagehide",flushWord);
    document.addEventListener("visibilitychange",hidden);
    return ()=>{window.removeEventListener("pagehide",flushWord);document.removeEventListener("visibilitychange",hidden)};
  },[]);
  async function openDictionary(){
    flushWord();
    try{const {catalog}=await import("../lib/importer.js");setModal({kind:"dictionary",catalog})}
    catch{notify("Не удалось открыть словарь. Обновите страницу.","warn")}
  }
  function originOf(item,si){
    // Старые черновики могут не содержать исходного имени из Excel.
    return item.origin===undefined?{key:dictKey(item.title+" "+item.sub),section:menu.sections[si].key}:item.origin;
  }
  const [flash,setFlash]=useState("");
  const [loaded,setLoaded]=useState(false);
  const [storage,setStorage]=useState("saved");
  const [savedTime,setSavedTime]=useState("");
  const lastWritten=useRef(null);
  const [reading,setReading]=useState(false);
  const [drop,setDrop]=useState(false);
  const [focus,setFocus]=useState("");
  const [collapsed,setCollapsed]=useState([]);
  const [popup,setPopup]=useState(null);
  const past=useRef([]),future=useRef([]),typing=useRef(null),drag=useRef(null);
  const upload=useRef(null),datePicker=useRef(null),scroll=useRef(null),lastFlash=useRef(null);
  const menu=model.menus[meal];
  const problems=issuesFor(menu);
  const checks=checksFor(menu);
  const notify=(message,kind="ok")=>{clearTimeout(lastFlash.current);setFlash({message,kind});lastFlash.current=setTimeout(()=>setFlash(""),4400)};
  function saveDraft(){
    if(model.example)return;
    try{
      const time=new Date();
      localStorage.setItem(storageKey,JSON.stringify({...model,savedAt:time.toISOString()}));
      lastWritten.current=model;
      setSavedTime(time.toLocaleTimeString("ru-RU",{hour:"2-digit",minute:"2-digit"}));
      setStorage("saved");
    }catch{setStorage("failed")}
  }
  useEffect(()=>{
    try{
      const stored=JSON.parse(localStorage.getItem(storageKey));
      if(stored?.menus&&!stored.example&&(stored.menus.lunch||stored.menus.breakfast)){
        const draft=openMenu(stored);
        normalizePortions(draft);
        Object.values(draft.menus).forEach(restoreChecks);
        lastWritten.current=draft;
        if(draft.savedAt)setSavedTime(new Date(draft.savedAt).toLocaleTimeString("ru-RU",{hour:"2-digit",minute:"2-digit"}));
        setModel(draft);setWelcome(false);setMeal(draft.menus.breakfast?"breakfast":"lunch");
        setStorage("saved");
      }
    }catch{setStorage("failed")}
    setLoaded(true);
  },[]);
  useEffect(()=>{
    if(!loaded||model.example)return;
    if(lastWritten.current===model){setStorage("saved");return}
    setStorage("saving");
    const timer=setTimeout(saveDraft,220);
    function flush(){
      if(lastWritten.current!==model){clearTimeout(timer);saveDraft()}
    }
    function onVisibility(){if(document.hidden)flush()}
    window.addEventListener("pagehide",flush);
    document.addEventListener("visibilitychange",onVisibility);
    return ()=>{
      clearTimeout(timer);
      window.removeEventListener("pagehide",flush);
      document.removeEventListener("visibilitychange",onVisibility);
    };
  },[model,loaded]);
  useEffect(()=>{
    if(storage!=="failed"||model.example)return;
    const warn=e=>{e.preventDefault();e.returnValue=""};
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[storage,model.example]);
  useEffect(()=>{
    function click(e){if(!e.target.closest(".row-actions"))setPopup(null)}
    function esc(e){if(e.key==="Escape")setPopup(null)}
    window.addEventListener("click",click);window.addEventListener("keydown",esc);
    return ()=>{window.removeEventListener("click",click);window.removeEventListener("keydown",esc)};
  },[]);
  function snapshot(next,field){
    if(!field||typing.current!==field){
      past.current=[...past.current.slice(-39),{model,meal}];
    }
    typing.current=field;future.current=[];
    setModel(next);
  }
  function edit(change,field){
    const next=structuredClone(model);
    change(next.menus[meal].sections,next.menus[meal]);
    // Пример остаётся демонстрационным до импорта собственной книги.
    snapshot(next,field);
  }
  function history(from,to){
    if(!from.current.length)return;
    flushWord();
    const last=from.current.pop();
    let delta;
    try{delta=replay(last.delta,from===past)}catch{notify("Не удалось обновить словарь","warn")}
    to.current.push({model,meal,delta});setModel(last.model);setMeal(last.meal);setFind('');
    setCollapsed([]);typing.current=null;setPopup(null);
  }
  function pick(si,ii,field='name'){
    setFind('');
    setCollapsed(c=>c.filter(i=>i!==si));
    requestAnimationFrame(()=>{
      const node=document.getElementById("item-"+si+"-"+ii+(field==="name"?"":"-"+field));
      node?.scrollIntoView({block:"center",behavior:"smooth"});node?.focus({preventScroll:true});
    });
  }
  function shift(from,to){
    if(!from||!to||(from.si===to.si&&from.ii===to.ii))return;
    edit(secs=>{
      const [item]=secs[from.si].items.splice(from.ii,1);
      secs[to.si].items.splice(to.ii,0,item);
    });
    setPopup(null);drag.current=null;
  }
  function confirmDish(check,fields){
    flushWord();
    const next=structuredClone(model);
    const target=next.menus[meal];
    try{
      const delta=applyCheck(target,check,fields);
      snapshot(next);
      past.current.at(-1).delta=delta;
      const item=target.sections[check.si].items[check.ii];
      if(fields)logEdit(model.date,meal,check.item,item);
      else record("Подтверждение",{date:model.date,meal:labels[meal],section:item.origin.section,source:item.origin.key,after:[item.title,item.sub].filter(Boolean).join(" ")});
      setModal(null);
      if(!isTeam)notify("Сохранено в личном словаре");
      else{
        notify("Правка сохранена на устройстве. Синхронизируем…");
        syncNow().then(()=>{
          const {phase}=teamSnapshot();
          if(phase==="ready")notify("Сохранено в общем словаре");
          else notify("Правка сохранена на устройстве. "+messages[phase],"warn");
        });
      }
    }catch(e){
      const message=e.name==="Error"?e.message:"Не удалось сохранить запись в словаре.";
      if(fields)return message;
      notify(message,"warn");
    }
  }
  function saveItem(item,si){
    item.origin=modal.item?originOf(modal.item,modal.si):null;
    edit(secs=>{
      if(modal.item&&si===modal.si)secs[si].items[modal.ii]=item;
      else{
        if(modal.item)secs[modal.si].items.splice(modal.ii,1);
        secs[si].items.push(item);
      }
    });
    if(modal.item&&!model.example&&si===modal.si){
      pendingWord.current={item,original:modal.item,history:past.current.at(-1)};
      flushWord();
    }
    setCollapsed(c=>c.filter(i=>i!==si));setModal(null);
  }
  function accept(next){
    logMenu(next,issuesFor);
    if(!model.example)snapshot(next);else{setModel(next);past.current=[];future.current=[]}
    setWelcome(false);setFind("");setSearching(false);setMeal(next.menus.breakfast?"breakfast":"lunch");
    setCollapsed([]);setModal(null);if(scroll.current)scroll.current.scrollTop=0;
    const total=Object.values(next.menus).reduce((n,m)=>n+count(m),0);
    const warnings=Object.values(next.menus).some(m=>m.warnings.length||issuesFor(m).length);
    notify("Загружено "+total+" "+(total%10===1&&total%100!==11?"блюдо":total%10>=2&&total%10<=4&&(total%100<12||total%100>14)?"блюда":"блюд")+(warnings?". Проверьте выделенные позиции.":""),warnings?"warn":"ok");
  }
  function chooseTheme(theme){
    if(model.example||reading)uploadTheme.current=theme;
    if(model.example)setModel({...model,theme});
    else snapshot({...model,theme});
  }
  async function importFile(f){
    if(!f||reading)return;
    // У каждой новой книги свой выбор. Учитываем переключатель на стартовом экране.
    if(!model.example)uploadTheme.current=null;
    setReading(true);
    try{
      if(!/\.xlsx$/i.test(f.name))throw Error("Нужна книга Excel в формате .xlsx.");
      if(f.size>12*1024*1024)throw Error("Книга больше 12 МБ. Оставьте в ней только листы меню.");
      const {importMenu}=await import("../lib/importer.js");
      flushWord();
      let user;
      await syncNow();
      try{user=readDictionary().user}catch{/* Покажем предупреждение рядом с результатом импорта. */}
      const parsed=await importMenu(await f.arrayBuffer(),user);
      if(isTeam&&teamSnapshot().phase!=="ready")for(const m of Object.values(parsed.menus))
        m.warnings.push("Общий словарь не синхронизирован. Использованы доступные на устройстве правила.");
      if(!user)for(const m of Object.values(parsed.menus))m.warnings.push("Личный словарь недоступен. Использованы встроенные правила.");
      const next=normalizePortions({...parsed,theme:uploadTheme.current??defaultTheme(),filename:f.name,example:false});
      if(!model.example)setModal({kind:"replace",next});
      else accept(next);
    }catch(e){record("Ошибка загрузки",{message:errorMessage(e)});setModal({kind:"error",message:errorMessage(e)})}
    finally{setReading(false)}
  }
  function forget(){
    try { localStorage.removeItem(storageKey) }
    catch {notify("Не удалось удалить черновик. Очистите данные сайта в настройках браузера.","warn");return}
    past.current=[];future.current=[];typing.current=null;setCollapsed([]);setFind("");setSearching(false);
    uploadTheme.current=null;
    setModel(openMenu(initial));setMeal("breakfast");setWelcome(true);setModal(null);setFlash("");
  }
  const close=()=>setModal(null);
  const choose=key=>{setFind("");setMeal(key);setCollapsed([]);setPopup(null);scroll.current.scrollTop=0};
  const locate=key=>{
    if(!model.date){requestAnimationFrame(()=>{try{datePicker.current.showPicker()}catch{datePicker.current?.previousElementSibling?.focus()}});return}
    choose(key);
    const problem=issuesFor(model.menus[key])[0];
    if(problem)pick(problem.si,problem.ii,problem.field);
    else if(!count(model.menus[key]))setModal({kind:"item",si:0});
  };
  useEffect(()=>{
    function shortcuts(e){
      if(modal||welcome||!(e.metaKey||e.ctrlKey)||e.altKey)return;
      if(e.code==="KeyF"){
        e.preventDefault();setSearching(true);requestAnimationFrame(()=>searchRef.current?.select());
      }
      if(e.target.matches("input,textarea,select"))return;
      if(e.code==="KeyZ"){
        e.preventDefault();
        if(e.shiftKey)history(future,past);else history(past,future);
      }
    }
    window.addEventListener("keydown",shortcuts);
    return ()=>window.removeEventListener("keydown",shortcuts);
  });
  const match=item=>[item.title,item.sub].join(" ").toLowerCase().replace(/ё/g,"е").includes(find.trim().toLowerCase().replace(/ё/g,"е"));
  const fileDrag=e=>Array.from(e.dataTransfer.types).includes("Files");
  return <main onDragOver={e=>{if(fileDrag(e)){e.preventDefault();if(!modal)setDrop(true)}}}
    onDragLeave={e=>{if(!e.relatedTarget)setDrop(false)}}
    onDrop={e=>{if(fileDrag(e)){e.preventDefault();setDrop(false);if(!modal)importFile(e.dataTransfer.files[0])}}}>
    <header className="appbar">
      <div className="brand"><img src="./wordmark.svg" alt="Чемпион"/></div>
      <span className="rule"/><h1>Редактор меню</h1>
      <div className="actions">
        <input type="file" ref={upload} hidden accept=".xlsx" onChange={e=>{importFile(e.target.files[0]);e.target.value=""}}/>
        <button className="btn info-open" disabled={reading} onClick={openDictionary} title={isTeam?"Общий словарь · "+messages[team.phase]:"Словарь"} aria-label="Словарь"><BookOpen/><span>{isTeam?"Общий словарь":"Словарь"}</span>{isTeam&&<i className={"team-light "+team.phase} aria-label={messages[team.phase]}/>} </button>
        <button className="btn info-open" disabled={reading} onClick={()=>setModal({kind:"settings"})} title="Шапка и подвал" aria-label="Шапка и подвал"><PanelTop/><span>Шапка и подвал</span></button>
        {!welcome&&<>
        <button className="btn upload" disabled={reading} onClick={()=>upload.current.click()}>{reading?<><LoaderCircle className="spinner"/>Читаю файл…</>:<><Upload/>Загрузить Excel</>}</button>
        <span className="rule"/>
        <button className="btn" disabled={model.example||reading} title={model.example?"Для письма загрузите свой Excel":undefined} onClick={()=>setModal({kind:"send"})}>{mailURL?<><Send/>Отправить</>:<><Mail/>Подготовить письмо</>}</button>
        <button className="btn primary" disabled={reading} onClick={()=>setModal({kind:"download"})}><Download/>Скачать</button>
        </>}
      </div>
    </header>
    {welcome?<Welcome info={info} theme={model.theme} setTheme={chooseTheme} open={()=>upload.current.click()} reading={reading}/>:<div className="workspace">
      <section className="editor" aria-label="Состав меню">
        <div className="edit-head">
          <div className="edit-title">
            <div className="date-box">
              <button className="date" title="Изменить дату меню" onClick={()=>{
                const input=datePicker.current;
                try{input.showPicker()}catch{input.focus();input.click()}
              }}><CalendarDays/>{displayDate(model.date)}<ChevronDown size={17}/></button>
              <input type="date" tabIndex={-1} ref={datePicker} aria-label="Дата меню" min="2000-01-01" max="2100-12-31" value={model.date} onChange={e=>{if(e.target.value&&e.target.validity.valid)snapshot({...model,date:e.target.value})}}/>
            </div>
            <div className="undo">
              <IconButton title="Поиск по блюдам (Ctrl / ⌘ + F)" onClick={()=>{setSearching(!searching);setFind("");requestAnimationFrame(()=>searchRef.current?.focus())}}><Search/></IconButton>
              <IconButton title="Отменить правку" disabled={!past.current.length} onClick={()=>history(past,future)}><Undo2/></IconButton>
              <IconButton title="Повторить правку" disabled={!future.current.length} onClick={()=>history(future,past)}><Redo2/></IconButton>
            </div>
          </div>
          <div className="tabs" role="tablist">{Object.keys(labels).filter(k=>model.menus[k]).map(k=><button key={k} role="tab" aria-selected={meal===k} onClick={()=>choose(k)}>
            {k==="breakfast"?<Sunrise/>:<Sun/>}{labels[k]}<span>{count(model.menus[k])}</span>{(issuesFor(model.menus[k]).length>0||model.menus[k].warnings.length>0)&&<AlertCircle className="warn-icon" aria-label="Есть замечания"/>}
          </button>)}</div>
        </div>
        {searching&&<div className="search"><Search/><input ref={searchRef} placeholder={"Найти блюдо · "+labels[meal]} value={find} onChange={e=>{setFind(e.target.value);scroll.current.scrollTop=0}} onKeyDown={e=>{if(e.key==="Escape"){setSearching(false);setFind("")}}}/><IconButton title="Закрыть поиск" onClick={()=>{setSearching(false);setFind("")}}><X/></IconButton></div>}
        {!model.date&&<button className="issue-banner" onClick={()=>locate(meal)}><CalendarDays/><span>В книге не найдена общая дата</span><strong>Выбрать дату</strong></button>}
        {problems.length>0&&<button className="issue-banner" onClick={()=>locate(meal)}><AlertCircle/><span>{problems[0].message}</span><strong>Исправить{problems.length>1?" ("+problems.length+")":""}</strong></button>}
        <div className="cols table-head"><span/> <span>Название блюда</span><span>Порция</span><span>Цена, ₽</span></div>
        <div ref={scroll} className="scroll" role="tabpanel" aria-label={labels[meal]}>
          
          {checks.length>0&&<details className="review" open={checks.length<3}>
            <summary><AlertCircle/>Проверьте данные из Excel · {checks.length}</summary>
            {checks.map((check,i)=><div className="review-item" key={i}>
              <p>{check.text}</p>
              {check.item&&!model.example&&<div className="review-actions">
                <button className="btn" disabled={reading} onClick={()=>confirmDish(check)}><Check/>Верно</button>
                <button className="link" disabled={reading} onClick={()=>setModal({kind:"fixDish",check})}><SquarePen/>Исправить</button>
              </div>}
            </div>)}
          </details>}
          {find&&!menu.sections.some(s=>s.items.some(match))&&<p className="helper no-match">В этом меню ничего не найдено.</p>}
          {menu.sections.map((s,si)=><section key={si} className="section" hidden={!!find&&!s.items.some(match)&&!focus.startsWith(si+'-')}>
            <div className="section-head">
              <button aria-expanded={!collapsed.includes(si)} onClick={()=>setCollapsed(c=>c.includes(si)?c.filter(i=>i!==si):[...c,si])}>
                {collapsed.includes(si)?<ChevronRight/>:<ChevronDown/>}<h2>{s.title}</h2><span>{s.items.length}</span>
              </button>
              <IconButton title={"Добавить в раздел «"+s.title+"»"} onClick={()=>setModal({kind:"item",si})}><Plus/></IconButton>
            </div>
            {!collapsed.includes(si)&&s.items.map((item,ii)=>{
              if(!match(item)&&focus!==si+'-'+ii)return null;
              const id=si+"-"+ii;
              const update=(attr,value,index=null)=>{
                let changed;
                edit(secs=>{
                  const target=secs[si].items[ii];
                  (index===null?target:target.rows[index])[attr]=value;
                  if(index===null&&!model.example){
                    target.origin=originOf(item,si);
                    changed=target;
                  }
                },id+attr+index);
                if(changed)pendingWord.current={date:model.date,meal,item:changed,original:pendingWord.current?.original||item,history:past.current.at(-1)};
              };
              const editItem=()=>{setPopup(null);setModal({kind:"item",item,si,ii})};
              return <div className="dish cols" key={id}
                onFocus={()=>setFocus(id)} onBlur={()=>{flushWord();typing.current=null;setFocus("")}}
                onDragOver={e=>{if(drag.current){e.preventDefault();e.currentTarget.classList.add("target")}}}
                onDragLeave={e=>e.currentTarget.classList.remove("target")}
                onDrop={e=>{e.currentTarget.classList.remove("target");if(drag.current){e.preventDefault();shift(drag.current,{si,ii})}}}>
                <div className="handle" draggable onDragStart={e=>{drag.current={si,ii};e.dataTransfer.setData("text/plain",item.title);e.dataTransfer.effectAllowed="move"}}
                  onDragEnd={()=>{drag.current=null;document.querySelectorAll(".target").forEach(el=>el.classList.remove("target"))}} title="Перетащить блюдо"><GripVertical/></div>
                <div className="dish-name">
                  <AutoText aria-invalid={!item.title.trim()} aria-label="Название блюда" id={"item-"+id} className="name-input" maxLength={220} value={item.title} onChange={v=>update("title",v)}/>
                  {(!!item.sub||focus===id)&&<AutoText placeholder="Описание" aria-label="Описание" className="sub-input" value={item.sub} maxLength={320} onChange={v=>update("sub",v)}/>}
                </div>
                {["weight","price"].map(field=><div className={"amount "+field} key={field}>
                  {item.rows.map((r,i)=><input key={i} id={"item-"+id+"-"+field+"-"+i} aria-label={(field==="weight"?"Порция":"Цена")+" · "+item.title} maxLength={field==="weight"?32:14} value={r[field]} aria-invalid={field==="price"?!monetary(r.price):!r.weight.trim()} onChange={e=>update(field,field==="weight"?portionValue(e):e.target.value,i)}/>)}
                </div>)}
                <div className="row-actions">
                  <IconButton title={"Действия · "+item.title} onClick={e=>{const b=e.currentTarget.getBoundingClientRect();setPopup(popup?.id===id?null:{id,x:b.right,y:b.bottom+3,up:b.bottom>window.innerHeight-242})}}><Ellipsis/></IconButton>
                  {popup?.id===id&&<div className="popup" style={{right:window.innerWidth-popup.x,top:popup.up?undefined:popup.y,bottom:popup.up?window.innerHeight-popup.y+40:undefined}}>
                    <button onClick={editItem}><SquarePen/>Изменить</button>
                    <button onClick={()=>{edit(a=>a[si].items.splice(ii+1,0,{...structuredClone(item),origin:null}));setPopup(null)}}><Copy/>Дублировать</button>
                    <button disabled={!ii} onClick={()=>shift({si,ii},{si,ii:ii-1})}><ArrowUp/>Выше</button>
                    <button disabled={ii===s.items.length-1} onClick={()=>shift({si,ii},{si,ii:ii+1})}><ArrowDown/>Ниже</button>
                    <button className="danger" onClick={()=>{edit((a,m)=>{
                        const [removed]=a[si].items.splice(ii,1);
                        if(removed.origin?.checks)m.warnings=m.warnings.filter(x=>!removed.origin.checks.includes(x));
                      });setPopup(null);notify("Позиция удалена. Отменить можно кнопкой над списком.")}}><Trash2/>Удалить</button>
                  </div>}
                </div>
              </div>
            })}
          </section>)}
        </div>
        <div className="status">
          <FileSpreadsheet className="source-icon"/><span className="source-name" title={model.filename}>{model.filename}</span>
          <SaveState state={storage} at={savedTime} retry={saveDraft}/>
          <IconButton title="Удалить черновик с этого устройства" onClick={()=>setModal({kind:"forget"})}><Trash2/></IconButton>
        </div>
      </section>
      <Preview openSpacing={()=>setModal({kind:"spacing"})} info={info} model={model} meal={meal} change={chooseTheme} onPick={pick} selected={focus}/>
    </div>}

    {modal?.kind==="dictionary"&&<Dictionary catalog={modal.catalog} Dialog={Dialog} close={close}/>}
    {modal?.kind==="spacing"&&<MenuSpacing meal={meal} Dialog={Dialog} info={info} model={model} close={close}
      save={next=>{setInfo(next);close();notify(meal==="breakfast"?"Отступы завтрака сохранены":"Отступы обеда сохранены")}}/>}
    {modal?.kind==="settings"&&<MenuSettings Dialog={Dialog} value={info} initialMeal={meal} theme={model.theme} date={model.date} close={close} save={next=>{setInfo(next);close();notify("Шапка и подвал обновлены")}}/>}
    {modal?.kind==="fixDish"&&<FixDish check={modal.check} save={confirmDish} close={close}/>}
    {modal?.kind==="item"&&<EntryEditor params={modal} menus={menu} close={close} save={saveItem}/>}
    {["download","send"].includes(modal?.kind)&&<Output info={info} mode={modal.kind} model={model} active={meal} close={close} notify={notify} locate={locate}/>}
    {modal?.kind==="forget"&&<Dialog title="Удалить черновик?" close={close}>
      <p>Все правки меню за {displayDate(model.date)} будут удалены из этого браузера. Исходный Excel и скачанные файлы останутся на компьютере.</p>
      <div className="bottom"><button className="btn" onClick={close}>Отмена</button><button className="btn primary" onClick={forget}>Удалить черновик</button></div>
    </Dialog>}
    {modal?.kind==="replace"&&<Dialog title="Заменить текущее меню?" close={close}>
      <div className="comparison"><div>Сейчас<Summary model={model}/></div><div>Из Excel<Summary model={modal.next}/></div></div>
      <p className="helper">Файл «{modal.next.filename}». Текущее меню можно вернуть кнопкой отмены до перезагрузки страницы.</p>
      <div className="bottom"><button className="btn" onClick={close}>Отмена</button><button className="btn primary" onClick={()=>accept(modal.next)}>Заменить</button></div>
    </Dialog>}
    {modal?.kind==="error"&&<Dialog title="Не получилось загрузить меню" close={close}><p>{modal.message}</p><div className="bottom"><button className="btn" onClick={close}>Закрыть</button><button className="btn primary" onClick={()=>upload.current.click()}>Выбрать другой файл</button></div></Dialog>}
    {drop&&<div className="dropmask"><div><Upload/>Отпустите файл Excel, чтобы загрузить меню</div></div>}
    {flash&&<div className={"toast "+flash.kind} role="status">{flash.kind==="warn"?<AlertCircle/>:<CircleCheck/>}{flash.message}<IconButton title="Скрыть" onClick={()=>setFlash("")}><X/></IconButton></div>}
  </main>;
}