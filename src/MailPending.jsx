import {Mail} from "lucide-react";

export function MailPending(){
  return <button type="button" className="btn mail-pending" disabled
    aria-label="Отправить письмо" aria-describedby="mail-status">
    <Mail/><span>Отправить письмо<small id="mail-status">В разработке</small></span>
  </button>
}
