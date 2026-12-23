import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {runInNewContext} from "node:vm";
import {jpgName,defaultLetter,makeDraft} from "./exports.js";
import {digest,envelope} from "./print-mail.js";
const date="2026-12-22",token="a".repeat(64);
const settings={signature:"Анна",template:defaultLetter};
const jpeg=new Uint8Array([255,216,255,...Array(1024).fill(1),255,217]);
const files=["breakfast","lunch"].map(k=>new File([jpeg],jpgName(k,date),{type:"image/jpeg"}));
async function server(){
  const props=new Map([["MAIL_PROOF_HASH",await digest(await digest("champion-print-v1:"+token))]]);
  const sent=[];
  const api={
    Utilities:{DigestAlgorithm:{},Charset:{},computeDigest:(_,s)=>Array.from(createHash("sha256").update(s).digest()),
      base64Decode:s=>Buffer.from(s,"base64"),newBlob:(raw,type,name)=>({raw,type,name})},
    ContentService:{MimeType:{},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})},
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v)})},
    LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
    MailApp:{getRemainingDailyQuota:()=>100,sendEmail:m=>sent.push(m)}
  };
  runInNewContext(readFileSync(new URL("../mail/Champion.gs",import.meta.url),"utf8"),api);
  return {api,sent,post:obj=>api.doPost({postData:{contents:JSON.stringify(obj),length:JSON.stringify(obj).length}})};
}
const request=()=>envelope(date,files,settings,"#team="+token);
test("Кафе отправляет две страницы, не передавая служебную ссылку и не дублируя запрос",async()=>{
  const {post,sent}=await server(),data=await request();
  assert.ok(!JSON.stringify(data).includes(token));
  assert.equal(post(data).accepted,true);
  assert.equal(post(data).reason,"duplicate");
  assert.equal(post(await request()).reason,"duplicate");
  assert.equal(sent.length,1);
  assert.equal(sent[0].name,"Чемпион Кафе");
  assert.equal(sent[0].to,"press@fcpsr.ru");
  assert.equal(sent[0].subject,"Меню на 22 декабря");
  assert.match(sent[0].body,/22 декабря.*Анна$/s);
  assert.deepEqual(Array.from(sent[0].attachments,a=>a.name),files.map(f=>f.name));
});
test("Отказ без доступа, при подмене адреса, повреждении вложений или исчерпании квоты",async()=>{
  const {post,api,sent}=await server(),data=await request();
  await assert.rejects(envelope(date,files,settings,""));
  assert.equal(post({...data,proof:"b".repeat(64)}).reason,"denied");
  for(const extra of [{to:"a@example.com"},{date:"2026-02-31"},{pages:[]},{pages:[data.pages[0],data.pages[0]]},{pages:[{meal:"lunch",data:"hello"}]}])
    assert.equal(post({...data,...extra}).accepted,false);
  api.MailApp.getRemainingDailyQuota=()=>0;
  assert.equal(post(data).reason,"limit");
  assert.equal(sent.length,0);
});
test("Текст и подпись сохраняются в запасном письме, сбой почты не считается успехом",async()=>{
  const draft=await makeDraft(files,date,"Анна","Распечатайте меню на {дата}.");
  assert.ok((await draft.text()).replaceAll("\r\n","").includes(Buffer.from("Распечатайте меню на 22 декабря.\r\n\r\nАнна").toString("base64")));
  const {api,post}=await server();
  api.MailApp.sendEmail=()=>{throw Error("rejected")};
  assert.equal(post(await request()).accepted,false);
});
