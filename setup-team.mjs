// Локальная подготовка. Выходная папка должна находиться вне публичного репозитория.
import {randomBytes,createHash} from "node:crypto";
import {readFileSync,writeFileSync,mkdtempSync} from "node:fs";
import {homedir} from "node:os";
import {join} from "node:path";
const dir=mkdtempSync(join(homedir(),"Downloads","Champion-team-"));
const token=randomBytes(32).toString("hex");
const hash=createHash("sha256").update(token).digest("hex");
const sql=readFileSync(new URL("./team.sql",import.meta.url),"utf8").replace("__TOKEN_SHA256__",hash);
const link="https://passhhik.github.io/champion-menu/#team="+token;
writeFileSync(join(dir,"Ссылка для сотрудников.txt"),link+"\n",{mode:0o600});
writeFileSync(join(dir,"Подключение.sql"),sql,{mode:0o600});
console.log(dir);
