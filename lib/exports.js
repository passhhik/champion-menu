// Both formats use the editor's final canvas so line breaks and prices match the preview.
const mealNames = { breakfast: "Завтрак", lunch: "Обед" };
const a4 = "595.276 841.89";

function displayDate(date) {
  const parsed = new Date(date + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== date) {
    throw new Error("Укажите корректную дату меню.");
  }
  return date.split("-").reverse().join(".");
}

const monthNames = "января февраля марта апреля мая июня июля августа сентября октября ноября декабря".split(" ");
export const defaultLetter="Коллеги, добрый день!\n\nПожалуйста, распечатайте меню столовой «Чемпион» на {дата}.\n\nСпасибо!";
export function menuMessage(date,signature='',template=defaultLetter) {
  const [day, month] = displayDate(date).split(".");
  const when = day + " " + monthNames[Number(month) - 1];
  const to = "press@fcpsr.ru";
  const subject = "Меню на " + when;
  const body = template.trim().replaceAll("{дата}",when).replace(/\r?\n/g,"\r\n") + "\r\n\r\n" + signature.trim().replace(/\r?\n/g,"\r\n");
  return {to, subject, body, href:"mailto:" + to + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body)};
}

export function jpgName(type, date) {
  const [day, month] = displayDate(date).split(".");
  const title = type === "breakfast" ? "Утреннее" : "Обеденное";
  return `${title} меню на ${day} ${monthNames[Number(month) - 1]}.jpg`;
}

function jpeg(canvas) {
  return new Promise((resolve, reject) => {
    const failure = new Error("Не удалось сохранить изображение меню. Проверьте загрузку иллюстраций.");
    if (!canvas?.width || !canvas.height) return reject(failure);
    try {
      canvas.toBlob(blob => {
        if (blob?.size && blob.type === "image/jpeg") resolve(blob);
        else reject(failure);
      }, "image/jpeg", 0.97);
    } catch {
      reject(failure);
    }
  });
}

// PDF 1.4. Each page references one unmodified JPEG blob. All string parts are ASCII,
// so byte offsets for the cross-reference table stay exact without flattening the file.
function pdf(images, name) {
  const parts = [], offsets = [0];
  let size = 0;
  function append(part) {
    parts.push(part);
    size += typeof part === "string" ? part.length : part.size ?? part.byteLength;
  }
  function object(...contents) {
    const id = offsets.length;
    offsets.push(size);
    append(id + " 0 obj\n");
    contents.forEach(append);
    append("\nendobj\n");
  }

  append("%PDF-1.4\n");
  append(new Uint8Array([37, 226, 227, 207, 211, 10]));
  object("<< /Type /Catalog /Pages 2 0 R >>");
  const kids = images.map((_, i) => (3 + 3 * i) + " 0 R").join(" ");
  object(`<< /Type /Pages /Count ${images.length} /Kids [${kids}] >>`);
  for (const { blob, width, height } of images) {
    const page = offsets.length;
    object(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${a4}] ` +
      `/Resources << /XObject << /Menu ${page + 1} 0 R >> >> /Contents ${page + 2} 0 R >>`);
    object(`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} ` +
      `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${blob.size} >>\nstream\n`,
      blob, "\nendstream");
    const ops = "q\n595.276 0 0 841.89 0 0 cm\n/Menu Do\nQ\n";
    object(`<< /Length ${ops.length} >>\nstream\n${ops}endstream`);
  }

  const xref = size;
  append(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (const offset of offsets.slice(1)) append(String(offset).padStart(10, "0") + " 00000 n \n");
  append(`trailer\n<< /Root 1 0 R /Size ${offsets.length} >>\nstartxref\n${xref}\n%%EOF\n`);
  return new File(parts, name, { type: "application/pdf" });
}

export async function makeFiles(pages, format, date) {
  const stamp = displayDate(date);
  if (!["pdf", "jpg"].includes(format)) throw new Error("Выберите формат PDF или JPG.");
  if (!pages?.length) throw new Error("Выберите меню для выгрузки.");
  const images = [];
  for (const { canvas, type } of pages) {
    const blob = await jpeg(canvas);
    images.push({ blob, type, width: canvas.width, height: canvas.height });
  }
  if (format === "jpg") {
    return images.map(({ blob, type }) =>
      new File([blob], jpgName(type, date), { type: blob.type }));
  }
  const title = images.length === 1 ? mealNames[images[0].type] : "Меню";
  return [pdf(images, `${title} ${stamp}.pdf`)];
}

function encodeText(text) {
  return btoa(String.fromCharCode(...new TextEncoder().encode(text)));
}

// 57 bytes make one 76-character MIME line. Keep the intermediate strings small.
async function appendAttachment(parts, file) {
  const chunkSize = 57 * 256;
  for (let start = 0; start < file.size; start += chunkSize) {
    const bytes = new Uint8Array(await file.slice(start, start + chunkSize).arrayBuffer());
    parts.push(btoa(String.fromCharCode(...bytes)).match(/.{1,76}/g).join("\r\n"), "\r\n");
  }
}

export async function makeDraft(files, date, signature='', template=defaultLetter) {
  const stamp = displayDate(date);
  if (!files?.length) throw new Error("Подготовьте меню для отправки.");
  const boundary = "menu_" + crypto.randomUUID();
  const mail = menuMessage(date, signature, template);
  const subject = encodeText(mail.subject);
  const body = encodeText(mail.body);
  const parts = [
    "X-Unsent: 1",
    "To: " + mail.to,
    "Date: " + new Date().toUTCString().replace("GMT", "+0000"),
    `Subject: =?UTF-8?B?${subject}?=`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    "",
    "--" + boundary,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    body.match(/.{1,76}/g).join("\r\n"),
    ""
  ];
  const message = [parts.join("\r\n")];
  for (const file of files) {
    if (!file.size || !["application/pdf", "image/jpeg"].includes(file.type)) {
      throw new Error("Вложите меню в формате PDF или JPG.");
    }
    message.push([
      "--" + boundary,
      `Content-Type: ${file.type};\r\n name="=?UTF-8?B?${encodeText(file.name)}?="`,
      "Content-Transfer-Encoding: base64",
      `Content-Disposition: attachment;\r\n filename*=UTF-8''${encodeURIComponent(file.name)}`,
      "", ""
    ].join("\r\n"));
    await appendAttachment(message, file);
  }
  message.push("--" + boundary + "--\r\n");
  return new File(message, `Меню ${stamp}.eml`, { type: "message/rfc822" });
}
