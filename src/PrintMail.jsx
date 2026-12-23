import {useState} from "react";
import {Download,LoaderCircle} from "lucide-react";
import {menuMessage} from "../lib/exports.js";
import {readMail,storeMail,sender} from "../lib/print-mail.js";

export function MailSettings({Dialog,date,direct,close,onDraft,notify}){
  const [settings,change]=useState(readMail);
  const [error,fail]=useState("");
  const [busy,wait]=useState(false);
  const subject=date?menuMessage(date).subject:"Меню на {дата}";
  function save(e){
    e.preventDefault();
    try{storeMail(settings);close();notify("Настройки письма сохранены")}
    catch{fail("Не удалось сохранить настройки. Проверьте доступ к хранилищу браузера.")}
  }
  async function draft(){
    wait(true);fail("");
    try{await onDraft(settings)}catch(e){fail(e.message)}finally{wait(false)}
  }
  return <Dialog title="Письмо" close={close} busy={busy}>
    <form className="form print-mail" onSubmit={save}>
      <dl>
        <dt>От кого</dt><dd>{sender}{!direct&&<span> · не подключено</span>}</dd>
        <dt>Кому</dt><dd>press@fcpsr.ru</dd>
        <dt>Тема</dt><dd>{subject}</dd>
      </dl>
      <label>Текст письма
        <textarea required maxLength={650} rows={6} value={settings.template}
          onChange={e=>change({...settings,template:e.target.value})}/>
      </label>
      <small>Вместо «{"{дата}"}» подставится дата меню.</small>
      <label>Подпись
        <textarea maxLength={240} rows={2} placeholder="Имя и должность" value={settings.signature}
          onChange={e=>change({...settings,signature:e.target.value})}/>
      </label>
      <small>Текст и подпись сохраняются в этом браузере. {direct?"Кнопка отправляет все готовые JPG сразу на указанный адрес.":"Доступно скачивание письма с готовыми JPG. Автоматическая отправка отключена."}</small>
      {error&&<p className="error" role="alert">{error}</p>}
      <div className="bottom">
        {onDraft&&<button type="button" className="link" disabled={busy||!settings.template.trim()} onClick={draft}>
          {busy?<LoaderCircle className="spinner"/>:<Download/>}Скачать .eml</button>}
        <button type="button" className="btn" disabled={busy} onClick={close}>Отмена</button>
        <button className="btn primary" disabled={busy||!settings.template.trim()}>Сохранить</button>
      </div>
    </form>
  </Dialog>
}
