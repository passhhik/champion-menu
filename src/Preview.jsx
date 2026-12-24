import {useEffect,useRef,useState} from "react";
import {LoaderCircle,Maximize2,Minimize2,Minus,Plus,Snowflake} from "lucide-react";
import Snowfall from "./Snowfall.jsx";
import {renderMenu} from "../lib/menu-render.js";

export const labels={breakfast:"Завтрак",lunch:"Обед"};
export const displayDate=date=>date?new Date(date+"T12:00:00").toLocaleDateString("ru-RU",{day:"numeric",month:"long",year:"numeric"}).replace(/ г\.$/,""):"Выберите дату";
export const errorMessage=e=>e instanceof Error?e.message:"Повторите попытку.";

export function IconButton({title,children,className="",...props}){
  return <button type="button" className={"icon "+className} aria-label={title} title={title} {...props}>{children}</button>;
}

export function ThemeSwitch({theme,change}){
  const holiday=theme==="holiday";
  return <div className="theme-switch">
    <button type="button" tabIndex={-1} className={holiday?"":"chosen"} onClick={()=>{if(holiday) change("regular")}}>Обычное</button>
    <button type="button" role="switch" aria-checked={holiday} aria-label="Новогоднее оформление" className="theme-track"
      title={holiday?"Включить обычное оформление":"Включить новогоднее оформление"}
      onClick={()=>change(holiday?"regular":"holiday")}><span/></button>
    <button type="button" tabIndex={-1} className={holiday?"chosen":""} onClick={()=>{if(!holiday) change("holiday")}}><Snowflake/>Новогоднее</button>
  </div>
}


export function Preview({info,model,meal,change,onPick,selected,record}){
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
        if(!model.example&&(page.issues.length||page.compact))record?.("Макет",{date:model.date,meal:labels[meal],message:page.issues.join(" ")||"Плотная верстка",theme:model.theme});
        setResult(page);
        mount.current.replaceChildren(page.canvas);
      }catch(e){
        if(!current)return;
        if(!model.example)record?.("Макет",{date:model.date,meal:labels[meal],message:errorMessage(e),theme:model.theme});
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
