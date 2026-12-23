import {useState,useEffect,useRef} from "react";
import {RotateCcw} from "lucide-react";
import {breakfastDefaults,breakfastOptions} from "../lib/breakfast-layout.js";
import {storeSettings} from "../lib/stationery.js";
import {renderMenu} from "../lib/menu-render.js";

export default function BreakfastSpacing({Dialog,info,model,save,close}){
  const [draft,setDraft]=useState(()=>breakfastOptions(info));
  const [status,setStatus]=useState(null);
  const [error,setError]=useState("");
  const preview=useRef(null);
  useEffect(()=>{
    let active=true;
    const timer=setTimeout(async()=>{
      try{
        const page=await renderMenu(model.menus.breakfast,"breakfast",model.date,model.theme,2.5,{...info,...draft});
        if(!active)return;
        const target=preview.current;
        const thumb=document.createElement("canvas");
        target.replaceChildren(thumb);
        thumb.width=Math.round(thumb.clientWidth*window.devicePixelRatio);
        thumb.height=Math.round(thumb.width*842/595);
        const ctx=thumb.getContext("2d");
        ctx.imageSmoothingQuality="high";
        ctx.drawImage(page.canvas,0,0,thumb.width,thumb.height);
        setStatus({draft,layout:page.layout});
      }catch(e){
        if(active){setError(e.message);setStatus(null)}
      }
    },55);
    return ()=>{active=false;clearTimeout(timer)};
  },[model,info,draft]);

  function slider(key,label,min,max){
    return <label className="space-range">
      <span>{label}<output>{draft[key]} пт</output></span>
      <input type="range" aria-label={label} aria-valuetext={draft[key]+" пт"}
        min={min} max={max} value={draft[key]} onChange={e=>{
          const v=Number(e.target.value);
          const next={...draft,[key]:v};
          if(key==="breakfastMax")next.breakfastMin=Math.min(next.breakfastMin,v);
          setError("");setDraft(breakfastOptions(next));
        }}/>
    </label>
  }
  function apply(){
    const next={...info,...draft};
    try{storeSettings(next)}
    catch{setError("Не удалось сохранить отступы в этом браузере.");return}
    save(next);
  }
  const layout=status?.layout;
  return <Dialog title="Отступы завтрака" close={close}>
    <div className="spacing-body">
      <div className="spacing-preview" ref={preview} role="img" aria-label="Предпросмотр утреннего меню"/>
      <div className="spacing-fields">
        <p>Редактор учитывает число строк и переносы. Настройки общие для обоих оформлений.</p>
        <fieldset disabled={!!status&&!layout}>
          <legend>Между блоками слева</legend>
          {slider("breakfastMin","Минимум",8,28)}
          {slider("breakfastMax","Максимум",8,44)}
        </fieldset>
        <fieldset disabled={!!status&&!layout}>
          <legend>Внизу листа</legend>
          {slider("breakfastFooter","Запас над подвалом",12,60)}
        </fieldset>
        <div className="spacing-note muted" aria-live="polite">
          {layout?<><span>Вокруг открыток · {Math.round(layout.slots[0].gap)} пт</span>
            <span>Над подвалом · {Math.round(layout.footerGap)} пт</span>
            {layout.footerGap<draft.breakfastFooter-.5&&<span>Запас уменьшен, чтобы всё поместилось на лист.</span>}</>:
            status?"В компактной вёрстке редактор подбирает интервалы автоматически.":"Рассчитываем отступы…"}
        </div>
      </div>
    </div>
    {error&&<p className="error" role="alert">{error}</p>}
    <div className="info-bottom spacing-actions">
      <button type="button" className="info-reset" onClick={()=>{setError("");setDraft({...breakfastDefaults})}}><RotateCcw/>По умолчанию</button>
      <button className="btn" onClick={close}>Отмена</button>
      <button className="btn primary" disabled={status?.draft!==draft||!layout} onClick={apply}>Сохранить</button>
    </div>
  </Dialog>
}
