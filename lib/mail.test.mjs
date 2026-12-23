import {test} from "node:test";
import assert from "node:assert/strict";
import {menuMessage,makeDraft} from "./exports.js";

test("Ссылка для печати меню берёт дату из меню и оставляет место под подпись",()=>{
  const url=new URL(menuMessage("2027-01-05").href);
  assert.equal(url.protocol,"mailto:");
  assert.equal(url.pathname,"press@fcpsr.ru");
  assert.equal(url.searchParams.get("subject"),"Меню на 05 января");
  assert.match(url.searchParams.get("body"),/^Коллеги, добрый день!\r\n\r\nПожалуйста, распечатайте меню столовой «Чемпион» на 05 января\.\r\n\r\nСпасибо!\r\n\r\n$/);
  assert.throws(()=>menuMessage("2026-02-29"));
});

test("Запасной черновик использует тот же текст и включает оба файла",async()=>{
  const date="2026-12-22";
  const {subject,body}=menuMessage(date);
  const draft=await makeDraft(["утро","обед"].map(k=>new File([k],k+".jpg",{type:"image/jpeg"})),date);
  const contents=await draft.text();
  assert.ok(contents.includes("Subject: =?UTF-8?B?"+Buffer.from(subject).toString("base64")+"?="));
  assert.ok(contents.replaceAll("\r\n","").includes(Buffer.from(body).toString("base64")));
  assert.equal(contents.match(/Content-Disposition: attachment/g).length,2);
});
