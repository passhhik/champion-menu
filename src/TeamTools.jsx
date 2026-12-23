import {useState} from "react";
import {History,RefreshCw} from "lucide-react";
import {messages,syncNow,resolveConflict,listHistory,previewVersion,restoreVersion,differences} from "../lib/team.js";
import {readDictionary} from "../lib/dictionary.js";

const label=id=>id.slice(1).replace(/^[^:]+::/,"").replaceAll("|"," · ").replaceAll("+"," / ");
const phrase=v=>v===undefined?"Удалено":Array.isArray(v)?v.slice(0,2).filter(Boolean).join(" · "):v;
const time=s=>new Date(s).toLocaleString("ru-RU",{dateStyle:"medium",timeStyle:"short"});

export default function TeamTools({team,history,setHistory}){
  const {phase,revision,conflicts}=team;
  const [busy,setBusy]=useState(false),[problem,setProblem]=useState("");
  async function run(fn){
    setProblem("");setBusy(true);
    try{await fn()}catch{setProblem("Не удалось получить версию. Проверьте соединение и повторите попытку.")}
    finally{setBusy(false)}
  }
  const row=conflicts[0];
  function historyList(){
    return run(async()=>{
      const versions=await listHistory();
      setHistory({versions,head:versions[0].revision});
    });
  }
  return <div className="team-tools">
    <div className="sync-row">
      <i className={"team-light "+phase}/>
      <span role="status">{messages[phase]}{revision>=0?" · v"+revision:""}</span>
      <button className="icon" title="Синхронизировать" aria-label="Синхронизировать" disabled={busy} onClick={syncNow}><RefreshCw/></button>
      <button className="link" disabled={busy||(!history&&phase!=="ready")} onClick={()=>history?setHistory(null):historyList()}><History/>{history?"К словарю":"История"}</button>
    </div>
    {phase==="offline"&&<p className="muted">{revision<0?"Для первого подключения нужен интернет.":"Правки на этом устройстве отправятся после восстановления связи."}</p>}
    {phase==="denied"&&<p className="muted">Нет доступа к общему словарю. Откройте действующую ссылку для сотрудников.</p>}
    {problem&&<p role="alert" className="error">{problem}</p>}
    {row&&<div className="team-conflict">
      <strong>Две правки · {label(row.id)}</strong>
      <p>На устройстве — {phrase(row.local)}</p><p>В общем словаре — {phrase(row.server)}</p>
      <div className="bottom">{[true,false].map(local=><button key={String(local)} className="btn" disabled={busy}
        onClick={()=>run(()=>resolveConflict(row,local))}>{local?"Оставить мою":"Принять общую"}</button>)}</div>
    </div>}
    {history&&<div className="team-history">
      {history.selected?<><p>Восстановить версию {history.selected.revision} для всех сотрудников? Текущая версия останется в истории.</p>
        <div className="team-versions">{history.changes.map(({id,before,after})=><div key={id}><strong>{label(id)}</strong><small>{phrase(before)} → {phrase(after)}</small></div>)}</div>
        <div className="bottom"><button className="btn" onClick={historyList}>Назад</button>
        <button className="btn primary" disabled={busy||phase!=="ready"||!history.changes.length||history.head!==revision}
          onClick={()=>run(async()=>{
            if(await restoreVersion(history.selected.revision,history.head))setHistory(null);
            else setProblem("Словарь изменился. Откройте историю заново.");
          })}>Восстановить для всех</button></div></>:
        <><p className="muted">Последние 50 версий. Выберите версию, чтобы сравнить её с текущей.</p>
        <div className="team-versions">{history.versions.map(v=><button key={v.revision} disabled={busy||v.revision===history.head}
          onClick={()=>run(async()=>{
            const target=await previewVersion(v.revision);
            setHistory({...history,selected:v,changes:differences(readDictionary().user,target)});
          })}><strong>Версия {v.revision}</strong><span>{time(v.saved)}</span>
          {v.restored!=null&&<small>Из версии {v.restored}</small>}
          <small>{v.revision===history.head?"Текущая":"Сравнить"}</small></button>)}</div></>}
      {history.head!==revision&&<p role="alert">Есть новая версия. Обновите историю перед восстановлением.</p>}
    </div>}
  </div>;
}
