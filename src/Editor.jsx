import LeaveMenu from "./ArchiveDialog.jsx";
import {saveArchive,archiveProblem,openDay,versionsOf,readPage,listArchive} from "../lib/menu-archive.js";
import {MailSettings} from "./PrintMail.jsx";
import {configured,readMail,submitPrint} from "../lib/print-mail.js";
import Version from "./Version.jsx";
import MenuDate from "./MenuDate.jsx";
import {checksFor,applyCheck,restoreChecks} from "../lib/approvals.js";
import {dishesFor} from "../lib/catalog.js";
import {logMenu,logEdit,record} from "../lib/journal.js";
import {isTeam,messages,snapshot as teamSnapshot,startTeam,syncNow} from "../lib/team.js";

import {useState,useRef,useEffect,useLayoutEffect} from "react";
import {
  Upload,Download,Plus,Minus,ChevronDown,CalendarDays,Check,
  Settings,GripVertical,Ellipsis,Maximize2,Minimize2,CircleCheck,LoaderCircle,FileSpreadsheet,
  X,Trash2,SquarePen,
  Snowflake,ChevronRight,ArrowUp,ArrowDown,Mail,Copy,AlertCircle,Search,PanelTop,BookOpen
} from "lucide-react";
import {cleanPortion,normalizePortions} from "../lib/portions.js";
import Dictionary from "./Dictionary.jsx";
import {readDictionary,correction,remember,replay,dictKey} from "../lib/dictionary.js";
import Dropdown,{positionList} from "./Dropdown.jsx";
import Snowfall from "./Snowfall.jsx";
import MenuSettings from "./MenuSettings.jsx";
import {loadSettings} from "../lib/stationery.js";
import initial from "./example.js";
import {defaultTheme,openMenu} from "../lib/season.js";
import {renderMenu} from "../lib/menu-render.js";
import {makeFiles,makeDraft,jpgName} from "../lib/exports.js";

const labels={breakfast:"Завтрак",lunch:"Обед"};
const themes={regular:"Обычное",holiday:"Новогоднее"};
const storageKey=isTeam?"champion.menu.staff.v1":"champion.menu.github.v2";
const editingKey=storageKey+".byDate";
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
const limits={title:44,sub:64,weight:16,price:8};
function EntryEditor({params,menus,meal,model,info,close,save}){
  const [item,setItem]=useState(()=>structuredClone(params.item||blankItem()));
  const [section,setSection]=useState(params.si);
  const [choices,setChoices]=useState([]);
  const [suggest,setSuggest]=useState(false);
  const [active,setActive]=useState(-1);
  const [problem,setProblem]=useState("");
  const [hint,setHint]=useState("");
  const [busy,setBusy]=useState(false);
  const subtitle=useRef(null),rows=useRef(null),names=useRef(null);
  const original=params.item||blankItem();
  useEffect(()=>{
    if(params.item)return;
    let current=true;
    import("../lib/importer.js").then(({catalog})=>{
      if(current)setChoices(dishesFor(catalog,readDictionary().user));
    }).catch(()=>{ /* Manual entry is always available. */ });
    return ()=>{current=false};
  },[params.item]);
  const key=dictKey(item.title);
  const options=suggest&&key.length>=3?choices.filter(d=>
    (d.scope===menus.sections[section].key||d.scope==="*")&&dictKey(d.title).includes(key)&&
    d.title.length<=limits.title&&d.sub.length<=limits.sub&&
    (d.title!==item.title||d.sub!==item.sub)).slice(0,4):[];
  useLayoutEffect(()=>{
    const list=names.current;
    if(list)return positionList(list,list.parentElement);
  },[options.length,item.rows.length,problem,hint,key]);
  useLayoutEffect(()=>{
    if(active>=0)names.current?.children[active]?.scrollIntoView({block:"nearest"});
  },[active]);
  function select(d){
    setItem({...item,title:d.title,sub:d.sub});setProblem("");setSuggest(false);setActive(-1);
    subtitle.current?.focus();
  }
  function navigate(e){
    if(!options.length)return;
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){
      e.preventDefault();setActive(e.key==="ArrowDown"?(active+1)%options.length:active<=0?options.length-1:active-1)
    }else if(e.key==="Enter"&&options[active]){
      e.preventDefault();select(options[active])
    }else if(e.key==="Escape"){e.preventDefault();e.stopPropagation();setSuggest(false)}
  }
  function change(i,field,value){
    setProblem("");setItem({...item,rows:item.rows.map((r,n)=>i===n?{...r,[field]:value}:r)});
  }
  function addRow(){
    setItem({...item,rows:[...item.rows,{price:"",weight:""}]});
    requestAnimationFrame(()=>rows.current?.querySelector(".portion-row:last-child input")?.focus());
  }
  function fieldLimit(field,i){
    return Math.max(limits[field],(i==null?original[field]:original.rows[i]?.[field])?.length||0);
  }
  function checkPaste(e){
    const input=e.target;
    if(input.maxLength>0&&input.value.length-(input.selectionEnd-input.selectionStart)+e.clipboardData.getData("text").length>input.maxLength){
      e.preventDefault();setProblem("Текст не вставлен. В этом поле помещается до "+input.maxLength+" символов.");
    }
  }
  // Reuse the actual typesetter, including the narrow columns in the add-ons panel.
  async function inspect(quality){
    const draft=structuredClone(menus);
    if(params.item)draft.sections[params.si].items.splice(params.ii,1);
    const entries=draft.sections[section].items;
    const ii=params.item&&section===params.si?params.ii:entries.length;
    entries.splice(ii,0,{...item,title:item.title.trim(),sub:item.sub.trim()});
    const page=await renderMenu(draft,meal,model.date,model.theme,quality,info);
    return page.hit.find(h=>h.si===section&&h.ii===ii);
  }
  useEffect(()=>{
    let live=true;
    setHint("");
    if(!item.title.trim())return;
    const timer=setTimeout(async()=>{
      try{
        const hit=await inspect(1);
        if(!live||!hit)return;
        if(hit.narrow) setHint("Сократите порцию или цену, чтобы они поместились в строку.");
        else if(hit.titleLines>1||hit.subLines>1)setHint((hit.titleLines>1?"Заголовок":"Подзаголовок")+" займёт несколько строк в меню.");
      }catch(e){if(live)setHint(errorMessage(e))}
    },220);
    return ()=>{live=false;clearTimeout(timer)};
  },[item,section]);
  async function submit(e){
    e.preventDefault();
    if(busy)return;
    if(!item.title.trim())return setProblem("Введите заголовок блюда.");
    if(item.rows.some(r=>!monetary(r.price)||!r.weight.trim()))return setProblem("Укажите порцию и цену числом.");
    setBusy(true);
    try{
      const hit=await inspect(3);
      if(!hit||hit.narrow)throw Error("Позиция не помещается. Сократите текст порции или цену.");
      save({...item,title:item.title.trim(),sub:item.sub.trim(),rows:item.rows.map(r=>({...r,weight:r.weight.trim(),price:r.price.trim()}))},section);
    }catch(e){setProblem(errorMessage(e));setBusy(false)}
  }
  const titleLimit=fieldLimit("title"),subLimit=fieldLimit("sub");
  return <Dialog title={params.item?"Изменить позицию":"Добавить позицию"} close={close} busy={busy}>
    <form onSubmit={submit} onPaste={checkPaste} className="form entry">
      <div className="field-block">Раздел
        <Dropdown label="Раздел" value={section} options={menus.sections.map((s,i)=>({value:i,label:s.title}))}
          onChange={i=>{setSection(i);setProblem("");setSuggest(false)}}/>
      </div>
      <div className="entry-grid">
        <div className="field-block">
          <span>Блюдо</span>
          <div className="entry-text">
            <input className="entry-title" placeholder="Заголовок блюда" aria-label="Заголовок блюда"
              autoFocus autoComplete="off" required maxLength={titleLimit} value={item.title.replace(/[\r\n]+/g," ")}
              role="combobox" aria-autocomplete="list" aria-expanded={!!options.length}
              aria-controls={options.length?"name-options":undefined} aria-activedescendant={options[active]?"name-choice-"+active:undefined}
              onKeyDown={navigate} onBlur={()=>setSuggest(false)}
              onChange={e=>{setProblem("");setSuggest(!item.sub);setActive(-1);setItem({...item,title:e.target.value})}}/>
            <input className="entry-sub" ref={subtitle} placeholder="Подзаголовок или состав" aria-label="Подзаголовок блюда"
              autoComplete="off" maxLength={subLimit} value={item.sub.replace(/[\r\n]+/g," ")}
              onChange={e=>{setProblem("");setItem({...item,sub:e.target.value})}}/>
            {!!options.length&&<div className="name-options" ref={names} role="listbox" id="name-options" aria-label="Подходящие блюда">
              {options.map((d,i)=><button role="option" type="button" key={d.id} id={"name-choice-"+i} tabIndex={-1}
                aria-selected={active===i} onMouseDown={e=>e.preventDefault()} onClick={()=>select(d)}>
                <span>{d.title}{d.sub&&<small>{d.sub}</small>}</span>
              </button>)}
            </div>}
          </div>
          {(item.title.length>=titleLimit-6||item.sub.length>=subLimit-6)&&<small className="counts">
            {item.title.length>=titleLimit-6?"Заголовок · "+item.title.length+" / "+titleLimit:"Подзаголовок · "+item.sub.length+" / "+subLimit}
          </small>}
        </div>
        <div className="portion-stack">
          <div className="portion-head"><span>Порция</span><span>Цена, ₽</span></div>
          <div className="portion-rows" ref={rows}>
            {item.rows.map((r,i)=><div className="portion-row" key={i}>
              <input aria-label="Порция" placeholder="200 г" required maxLength={fieldLimit("weight",i)} value={r.weight} onChange={e=>change(i,"weight",portionValue(e))}/>
              <input aria-label="Цена, ₽" placeholder="150" required maxLength={fieldLimit("price",i)} inputMode="decimal" value={r.price} onChange={e=>change(i,"price",e.target.value)}/>
              {item.rows.length>1&&<IconButton type="button" title="Удалить порцию" onClick={()=>setItem({...item,rows:item.rows.filter((_,n)=>n!==i)})}><Trash2/></IconButton>}
            </div>)}
          </div>
          <button type="button" className="link" title="Добавить ещё одну порцию" onClick={addRow}><Plus/>Добавить ещё</button>
        </div>
      </div>
      {problem?<p className="error" role="alert">{problem}</p>:hint&&<small role="status" className="entry-hint">{hint}</small>}
      <div className="bottom"><button type="button" className="btn" disabled={busy} onClick={close}>Отмена</button><button className="btn primary" disabled={busy}>{params.item?"Сохранить":"Добавить"}</button></div>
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
        <p>Загрузите расчёт из Excel. Проверьте блюда и цены, затем сохраните готовое меню в JPG.</p>
        <button className="upload-card" aria-busy={reading} onClick={open} disabled={reading}>
          <span className="xlsx">{reading?<LoaderCircle className="spinner"/>:<FileSpreadsheet/>}</span>
          <strong>{reading?"Читаю файл…":"Перетащите файл Excel сюда"}</strong>
          <span className="subtle">Формат .xlsx, до 12 МБ</span>
          <span className="btn primary">{reading?"Обрабатываем меню…":<><Upload/>Выбрать файл</>}</span>
        </button>
      </div>
    </div>
    <div className="showcase">
      {theme==="holiday"&&<Snowfall/>}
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
function FixDish({check,save,close}){
  const [title,setTitle]=useState(check.item.title);
  const [sub,setSub]=useState(check.item.sub);
  const [error,setError]=useState("");
  return <Dialog title="Исправить блюдо" close={close}>
    <form className="form" onSubmit={e=>{e.preventDefault();setError(save(check,{title,sub})||"")}}>
      <p className="muted">В Excel — {check.item.origin.raw}</p>
      <label>Название в меню<input required autoFocus maxLength={220} value={title} onChange={e=>setTitle(e.target.value)}/></label>
      <label>Описание<textarea maxLength={320} value={sub} onChange={e=>setSub(e.target.value)}/></label>
      <small>Исправление сохранится в {isTeam?"архиве всех блюд":"личном словаре"} для этого раздела.</small>
      {error&&<p role="alert" className="error">{error}</p>}
      <div className="bottom"><button type="button" className="btn" onClick={close}>Отмена</button>
        <button className="btn primary" disabled={!title.trim()}>Сохранить</button></div>
    </form>
  </Dialog>
}
async function renderFiles(model,info,types){
  const issue=validation(model,types);
  if(issue)throw Error(issue);
  const pages=[];
  for(const type of types){
    const page=await renderMenu(model.menus[type],type,model.date,model.menus[type].theme??model.theme,3,model.menus[type].info??info);
    if(page.issues.length)throw Error(labels[type]+". "+page.issues[0]);
    pages.push(page);
  }
  return makeFiles(pages,"jpg",model.date);
}

function Output({info,model,close,notify,locate,archiveFiles}){
  const meals=Object.keys(labels).filter(k=>model.menus[k]);
  const [chosen,setChosen]=useState(meals);
  const format="jpg";
  const [busy,setBusy]=useState(false);
  const [problem,setProblem]=useState("");
  const [archived,setArchived]=useState("");
  const [jpg,setJpg]=useState(null);
  const [requested,setRequested]=useState([]);
  const types=meals.filter(k=>chosen.includes(k));
  const issueType=types.find(k=>issuesFor(model.menus[k]).length);
  const warning=types.length?validation(model,types):"";
  async function start(){
    if(busy||!types.length||warning)return;
    setBusy(true);setProblem("");
    try{
      const files=await renderFiles(model,info,types);
      if(!model.example)record("Выгрузка",{date:model.date,meal:types.map(k=>labels[k]).join(", "),message:"Подготовлено · "+format.toUpperCase(),theme:model.theme});
      if(isTeam&&!model.example){
        setArchived("Сохраняем в общий архив…");
        archiveFiles(types).then(ok=>setArchived(ok?"Сохранено в общем архиве":"Копия не сохранена. Скачайте меню ещё раз после восстановления связи."));
      }
      if(files.length>1){
        files.forEach(download);
        setJpg(files);
        return;
      }else{
        download(files[0]);
        notify("Готов файл «"+files[0].name+"»");
      }
      close();
    }catch(e){setProblem(errorMessage(e))}
    finally{setBusy(false)}
  }
  return <Dialog busy={busy} title="Скачать меню" close={close}>
    {jpg?<div className="form">{archived&&<p role="status">{archived}</p>}<p>Если браузер заблокировал загрузку, скачайте недостающий файл отдельно.</p>{jpg.map(f=><button key={f.name} onClick={()=>{download(f);setRequested(prev=>[...new Set([...prev,f.name])])}} className="btn">{requested.includes(f.name)?<CircleCheck className="download-check"/>:<Download/>}{f.name}</button>)}<div className="bottom"><button className="btn" onClick={close}>Закрыть</button></div></div>:
    <div className="form">
      <div className="muted">{displayDate(model.date)} · {themes[model.theme]} оформление</div>
      {isTeam&&<p className="helper">Выбранные страницы сохранятся в общем архиве меню.</p>}
      <fieldset disabled={busy} className="export-meals"><legend>Файлы JPG</legend>
        {meals.map(k=><label className="option" key={k}>
          <input type="checkbox" checked={chosen.includes(k)} onChange={e=>setChosen(e.target.checked?[...chosen,k]:chosen.filter(n=>n!==k))}/>
          {model.date?jpgName(k,model.date):labels[k]}
        </label>)}
      </fieldset>
      {!chosen.length&&<div role="status" className="notice">Выберите завтрак или обед.</div>}
      {warning?<div className="error" role="alert">{warning} <button className="link" onClick={()=>{close();locate(issueType||types[0])}}>Исправить</button></div>:problem&&<p className="error" role="alert">{problem}</p>}
      <div className="bottom">
        <button className="btn" disabled={busy} onClick={close}>Отмена</button>
        <button className="btn primary" disabled={busy||!chosen.length||!!warning} onClick={()=>start()}>
          {busy?<><LoaderCircle className="spinner"/>Подготовка…</>:<><Download/>Скачать</>}
        </button>
      </div>
    </div>}
  </Dialog>
}
function Preview({info,model,meal,change,onPick,selected}){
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
    const escape=e=>{if(e.key==="Escape"&&full){setFull(false);setZoom(0)}};
    document.addEventListener("keydown",escape);
    return ()=>document.removeEventListener("keydown",escape);
  },[full]);
  const region=result?.hit.find(r=>selected===r.si+"-"+r.ii);
  const locate=e=>{
    const b=mount.current.getBoundingClientRect();
    const x=(e.clientX-b.left)/b.width*595,y=(e.clientY-b.top)/b.height*842;
    return result?.hit.find(r=>x>=r.x&&x<r.x+r.width&&y>=r.y&&y<r.y+r.height);
  };
  return <section className={"preview"+(full?" full":"")} aria-label="Предпросмотр">
    {model.theme==="holiday"&&<Snowfall/>}
    <div className="preview-tools">
      <ThemeSwitch theme={model.theme} change={change}/>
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
  useEffect(startTeam,[]);
  const [preferences,setInfo]=useState(loadSettings);
  const [model,setModel]=useState(()=>openMenu(initial));
  const uploadTheme=useRef(null);
  const [welcome,setWelcome]=useState(true);
  const [find,setFind]=useState("");
  const [searching,setSearching]=useState(false);
  const searchRef=useRef(null);
  const [meal,setMeal]=useState("breakfast");
  const [modal,setModal]=useState(null);
  const original=useRef(null);
  const [switching,setSwitching]=useState(false);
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
    catch{notify(isTeam?"Не удалось открыть архив всех блюд. Обновите страницу.":"Не удалось открыть словарь. Обновите страницу.","warn")}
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
  const past=useRef([]),future=useRef([]),typing=useRef(null),drag=useRef(null);
  const upload=useRef(null),datePicker=useRef(null),scroll=useRef(null),lastFlash=useRef(null);
  const menu=model.menus[meal];
  const info=menu.info??preferences;
  const current=menu.theme?{...model,theme:menu.theme}:model;
  const versions=versionsOf(model.versions||[],model.date,meal);
  const problems=issuesFor(menu);
  const checks=checksFor(menu);
  const notify=(message,kind="ok")=>{clearTimeout(lastFlash.current);setFlash({message,kind});lastFlash.current=setTimeout(()=>setFlash(""),4400)};
  function saveDraft(){
    if(model.example)return;
    try{
      const time=new Date();
      localStorage.setItem(model.archived?editingKey:storageKey,JSON.stringify({...model,savedAt:time.toISOString()}));
      lastWritten.current=model;
      setSavedTime(time.toLocaleTimeString("ru-RU",{hour:"2-digit",minute:"2-digit"}));
      setStorage("saved");
    }catch{setStorage("failed")}
  }
  useEffect(()=>{
    try{
      const primary=JSON.parse(localStorage.getItem(storageKey));
      const working=isTeam&&JSON.parse(localStorage.getItem(editingKey));
      const stored=working?.archived&&working?.menus?working:primary;
      if(stored?.archived&&primary?.menus)original.current={model:primary,meal:primary.menus.breakfast?"breakfast":"lunch"};
      if(stored?.menus&&!stored.example&&(stored.menus.lunch||stored.menus.breakfast)){
        const draft=stored.archived?stored:openMenu(stored);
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
  function snapshot(next,field){
    if(!field||typing.current!==field){
      past.current=[...past.current.slice(-39),{model,meal}];
    }
    typing.current=field;future.current=[];
    setModel(next.archived?{...next,dirty:true}:next);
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
    setCollapsed([]);typing.current=null;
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
    drag.current=null;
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
          if(phase==="ready")notify("Сохранено в архиве всех блюд");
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
  function storeImport(next){
    if(!isTeam||next.example||!next.date)return;
    const types=Object.keys(labels).filter(m=>next.menus[m]);
    saveArchive(next,types,preferences,"import").catch(e=>{
      notify(archiveProblem(e)+" Меню за "+displayDate(next.date)+" осталось в браузере. Повторите загрузку или скачайте готовое меню.","warn");
    });
  }
  function setMenuDate(date){
    const next={...model,date};
    snapshot(next);
    if(!model.date&&!model.archived)storeImport(next);
  }
  function accept(next){
    logMenu(next,issuesFor);
    storeImport(next);
    if(model.archived){localStorage.removeItem(editingKey);original.current=null;setModel(next);past.current=[];future.current=[]}
    else if(!model.example)snapshot(next);else{setModel(next);past.current=[];future.current=[]}
    setWelcome(false);setFind("");setSearching(false);setMeal(next.menus.breakfast?"breakfast":"lunch");
    setCollapsed([]);setModal(null);if(scroll.current)scroll.current.scrollTop=0;
    const total=Object.values(next.menus).reduce((n,m)=>n+count(m),0);
    const warnings=Object.values(next.menus).some(m=>m.warnings.length||issuesFor(m).length);
    notify("Загружено "+total+" "+(total%10===1&&total%100!==11?"блюдо":total%10>=2&&total%10<=4&&(total%100<12||total%100>14)?"блюда":"блюд")+(warnings?". Проверьте выделенные позиции.":""),warnings?"warn":"ok");
  }
  function chooseTheme(theme){
    if(model.example||reading)uploadTheme.current=theme;
    if(model.example)setModel({...model,theme});
    else if(model.archived){const copy=structuredClone(model);copy.theme=theme;for(const page of Object.values(copy.menus))page.theme=theme;snapshot(copy)}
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
        m.warnings.push("Архив всех блюд не синхронизирован. Использованы доступные на устройстве правила.");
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
  const direct=isTeam&&configured;
  const [mailBusy,setMailBusy]=useState(false);
  const sending=useRef(false);
  const allMeals=Object.keys(labels).filter(k=>model.menus[k]);
  const mailFiles=()=>renderFiles(model,info,allMeals);
  function display(next,preferred){
    past.current=[];future.current=[];typing.current=null;drag.current=null;
    setFind("");setSearching(false);setCollapsed([]);setFocus("");setModal(null);
    setModel(next);setMeal(next.menus[preferred]?preferred:next.menus.breakfast?"breakfast":"lunch");
    setWelcome(!!next.example);
    if(scroll.current)scroll.current.scrollTop=0;
  }
  function navigate(action){
    if(switching||reading)return;
    flushWord();
    if(model.archived&&model.dirty){
      setModal({kind:"leave",action});return;
    }
    action();
  }
  async function loadSaved(day,rows,version){
    setSwitching(true);
    try{
      const next=version?{...model,menus:{...model.menus,[meal]:await readPage(version)},dirty:false}:await openDay(rows,day);
      if(!model.archived&&!model.example){
        if(lastWritten.current!==model)saveDraft();
        if(lastWritten.current!==model)throw Error("draft");
        original.current={model,meal,past:past.current,future:future.current};
      }
      display(next,meal);
    }catch(e){
      notify(e.message==="draft"?"Не удалось сохранить черновик. Меню осталось открытым.":
        "Не удалось открыть меню. Текущее меню не изменилось.","warn");
    }finally{setSwitching(false)}
  }
  function returnToDraft(){
    const source=original.current;
    try{localStorage.removeItem(editingKey)}catch{notify("Не удалось закрыть локальную копию.","warn");return}
    original.current=null;
    display(source?.model||openMenu(initial),source?.meal||"breakfast");
    past.current=source?.past||[];future.current=source?.future||[];
  }
  const onSaved=(day,rows)=>!welcome&&!model.date?setMenuDate(day):navigate(()=>loadSaved(day,rows));
  async function persist(types){
    await saveArchive(model,types,info);
    if(model.archived){
      const rows=await listArchive().catch(()=>null);
      setModel(active=>{
        if(active!==model)return active;
        const menus={...active.menus};
        const versions=rows?.filter(r=>r.day===active.date)??active.versions;
        for(const m of types)menus[m]={...menus[m],version:versionsOf(versions,active.date,m)[0]?.id??menus[m].version};
        return {...active,versions,menus,dirty:types.length!==allMeals.length&&active.dirty};
      });
    }
  }
  function archiveFiles(types){
    if(model.example||!isTeam)return;
    return persist(types).then(()=>true,e=>{
      notify(archiveProblem(e)+" Скачайте меню ещё раз после восстановления связи.","warn");
      return false;
    });
  }
  async function saveCurrent(){
    setSwitching(true);
    try{
      const issue=validation(model,allMeals);
      if(issue)throw Error(issue);
      await persist(allMeals).catch(e=>{throw Error(archiveProblem(e))});
      notify("Меню за "+displayDate(model.date)+" сохранено для всех");
      return true;
    }catch(e){notify(errorMessage(e),"warn");return false}
    finally{setSwitching(false)}
  }
  async function downloadDraft(settings){
    const files=await mailFiles();
    download(await makeDraft(files,model.date,settings.signature,settings.template));
    archiveFiles(allMeals);
  }
  async function openMail(){
    if(sending.current||reading||model.example)return;
    sending.current=true;setMailBusy(true);
    try{
      const settings=readMail();
      if(!direct){
        await downloadDraft(settings);
        notify("Черновик скачан. Откройте его в почтовом приложении и нажмите «Отправить».","warn");
        return;
      }
      if(teamSnapshot().phase!=="ready")throw Error("Нет подключения к архиву. Скачайте письмо в настройках.");
      const files=await mailFiles();
      if(teamSnapshot().phase!=="ready")throw Error("Нет подключения к архиву.");
      await submitPrint(model.date,files,settings);
      archiveFiles(allMeals);
      notify("Письмо принято к отправке на press@fcpsr.ru");
    }catch(error){notify(errorMessage(error),"warn")}
    finally{sending.current=false;setMailBusy(false)}
  }
  const close=()=>setModal(null);
  const choose=key=>{setFind("");setMeal(key);setCollapsed([]);scroll.current.scrollTop=0};
  const locate=key=>{
    if(!model.date){requestAnimationFrame(()=>{datePicker.current?.click()});return}
    choose(key);
    const problem=issuesFor(model.menus[key])[0];
    if(problem)pick(problem.si,problem.ii,problem.field);
    else if(!count(model.menus[key]))setModal({kind:"item",si:0});
  };
  useEffect(()=>{
    function shortcuts(e){
      if(modal||switching||welcome||!(e.metaKey||e.ctrlKey)||e.altKey)return;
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
  return <main aria-busy={switching} onDragOver={e=>{if(fileDrag(e)){e.preventDefault();if(!modal)setDrop(true)}}}
    onDragLeave={e=>{if(!e.relatedTarget)setDrop(false)}}
    onDrop={e=>{if(fileDrag(e)){e.preventDefault();setDrop(false);if(!modal&&!switching)importFile(e.dataTransfer.files[0])}}}>
    <header className="appbar" inert={switching}>
      <div className="brand"><img src="./wordmark.svg" alt="Чемпион"/></div>
      <span className="rule"/><Version/>
      <div className="actions">
        <input type="file" ref={upload} hidden accept=".xlsx" onChange={e=>{importFile(e.target.files[0]);e.target.value=""}}/>
        {welcome&&isTeam&&<MenuDate browse label="Выбрать дату" trigger={datePicker} busy={reading} onSaved={onSaved}/>}
        <Dropdown label="Настройки" className="btn settings-trigger" disabled={reading} align={welcome?"right":"left"}
          title="Настройки" options={[
            {label:isTeam?"Архив всех блюд":"Личный словарь",icon:<BookOpen/>,action:openDictionary},
            {label:"Макет",icon:<PanelTop/>,action:()=>setModal({kind:"settings"})},
            {label:"Письмо",icon:<Mail/>,action:()=>setModal({kind:"mailSettings"})}
          ]}>
          <Settings/>Настройки<ChevronDown/>
        </Dropdown>
        {!welcome&&<>
        <button className="btn upload" disabled={reading} onClick={()=>upload.current.click()}>{reading?<><LoaderCircle className="spinner"/>Читаю файл…</>:<><Upload/>Загрузить Excel</>}</button>
        <span className="rule"/>
        <button className="btn" disabled={model.example||reading||mailBusy} aria-busy={mailBusy}
          title={direct?"Отправить JPG на press@fcpsr.ru":"Скачать черновик с JPG для отправки через почтовое приложение"} onClick={openMail}>
          {mailBusy?<LoaderCircle className="spinner"/>:<Mail/>}Отправить письмо
        </button>
        <button className="btn primary" disabled={reading} onClick={()=>setModal({kind:"download"})}><Download/>Скачать</button>
        </>}
      </div>
    </header>
    {welcome?<Welcome info={info} theme={model.theme} setTheme={chooseTheme} open={()=>upload.current.click()} reading={reading}/>:<div className="workspace" inert={switching}>
      <section className="editor" aria-label="Состав меню">
        <div className="edit-head">
          <div className="edit-title">
            <MenuDate value={model.date} label={displayDate(model.date)} trigger={datePicker} busy={reading} onSaved={onSaved}
              onChange={setMenuDate}/>
            {model.archived&&<button className="back-draft" onClick={()=>navigate(returnToDraft)}><ArrowUp className="return-arrow"/>{original.current?"К черновику":"К началу"}</button>}
            <div className="editor-search">
              <IconButton title="Поиск по блюдам (Ctrl / ⌘ + F)" onClick={()=>{setSearching(!searching);setFind("");requestAnimationFrame(()=>searchRef.current?.focus())}}><Search/></IconButton>
            </div>
          </div>
          <div className="tabs" role="tablist">{Object.keys(labels).filter(k=>model.menus[k]).map(k=><button key={k} role="tab" aria-selected={meal===k} onClick={()=>choose(k)}>
            {labels[k]}{(issuesFor(model.menus[k]).length>0||model.menus[k].warnings.length>0)&&<i className="tab-warning" role="img" title="Есть замечания" aria-label="Есть замечания"/>}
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
              const editItem=()=>{setModal({kind:"item",item,si,ii})};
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
                  <Dropdown label={"Действия · "+item.title} className="icon" align="right" options={[
                    {label:"Изменить",icon:<SquarePen/>,action:editItem},
                    {label:"Дублировать",icon:<Copy/>,action:()=>edit(a=>a[si].items.splice(ii+1,0,{...structuredClone(item),origin:null}))},
                    {label:"Выше",icon:<ArrowUp/>,disabled:!ii,action:()=>shift({si,ii},{si,ii:ii-1})},
                    {label:"Ниже",icon:<ArrowDown/>,disabled:ii===s.items.length-1,action:()=>shift({si,ii},{si,ii:ii+1})},
                    {label:"Удалить",icon:<Trash2/>,danger:true,action:()=>{
                      edit((a,m)=>{
                        const [removed]=a[si].items.splice(ii,1);
                        if(removed.origin?.checks)m.warnings=m.warnings.filter(x=>!removed.origin.checks.includes(x));
                      });notify("Позиция удалена. Отменить можно сочетанием Ctrl+Z или ⌘Z.")
                    }}
                  ]}><Ellipsis/></Dropdown>
                </div>
              </div>
            })}
          </section>)}
        </div>
        <div className="status">
          {model.archived?<><CalendarDays className="source-icon"/>
            {versions.length>1?<select className="versions" aria-label="Версия меню" value={menu.version}
              onChange={e=>{const v=versions.find(r=>r.id===Number(e.target.value));if(v)navigate(()=>loadSaved(model.date,null,v))}}>
              {versions.map(v=><option key={v.id} value={v.id}>{v.stage==="import"?"Из Excel":"Готовое"} · {new Date(v.at).toLocaleString("ru-RU",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})}</option>)}
            </select>:<span className="source-name">{model.dirty?"Локальная копия":versions[0]?.stage==="import"?"Из Excel":"Сохранённое меню"}</span>}
            {model.dirty&&<button className="back-draft" onClick={saveCurrent}>Сохранить для всех</button>}
          </>:<><FileSpreadsheet className="source-icon"/><span className="source-name" title={model.filename}>{model.filename}</span></>}
          <SaveState state={storage} at={savedTime} retry={saveDraft}/>
          {!model.archived&&<IconButton title="Удалить черновик с этого устройства" onClick={()=>setModal({kind:"forget"})}><Trash2/></IconButton>}
        </div>
      </section>
      <Preview info={info} model={current} meal={meal} change={chooseTheme} onPick={pick} selected={focus}/>
    </div>}

    {modal?.kind==="dictionary"&&<Dictionary catalog={modal.catalog} Dialog={Dialog} close={close}/>}
    {modal?.kind==="settings"&&<MenuSettings temporary={!!model.archived} Dialog={Dialog} value={info} initialMeal={meal} theme={current.theme} date={model.date} close={close} save={next=>{if(model.archived){const copy=structuredClone(model);for(const page of Object.values(copy.menus))page.info=next;snapshot(copy)}else setInfo(next);close();notify("Макет обновлён")}}/>}
    {modal?.kind==="fixDish"&&<FixDish check={modal.check} save={confirmDish} close={close}/>}
    {modal?.kind==="item"&&<EntryEditor params={modal} meal={meal} model={current} info={info} menus={menu} close={close} save={saveItem}/>}
    {switching&&<div className="calendar-progress" role="status"><LoaderCircle className="spinner"/>Обновляем меню…</div>}
    {modal?.kind==="leave"&&<LeaveMenu Dialog={Dialog} close={close} day={displayDate(model.date)} saveCurrent={saveCurrent} action={modal.action}/>}
    {modal?.kind==="download"&&<Output archiveFiles={archiveFiles} info={info} model={model} close={close} notify={notify} locate={locate}/>}
    {modal?.kind==="mailSettings"&&<MailSettings Dialog={Dialog} close={close} notify={notify} direct={direct}
      date={welcome?null:model.date} onDraft={welcome||model.example?null:downloadDraft}/>}
    {modal?.kind==="forget"&&<Dialog title="Удалить черновик?" close={close}>
      <p>Все правки меню за {displayDate(model.date)} будут удалены из этого браузера. Исходный Excel и скачанные файлы останутся на компьютере.</p>
      <div className="bottom"><button className="btn" onClick={close}>Отмена</button><button className="btn primary" onClick={forget}>Удалить черновик</button></div>
    </Dialog>}
    {modal?.kind==="replace"&&<Dialog title="Заменить текущее меню?" close={close}>
      <div className="comparison"><div>Сейчас<Summary model={model}/></div><div>Из Excel<Summary model={modal.next}/></div></div>
      <p className="helper">Файл «{modal.next.filename}». {model.archived?"Новая книга заменит локальный черновик и закроет выбранную дату. Изменения, не сохранённые для всех, пропадут.":"Текущее меню можно вернуть кнопкой отмены до перезагрузки страницы."}</p>
      <div className="bottom"><button className="btn" onClick={close}>Отмена</button><button className="btn primary" onClick={()=>accept(modal.next)}>Заменить</button></div>
    </Dialog>}
    {modal?.kind==="error"&&<Dialog title="Не получилось загрузить меню" close={close}><p>{modal.message}</p><div className="bottom"><button className="btn" onClick={close}>Закрыть</button><button className="btn primary" onClick={()=>upload.current.click()}>Выбрать другой файл</button></div></Dialog>}
    {drop&&<div className="dropmask"><div><Upload/>Отпустите файл Excel, чтобы загрузить меню</div></div>}
    {flash&&<div className={"toast "+flash.kind} role="status">{flash.kind==="warn"?<AlertCircle/>:<CircleCheck/>}{flash.message}<IconButton title="Скрыть" onClick={()=>setFlash("")}><X/></IconButton></div>}
  </main>;
}