import {useEffect,useState} from "react";
import {ArrowLeft,Download} from "lucide-react";
import {isTeam} from "../lib/team.js";
import {weekly,report,formatDate} from "../lib/journal.js";

const phrase=v=>v==null?"—":Array.isArray(v)?v.slice(0,2).filter(Boolean).join(" · "):v;
function Line({entry:{kind,data:d,time},sections}){
  const changes=d.changes||[];
  const check=d.check||[];
  const warnings=d.warnings||[];
  const issues=warnings.length+check.length;
  const head=[kind,d.meal,d.date?.split("-").reverse().join("."),d.revision&&"v"+d.revision].filter(Boolean).join(" · ");
  const summary=d.items?"Позиций · "+d.items+"　Предупреждений · "+warnings.length+"　Без точного совпадения · "+check.length:
    changes.length?"Изменений в словаре · "+changes.length:d.after?d.before+" → "+d.after:d.message;
  const title=<><time>{new Date(time).toLocaleString("ru-RU",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})}</time>
    <span><b>{head}</b><small>{summary}</small></span></>;
  return issues||changes.length?<details><summary>{title}</summary>
    {warnings.map((v,i)=><p key={i}>{v}</p>)}
    {check.map((v,i)=><p key={i}><b>{v.section}</b> · {v.source} → {v.printed}</p>)}
    {changes.map(({type,key,before,after},i)=>{
      const [scope,name]=key.split("::");
      return <p key={i}><b>{sections[scope]||type}</b> · {name||key}<br/>{phrase(before)} → {phrase(after)}</p>
    })}
  </details>:<div className="journal-line">{title}</div>
}
export default function Journal({back,sections}){
  const [period,setPeriod]=useState("7"),[data,setData]=useState(null),[progress,setProgress]=useState("");
  const [filter,setFilter]=useState("");
  useEffect(()=>{
    let current=true;setData(null);setProgress("");
    weekly(period,v=>{if(current)setProgress(v)}).then(r=>{if(current)setData(r)});
    return ()=>{current=false};
  },[period]);
  function download(){
    const link=document.createElement("a");
    link.href=URL.createObjectURL(new Blob([JSON.stringify(report(data),null,2)],{type:"application/json"}));
    link.download="Журнал Чемпион "+formatDate(data.from)+" — "+formatDate(data.to-1)+".json";
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }
  const all=data?.entries||[],rows=all.filter(r=>!filter||r.kind===filter);
  return <div className="journal">
    <div className="lex-top"><button className="link" onClick={back}><ArrowLeft/>К словарю</button>
    <button className="btn primary" onClick={download} disabled={!all.length}><Download/>Скачать период в JSON</button></div>
    <p className="muted">{isTeam?"Правки команды из последних 50 версий словаря. ":""}Загрузки, предупреждения и правки меню с этого устройства за последние 35 дней. Файл можно передать на разбор вручную.</p>
    <div className="journal-filters">
      <select aria-label="Период журнала" value={period} onChange={e=>{setPeriod(e.target.value);setFilter("")}}>
        <option value="7">Последние 7 дней</option><option value="previous">Прошлая неделя</option>
        <option value="14">Последние 14 дней</option><option value="30">Последние 30 дней</option>
      </select>
      <select aria-label="События" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">Все события</option>
        {[...new Set(all.map(r=>r.kind))].map(k=><option key={k}>{k}</option>)}</select>
      {data&&<small>{formatDate(data.from)} — {formatDate(data.to-1)}</small>}
    </div>
    {data?.notes.map(n=><p role="alert" key={n}>{n}</p>)}
    <div className="journal-list">{!data?<p role="status">Собираем журнал {progress}</p>:!rows.length?<p>За этот период записей нет.</p>:
      rows.map((e,i)=><Line key={e.time+"-"+i} entry={e} sections={sections}/>)}</div>
    <div className="lex-foot"><small>Событий · {rows.length}</small><button className="btn" onClick={back}>Готово</button></div>
  </div>
}
