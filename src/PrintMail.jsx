import {useEffect,useState,useRef} from "react";
import {Check,LoaderCircle,Mail,Paperclip,Send} from "lucide-react";
import {menuMessage,makeDraft} from "../lib/exports.js";
import {maxSignature,signatureKey,signatureForBrowser,printForm,submitPrint,activationForm} from "../lib/print-mail.js";
import {snapshot} from "../lib/team.js";

export function Receipt({id}){
  useEffect(()=>{
    if(typeof BroadcastChannel==="function"){
      const channel=new BroadcastChannel("print:"+id);
      channel.postMessage("returned");
      channel.close();
    }
    window.history.replaceState(null,"",location.pathname);
  },[id]);
  return <main className="mail-receipt"><img width="150" src="./wordmark.svg" alt="Чемпион"/>
    <h1>FormSubmit завершил обработку формы</h1>
    <p>Можно закрыть эту вкладку и вернуться в редактор. Доставку проверьте в почте.</p>
  </main>
}

export function PrintMail({Dialog,model,close,prepare,warning,locate,team,download}){
  const [signature,sign]=useState(signatureForBrowser);
  const [files,setFiles]=useState(null);
  const [error,fail]=useState("");
  const [state,setState]=useState("ready");
  const [remembered,setRemembered]=useState(true);
  const [requested,setRequested]=useState(false);
  const waiting=state==="pending",done=state==="returned";
  const lock=useRef(false),channel=useRef(null);
  const msg=model.date&&menuMessage(model.date);
  useEffect(()=>{
    let live=true;
    if(!warning)prepare().then(f=>{if(live)setFiles(f)}).catch(e=>{if(live)fail(e.message)});
    return ()=>{live=false;channel.current?.close()};
  },[]);
  function saveSignature(){
    try{
      if(signature.trim())localStorage.setItem(signatureKey,signature.trim());
      else localStorage.removeItem(signatureKey);
      setRemembered(true);
    }catch{setRemembered(false)}
  }
  function send(){
    if(lock.current||!files||snapshot().phase!=="ready")return;
    try{
      saveSignature();
      const id=crypto.randomUUID();
      const form=printForm(model.date,signature,files,id);
      lock.current=true;fail("");
      if(typeof BroadcastChannel==="function"){
        channel.current=new BroadcastChannel("print:"+id);
        channel.current.onmessage=e=>{if(e.data==="returned"){setState("returned");channel.current.close()}};
      }
      submitPrint(form);
      setState("pending");
    }catch(e){
      channel.current?.close();lock.current=false;
      fail(e.message);
    }
  }
  async function draft(){
    if(!files)return;
    try{saveSignature();download(await makeDraft(files,model.date,signature))}
    catch{fail("Не удалось подготовить письмо. Скачайте JPG из редактора.")}
  }
  return <Dialog title={done?"Форма обработана":waiting?"Проверка отправки":"Отправить письмо"} close={close}>
    <div className="form print-mail">
      {msg&&<div className="address"><Mail/>{msg.to}</div>}
      {msg&&<strong>{msg.subject}</strong>}
      {done||waiting?<p role="status">{done?"FormSubmit вернул подтверждение обработки формы. Доставку проверьте в почте.":"Проверьте результат во вкладке FormSubmit. Если появилась проверка, пройдите её там. Не повторяйте отправку, пока не убедитесь, что письмо не пришло."}</p>:<>
        {msg&&<p className="letter">{msg.body.trim()}</p>}
        <label>Подпись<input value={signature} maxLength={maxSignature} placeholder="Имя и должность" onChange={e=>sign(e.target.value)} onBlur={saveSignature}/></label>
        <small>{remembered?"Подпись сохраняется в этом браузере.":"Не удалось сохранить подпись в браузере."}</small>
        {files?<div className="attachments">{files.map(f=><span key={f.name}><Paperclip/>{f.name}</span>)}</div>:
          !warning&&!error&&<div className="address"><LoaderCircle className="spinner"/>Готовим JPG…</div>}
        {team.phase!=="ready"?<p className="notice">Для отправки с сайта нужно подключение к архиву всех блюд.</p>:
          <details>
            <summary>FormSubmit · первое подключение</summary>
            <p>До первой отправки подтвердите адрес press@fcpsr.ru в письме FormSubmit. До подтверждения вложения не сохраняются. Запрос не содержит меню и подписи.</p>
            <button type="button" className="link" disabled={requested} onClick={()=>{
              if(snapshot().phase!=="ready"||requested)return;
              submitPrint(activationForm());setRequested(true);
            }}>{requested?"Проверьте вкладку FormSubmit":"Запросить письмо активации"}</button>
          </details>}
        <small>FormSubmit обработает JPG и сохранит текст до 30 дней. Проверка может открыться в новой вкладке.</small>
      </>}
      {warning&&<div role="alert" className="error">{warning} <button className="link" onClick={locate}>Исправить</button></div>}
      {error&&<p role="alert" className="error">{error}</p>}
      <div className="bottom">
        {!done&&<button className="link" disabled={!files} onClick={draft}>Скачать .eml</button>}
        <button className="btn" onClick={close}>{done||waiting?"Закрыть":"Отмена"}</button>
        {!waiting&&!done&&<button className="btn primary" disabled={!files||team.phase!=="ready"} onClick={send}><Send/>Отправить</button>}
      </div>
    </div>
  </Dialog>
}
