import {useState,useRef} from "react";
import {createRoot} from "react-dom/client";
import {CalendarDays,ChevronDown,ChevronRight,Download,Eye,Mail,Search,Settings,Upload,X} from "lucide-react";
import {Preview,IconButton,labels,displayDate} from "./Preview.jsx";
import {defaults} from "../lib/stationery.js";
import {defaultTheme} from "../lib/season.js";
import example from "./example.js";
import "./styles.css";
import "./demo.css";

const normalize=text=>text.toLowerCase().replaceAll("ё","е").trim();
const preventDrop=e=>e.preventDefault();

function Demo(){
  const [meal,setMeal]=useState("breakfast");
  const [theme,setTheme]=useState(defaultTheme);
  const [query,setQuery]=useState("");
  const [search,setSearch]=useState(false);
  const [collapsed,collapse]=useState([]);
  const [focus,select]=useState("");
  const scroll=useRef(null), searchButton=useRef(null);
  const sections=example.menus[meal].sections;
  const match=item=>normalize(item.title+" "+item.sub).includes(normalize(query));
  function choose(next){
    setMeal(next);select("");collapse([]);setQuery("");setSearch(false);
    scroll.current.scrollTop=0;
  }
  function reveal(si,ii){
    setQuery("");collapse(c=>c.filter(i=>i!==si));
    const id=si+"-"+ii;
    select(id);
    requestAnimationFrame(()=>document.getElementById(id)?.scrollIntoView({block:"nearest"}));
  }
  function closeSearch(){
    setSearch(false);setQuery("");searchButton.current?.focus();
  }
  return <main className="demo" onDragOver={preventDrop} onDrop={preventDrop}>
    <header className="appbar">
      <div className="brand"><img src="./wordmark.svg" alt="Чемпион"/></div>
      <span className="rule"/>
      <div className="brand-caption"><h1>Редактор меню</h1><small className="view-mode"><Eye/>Только просмотр</small></div>
      <div className="actions">
        <button className="btn settings-trigger" disabled><Settings/>Настройки<ChevronDown/></button>
        <button className="btn upload" disabled><Upload/>Загрузить Excel</button>
        <span className="rule"/>
        <button className="btn" disabled><Mail/>Отправить письмо</button>
        <button className="btn primary" disabled><Download/>Скачать</button>
      </div>
    </header>
    <div className="workspace">
      <section className="editor" aria-label="Состав меню">
        <div className="edit-head">
          <div className="edit-title">
            <div className="date"><CalendarDays/>{displayDate(example.date)}</div>
            <button className="icon" aria-label="Поиск по блюдам" aria-expanded={search} ref={searchButton}
              onClick={()=>search?closeSearch():setSearch(true)}><Search/></button>
          </div>
          <div className="tabs" role="tablist" aria-label="Приём пищи">{Object.entries(labels).map(([key,title])=>
            <button key={key} role="tab" aria-selected={key===meal} onClick={()=>choose(key)}>{title}</button>)}</div>
        </div>
        {search&&<div className="search"><Search/><input autoFocus type="search" aria-label="Найти блюдо" placeholder="Найти блюдо" value={query}
          onChange={e=>{setQuery(e.target.value);select("");scroll.current.scrollTop=0}}
          onKeyDown={e=>{if(e.key==="Escape")closeSearch()}}/>
          <IconButton title="Закрыть поиск" onClick={closeSearch}><X/></IconButton></div>}
        <div className="cols table-head"><span/><span>Название блюда</span><span>Порция</span><span>Цена, ₽</span></div>
        <div className="scroll" ref={scroll} role="tabpanel" aria-label={labels[meal]}>
          {!sections.some(s=>s.items.some(match))&&<p className="helper no-match">В этом меню ничего не найдено.</p>}
          {sections.map((s,si)=>{
            const open=!collapsed.includes(si)||!!normalize(query);
            if(!s.items.some(match))return null;
            return <section className="section" key={s.key}>
              <div className="section-head"><button aria-expanded={open} disabled={!!normalize(query)}
                onClick={()=>collapse(c=>open?[...c,si]:c.filter(i=>i!==si))}>
                {open?<ChevronDown/>:<ChevronRight/>}<h2>{s.title}</h2><span>{s.items.filter(match).length}</span>
              </button></div>
              {open&&s.items.map((item,ii)=>{
                if(!match(item))return null;
                const id=si+"-"+ii;
                return <button id={id} key={id} className="dish cols" aria-pressed={focus===id} onClick={()=>select(focus===id?"":id)}>
                  <span/><span className="dish-name">{item.title}{item.sub&&<span className="sub-input">{item.sub}</span>}</span>
                  {["weight","price"].map(field=><span className={"amount "+field} key={field}>
                    {item.rows.map((r,i)=><span key={i}>{r[field]}</span>)}
                  </span>)}
                </button>;
              })}
            </section>;
          })}
        </div>
        <div className="status">Демонстрационное меню</div>
      </section>
      <Preview model={{...example,theme}} info={defaults} meal={meal} change={setTheme} onPick={reveal} selected={focus}/>
    </div>
  </main>;
}
createRoot(document.getElementById("root")).render(<Demo/>);
