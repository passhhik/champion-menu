import {readFileSync} from "node:fs";
import {digest} from "../lib/print-mail.js";

if(!process.argv[2])throw Error("Укажите путь к файлу служебной ссылки.");
const source=readFileSync(process.argv[2],"utf8").trim();
const token=/^https:\/\/passhhik\.github\.io\/champion-menu\/#team=([a-f0-9]{64})$/.exec(source)?.[1];
if(!token)throw Error("В файле должна быть только служебная ссылка редактора.");
console.log(await digest(await digest("champion-print-v1:"+token)));
