import {jpgName,menuMessage} from "./exports.js";

const site="https://passhhik.github.io/champion-menu/";
export const maxSignature=240;
export const signatureKey="champion.mail.signature.v1";
export function signatureForBrowser(){
  try{return (localStorage.getItem(signatureKey)||"").slice(0,maxSignature)}catch{return ""}
}

export function printForm(date,signature,files,receipt){
  if(!/^[a-f0-9-]{36}$/.test(receipt)||signature.length>maxSignature)throw Error("Проверьте данные письма.");
  const {subject,body,to}=menuMessage(date,signature);
  const fields={
    _subject:subject,
    _url:site,
    _next:site+"?receipt="+receipt,
    "Сообщение":body.trim()
  };
  if(!files.length||files.length>2||files.reduce((n,f)=>n+f.size,0)>10000000)
    throw Error("Для отправки выберите один или два JPG общим размером до 10 МБ.");
  const attached=new Set();
  for(const f of files){
    const type=["breakfast","lunch"].find(k=>jpgName(k,date)===f.name);
    if(!type||!f.size||f.type!=="image/jpeg"||attached.has(type))throw Error("Проверьте файлы меню.");
    attached.add(type);
    fields[type]=f;
  }
  return {url:"https://formsubmit.co/"+to,fields};
}

// A regular multipart form lets the provider handle file uploads and CAPTCHA.
// No URL fragment, workbook, dictionary, or session state goes into this form.
export function submitPrint(data){
  const form=document.createElement("form");
  form.action=data.url;
  form.method="POST";
  form.enctype="multipart/form-data";
  form.target="_blank";
  form.rel="noopener";
  form.hidden=true;
  for(const [name,value] of Object.entries(data.fields)){
    const el=document.createElement("input");
    el.name=name;
    if(value instanceof File){
      el.type="file";
      const transfer=new DataTransfer();
      transfer.items.add(value);
      el.files=transfer.files;
      if(el.files.length!==1)throw Error("Браузер не добавил JPG. Скачайте письмо с вложениями.");
    }else{
      el.type="hidden";el.value=value;
    }
    form.append(el);
  }
  document.body.append(form);
  try{form.submit()}finally{setTimeout(()=>form.remove(),1000)}
}

export function activationForm(){
  return {
    url:"https://formsubmit.co/press@fcpsr.ru",
    fields:{_url:site,_subject:"Подключение меню столовой «Чемпион»",Сообщение:"Проверка подключения. Печатать меню не нужно."}
  };
}
