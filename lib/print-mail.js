import {defaultLetter,jpgName,menuMessage} from "./exports.js";

const storage="champion.print.settings.v2";
export const sender="Чемпион Кафе";
export const endpoint=import.meta.env?.VITE_MENU_MAIL_URL||"";
export const configured=/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(endpoint);

export function readMail(){
  try{
    const saved=JSON.parse(localStorage.getItem(storage));
    return {
      template:typeof saved?.template==="string"&&saved.template.trim()?saved.template.slice(0,650):defaultLetter,
      signature:String(saved?.signature??localStorage.getItem("champion.mail.signature.v1")??"").slice(0,240)
    };
  }catch{return {template:defaultLetter,signature:""}}
}

export function storeMail({template,signature}){
  if(!template.trim()||template.length>650||signature.length>240)throw Error("Проверьте текст письма и подпись.");
  localStorage.setItem(storage,JSON.stringify({template:template.trim(),signature:signature.trim()}));
}

export async function digest(text){
  const data=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));
  return Array.from(new Uint8Array(data),n=>n.toString(16).padStart(2,"0")).join("");
}

async function attachment(file,date){
  const meal=["breakfast","lunch"].find(k=>file.name===jpgName(k,date));
  if(!meal||file.type!=="image/jpeg"||!file.size)throw Error("Проверьте вложения.");
  const bytes=new Uint8Array(await file.arrayBuffer());
  let data="";
  for(let p=0;p<bytes.length;p+=24576)data+=btoa(String.fromCharCode(...bytes.subarray(p,p+24576)));
  return {meal,data};
}

// The deployment receives a mail-only credential, never the staff link.
export async function envelope(date,files,settings,fragment){
  const token=/^#team=([a-f0-9]{64})$/.exec(fragment)?.[1];
  if(!token)throw Error("Нужна служебная ссылка.");
  if(!files.length||files.length>2||files.reduce((s,f)=>s+f.size,0)>8000000)throw Error("В письмо можно вложить до двух JPG общим размером до 8 МБ.");
  const pages=await Promise.all(files.map(f=>attachment(f,date)));
  if(new Set(pages.map(p=>p.meal)).size!==pages.length)throw Error("Вложения повторяются.");
  const {body}=menuMessage(date,settings.signature,settings.template);
  const proof=await digest("champion-print-v1:"+token);
  return {proof,id:crypto.randomUUID(),date,body:body.trim(),pages};
}
export async function submitPrint(date,files,settings){
  if(!configured)throw Error("Почта кафе не подключена.");
  const payload=await envelope(date,files,settings,location.hash);
  let result;
  try{
    const response=await fetch(endpoint,{method:"POST",credentials:"omit",referrerPolicy:"no-referrer",
      headers:{"Content-Type":"text/plain;charset=UTF-8"},body:JSON.stringify(payload),signal:AbortSignal.timeout(60000)});
    if(!response.ok)throw Error();
    result=await response.json();
    if(result.id!==payload.id)throw Error();
  }catch{throw Error("Нет подтверждения отправки. Перед повтором проверьте почту.")}
  if(result.accepted!==true)throw Error(({
    duplicate:"Такое меню только что отправляли. Проверьте почту.",
    denied:"Служебная ссылка не подходит для отправки.",
    limit:"Достигнут лимит отправки. Скачайте письмо в настройках.",
    invalid:"Проверьте дату, текст и вложения."
  })[result.reason]||"Сервис не подтвердил отправку. Проверьте почту.");
}
