import {useEffect,useRef,useState} from "react";
import {CalendarDays,ChevronLeft,ChevronRight,Download,ZoomIn,ZoomOut,X} from "lucide-react";
import MenuDate from "./MenuDate.jsx";
import {daysOf,versionsOf,meals,listArchive,readPage,archiveProblem,waitForArchive} from "../lib/menu-archive.js";
import "./archive.css";

function stamp(row){
  return "Сохранено "+new Date(row.at).toLocaleString("ru-RU",
    {day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"});
}
export default function Archive({close,download,displayDate,initialMeal,initialDay,saveCurrent}){
  const ref=useRef(null);
  const [index,setIndex]=useState(null),[day,setDay]=useState(null);
  const [pref,setPref]=useState(initialMeal),[version,setVersion]=useState("");
  const [page,setPage]=useState(null),[zoom,setZoom]=useState(false);
  const [problem,setProblem]=useState(""),[busy,setBusy]=useState(false);
  const [status,setStatus]=useState("");
  const days=daysOf(index||[]),position=days.indexOf(day);
  const available=Object.keys(meals).filter(m=>versionsOf(index||[],day,m).length);
  const meal=available.includes(pref)?pref:available[0];
  const versions=versionsOf(index||[],day,meal);
  const row=versions.find(e=>String(e.id)===version)||versions[0];
  function choose(date){
    setDay(date);setVersion("");setZoom(false);
  }
  async function refresh(preferred){
    setProblem("");
    try{
      await waitForArchive();
      const entries=await listArchive();
      const dates=daysOf(entries);
      setIndex(entries);
      choose(dates.includes(preferred)?preferred:dates[0]);
    }catch(e){setProblem(archiveProblem(e))}
  }
  useEffect(()=>{
    const dialog=ref.current;
    dialog.showModal();refresh(initialDay);
    return ()=>dialog.close();
  },[]);
  useEffect(()=>{
    setPage(null);
    if(!row)return;
    let cancelled=false,url;
    readPage(row).then(file=>{
      if(cancelled)return;
      url=URL.createObjectURL(file);
      setPage({id:row.id,file,url});
    }).catch(()=>{if(!cancelled)setPage({id:row.id,error:true})});
    return ()=>{cancelled=true;if(url)URL.revokeObjectURL(url)};
  },[row]);
  async function save(){
    setBusy(true);setProblem("");setStatus("");
    try{
      await saveCurrent();
      await refresh(initialDay);
      setPref(initialMeal);
      setStatus("Сохранено для всех за "+displayDate(initialDay));
    }catch(e){setProblem(e?.message||"Не удалось сохранить меню.")}
    finally{setBusy(false)}
  }
  const loaded=page?.id===row?.id&&page?.url;
  return <dialog ref={ref} className="past" aria-label="Архив меню"
    onCancel={e=>{e.preventDefault();if(!busy)close()}} onClick={e=>{if(e.target===ref.current&&!busy)close()}}>
    <div className="past-body">
      <aside>
        <h2>Архив меню</h2>
        <MenuDate archive key={day||"empty"} value={day} dates={days} onChange={choose}/>
        <div className="past-key"><i/>Дни с меню</div>
        <div className="past-note">
          <p>Меню сохраняется для всех сотрудников при скачивании JPG или подготовке письма.</p>
          {saveCurrent&&<button className="btn" disabled={busy||!initialDay||!index} onClick={save}>
            {busy?"Сохранение…":"Сохранить текущее меню"}</button>}
          {status&&!problem&&<p role="status">{status}</p>}
          {problem&&<p role="alert">{problem} <button disabled={busy} onClick={()=>refresh(day)}>Обновить</button></p>}
        </div>
      </aside>
      <div className="past-content">
        <header>
          {day&&<>
            <button className="icon" aria-label="Предыдущее меню" disabled={!days[position+1]} onClick={()=>choose(days[position+1])}><ChevronLeft/></button>
            <strong aria-live="polite">{displayDate(day)}</strong>
            <button className="icon" aria-label="Следующее меню" disabled={position<=0} onClick={()=>choose(days[position-1])}><ChevronRight/></button>
            <div className="past-tabs">{available.map(m=><button key={m} aria-pressed={meal===m}
              onClick={()=>{setPref(m);setVersion("");setZoom(false)}}>{meals[m]}</button>)}</div>
          </>}
          <button className="icon" disabled={busy} aria-label="Закрыть" onClick={close}><X/></button>
        </header>
        <div key={row?.id} className={"past-paper"+(zoom?" enlarged":"")}>
          {loaded?<button aria-label={zoom?"Уместить на экране":"Увеличить меню"} onClick={()=>setZoom(!zoom)}>
            <img alt={meals[meal]+" за "+displayDate(day)} src={page.url} onError={()=>setPage({id:row.id,error:true})}/></button>:
            <div className="past-empty"><CalendarDays/><strong>{!index?(problem?"Архив недоступен":"Открываем архив…"):
              !day?"Пока нет сохранённых меню":page?.error?"Не удалось открыть страницу":"Загружаем меню…"}</strong>
              {page?.error&&day&&<button className="btn" onClick={()=>refresh(day)}>Повторить</button>}
              {index&&!day&&<span>Сохранённые даты появятся в календаре.</span>}</div>}
        </div>
        {row&&<footer>
          {versions.length>1?<select aria-label="Версия страницы" value={row.id} onChange={e=>{setVersion(e.target.value);setZoom(false)}}>
            {versions.map((e,i)=><option key={e.id} value={e.id}>{versions.length-i}. {stamp(e)}</option>)}
          </select>:<span>{stamp(row)}</span>}
          <button className="icon" disabled={!loaded} aria-label={zoom?"По высоте":"Увеличить"} onClick={()=>setZoom(!zoom)}>{zoom?<ZoomOut/>:<ZoomIn/>}</button>
          <button className="btn" disabled={!loaded} onClick={()=>download(page.file)}><Download/>Скачать JPG</button>
        </footer>}
      </div>
    </div>
  </dialog>
}
