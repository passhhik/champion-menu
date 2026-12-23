import {useEffect,useId,useLayoutEffect,useRef,useState} from "react";
import {CalendarDays,ChevronDown,ChevronLeft,ChevronRight} from "lucide-react";
import {todayISO,addDays,addMonths,monthDays,weekIndex,inRange,clampDay} from "../lib/calendar.js";

const months="Январь Февраль Март Апрель Май Июнь Июль Август Сентябрь Октябрь Ноябрь Декабрь".split(" ");
const weekdays="Пн Вт Ср Чт Пт Сб Вс".split(" ");
const spoken=new Intl.DateTimeFormat("ru-RU",{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:"UTC"});

export default function MenuDate({value,label,trigger,onChange,dates=[],archive=false,onArchive}){
  const box=useRef(null),active=useRef(null),panelId=useId();
  const [open,setOpen]=useState(archive);
  const [byMonth,setByMonth]=useState(false);
  const [cursor,setCursor]=useState(value||todayISO());
  const today=todayISO(),tomorrow=addDays(today,1);
  const year=cursor.slice(0,4),month=Number(cursor.slice(5,7))-1;
  const heading=byMonth?year:months[month]+" "+year;
  const step=byMonth?12:1;

  function show(){
    setCursor(clampDay(value||todayISO()));
    setByMonth(false);
    setOpen(true);
  }
  function close(){
    setOpen(false);
    trigger.current?.focus({preventScroll:true});
  }
  function choose(day){
    if(!inRange(day))return;
    if(archive&&!dates.includes(day))return;
    if(!archive)close();
    else setCursor(day);
    if(day!==value)onChange(day);
  }
  useEffect(()=>{
    if(!open||archive)return;
    function outside(e){if(!box.current?.contains(e.target))setOpen(false)}
    document.addEventListener("pointerdown",outside);
    document.addEventListener("focusin",outside);
    return ()=>{
      document.removeEventListener("pointerdown",outside);
      document.removeEventListener("focusin",outside);
    };
  },[open]);
  useLayoutEffect(()=>{
    if(open&&(!archive||box.current?.contains(document.activeElement)))active.current?.focus({preventScroll:true});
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

  return <div className="date-box" ref={box} onKeyDown={e=>{
    if(!archive&&open&&e.key==="Escape"){e.preventDefault();e.stopPropagation();close()}
  }}>
    {!archive&&<button type="button" className="date" ref={trigger} title="Изменить дату меню"
      aria-label={"Дата меню, "+label} aria-haspopup="dialog" aria-expanded={open} aria-controls={open?panelId:undefined}
      onKeyDown={e=>{if(e.key==="ArrowDown"){e.preventDefault();show()}}} onClick={open?close:show}>
      <CalendarDays/>{label}<ChevronDown/>
    </button>}
    {open&&<div className="menu-calendar" id={panelId} role={archive?"group":"dialog"} aria-label={archive?"Даты архива":"Дата меню"}>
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
          return <button key={name} data-saved={archive&&dates.some(d=>d.startsWith(day.slice(0,7)))||undefined} type="button" ref={i===month?active:null} tabIndex={i===month?0:-1}
            aria-pressed={day.slice(0,7)===value?.slice(0,7)} onClick={()=>{setCursor(day);setByMonth(false)}}>{name}</button>
        })}
      </div>:<div className="calendar-days" onKeyDown={move}>
        {weekdays.map(d=><span key={d} aria-hidden="true">{d}</span>)}
        {monthDays(cursor).map(day=><button type="button" key={day} ref={day===cursor?active:null}
          tabIndex={day===cursor?0:-1} disabled={!inRange(day)} aria-disabled={archive&&!dates.includes(day)||undefined} data-saved={archive&&dates.includes(day)||undefined}
          aria-label={spoken.format(new Date(day+"T00:00:00Z"))+(archive&&dates.includes(day)?", меню в архиве":"")}
          aria-pressed={day===value} aria-current={day===today?"date":undefined} data-day={day}
          className={day.slice(0,7)===cursor.slice(0,7)?"":"adjacent"}
          onClick={()=>choose(day)}>{Number(day.slice(8))}</button>)}
      </div>}
      {!archive&&<div className="calendar-fast">
        <button type="button" disabled={!inRange(today)} onClick={()=>choose(today)}>Сегодня</button>
        <button type="button" disabled={!inRange(tomorrow)} onClick={()=>choose(tomorrow)}>Завтра</button>
      </div>}
      {onArchive&&<button type="button" className="past-link" onClick={()=>{close();onArchive()}}><CalendarDays/>Архив меню<ChevronRight/></button>}
    </div>}
  </div>
}
