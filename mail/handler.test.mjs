import test from "node:test";
import assert from "node:assert/strict";
import { makeFiles } from "../lib/exports.js";
import { createMailHandler } from "./handler.mjs";

const origin = "https://example.org";
const date = "2026-12-22";
const canvas = {
  width: 1, height: 1,
  toBlob(callback) {
    callback(new Blob([Uint8Array.of(255, 216, 255, 224, 255, 217)], { type: "image/jpeg" }));
  },
};
const pages = ["breakfast", "lunch"].map(type => ({ type, canvas }));

async function post(format = "pdf", edit = () => {}) {
  const body = new FormData();
  body.set("date", date);
  for (const file of await makeFiles(pages, format, date)) body.append("menu", file);
  const headers = new Headers({ origin, "X-Menu-Action": "send" });
  edit(body, headers);
  return new Request("https://mail.example.org/menu", { method: "POST", headers, body });
}

test("Редактор передаёт один PDF или два JPG только на служебный адрес", async () => {
  const messages = [];
  const handle = createMailHandler({
    origin, authorize: () => true, deliver(message) { messages.push(message); return true; },
  });
  for (const format of ["pdf", "jpg"]) {
    const response = await handle(await post(format));
    assert.equal(response.status, 202);
    assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
    assert.deepEqual(await response.json(), { accepted: true });
  }
  assert.equal(messages[0].to, "press@fcpsr.ru");
  assert.deepEqual(messages[0].attachments.map(a => a.filename), ["Меню 22.12.2026.pdf"]);
  assert.deepEqual(messages[1].attachments.map(a => a.filename), [
    "Утреннее меню на 22 декабря.jpg", "Обеденное меню на 22 декабря.jpg",
  ]);
});

test("Отклонение подмены источника, ошибочных полей, файла и превышения лимита", async () => {
  let calls = 0;
  const options = { origin, authorize: () => true, deliver() { calls++; return true; } };
  const handle = createMailHandler(options);
  for (const [status, edit] of [
    [403, (_, h) => h.set("Origin", "https://another.example.org")],
    [403, (_, h) => h.delete("X-Menu-Action")],
    [400, f => f.set("date", "2026-02-30")],
    [400, f => f.append("to", "wrong@example.org")],
    [400, f => f.append("menu", f.get("menu"))],
    [400, f => f.set("menu", new File(["fake"], "menu.pdf", { type: "application/pdf" }))],
    [413, f => f.set("menu", new File([new Uint8Array(13 * 1024 ** 2)], "large.pdf"))],
  ]) assert.equal((await handle(await post("pdf", edit))).status, status);
  const forbidden = createMailHandler({ ...options, authorize: () => false });
  assert.equal((await forbidden(await post())).status, 403);
  assert.equal(calls, 0);
});

test("Почтовый сервис должен явно подтвердить приём", async () => {
  const handle = createMailHandler({ origin, authorize: () => true, deliver: () => false });
  const response = await handle(await post("jpg"));
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { accepted: false });
});

test("Отдельный утренний JPG с двузначным днём и месяцем без года", async () => {
  const files = await makeFiles(pages.slice(0,1), "jpg", "2027-01-04");
  assert.deepEqual(files.map(f=>f.name), ["Утреннее меню на 04 января.jpg"]);
});
