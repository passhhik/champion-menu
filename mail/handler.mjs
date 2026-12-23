import { jpgName } from "../lib/exports.js";
import { Buffer } from "node:buffer";

const maxFiles = 12 * 1024 * 1024;
const maxBody = maxFiles + 64 * 1024;

// Check actual bytes as well as Content-Length before invoking the multipart parser.
async function readForm(request) {
  const type = request.headers.get("content-type") ?? "";
  if (!/^multipart\/form-data\s*;/i.test(type) || !request.body) return 415;
  if (Number(request.headers.get("content-length")) > maxBody) return 413;
  let size = 0;
  const chunks = [];
  for await (const chunk of request.body) {
    size += chunk.byteLength;
    if (size > maxBody) return 413;
    chunks.push(chunk);
  }
  return new Response(Buffer.concat(chunks, size), {
    headers: { "Content-Type": type },
  }).formData();
}

async function messageFor(form) {
  if ([...form.keys()].some(key => key !== "date" && key !== "menu")) return;
  const date = form.get("date");
  if (form.getAll("date").length !== 1 || typeof date !== "string" ||
      !/^20\d{2}-\d\d-\d\d$|^2100-\d\d-\d\d$/.test(date)) return;
  const day = new Date(date + "T00:00:00Z");
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== date) return;

  const files = form.getAll("menu");
  if (!files.length || files.length > 2 || files.some(f => !(f instanceof File) || !f.size)) return;
  if (files.reduce((sum, f) => sum + f.size, 0) > maxFiles) return;
  const stamp = date.split("-").reverse().join(".");
  const attachments = [];
  for (const file of files) {
    const pdf = files.length === 1 && file.type === "application/pdf";
    if (!pdf && file.type !== "image/jpeg") return;
    const content = Buffer.from(await file.arrayBuffer());
    if (pdf) {
      if (content.subarray(0, 5).toString() !== "%PDF-" ||
          content.subarray(-12).toString().trimEnd().slice(-5) !== "%%EOF") return;
    } else if (content[0] !== 255 || content[1] !== 216 || content[2] !== 255 ||
               content.at(-2) !== 255 || content.at(-1) !== 217) return;
    // Build trusted filenames. Never interpolate arbitrary multipart fields into headers.
    const label = /^(Завтрак|Обед) /.exec(file.name)?.[1] ?? "Меню";
    const type = /^(Утреннее меню на|Завтрак) /.test(file.name) ? "breakfast" :
      /^(Обеденное меню на|Обед) /.test(file.name) ? "lunch" : null;
    const filename = pdf ? label + " " + stamp + ".pdf" : type ? jpgName(type, date) : "Меню " + stamp + ".jpg";
    if (attachments.some(a => a.filename === filename)) return;
    attachments.push({ filename, contentType: file.type, content });
  }
  return {
    to: "press@fcpsr.ru",
    subject: "Меню на " + stamp,
    text: "Добрый день!\n\nВо вложении меню столовой «Чемпион» на " + stamp + ".",
    attachments,
  };
}

export function createMailHandler({ origin, authorize, deliver }) {
  if (!origin?.startsWith("https://") || new URL(origin).origin !== origin ||
      typeof authorize !== "function" || typeof deliver !== "function") {
    throw new TypeError("Укажите HTTPS-источник, проверку прав и почтовый транспорт.");
  }
  return async function handle(request) {
    const headers = { "Cache-Control": "no-store", Vary: "Origin" };
    const reply = status => Response.json({ accepted: status === 202 }, { status, headers });
    if (request.headers.get("origin") !== origin) return reply(403);
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Credentials"] = "true";
    if (request.method === "OPTIONS") {
      headers["Access-Control-Allow-Methods"] = "POST";
      headers["Access-Control-Allow-Headers"] = "Content-Type, X-Menu-Action";
      return new Response(null, { status: 204, headers });
    }
    if (request.method !== "POST") return reply(405);
    if (request.headers.get("x-menu-action") !== "send") return reply(403);
    try {
      if (await authorize(request) !== true) return reply(403);
    } catch {
      return reply(503);
    }
    let message;
    try {
      const form = await readForm(request);
      if (typeof form === "number") return reply(form);
      message = await messageFor(form);
    } catch {
      return reply(400);
    }
    if (!message) return reply(400);
    try {
      return reply(await deliver(message) === true ? 202 : 502);
    } catch {
      return reply(502);
    }
  };
}
