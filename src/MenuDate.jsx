import {isTeam} from "../lib/team.js";
import {listArchive,daysOf,waitForArchive} from "../lib/menu-archive.js";
import "./archive.css";
import {useEffect,useId,useLayoutEffect,useRef,useState} from "react";
import {CalendarDays,ChevronDown,ChevronLeft,ChevronRight} from "lucide-react";
import {todayISO,addDays,addMonths,monthDays,weekIndex,inRange,clampDay} from "../lib/calendar.js";

const months="Январь Февраль Март Апрель Май Июнь Июль Август Сентябрь Октябрь Ноябрь Декабрь".split(" ");
const weekdays="Пн Вт Ср Чт Пт Сб Вс".split(" ");
const spoken=new Intl.DateTimeFormat("ru-RU",{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:"UTC"});

export default function MenuDate({value,label,trigger,onChange,onSaved,onSave,browse=false,busy=false}){
  const box=useRef(null),active=useRef(null),panelId=useId();
  const [open,setOpen]=useState(false);
  const [byMonth,setByMonth]=useState(false);
  const [cursor,setCursor]=useState(value||todayISO());
  const [index,setIndex]=useState([]);
  const [phase,setPhase]=useState("idle");
  const dates=daysOf(index);
  useEffect(()=>{
    if(!open||!isTeam)return;
    let cancelled=false;
    waitForArchive().then(listArchive).then(rows=>{
      if(cancelled)return;
      setIndex(rows);setPhase("ready");
      if(browse&&rows.length)setCursor(daysOf(rows)[0]);
    }).catch(()=>{if(!cancelled)setPhase("offline")});
    return ()=>{cancelled=true};
  },[open,browse]);
  const today=todayISO(),tomorrow=addDays(today,1);
  const year=cursor.slice(0,4),month=Number(cursor.slice(5,7))-1;
  const heading=byMonth?year:months[month]+" "+year;
  const step=byMonth?12:1;

  function show(){
    setCursor(clampDay(value||todayISO()));
    setByMonth(false);
    if(isTeam)setPhase("loading");
    setOpen(true);
  }
  function close(){
    setOpen(false);
    trigger.current?.focus({preventScroll:true});
  }
  function choose(day){
    if(!inRange(day))return;
    if(phase==="loading")return;
    if(isTeam&&dates.includes(day)){
      close();onSaved(day,index);return;
    }
    if(browse)return;
    close();
    if(day!==value)onChange(day);
  }
  useEffect(()=>{
    if(!open)return;
    function outside(e){if(!box.current?.contains(e.target))setOpen(false)}
    document.addEventListener("pointerdown",outside);
    document.addEventListener("focusin",outside);
    return ()=>{
      document.removeEventListener("pointerdown",outside);
      document.removeEventListener("focusin",outside);
    };
  },[open]);
  useLayoutEffect(()=>{
    if(open)active.current?.focus({preventScroll:true});
  },[open,byMonth,cursor]);
  function move(e){
    const col=byMonth?month%3:weekIndex(cursor);
    const width=byMonth?3:7;
    const offsets={ArrowLeft:-1,ArrowRight:1,ArrowUp:-width,ArrowDown:width,Home:-col,End:width-1-col};
    let next;
    if(Object.hasOwn(offsets,e.key))next=(byMonth?addMonths:addDays)(cursor,offsets[e.key]);
    else if(e.key==="PageUp"||e.key==="PageDown")next=addMonths(cursor,(e.key==="PageUp"?-1:1)*(e.shiftKey?12:step));
    else return;
    e.preventDefault();
    if(inRange(next))setCursor(next);
  }
  function arrow(delta){
    const next=addMonths(cursor,delta*step);
    const name=(delta<0?"Предыдущий ":"Следующий ")+(byMonth?"год":"месяц");
    return <button type="button" className="icon" aria-label={name} disabled={!inRange(next)} onClick={()=>setCursor(next)}>
      {delta<0?<ChevronLeft/>:<ChevronRight/>}
    </button>
  }

  return <div className={browse?"date-box browse-days":"date-box"} ref={box} onKeyDown={e=>{
    if(open&&e.key==="Escape"){e.preventDefault();e.stopPropagation();close()}
  }}>
    <button type="button" className="date" disabled={busy} ref={trigger} title={browse?"Открыть меню по дате":"Дата и сохранённые меню"}
      aria-label={browse?label:"Дата меню, "+label} aria-haspopup="dialog" aria-expanded={open} aria-controls={open?panelId:undefined}
      onKeyDown={e=>{if(e.key==="ArrowDown"){e.preventDefault();show()}}} onClick={open?close:show}>
      <CalendarDays/>{label}<ChevronDown/>
    </button>
    {open&&<div className="menu-calendar" id={panelId} role="dialog" aria-label="Дата меню">
      <div className="calendar-top">
        <button className="calendar-month" type="button" aria-label={(byMonth?"К дням, ":"Выбрать месяц и год, ")+heading}
          onClick={()=>setByMonth(!byMonth)}>
          <span aria-live="polite">{heading}</span><ChevronDown className={byMonth?"up":""}/>
        </button>
        {arrow(-1)}{arrow(1)}
      </div>
      {byMonth?<div className="calendar-months" onKeyDown={move}>
        {months.map((name,i)=>{
          const day=addMonths(cursor,i-month);
          return <button key={name} data-saved={dates.some(d=>d.startsWith(day.slice(0,7)))||undefined} type="button" ref={i===month?active:null} tabIndex={i===month?0:-1}
            aria-pressed={day.slice(0,7)===value?.slice(0,7)} onClick={()=>{setCursor(day);setByMonth(false)}}>{name}</button>
        })}
      </div>:<div className="calendar-days" onKeyDown={move}>
        {weekdays.map(d=><span key={d} aria-hidden="true">{d}</span>)}
        {monthDays(cursor).map(day=><button type="button" key={day} ref={day===cursor?active:null}
          tabIndex={day===cursor?0:-1} disabled={!inRange(day)} aria-disabled={browse&&!dates.includes(day)||undefined} data-saved={dates.includes(day)||undefined}
          aria-label={spoken.format(new Date(day+"T00:00:00Z"))+(dates.includes(day)?", есть меню":"")}
          aria-pressed={day===value} aria-current={day===today?"date":undefined} data-day={day}
          className={day.slice(0,7)===cursor.slice(0,7)?"":"adjacent"}
          onClick={()=>choose(day)}>{Number(day.slice(8))}</button>)}
      </div>}
      {isTeam&&<div className="calendar-note" role="status">
        {phase==="loading"?"Проверяем даты…":phase==="offline"?"Не удалось обновить даты":dates.length?<><i/>Есть меню</>:"Пока нет сохранённых меню"}
        {onSave&&<button type="button" onClick={()=>{close();onSave()}}>Сохранить для всех</button>}
      </div>}
      {!browse&&<div className="calendar-fast">
        <button type="button" disabled={!inRange(today)} onClick={()=>choose(today)}>Сегодня</button>
        <button type="button" disabled={!inRange(tomorrow)} onClick={()=>choose(tomorrow)}>Завтра</button>
      </div>}
    </div>}
  </div>
}
