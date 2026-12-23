import {test} from "node:test";
import assert from "node:assert/strict";
import {printForm,activationForm} from "./print-mail.js";
import {jpgName} from "./exports.js";
const date="2027-01-05",id=crypto.randomUUID();
const files=["breakfast","lunch"].map(type=>new File(["jpeg"],jpgName(type,date),{type:"image/jpeg"}));

test("В форму попадают только заданные поля и два файла с датой меню",()=>{
  const {url,fields}=printForm(date,"Ирина",files,id);
  assert.equal(url,"https://formsubmit.co/press@fcpsr.ru");
  assert.deepEqual(Object.keys(fields),["_subject","_url","_next","Сообщение","breakfast","lunch"]);
  assert.equal(fields._subject,"Меню на 05 января");
  assert.ok(fields.Сообщение.endsWith("Спасибо!\r\n\r\nИрина"));
  assert.equal(fields.breakfast,files[0]);
  assert.equal(fields.lunch,files[1]);
  assert.equal(new URL(fields._next).searchParams.get("receipt"),id);
  assert.equal(new URL(fields._url).hash,"");
});

test("Проверка размера и состава вложений до передачи",()=>{
  for(const incoming of [[],[files[0],files[0]], [new File(["x"],"menu.xlsx")], [new File(["1"],files[0].name,{type:"text/plain"})], [new File([new Uint8Array(10000001)],files[0].name,{type:"image/jpeg"})]]){
    assert.throws(()=>printForm(date,"",incoming,id));
  }
  assert.throws(()=>printForm(date,"x".repeat(241),files,id));
  assert.throws(()=>printForm(date,"",files,"invalid"));
});

test("Активация запрашивается отдельно без файлов и пользовательского текста",()=>{
  const {url,fields}=activationForm();
  assert.equal(url,"https://formsubmit.co/press@fcpsr.ru");
  assert.deepEqual(Object.keys(fields),["_url","_subject","Сообщение"]);
  assert.ok(Object.values(fields).every(v=>typeof v==="string"&&!v.includes("#team=")));
});
