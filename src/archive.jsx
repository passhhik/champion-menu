import Dropdown from "./Dropdown.jsx";
import React,{useState,useEffect,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {ChevronLeft,ChevronRight,CalendarDays,Download,Copy,Archive,Maximize2,ArrowUpRight,Check,X,LoaderCircle} from 'lucide-react';
import {renderMenu} from '../lib/menu-render.js';
import {makeFiles} from '../lib/exports.js';
import example from './example.js';
import './styles.css';
import './archive.css';

// Изолированная демонстрация. Не читаем хранилище рабочего редактора.
const labels={breakfast:'Завтрак',lunch:'Обед'};
const pad=v=>String(v).padStart(2,'0');
const parse=s=>new Date(s+'T12:00:00');
const stamp=d=>[d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-');
const readable=iso=>parse(iso).toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'}).replace(/ г\.$/,'');
const start='2026-12-21';
const seed={};
for(const date of ['2026-11-30','2026-12-01','2026-12-02','2026-12-04','2026-12-07','2026-12-08','2026-12-09','2026-12-10','2026-12-11','2026-12-14','2026-12-15','2026-12-16','2026-12-17',start,'2027-01-11']){
  const n=parse(date).getDate();
  const menus=structuredClone(example.menus);
  menus.breakfast.sections[0].items[0].title=n%2?'Каша пшённая':'Каша овсяная';
  menus.lunch.sections[1].items[0].title=n%2?'Рассольник':'Борщ со сметаной';
  menus.lunch.sections[2].items[0].rows[0].price=String(160+5*(n%7));
  if(n===16)delete menus.breakfast;
  const entry={date,menus,theme:date>='2026-12-17'?'holiday':'regular',time:'08:30'};
  seed[date]=[entry];
  if(date===start){
    const next=structuredClone(entry);
    next.menus.lunch.sections[1].items[0].title='Щи из свежей капусты';
    next.time='10:15';
    seed[date].push(next);
  }
}
function Calendar({date,select,db}){
  const [month,setMonth]=useState(date.slice(0,7));
  useEffect(()=>setMonth(date.slice(0,7)),[date]);
  const first=parse(month+'-01'),year=first.getFullYear(),index=first.getMonth();
  const count=new Date(year,index+1,0).getDate();
  const offset=(first.getDay()+6)%7;
  const move=n=>setMonth(stamp(new Date(year,index+n,1)).slice(0,7));
  const available=Object.keys(db).filter(day=>day.startsWith(month)).sort().reverse();
  return <aside className="calendar">
    <div className="cal-head">
      <h2 aria-live="polite">{first.toLocaleDateString("ru-RU",{month:"long"})} {year}</h2>
      <button className="icon" aria-label="Предыдущий месяц" onClick={()=>move(-1)}><ChevronLeft/></button>
      <button className="icon" aria-label="Следующий месяц" onClick={()=>move(1)}><ChevronRight/></button>
    </div>
    <div className="month-days">{['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(day=><span key={day}>{day}</span>)}
      {Array.from({length:offset},(_,i)=><i key={'e'+i}/>)}
      {Array.from({length:count},(_,i)=>{
        const day=month+'-'+pad(i+1);
        return <button key={day} disabled={!db[day]} className={day===date?'current':''} aria-pressed={date===day}
          aria-label={readable(day)+(db[day]?' · есть меню':' · нет меню')} onClick={()=>select(day)}>{i+1}</button>
      })}
    </div>
    <div className="cal-key">Есть меню</div>
    <div className="recent"><h3>Меню за месяц <span>{available.length}</span></h3>
      {!available.length&&<p>За этот месяц меню нет. Выберите другой месяц.</p>}
      {available.map(day=><button className={day===date?'active':''} key={day} onClick={()=>select(day)}>
        <CalendarDays/><span>{parse(day).toLocaleDateString('ru-RU',{day:'numeric',month:'long'})}</span>
        <small>{Object.keys(db[day].at(-1).menus).map(k=>labels[k]).join(' · ')}</small>
      </button>)}
    </div>
  </aside>
}
function Sheet({page,open}){
  const holder=useRef();
  useEffect(()=>{holder.current.replaceChildren(page.canvas)},[page]);
  return <button className="archive-sheet" onClick={open} aria-label={'Увеличить · '+labels[page.type]}>
    <span><span>{labels[page.type]}</span><Maximize2/></span><div ref={holder}/>
  </button>
}
function Modal({title,onClose,children}){
  const el=useRef();
  useEffect(()=>{const d=el.current;d.showModal();return ()=>d.close()},[]);
  return <dialog ref={el} aria-label={title} onCancel={onClose} onClick={e=>{if(e.target===el.current)onClose()}}>
    <div className="modal"><div className="modal-head"><h2>{title}</h2><button className="icon" onClick={onClose} aria-label="Закрыть"><X/></button></div>{children}</div>
  </dialog>
}
function ArchivePreview(){
  const [db,setDb]=useState(seed);
  const [date,setDate]=useState(start);
  const [version,setVersion]=useState(seed[start].length-1);
  const [modal,setModal]=useState(null);
  const [copyDate,setCopyDate]=useState('');
  const [draft,setDraft]=useState(null);
  const [pages,setPages]=useState([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const entry=draft||db[date][version];
  const close=()=>setModal(null);
  function select(day){setDate(day);setVersion(db[day].length-1);setDraft(null);setMessage('')}
  async function draw(q){
    const pages=[];
    for(const [type,menu] of Object.entries(entry.menus)){
      const result=await renderMenu(menu,type,entry.date,entry.theme,q);
      if(result.issues.length)throw Error(result.issues[0]);
      const context=result.canvas.getContext('2d');
      context.save();context.translate(295,420);context.rotate(-Math.PI/5);context.font='600 58px "Futura UI", Jost, sans-serif';context.fillStyle='#88441124';context.textAlign='center';context.fillText('ОБРАЗЕЦ',0,0);context.restore();
      pages.push(result);
    }
    return pages;
  }
  useEffect(()=>{
    let live=true;setPages([]);setError('');
    draw(2).then(result=>{if(live)setPages(result)}).catch(e=>{if(live)setError(e.message)});
    return ()=>{live=false};
  },[entry]);
  async function download(){
    setBusy(true);
    try{
      for(const file of await makeFiles(await draw(3),'jpg',entry.date)){
      const link=document.createElement('a');link.href=URL.createObjectURL(file);link.download='Образец — '+file.name;
      link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      }
    }catch(e){setError(e.message)}finally{setBusy(false)}
  }
  function publish(){
    const d=entry.date, previous=db[d]||[];
    setDb({...db,[d]:[...previous,{...entry,time:new Date().toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})}]});
    setDate(d);setVersion(previous.length);setDraft(null);setMessage('В макете сохранена версия '+(previous.length+1));close();
  }
  return <main className="archive-view">
    <header className="appbar"><div className="brand"><img src="./wordmark.svg" alt="Чемпион"/></div><span className="rule"/><h1>Архив меню</h1>
      <div className="actions"><span className="prototype">Макет · условные данные</span><a href="./" target="_blank" rel="noopener">Редактор меню <ArrowUpRight/></a></div>
    </header>
    <div className="archive-body">
      <Calendar db={db} date={date} select={select}/>
      <section className="archive-content">
        <div className="archive-bar">
          <div><h2>{readable(entry.date)}</h2>
            <div className="version">{draft?<span>Черновик · копия за {readable(date)}</span>:<>
              <Dropdown label="Версия меню" value={version} onChange={i=>{setVersion(i);setMessage('')}}
                options={db[date].map((item,i)=>({value:i,label:'Версия '+(i+1)+' · '+item.time+(i===db[date].length-1?' · актуальная':'')}))}/></>}</div>
          </div>
          <div className="actions">{draft?<><button className="btn" onClick={()=>setDraft(null)}>Отмена</button><button className="btn primary" onClick={()=>setModal('publish')} disabled={!pages.length}><Archive/>Сохранить в архив</button></>:
            <><button className="btn" onClick={()=>{setCopyDate('');setModal('copy')}}><Copy/>Создать копию</button>
            <button className="btn primary" disabled={busy||!pages.length} onClick={download}>{busy?<LoaderCircle className="spinner"/>:<Download/>}Скачать</button></>}</div>
        </div>
        <div className="archive-pages">
          {error?<p role="alert" className="error">{error}</p>:!pages.length?<LoaderCircle className="spinner"/>:pages.map(page=><Sheet key={page.type} page={page} open={()=>setModal(page)}/>)}
        </div>
        <div className="arc-note" role="status">{message&&<><Check/>{message} · </>}Изменения в макете видны только вам и исчезнут при перезагрузке.</div>
      </section>
    </div>
    {modal==='copy'&&<Modal title="Создать копию" onClose={close}>
      <div className="form">
        <p>Меню за {readable(date)} останется в архиве. Выберите дату для нового черновика.</p>
        <label>Новая дата<input type="date" min="2000-01-01" max="2100-12-31" value={copyDate} onChange={e=>setCopyDate(e.target.validity.valid?e.target.value:'')}/></label>
        {copyDate===date?<p className="notice">Выберите другую дату.</p>:db[copyDate]&&<p className="notice">На эту дату уже есть меню. Копию можно будет сохранить как следующую версию.</p>}
        <div className="bottom"><button className="btn" onClick={close}>Отмена</button><button className="btn primary" disabled={!copyDate||copyDate===date} onClick={()=>{setDraft({...entry,date:copyDate});setMessage('');close()}}>Создать черновик</button></div>
      </div>
    </Modal>}
    {modal==='publish'&&<Modal title="Сохранить в архив?" onClose={close}>
      <p>Меню за {readable(entry.date)}. {db[entry.date]?'Будет создана версия '+(db[entry.date].length+1)+'. Предыдущие версии останутся в архиве.':'В календаре появится новая запись.'}</p>
      <p className="helper">Это демонстрация. Общий сервер пока не подключён.</p>
      <div className="bottom"><button className="btn" onClick={close}>Отмена</button><button className="btn primary" onClick={publish}>Сохранить</button></div>
    </Modal>}
    {modal?.canvas&&<Modal title={labels[modal.type]} onClose={close}><img className="zoom-sheet" src={modal.canvas.toDataURL("image/jpeg",.93)} alt={labels[modal.type]}/></Modal>}
  </main>
}
createRoot(document.getElementById("root")).render(<ArchivePreview/>);
