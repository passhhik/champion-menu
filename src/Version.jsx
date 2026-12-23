import {useState,useEffect} from "react";

const build=document.querySelector('meta[name="menu-build"]')?.content;
const labels={checking:"Проверка…",ok:"Актуально",new:"Есть обновление",offline:"Нет сети",unknown:"Не проверено"};
const stamp=build&&new Date(build);
const version=stamp?.toLocaleDateString("ru-RU",{day:"2-digit",month:"2-digit",year:"numeric",timeZone:"Europe/Moscow"}).split(".").reverse().join(".");
export default function Version(){
  const [state,setState]=useState("checking");
  useEffect(()=>{
    if(!build)return;
    let controller,last=0;
    async function check(){
      if(document.hidden||Date.now()-last<60000)return;
      last=Date.now();
      controller?.abort();
      const req=controller=new AbortController();
      const timer=setTimeout(()=>req.abort(),7000);
      try{
        // Query bypasses the offline worker's cached copy of index.html.
        const res=await fetch("./index.html?build="+last,{signal:req.signal,cache:"no-store",referrerPolicy:"no-referrer"});
        if(!res.ok)throw Error();
        const html=await res.text();
        const value=html.match(/<meta name="menu-build" content="([^"]+)"/)?.[1];
        if(controller===req)setState(value===build?"ok":Date.parse(value)>stamp.getTime()?"new":"unknown");
      }catch{if(controller===req)setState(navigator.onLine?"unknown":"offline")}
      finally{clearTimeout(timer)}
    }
    function offline(){controller?.abort();controller=null;last=0;setState("offline")}
    const interval=setInterval(check,15*60000);
    window.addEventListener("online",check);
    window.addEventListener("offline",offline);
    document.addEventListener("visibilitychange",check);
    if(navigator.onLine)check();else offline();
    return ()=>{
      controller?.abort();controller=null;clearInterval(interval);
      window.removeEventListener("online",check);
      window.removeEventListener("offline",offline);
      document.removeEventListener("visibilitychange",check);
    };
  },[]);
  const title=stamp?"Сборка от "+stamp.toLocaleString("ru-RU",{timeZone:"Europe/Moscow"})+" МСК":"";
  return <div className="brand-caption">
    <h1>Редактор меню</h1>
    {build&&<small className={"build "+state} role="status" title={title+(state==="new"?". Обновите страницу, когда закончите редактирование.":"")}>
      v{version}<i/>{labels[state]}
    </small>}
  </div>
}
