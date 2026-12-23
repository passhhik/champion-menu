import {useState,useRef,useEffect} from "react";
import {Upload, RotateCcw} from "lucide-react";
import {defaults,storeSettings,readQR} from "../lib/stationery.js";
import {renderMenu} from "../lib/menu-render.js";

const meals={breakfast:"Завтрак",lunch:"Обед"};
const tabs={head:"Шапка",foot:"Подвал",qr:"QR-код"};

export default function MenuSettings({Dialog,value,initialMeal,theme,date,close,save}){
  const [draft,setDraft]=useState(value);
  const [meal,setMeal]=useState(initialMeal);
  const [tab,setTab]=useState("head");
  const [busy,setBusy]=useState(false);
  const [both,setBoth]=useState(false);
  const beforeBoth=useRef(null);
  function bothMenus(on){
    setBoth(on);
    const other=meal==="lunch"?"breakfastQr":"lunchQr";
    if(on){
      beforeBoth.current={key:other,value:draft[other]};
      if(current)change(other,current);
    }else if(beforeBoth.current){
      change(beforeBoth.current.key,beforeBoth.current.value);
      beforeBoth.current=null;
    }
  }
  const [problem,setProblem]=useState("");
  const [previewError,setPreviewError]=useState("");
  const file=useRef(null),preview=useRef(null),code=useRef(null);
  const qrKey=meal+"Qr",current=draft[qrKey];
  const change=(key,v)=>{setProblem("");setDraft(prev=>({...prev,[key]:v}))};
  const showHead=tab==="head";
  useEffect(()=>{
    let stopped=false;
    const timer=setTimeout(async()=>{
      try{
        const {canvas}=await renderMenu({sections:[]},meal,date,theme,3,draft);
        if(stopped)return;
        const band=preview.current;
        band.width=canvas.width;band.height=(showHead?92:53)*3;
        band.getContext("2d").drawImage(canvas,0,showHead?0:band.height-canvas.height);
        if(code.current){
          const ctx=code.current.getContext("2d");
          ctx.imageSmoothingEnabled=false;
          ctx.drawImage(canvas,449*3,796*3,34*3,34*3,0,0,136,136);
        }
        setPreviewError("");
      }catch(e){if(!stopped)setPreviewError(e.message)}
    },70);
    return ()=>{stopped=true;clearTimeout(timer)};
  },[draft,meal,theme,tab,date,showHead]);
  async function replaceQR(input){
    const svg=input.files?.[0];input.value="";
    if(!svg)return;
    setBusy(true);setProblem("");
    try{
      const qr=await readQR(svg);
      setDraft(prev=>({...prev,...(both?{breakfastQr:qr,lunchQr:qr}:{[qrKey]:qr})}));
    }catch(e){setProblem(e.message)}
    finally{setBusy(false)}
  }
  function apply(){
    const next=Object.fromEntries(Object.entries(draft).map(([k,v])=>[k,typeof v==="string"?v.trim():v]));
    try{storeSettings(next)}
    catch{setProblem("Не удалось сохранить настройки. Проверьте свободное место и доступ к хранилищу браузера.");return}
    save(next);
  }
  function field(key,label,max,rows=1){
    const attrs={value:draft[key],maxLength:max*rows+rows-1,
      onChange:e=>change(key,e.target.value),placeholder:key.endsWith("Title")?"Введите заголовок":rows===1?"Не показывать":"Оставьте пустым, чтобы скрыть"};
    return <label key={key}>{label}
      {rows===1?<input {...attrs}/>:<textarea rows={rows} {...attrs}/>}
    </label>
  }
  const errors=[];
  for(const [key,name,max,n] of [["buffet","Буфет",26,3],["cafe","Кафе",24,3],["caption","Подпись к QR-коду",24,2]]){
    const lines=draft[key].split("\n");
    if(lines.length>n||lines.some(l=>l.length>max))errors.push(name+" — до "+n+" строк, не более "+max+" знаков в строке.");
  }
  const noTitle=Object.keys(meals).find(k=>!draft[k+"Title"].trim());
  if(noTitle)errors.push("Заполните заголовок для меню «"+meals[noTitle]+"».");
  const reset=()=>{setDraft({...defaults});setProblem("");setPreviewError("");setBoth(false)};
  return <Dialog title="Шапка и подвал" busy={busy} close={close}>
    <div className="info-editor">
      <div className="info-toolbar">
        <div className="info-tabs" role="group" aria-label="Раздел настроек">
          {Object.entries(tabs).map(([id,label])=><button type="button" disabled={busy} key={id} aria-pressed={tab===id} onClick={()=>{setProblem("");setTab(id)}}>{label}</button>)}
        </div>
        <div className="info-meals" role="group" aria-label="Меню для настройки">
          {Object.entries(meals).map(([id,label])=><button type="button" key={id} disabled={busy} aria-pressed={meal===id} onClick={()=>{setProblem("");setBoth(false);setMeal(id)}}>{label}</button>)}
        </div>
      </div>
      <div className="info-band"><canvas ref={preview} role="img" aria-label={showHead?"Предпросмотр шапки":"Предпросмотр подвала"}/></div>
      <div className="form info-content">
        {showHead&&<>
          {field(meal+"Title","Заголовок",24)}
          {field(meal+"Time","Время или подпись под заголовком",42)}
        </>}
        {tab==="foot"&&<>
          <div className="info-pair">{field("buffet","Буфет",26,3)}{field("cafe","Кафе",24,3)}</div>
          <label className="option"><input type="checkbox" checked={draft.showDate} onChange={e=>change("showDate",e.target.checked)}/>Показывать дату меню</label>
          <small>Расписание и дата настраиваются сразу для обоих меню.</small>
        </>}
        {tab==="qr"&&<>
          <div className="info-qr">
            <canvas width="136" height="136" ref={code} role="img" aria-label="Текущий QR-код"/>
            <div>
              <strong>{busy?"Проверяем код…":current?.name||"Исходный QR-код"}</strong>
              <small>Квадратный SVG до 500 КБ</small>
              <input hidden type="file" ref={file} accept=".svg,image/svg+xml" onChange={e=>replaceQR(e.currentTarget)}/>
              <div className="info-pick">
                <button className="btn" disabled={busy} onClick={()=>file.current.click()}><Upload/>Заменить SVG</button>
                {current&&<button className="link" disabled={busy} onClick={()=>{change(qrKey,null);if(both)change(meal==="lunch"?"breakfastQr":"lunchQr",null)}}>Вернуть исходный</button>}
              </div>
              <label className="option"><input type="checkbox" checked={both} disabled={busy} onChange={e=>bothMenus(e.target.checked)}/>Один QR-код для обоих меню</label>
            </div>
          </div>
          {field("caption","Подпись к QR-коду для обоих меню",24,2)}
        </>}
      </div>
      {(problem||errors.length>0||previewError)&&<p className="error" role="alert">{problem||errors[0]||previewError}</p>}
      <div className="info-bottom">
        <button className="info-reset" type="button" disabled={busy} onClick={reset}><RotateCcw/>Сбросить всё</button>
        <button className="btn" disabled={busy} onClick={close}>Отмена</button>
        <button className="btn primary" disabled={busy||!!errors.length||!!previewError} onClick={apply}>Сохранить</button>
      </div>
      <small className="muted">Изменения сохраняются в этом браузере и применяются к новым меню.</small>
    </div>
  </Dialog>;
}
