import {publishedDish} from "./catalog.js";
import {sourceFields,expandCabbage,eggText,menuTitle} from "./dish-text.js";
import {emptyDictionary,spelling} from "./dictionary.js";

import { cleanPortion } from "./portions.js";

// core.js — логика плагина «Меню столовой «Чемпион»» без привязки к Figma и DOM.
// Чтение xlsx, исправление опечаток, словарь блюд, разбиение «название / описание»,
// объединение вариантов (компоты, чай, сосиски) и объёмов (0,2 / 0,3 л).
const core = (function () {
  'use strict';

  // ---------------------------------------------------------------- константы
  const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const WEEKDAYS = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];

  const SECTION_NAMES = {
    salads: 'Салаты и закуски', soups: 'Первые блюда', mains: 'Вторые блюда', garnish: 'Гарниры',
    drinks: 'Напитки', bakery: 'Выпечка', extras: 'Дополнительно', semi: 'Полуфабрикаты',
    porridge: 'Каши', hearty: 'Сытный завтрак', quick: 'Быстрый завтрак', pancakes: 'Блинчики',
    coffee: 'Кофе', addons: 'Добавки'
  };
  // Заголовки разделов в файле и в макете → ключ раздела
  const SECTION_SYNONYMS = {
    'салаты и закуски': 'salads', 'салаты': 'salads', 'закуски': 'salads',
    'первые блюда': 'soups', 'первое': 'soups', 'супы': 'soups',
    'вторые блюда': 'mains', 'второе': 'mains', 'горячее': 'mains',
    'гарниры': 'garnish', 'гарнир': 'garnish',
    'напитки': 'drinks',
    'выпечка': 'bakery',
    'другое': 'extras', 'дополнительно': 'extras', 'соусы': 'extras',
    'полуфабрикаты': 'semi',
    'каши': 'porridge', 'каша': 'porridge',
    'завтрак': 'hearty', 'сытный завтрак': 'hearty', 'завтраки': 'hearty',
    'сэндвичи и бутерброды': 'quick', 'бутерброды и сэндвичи': 'quick', 'быстрый завтрак': 'quick', 'сэндвичи': 'quick', 'бутерброды': 'quick',
    'блинчики': 'pancakes', 'блины': 'pancakes', 'сырники и блины': 'pancakes',
    'кофе': 'coffee', 'кофе и чай': 'coffee',
    'добавки': 'addons'
  };

  const DEFAULT_SETTINGS = {
    // Отступы между блоками обеденного меню (px)
    gapMin: 10, gapMax: 28, gapAbsMin: 6, bottomMin: 4,
    // Шаг между позициями «Выпечки», если не помещается: сначала 8, потом 7
    bakeryCompress: [8, 7],
    // Разделы, где описание выносится во вторую строку по правилам
    subSections: ['salads', 'soups', 'mains', 'porridge', 'hearty', 'drinks'],
    // Разделы, где описание пишется с заглавной буквы (по умолчанию нигде: дополнения со строчной — решение от 29.10.2026)
    capSub: { lunch: [], breakfast: [] },
    // Разделы, где одинаковые блюда с разной ценой/объёмом и варианты (компоты, чай) объединяются
    mergeSections: ['drinks', 'hearty', 'coffee'],
    // Заменять «ё» на «е»
    yoToE: true,
    // Длинное название переносится на 2 строки вручную (перед «и», после запятой)
    smartBreaks: true
  };

  const GEN_TO_NOM = {
    'вишни': 'вишня', 'вишневый': 'вишня', 'сухофруктов': 'сухофрукты', 'шиповника': 'шиповник', 'каркаде': 'каркаде', 'клюквы': 'клюква',
    'смородины': 'смородина', 'черной смородины': 'черная смородина', 'черноплодной рябины': 'черноплодная рябина',
    'облепихи': 'облепиха', 'клубники': 'клубника', 'ягод': 'ягоды', 'лесных ягод': 'лесные ягоды', 'апельсинов': 'апельсин',
    'апельсина': 'апельсин', 'яблок': 'яблоко', 'яблока': 'яблоко', 'малины': 'малина', 'брусники': 'брусника', 'кураги': 'курага',
    'чернослива': 'чернослив', 'изюма': 'изюм', 'груши': 'груша', 'груш': 'груша', 'абрикосов': 'абрикос', 'персиков': 'персик',
    'ананаса': 'ананас', 'мандаринов': 'мандарин', 'лимона': 'лимон', 'имбиря': 'имбирь', 'мяты': 'мята', 'черники': 'черника',
    'голубики': 'голубика', 'ежевики': 'ежевика', 'крыжовника': 'крыжовник', 'сливы': 'слива', 'слив': 'слива', 'айвы': 'айва',
    'ревеня': 'ревень', 'земляники': 'земляника', 'калины': 'калина', 'рябины': 'рябина'
  };

  // предлоги, после которых начинается описание, — SPLIT_PREPS в разделе «разбиение»

  // ---------------------------------------------------------------- ZIP / XLSX
  async function inflateRaw(u8, byteLimit) {
    const ds = new DecompressionStream('deflate-raw');
    const stream = new Blob([u8]).stream().pipeThrough(ds);
    const reader = stream.getReader();
    const blocks = [];
    let length = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > byteLimit) {
        await reader.cancel();
        throw new Error('В книге слишком много данных. Сохраните только листы с меню.');
      }
      blocks.push(value);
    }
    return new Uint8Array(await new Blob(blocks).arrayBuffer());
  }

  async function unzip(buffer) {
    const u8 = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('Это не файл Excel .xlsx. Если файл в формате .xls, пересохраните его как .xlsx.');
    const count = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const files = Object.create(null);
    let remaining = 64 * 1024 * 1024;
    const dec = new TextDecoder('utf-8');
    for (let k = 0; k < count; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('Повреждена структура книги Excel.');
      const method = dv.getUint16(p + 10, true);
      const csize = dv.getUint32(p + 20, true);
      const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
      const lho = dv.getUint32(p + 42, true);
      const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
      const lnlen = dv.getUint16(lho + 26, true), lxlen = dv.getUint16(lho + 28, true);
      const start = lho + 30 + lnlen + lxlen;
      files[name] = { method, data: u8.subarray(start, start + csize) };
      p += 46 + nlen + xlen + clen;
    }
    return {
      names: Object.keys(files),
      async text(name) {
        const f = files[name];
        if (!f) return null;
        if (![0, 8].includes(f.method)) throw new Error('Сохраните книгу Excel в обычном формате .xlsx без шифрования.');
        const raw = f.method === 0 ? f.data : await inflateRaw(f.data, remaining);
        remaining -= raw.byteLength;
        if (remaining < 0) throw new Error('В книге слишком много данных. Сохраните только листы с меню.');
        return dec.decode(raw);
      }
    };
  }

  function decodeXml(s) {
    return String(s).replace(/&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);/gi, (m, e) => {
      const map = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
      const k = e.toLowerCase();
      if (map[k]) return map[k];
      if (k[1] === 'x') return String.fromCodePoint(parseInt(k.slice(2), 16));
      return String.fromCodePoint(parseInt(k.slice(1), 10));
    });
  }

  function textOfRich(xml) {
    xml = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
    let out = '';
    const re = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let m;
    while ((m = re.exec(xml))) out += decodeXml(m[1]);
    return out;
  }

  function colIndex(ref) {
    const letters = ref.replace(/\d+/g, '');
    let n = 0;
    for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
    return n - 1;
  }

  function parseSheetXml(xml, shared) {
    const rows = [];
    const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let m;
    while ((m = cellRe.exec(xml))) {
      const attrs = m[1], inner = m[2] || '';
      const ref = (attrs.match(/\br="([A-Z]+\d+)"/) || [])[1];
      if (!ref) continue;
      if (colIndex(ref) >= 16384 || Number(ref.replace(/[A-Z]+/, '')) > 1048576) throw new Error('Недопустимый адрес ячейки в Excel.');
      const t = (attrs.match(/\bt="([^"]+)"/) || [])[1];
      let v = null;
      if (t === 'inlineStr') v = textOfRich(inner);
      else {
        const vm = inner.match(/<v>([\s\S]*?)<\/v>/);
        if (vm) {
          v = decodeXml(vm[1]);
          if (t === 's') v = shared[parseInt(v, 10)];
          else if (!t || t === 'n') { const num = Number(v); v = isNaN(num) ? v : num; }
        }
      }
      if (v === null || v === undefined || v === '') continue;
      const r = parseInt(ref.replace(/[A-Z]+/, ''), 10);
      (rows[r] = rows[r] || [])[colIndex(ref)] = v;
    }
    return rows;
  }

  async function parseXlsx(buffer) {
    const zip = await unzip(buffer);
    const wb = await zip.text('xl/workbook.xml');
    if (!wb) throw new Error('В файле не найдены листы Excel.');
    const relsXml = (await zip.text('xl/_rels/workbook.xml.rels')) || '';
    const rels = {};
    relsXml.replace(/<Relationship\b([^>]*)\/?>/g, (m, a) => {
      const id = (a.match(/\bId="([^"]+)"/) || [])[1];
      const target = (a.match(/\bTarget="([^"]+)"/) || [])[1];
      if (id && target) rels[id] = target;
      return m;
    });
    const ssXml = (await zip.text('xl/sharedStrings.xml')) || '';
    const shared = [];
    ssXml.replace(/<si\b[^>]*>([\s\S]*?)<\/si>/g, (m, si) => { shared.push(textOfRich(si)); return m; });
    const sheets = [];
    const sheetRe = /<sheet\b([^>]*?)\/?>/g;
    let m;
    while ((m = sheetRe.exec(wb))) {
      const a = m[1];
      const name = decodeXml((a.match(/\bname="([^"]*)"/) || [])[1] || '');
      const rid = (a.match(/\br:id="([^"]+)"/) || [])[1];
      const target = rels[rid] || '';
      const path = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
      const xml = await zip.text(path);
      if (!xml) continue;
      sheets.push({ name, rows: parseSheetXml(xml, shared) });
    }
    if (!sheets.length) throw new Error('В файле нет листов с данными.');
    return { sheets };
  }

  // ---------------------------------------------------------------- текст
  function clean(v) {
    return String(v === null || v === undefined ? '' : v).replace(/[   ]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function normSpaces(s) {
    return String(s || '').replace(/[   ]/g, ' ').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim();
  }

  function fixPunct(s) {
    return s
      .replace(/\s+([,;:!?])/g, '$1')
      .replace(/,(?=[^\s\d])/g, ', ')
      .replace(/\(\s+/g, '(').replace(/\s+\)/g, ')')
      .replace(/\s{2,}/g, ' ');
  }

  function fixQuotes(s) {
    let i = 0;
    s = s.replace(/(^|[\s(\/])['‘’]([^'‘’]+?)['‘’](?=$|[\s,.;:)\/])/g, '$1«$2»');   // 'Курица с ананасом' → «…»
    s = s.replace(/["“”„]/g, () => (i++ % 2 === 0 ? '«' : '»'));
    return s.replace(/«\s+/g, '«').replace(/\s+»/g, '»');
  }

  function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }
  function lowerFirst(s) {
    if (!s) return s;
    // не трогаем аббревиатуры и бренды: «Heinz», «ГОСТ»
    if (/^[A-ZА-ЯЁ]{2,}/.test(s) || /^[A-Z]/.test(s)) return s;
    return s[0].toLowerCase() + s.slice(1);
  }
  function caseLike(src, repl) {
    if (!src || !repl) return repl;
    const f = src[0];
    if (f !== f.toLowerCase() && f === f.toUpperCase()) return repl[0].toUpperCase() + repl.slice(1);
    return repl;
  }

  const LETTER = '[а-яёa-z]';

  function makeRules(list) {
    return list.map(([pat, rep, label]) => ({ re: new RegExp('(?<!' + LETTER + ')' + pat, 'giu'), rep, label }));
  }

  // «Крок-Месье» → «Крок-месье»
  const lowerKrok = (s) => s.replace(/«Крок-([А-ЯЁ])/g, (m, c) => '«Крок-' + c.toLowerCase());

  function applyRules(s, rules, notes) {
    for (const r of rules) {
      s = s.replace(r.re, function () {
        const args = Array.prototype.slice.call(arguments);
        const match = args[0];
        const groups = args.slice(1).filter(x => typeof x === 'string' || x === undefined).slice(0, 9);
        let out = r.rep.replace(/\$(\d)/g, (_, k) => groups[+k - 1] || '');
        if (!/^[«A-Z]/.test(r.rep)) out = caseLike(match, out);
        // у правил с подстановкой ($1) подпись в словаре — лишь пример, поэтому показываем настоящую замену
        if (notes && r.label && match !== out) notes.push(/\$\d/.test(r.rep) ? match + ' → ' + lowerKrok(out) : r.label);
        return out;
      });
    }
    s = lowerKrok(s);
    // «Каша Геркулесовая» → «Каша геркулесовая» (прилагательное внутри названия)
    s = s.replace(/(\S\s+)Геркулесов/g, (m, a) => { if (notes) notes.push('Геркулесовая → геркулесовая'); return a + 'геркулесов'; });
    return s;
  }

  function dictKey(s) {
    return String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/g, ' ').trim();
  }
  function yoKey(s) { return String(s || '').toLowerCase().replace(/ё/g, 'е'); }

  function levenshtein(a, b, max) {
    if (a === b) return 0;
    const la = a.length, lb = b.length;
    if (Math.abs(la - lb) > max) return max + 1;
    let prev = new Array(lb + 1), cur = new Array(lb + 1);
    for (let j = 0; j <= lb; j++) prev[j] = j;
    for (let i = 1; i <= la; i++) {
      cur[0] = i;
      let rowMin = cur[0];
      for (let j = 1; j <= lb; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], prev[j - 2] !== undefined ? prev[j - 2] + 1 : cur[j]);
        if (cur[j] < rowMin) rowMin = cur[j];
      }
      if (rowMin > max) return max + 1;
      const t = prev; prev = cur; cur = t;
    }
    return prev[lb];
  }

  // ---------------------------------------------------------------- вес, объём, цена
  function formatWeight(raw, sectionKey, menuType) {
    let s = clean(raw).toLowerCase().replace(/\s+/g, ' ');
    if (!s) return '';
    let out = s;
    let m;
    if ((m = s.match(/^(\d+(?:[.,]\d+)?)\s*л\.?$/))) {
      const ml = Math.round(parseFloat(m[1].replace(',', '.')) * 1000);
      out = ml + ' мл';
    } else if ((m = s.match(/^([\d/.,\s]+?)\s*мл\.?$/))) {
      out = m[1].replace(/\s+/g, '') + ' мл';
    } else if ((m = s.match(/^([\d/.,\s]+?)\s*(гр|г|грамм)\.?$/))) {
      out = m[1].replace(/\s+/g, '') + ' гр';
    } else if ((m = s.match(/^([\d.,]+)\s*(шт|штук|штуки)\.?$/))) {
      out = m[1] + ' шт';
    } else if ((m = s.match(/^([\d/.,\s]+?)\s*(кг)\.?$/))) {
      out = m[1].replace(/\s+/g, '') + ' кг';
    }
    return cleanPortion(out);
  }

  function volumeOf(w) {
    const m = String(w || '').match(/(\d+(?:[.,]\d+)?)/);
    return m ? parseFloat(m[1].replace(',', '.')) : 0;
  }

  function formatPrice(v) {
    if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100).replace('.', ',');
    const s = clean(v).replace(/\s*(₽|руб\.?|р\.)$/i, '');
    return s;
  }

  function isPriceLike(v) {
    return typeof v === 'number' || /^\s*\d+([.,]\d+)?\s*(₽|руб\.?|р\.)?\s*$/i.test(String(v || ''));
  }

  // ---------------------------------------------------------------- дата
  function findDate(sheets) {
    for (const sh of sheets) {
      for (let r = 1; r < Math.min(sh.rows.length, 12); r++) {
        const row = sh.rows[r];
        if (!row) continue;
        for (const v of row) {
          if (typeof v === 'string') {
            const m = v.toLowerCase().match(/(\d{1,2})\s*([а-яё]{3,})\s*(\d{4})?/);
            if (m) {
              const mi = MONTHS_GEN.findIndex(x => m[2].startsWith(x.slice(0, 3)));
              if (mi >= 0) return { d: +m[1], m: mi + 1, y: m[3] ? +m[3] : null };
            }
            if (!clean(row[1]) && /^\d{1,2}\.\d{1,2}\.?$/.test(v.trim())) {
              const [d, m] = v.trim().split('.').map(Number);
              return { d, m, y: null };
            }
            const n = v.match(/(\d{1,2})\.(\d{1,2})\.(\d{2,4})/);
            if (n) return { d: +n[1], m: +n[2], y: n[3].length === 2 ? 2000 + +n[3] : +n[3] };
          } else if (typeof v === 'number' && v > 40000 && v < 70000) {
            const dt = new Date(Math.round((v - 25569) * 86400 * 1000));
            return { d: dt.getUTCDate(), m: dt.getUTCMonth() + 1, y: dt.getUTCFullYear() };
          }
        }
      }
    }
    return null;
  }

  function dateInfo(date, now) {
    now = now || new Date();
    const y = date.y ?? Math.max(2026, now.getFullYear());
    const dt = new Date(y, date.m - 1, date.d);
    const weekday = WEEKDAYS[dt.getDay()];
    const dm = date.d + ' ' + MONTHS_GEN[date.m - 1];
    return { y, m: date.m, d: date.d, weekday, dayMonth: dm, footer: weekday + ', ' + dm, iso: y + '-' + String(date.m).padStart(2, '0') + '-' + String(date.d).padStart(2, '0') };
  }

  // ---------------------------------------------------------------- листы → разделы
  function sheetType(sheet) {
    const n = sheet.name.toLowerCase();
    if (/обед/.test(n)) return 'lunch';
    if (/завтрак|утр/.test(n)) return 'breakfast';
    const titles = [];
    for (const row of sheet.rows) if (row && row[0] && !row[1]) titles.push(String(row[0]).toLowerCase());
    if (titles.some(t => /каши|завтрак|сэндвич|кофе/.test(t))) return 'breakfast';
    if (titles.some(t => /первые|вторые|гарнир|салат/.test(t))) return 'lunch';
    return null;
  }

  function isDateText(s) { return /\d{1,2}\s*[а-яё]+\s*\d{4}/i.test(s) || /\d{1,2}\.\d{1,2}\.\d{2,4}/.test(s); }

  function sheetToSections(sheet) {
    const out = [];
    let cur = null;
    for (let r = 1; r < sheet.rows.length; r++) {
      const row = sheet.rows[r];
      if (!row) continue;
      const A = clean(row[0]), B = clean(row[1]);
      const C = row[2], D = clean(row[3]);
      const hasPrice = C !== undefined && C !== null && clean(C) !== '' && isPriceLike(C);
      if (!B && A && !hasPrice) {
        if (isDateText(A) || findDate([{ rows: [null, row] }])) continue;
        cur = { title: A, rows: [] };
        out.push(cur);
        continue;
      }
      if (B) {
        if (!cur) { cur = { title: '', rows: [] }; out.push(cur); }
        cur.rows.push({ row: r, weight: A, name: B, price: hasPrice ? formatPrice(C) : '', extra: D });
      }
    }
    return out;
  }

  function sectionKeyOf(title, menuType) {
    const k = clean(title).toLowerCase();
    if (!k) return null;
    if (Object.hasOwn(SECTION_SYNONYMS, k)) return SECTION_SYNONYMS[k];
    for (const syn of Object.keys(SECTION_SYNONYMS)) if (k.startsWith(syn) || syn.startsWith(k)) return SECTION_SYNONYMS[syn];
    if (menuType === 'breakfast' && /завтрак/.test(k)) return 'hearty';
    return null;
  }

  function extractMenus(parsed) {
    const date = findDate(parsed.sheets);
    const menus = {};
    for (const sh of parsed.sheets) {
      const type = sheetType(sh);
      if (!type || menus[type]) continue;
      menus[type] = { type, sheet: sh.name, sections: sheetToSections(sh).map(s => ({ title: s.title, key: sectionKeyOf(s.title, type), rows: s.rows })) };
    }
    return { date, menus };
  }

  // ---------------------------------------------------------------- словарь
  function buildDict(seed, user) {
    const dishes = Object.assign({}, seed.dishes || {});
    const merges = Object.assign({}, seed.merges || {});
    const vocab = Object.assign({}, seed.vocab || {});
    if (user && user.dishes) for (const k of Object.keys(user.dishes)) dishes[k] = user.dishes[k];
    if (user && user.merges) for (const k of Object.keys(user.merges)) merges[k] = user.merges[k];
    const userTypos = (user && user.typos) || [];
    const bySection = {};
    for (const k of Object.keys(dishes)) {
      const e = dishes[k];
      if (!e || k.indexOf('::') >= 0) continue;
      (bySection[e[2] || '*'] = bySection[e[2] || '*'] || []).push(k);
    }
    for (const k of Object.keys(dishes)) {
      const e = dishes[k];
      if (!e) continue;
      for (const w of dictKey(e[0] + ' ' + (e[1] || '')).split(' ')) if (w.length > 2) vocab[w] = (vocab[w] || 0) + 1;
    }
    const rules = makeRules((seed.typos || []).concat(userTypos.map(t => [t[0], t[1], t[0] + ' → ' + t[1]])));
    const abbr = (seed.abbr || []).map(([p, r]) => ({ re: new RegExp('(?<!' + LETTER + ')' + p, 'giu'), rep: r }));
    // правки, которые пользователь сделал сам в таблице (плагин сохраняет их и с ключом раздела «salads::…»)
    const userKeys = new Set(Object.keys((user && user.dishes) || {}).filter(k => k.indexOf('::') > 0));
    const morph = seed.lex ? buildMorph(seed.lex) : null;
    return { dishes, merges, vocab, bySection, rules, abbr, userKeys, morph };
  }

  function dictLookup(dict, key, sectionKey) {
    const h = dictHit(dict, key, sectionKey);
    return h ? h.e : null;
  }
  function dictHit(dict, key, sectionKey) {
    if (!key) return null;
    const sk = sectionKey ? sectionKey + '::' + key : null;
    if (sk && dict.dishes[sk]) return { e: dict.dishes[sk], explicit: !!(dict.userKeys && dict.userKeys.has(sk)) };
    const e = dict.dishes[key];
    return e ? { e, explicit: false } : null;
  }

  function sameFamily(a, b) {
    const fam = [['salads'], ['soups'], ['mains', 'garnish'], ['drinks', 'coffee'], ['bakery'], ['extras', 'addons'], ['porridge', 'hearty', 'quick', 'pancakes']];
    return fam.some(f => f.includes(a) && f.includes(b));
  }

  function fuzzyLookup(dict, key, sectionKey) {
    if (key.length < 8) return null;
    const max = key.length < 20 ? 1 : key.length < 40 ? 2 : 3;
    const pools = [];
    if (sectionKey && dict.bySection[sectionKey]) pools.push(dict.bySection[sectionKey]);
    let best = null, bestD = max + 1, second = max + 1;
    for (const pool of pools) {
      for (const k of pool) {
        if (Math.abs(k.length - key.length) > max) continue;
        // «3 яйца» не должны превращаться в «2 яйца» из похожего блюда.
        if ((k.match(/\d+/g)||[]).join(",")!==(key.match(/\d+/g)||[]).join(",")) continue;
        const d = levenshtein(k, key, max);
        if (d < bestD) { second = bestD; bestD = d; best = k; } else if (d < second) second = d;
      }
    }
    if (best && bestD <= max && second > bestD) return { key: best, entry: dict.dishes[best], dist: bestD };
    return null;
  }

  // Возможные опечатки: незнакомое слово, которое на одну букву отличается от частого слова из истории меню или от формы
  // из словаря форм («огрурцом» → «огурцом», «маринованых» → «маринованных», «копченностями» → «копченостями»).
  // Сами не исправляем — плагин показывает подсказку, исправить можно одним нажатием.
  function wordSuggestions(dict, text) {
    const out = [];
    const M = dict.morph;
    const words = (text.toLowerCase().replace(/ё/g, 'е').match(/[а-я-]+/g) || []);
    const lexForms = M ? M.keys.filter(k => M.index.get(k).some(r => M.lemmas[r.id].trusted)) : [];
    for (const w of words) {
      if (w.length < 5 || dict.vocab[w] >= 2 || (M && M.index.has(w))) continue;
      let best = null, bestC = 0;
      const consider = (v, c) => {
        if (v[0] !== w[0] || Math.abs(v.length - w.length) > 1 || v === w) return;
        if (levenshtein(v, w, 1) !== 1) return;
        // окончания (бекон/беконе, курице/курицей) — не опечатки
        let i = 0; while (i < Math.min(v.length, w.length) && v[i] === w[i]) i++;
        if (i >= Math.min(v.length, w.length) - 2) return;
        if (c > bestC) { best = v; bestC = c; }
      };
      for (const v of Object.keys(dict.vocab)) if (dict.vocab[v] >= 3 && (!M || !M.index.size || M.index.has(v) || dict.vocab[v] >= 5)) consider(v, dict.vocab[v]);
      if (!best) for (const v of lexForms) consider(v, 1 + (dict.vocab[v] || 0));
      if (best) out.push([w, best]);
    }
    return out;
  }

  // ---------------------------------------------------------------- разбиение «название / описание»
  // Добавки («с морковью», «в томатном соусе», «на шпажке») уходят во вторую строку:
  // «Редька с морковью» → «Редька / с морковью», «Салат из капусты с перцем» → «Салат из капусты / с перцем».
  // «из …» — часть названия («Щи из шпината», «Плов из свинины», «Мамин суп из чечевицы / с курицей»), по нему не делим.
  // Если первое слово общее («Салат с тунцом», «Суп с фрикадельками»), не делим — без добавки название ничего не говорит.
  // Устойчивые названия («Сельдь под шубой») не трогаем.
  const ONE_WORD_HEAD_SECTIONS = ['soups', 'hearty', 'salads', 'mains'];
  const SPLIT_PREPS = ['с', 'со', 'в', 'во', 'под', 'на'];
  const KEEP_PHRASES = ['с лапшой', 'под шубой', 'в тесте', 'в мешочек', 'под маринадом', 'под майонезом', 'в горшочке', 'в лаваше'];
  const GENERIC_HEADS = ['салат', 'суп', 'сэндвич', 'бутерброд', 'пирожок', 'пирог', 'булочка', 'блюдо', 'закуска', 'ассорти', 'шаурма', 'ролл', 'тост', 'пицца', 'лаваш'];
  function splitByPreposition(name, sectionKey) {
    const words = name.split(' ');
    let inQuote = false;
    const cands = [];
    for (let i = 0; i < words.length; i++) {
      const w = words[i], lw = w.toLowerCase();
      const phrase = lw + ' ' + yoKey(words[i + 1] || '').replace(/[^а-яa-z-]/g, '');
      if (i >= 1 && !inQuote && SPLIT_PREPS.includes(lw) && KEEP_PHRASES.indexOf(phrase) < 0) cands.push(i);
      const opens = (w.match(/«/g) || []).length, closes = (w.match(/»/g) || []).length;
      if (opens > closes) inQuote = true;
      if (closes > opens) inQuote = false;
    }
    let at;
    if (cands[0] === 1) {
      const head = yoKey(words[0]).replace(/[^а-яa-z-]/g, '');
      if (GENERIC_HEADS.includes(head)) return null;   // «Салат с тунцом» — одной строкой
      if (ONE_WORD_HEAD_SECTIONS.includes(sectionKey)) at = 1;
    }
    if (at === undefined) at = cands.find(i => i >= 2);
    if (at === undefined || at >= words.length - 1) return null;
    return { title: words.slice(0, at).join(' '), sub: words.slice(at).join(' ') };
  }

  function splitPorridge(name) {
    const m = name.match(/^(.*?)\s*(молочная|на воде|на молоке|на кокосовом молоке|на растительном молоке)(?:\s+(.*))?$/i);
    if (!m) return null;
    const title = (m[1] + ' ' + (m[3] || '')).replace(/\s+/g, ' ').trim();
    if (!title) return null;
    return { title: cap(title), sub: m[2].toLowerCase() };
  }

  function splitSlash(name) {
    const re = /\//g;
    let m;
    while ((m = re.exec(name))) {
      const i = m.index;
      const before = name.slice(0, i);
      if ((before.match(/\(/g) || []).length > (before.match(/\)/g) || []).length) continue;   // «Котлета (св./гов.)»
      if (/\d$/.test(before) && /^\d/.test(name.slice(i + 1))) continue;                       // «1/2 шт» — дробь
      // «н/к», «б/к» — сокращения через косую черту, а не «название/описание»
      if (/(^|[\s(])[А-Яа-яЁё]$/.test(before) && /^[А-Яа-яЁё](?=$|[\s,.;)])/.test(name.slice(i + 1))) continue;
      const left = before.trim(), right = name.slice(i + 1).trim();
      if (i <= 0 || !left || !right) return null;
      if (/^\d/.test(right) && !/^\d+\s*(шт|штук)/i.test(right)) return null;   // «1/2», «100гр»; «2 шт» — описание
      return { title: left, sub: right };
    }
    return null;
  }

  // ---------------------------------------------------------------- морфология
  // Словарь словоформ (src/lex.json) собирает build_lex.py с помощью pymorphy3 из истории меню и списка продуктов.
  // Существительное: ед. ч. — им, род, дат, вин, тв, пр (формы 0–5), мн. ч. — то же (6–11).
  // Прилагательное: м. р. (0–5), ж. р. (6–11), ср. р. (12–17), мн. ч. (18–23).
  const NOM = 0, GEN = 1, DAT = 2, INS = 4, LOC = 5;
  const GI = { m: 0, f: 1, n: 2, p: 3 };
  const WORD_SRC = '[A-Za-zА-Яа-яЁё]+(?:-[A-Za-zА-Яа-яЁё]+)*';

  function buildMorph(lex) {
    if (!lex || !lex.c || !lex.n) return null;
    const lemmas = [], index = new Map(), byLemma = new Map();
    const push = (map, k, v) => { let a = map.get(k); if (!a) map.set(k, (a = [])); a.push(v); };
    const put = (pos, stem, c, g, t) => {
      const id = lemmas.length, ends = lex.c[c];
      const L = { pos, stem, ends, g, trusted: t !== 0 };   // trusted — слово из истории меню или списка продуктов
      lemmas.push(L);
      ends.forEach((e, slot) => { if (e !== null && e !== undefined) push(index, yoKey(stem + e), { id, slot }); });
      L.base = stem + (ends[0] !== null && ends[0] !== undefined ? ends[0] : ends[6]);
      push(byLemma, yoKey(L.base), id);
    };
    for (const [stem, c, g, t] of lex.n) put('n', stem, c, g, t);
    for (const [stem, c, t] of (lex.a || [])) put('a', stem, c, null, t);
    return { lemmas, index, byLemma, keys: Array.from(index.keys()).sort() };
  }

  function mForm(M, id, slot) {
    const L = M.lemmas[id], e = L.ends[slot];
    return e === null || e === undefined ? null : L.stem + e;
  }

  function mParse(M, word) {
    if (!M) return [];
    return (M.index.get(yoKey(word)) || []).map(({ id, slot }) => {
      const L = M.lemmas[id];
      return L.pos === 'n'
        ? { id, slot, pos: 'n', num: slot >= 6 ? 1 : 0, cs: slot % 6, g: L.g }
        : { id, slot, pos: 'a', gi: Math.floor(slot / 6), cs: slot % 6 };
    });
  }

  // какие формы прилагательного нужны для существительного: род в ед. ч., во мн. ч. — 3
  function agreeGi(np) { return np.num === 1 || np.g === 'p' ? 3 : (GI[np.g] !== undefined ? GI[np.g] : 0); }

  function lemmaIds(M, names) {
    const out = [];
    for (const n of names) for (const id of (M.byLemma.get(yoKey(n)) || [])) if (out.indexOf(id) < 0) out.push(id);
    return out;
  }

  // слова словаря, у которых есть форма, начинающаяся с pre
  function prefixIds(M, pre) {
    const k = yoKey(pre), out = [];
    let lo = 0, hi = M.keys.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (M.keys[mid] < k) lo = mid + 1; else hi = mid; }
    for (let i = lo; i < M.keys.length && M.keys[i].startsWith(k); i++) {
      for (const r of M.index.get(M.keys[i])) if (out.indexOf(r.id) < 0) out.push(r.id);
    }
    return out;
  }

  // регистр первой буквы как у исходного слова: «Домашние» → «Домашняя»
  function matchCase(src, out) {
    if (!src || !out) return out;
    const f = src[0];
    return f !== f.toLowerCase() && f === f.toUpperCase() ? out[0].toUpperCase() + out.slice(1) : out;
  }

  function tokenize(s) {
    const re = new RegExp(WORD_SRC, 'g'), out = [];
    let m, last = 0;
    while ((m = re.exec(s))) {
      if (m.index > last) out.push({ w: false, t: s.slice(last, m.index) });
      out.push({ w: true, t: m[0] });
      last = m.index + m[0].length;
    }
    if (last < s.length) out.push({ w: false, t: s.slice(last) });
    return out;
  }
  function joinTokens(toks) { return toks.map(t => t.t).join(''); }

  // ---------------------------------------------------------------- сокращения
  // «ветч, пек.капуста, яйцо, сол.огурец» → «ветчина, пекинская капуста, яйцо, солёный огурец».
  // Сокращение — слово с точкой, которого нет в словаре форм, или незнакомое слово без точки, с которого
  // начинается ровно одно слово словаря («ветч» → «ветчина»). Полное слово ищем по первым буквам (или по подсказкам
  // ниже), окончание — по соседям: «пек. капуста» → «пекинская», «из пек. капусты» → «пекинской», «с ветч.» → «с ветчиной».
  const UNITS = new Set(['шт', 'гр', 'г', 'мл', 'л', 'кг', 'см', 'мм', 'руб', 'р', 'коп', 'ед', 'уп', 'т', 'д', 'п', 'др', 'пр', 'им', 'ул', 'ч', 'мин', 'сек', 'тыс', 'ст']);
  const PREP_CASE = {
    'с': INS, 'со': INS, 'под': INS, 'над': INS, 'за': INS, 'перед': INS, 'из': GEN, 'без': GEN, 'для': GEN, 'от': GEN, 'до': GEN,
    'у': GEN, 'в': LOC, 'во': LOC, 'на': LOC, 'о': LOC, 'об': LOC, 'при': LOC, 'к': DAT, 'по': DAT
  };
  // Сокращения, у которых по первым буквам подходит несколько слов: что имеется в виду (по порядку предпочтения)
  const ABBR_HINTS = {
    'ветч': ['ветчина'], 'пек': ['пекинский'], 'пекин': ['пекинский'], 'сол': ['солёный'], 'солен': ['солёный'],
    'мар': ['маринованный'], 'марин': ['маринованный'], 'маринов': ['маринованный'],
    'карт': ['картофель', 'картофельный'], 'картоф': ['картофель', 'картофельный'], 'морк': ['морковь', 'морковный'],
    'помид': ['помидор'], 'пом': ['помидор'], 'огур': ['огурец'], 'огурц': ['огурец'], 'кап': ['капуста'], 'капуст': ['капуста'],
    'св': ['свежий', 'свинина'], 'свеж': ['свежий'], 'свин': ['свиной', 'свинина'], 'гов': ['говяжий', 'говядина'], 'говяж': ['говяжий'],
    'кур': ['куриный', 'курица'], 'зел': ['зелёный', 'зелень'], 'раст': ['растительный'], 'растит': ['растительный'],
    'сл': ['сливочный'], 'слив': ['сливочный'], 'сливоч': ['сливочный'], 'сметан': ['сметана'], 'майон': ['майонез'],
    'кукур': ['кукуруза', 'кукурузный'], 'конс': ['консервированный'], 'консерв': ['консервированный'],
    'отв': ['отварной'], 'отвар': ['отварной'], 'жар': ['жареный'], 'туш': ['тушёный'], 'запеч': ['запечённый'], 'копч': ['копчёный'],
    'вар': ['варёный'], 'фарш': ['фаршированный'], 'болг': ['болгарский'], 'краб': ['крабовый'], 'кр': ['крабовый'],
    'бел': ['белокочанный'], 'белокоч': ['белокочанный'], 'красн': ['краснокочанный'], 'цв': ['цветной'], 'цвет': ['цветной'],
    'репч': ['репчатый'], 'яйц': ['яйцо'], 'греч': ['гречневый'], 'шамп': ['шампиньон'], 'кальм': ['кальмар'], 'крев': ['креветка'],
    'слабосол': ['слабосолёный'], 'кваш': ['квашеный'], 'квашен': ['квашеный'], 'шпин': ['шпинат'], 'горош': ['горошек'],
    'пал': ['палочка'], 'палоч': ['палочка'], 'инд': ['индейка'], 'говяд': ['говядина'], 'ассорт': ['ассортимент'],
    'копч': ['копчёный', 'копчёность'], 'сырокопч': ['сырокопчёный'], 'полукопч': ['полукопчёный'], 'масл': ['масло'],
    'подсолн': ['подсолнечный'], 'олив': ['оливковый']
  };
  // В перечне продуктов эти слова обычно во множественном числе: «огурцы, помидоры, крабовые палочки»
  const PLURAL_IN_LISTS = new Set(['огурец', 'помидор', 'томат', 'гренка', 'сухарик', 'сухарь', 'оливка', 'маслина', 'шампиньон', 'гриб',
    'орех', 'креветка', 'мидия', 'палочка', 'каперс', 'корнишон', 'опёнок', 'опенок', 'вешенка', 'лисичка', 'фрикаделька', 'боб',
    'копченость', 'гренок', 'сухарик']);
  // Сокращения через косую черту
  const SLASH_ABBR = [[/(^|[\s(,])с\/с(?=$|[\s,.;)])/gi, '$1слабосол.'], [/(^|[\s(,])х\/к(?=$|[\s,.;)])/gi, '$1холодного копчения'],
    [/(^|[\s(,])г\/к(?=$|[\s,.;)])/gi, '$1горячего копчения'], [/(^|[\s(,])н\/к(?=$|[\s,.;)])/gi, '$1на кости'],
    [/(^|[\s(,])б\/к(?=$|[\s,.;)])/gi, '$1без кости'], [/(^|[\s(,])с\/к(?=$|[\s,.;)])/gi, '$1сырокопч.'],
    [/(^|[\s(,])п\/к(?=$|[\s,.;)])/gi, '$1полукопч.']];

  // Сокращения, у которых смысл зависит от соседнего существительного
  const MEAT = ['шея', 'шейка', 'корейка', 'ребро', 'ребрышко', 'окорок', 'котлета', 'шашлык', 'гуляш', 'вырезка', 'грудинка', 'лопатка',
    'отбивная', 'эскалоп', 'стейк', 'фарш', 'мясо', 'сосиска', 'колбаса', 'колбаска', 'сарделька', 'рулет', 'тефтеля', 'биточек',
    'медальон', 'карбонад', 'буженина', 'шницель', 'ножка', 'жаркое', 'плов', 'поджарка', 'бефстроганов', 'азу'];
  function contextHint(lw, nounBase) {
    const n = yoKey(nounBase || '');
    switch (lw) {
      case 'кр': return ['палочка', 'мясо', 'краб'].includes(n) ? ['крабовый'] : ['красный'];
      case 'бел': return n === 'капуста' ? ['белокочанный'] : ['белый'];
      case 'красн': return n === 'капуста' ? ['краснокочанный'] : ['красный'];
      case 'св': return !n ? ['свинина'] : MEAT.includes(n) ? ['свиной'] : ['свежий'];
      case 'сл': return n === 'перец' ? ['сладкий'] : ['сливочный'];
      case 'греч': return ['салат', 'йогурт', 'соус'].includes(n) ? ['греческий'] : ['гречневый', 'гречка'];
    }
    return null;
  }
  // Существительное-сокращение сразу после другого существительного: после «части» — в родительном
  // («Филе инд.» → «Филе индейки»), после блюда из фарша — «из …» («Котлета говяд.» → «Котлета из говядины»)
  const PART_NOUNS = ['филе', 'грудка', 'бедро', 'бедрышко', 'голень', 'крыло', 'крылышко', 'ножка', 'окорок', 'окорочок', 'печень',
    'сердце', 'желудок', 'язык', 'шея', 'шейка', 'вырезка', 'мякоть', 'тушка', 'стейк', 'медальон', 'щёчка', 'рулька'];
  const FROM_DISHES = ['котлета', 'тефтеля', 'фрикаделька', 'биточек', 'суфле', 'рулет', 'рулетик', 'гуляш', 'плов', 'рагу', 'шашлык',
    'зраза', 'бифштекс', 'шницель', 'пельмень', 'голубец', 'бефстроганов', 'азу', 'поджарка', 'жаркое', 'кебаб', 'наггетс', 'паштет',
    'колбаска', 'купаты', 'бургер', 'фарш'];
  const MEAT_SRC = ['индейка', 'говядина', 'свинина', 'курица', 'телятина', 'баранина', 'кролик', 'утка', 'рыба', 'треска', 'минтай',
    'горбуша', 'лосось', 'сёмга', 'хек', 'печень', 'кальмар', 'креветка', 'судак', 'щука', 'тунец', 'форель', 'пикша', 'сайда'];
  // Настоящие слова, которые нельзя принимать за сокращения
  const NOT_ABBR = new Set(['фри', 'кура', 'гриль', 'фьюжн', 'кус', 'том', 'вид', 'брют', 'сет', 'микс']);
  const NOT_DOTTED = new Set(Object.keys(PREP_CASE).concat(['и', 'а', 'но', 'или']));
  // служебное слово после сокращения — не «незнакомое существительное»: «с карт. и грибами», «морк. по-корейски»,
  // «карт. фри», «кур. гриль» (такие слова стоят после главного и к ним сокращение не относится)
  const isFuncWord = (t) => NOT_DOTTED.has(yoKey(t)) || /^по-/i.test(t) || UNITS.has(yoKey(t)) || NOT_ABBR.has(yoKey(t));
  // «раст.м.», «сл.м.» — масло: раскрываем по частям («раст. масл.»), окончания подберёт общий разбор
  const DOT_PAIRS = [[/(^|[\s(,])(раст|растит|подсолн|олив|сл|слив|сливоч)\.\s?м\.?(?=$|[\s,;)])/gi, '$1$2. масл.']];

  function expandAbbr(s, dict, notes) {
    const M = dict.morph;
    if (!M || !s) return s;
    const vocab = dict.vocab || {};
    const freq = (f) => (f && vocab[yoKey(f)]) || 0;
    const origin = {};   // «слабосол.» появилось из «с/с» — в подсказке покажем исходное сокращение
    for (const [re, rep] of SLASH_ABBR) {
      s = s.replace(re, (m, a) => {
        const full = rep.slice(2);
        if (/\.$/.test(full)) origin[yoKey(full.slice(0, -1))] = m.trim();
        else if (notes) notes.push(m.trim() + ' → ' + full);
        return a + full;
      });
    }
    for (const [re, rep] of DOT_PAIRS) s = s.replace(re, (...a) => { origin['масл'] = 'м.'; return rep.replace(/\$(\d)/g, (x, d) => a[+d]); });
    const toks = tokenize(s);
    const nounsOf = (tk) => (tk && !NOT_ABBR.has(yoKey(tk.t)) ? mParse(M, tk.t).filter(p => p.pos === 'n') : []);
    for (let pass = 0; pass < 2; pass++) {
      for (let k = 0; k < toks.length; k++) {
        const tk = toks[k];
        if (!tk.w || tk.done) continue;
        const word = tk.t, lw = yoKey(word);
        if (word.indexOf('-') >= 0 || /[a-z]/i.test(word) || UNITS.has(lw) || NOT_ABBR.has(lw)) continue;
        if (word.length > 1 && word === word.toUpperCase()) continue;          // «ГОСТ», «СВЧ»
        const sepTok = toks[k + 1] && !toks[k + 1].w ? toks[k + 1] : null;
        const sep = sepTok ? sepTok.t : '';
        const dotted = sep[0] === '.' && sep[1] !== '.';
        if (dotted && (lw.length < 2 || NOT_DOTTED.has(lw))) continue;          // «с. огурцом» — это предлог
        const rest = dotted ? sep.slice(1) : sep;
        const next = /^\s*$/.test(rest) && toks[k + 2] && toks[k + 2].w ? toks[k + 2] : null;
        const prev = toks[k - 1] && !toks[k - 1].w && /^\s+$/.test(toks[k - 1].t) && toks[k - 2] && toks[k - 2].w ? toks[k - 2] : null;
        const prevIsPrep = !!prev && PREP_CASE[yoKey(prev.t)] !== undefined;
        // падеж по ближайшему предлогу в этой части текста: «с огурцом, ветч. и сыром» → «ветчиной»
        let ctxCase = NOM;
        for (let j = k - 1; j >= 0; j--) {
          if (!toks[j].w) { if (/[/()«»]/.test(toks[j].t)) break; continue; }
          const c = PREP_CASE[yoKey(toks[j].t)];
          if (c !== undefined) { ctxCase = c; break; }
        }
        // следующее слово само сокращение — сначала раскроем его (второй проход)
        if (pass === 0 && next && !M.index.has(yoKey(next.t)) && !isFuncWord(next.t)) continue;
        const nextNouns = nounsOf(next), prevNouns = prevIsPrep ? [] : nounsOf(prev);
        const known = M.index.has(lw);
        const neighbour = nextNouns.length ? M.lemmas[nextNouns[0].id].base : prevNouns.length ? M.lemmas[prevNouns[0].id].base : '';
        const hint = contextHint(lw, neighbour) || ABBR_HINTS[lw];
        let cand, recase = false, postOnly = false;
        if (dotted) {
          if (known && !hint) {
            if (prevNouns.length) {
              // «Суп гриб.», «Каша рис.», «Сок томат.» — прилагательное после существительного, записанное с точкой
              cand = prefixIds(M, lw).filter(id => M.lemmas[id].pos === 'a' && yoKey(M.lemmas[id].base) !== lw);
              postOnly = true;
            } else if (ctxCase !== NOM && !mParse(M, word).some(p => p.cs === ctxCase)) {
              // «с ветч. и сыр.», «с яблок.» — слово после предлога не в том падеже
              cand = Array.from(new Set(mParse(M, word).filter(p => p.pos === 'n').map(p => p.id)));
              recase = true;
            } else continue;   // обычное слово с точкой
          } else cand = hint ? lemmaIds(M, hint) : prefixIds(M, lw);
        } else {
          // без точки — только сокращения из подсказок («ветч», «огур»), строчные, перед запятой, пробелом, скобкой или в конце
          if (known || !hint || word[0] !== word[0].toLowerCase()) continue;
          if (sep && !/^[\s,;)]/.test(sep)) continue;
          cand = lemmaIds(M, hint);
        }
        if (!cand || !cand.length) continue;
        const nouns = cand.filter(id => M.lemmas[id].pos === 'n'), adjs = cand.filter(id => M.lemmas[id].pos === 'a');
        const pri = (id) => (hint ? (cand.length - cand.indexOf(id)) * 1000 : 0);
        const score = (f, id) => freq(f) * 4 + freq(M.lemmas[id].base) + pri(id) + 1;
        let best = null, bestScore = -1;
        const consider = (f, sc) => { if (f && sc > bestScore) { best = f; bestScore = sc; } };
        const agreeWith = (np) => { for (const id of adjs) { const f = mForm(M, id, agreeGi(np) * 6 + np.cs); consider(f, score(f, id)); } };
        if (recase) {
          const own = mParse(M, word).find(p => p.pos === 'n');
          for (const id of nouns) consider(mForm(M, id, (own ? own.num : 0) * 6 + ctxCase), 1);
        } else {
          // 1) прилагательное к следующему существительному в падеже по предлогу: «из пек. капусты», «пек.капуста»
          const npNext = postOnly ? null : nextNouns.find(p => p.cs === ctxCase);
          if (adjs.length && npNext) agreeWith(npNext);
          // 2) прилагательное после существительного: «огурцы сол.», «филе кур.», «перец фарш. мясом»
          if (!best && adjs.length && prevNouns.length) agreeWith(prevNouns.find(p => p.cs === ctxCase) || prevNouns.find(p => p.cs === NOM) || prevNouns[0]);
          // 3) прилагательное к следующему существительному в другом падеже
          if (!best && adjs.length && nextNouns.length && !postOnly) agreeWith(nextNouns[0]);
          // 4) существительное: падеж — по предлогу, число — как принято в перечнях; сразу после другого
          //    существительного не ставим («Котлета инд.» — непонятно, «из индейки» или «индюшиная»)
          // «кукур. хлопья»: следующее слово нам незнакомо — вероятно, существительное, к которому относится сокращение
          const unknownNext = !!next && !M.index.has(yoKey(next.t)) && !isFuncWord(next.t) && adjs.length > 0;
          if (!best && nouns.length && !prevNouns.length && !unknownNext) {
            for (const id of nouns) {
              const L = M.lemmas[id];
              const num = L.g === 'p' || PLURAL_IN_LISTS.has(yoKey(L.base)) ? 1 : 0;
              const f = mForm(M, id, num * 6 + ctxCase) || mForm(M, id, (1 - num) * 6 + ctxCase);
              consider(f, score(f, id));
            }
          }
          // 5) существительное после «части» или блюда из фарша: «Филе инд.» → «Филе индейки», «Котлета говяд.» → «Котлета из говядины»
          if (!best && nouns.length && prevNouns.length && !postOnly) {
            const pb = yoKey(M.lemmas[prevNouns[0].id].base);
            const part = PART_NOUNS.some(x => yoKey(x) === pb), dish = !part && FROM_DISHES.includes(pb);
            if (part || dish) {
              for (const id of nouns) {
                const L = M.lemmas[id], lb = yoKey(L.base);
                if (dish && !MEAT_SRC.some(x => yoKey(x) === lb)) continue;
                const num = L.g === 'p' || PLURAL_IN_LISTS.has(lb) ? 1 : 0;
                const f = mForm(M, id, num * 6 + GEN) || mForm(M, id, (1 - num) * 6 + GEN);
                if (f) consider((dish ? 'из ' : '') + f, score(f, id));
              }
            }
          }
        }
        // «со слив.» — подсказка не подошла, а слово знакомо: ставим его в падеж по предлогу («со сливами»)
        if (!best && known && ctxCase !== NOM && !mParse(M, word).some(p => p.cs === ctxCase)) {
          const own = mParse(M, word).find(p => p.pos === 'n');
          if (own) consider(mForm(M, own.id, own.num * 6 + ctxCase), 1);
        }
        if (!best) continue;
        const rep = matchCase(word, best);
        if (notes) notes.push((origin[lw] || word + (dotted ? '.' : '')) + ' → ' + rep.replace(/ё/g, 'е'));
        tk.t = rep;
        tk.done = true;
        if (dotted) sepTok.t = rest === '' && next ? ' ' : rest;
      }
    }
    return joinTokens(toks);
  }

  // «с шпинатом» → «со шпинатом», «с сметаной» → «со сметаной»
  function soPrep(word) { return /^([сзшжщ][бвгджзйклмнпрстфхцчшщ]|льд|мн)/i.test(word || '') ? 'со' : 'с'; }
  function fixSo(s, notes) {
    return String(s || '').replace(/(^|[\s(«])([Сс])(\s+)(?=[A-Za-zА-Яа-яЁё])(\S+)/g, (m, a, c, sp, w) => {
      if (soPrep(w) !== 'со') return m;
      if (notes) notes.push(c + ' ' + w + ' → ' + (c === 'С' ? 'Со' : 'со') + ' ' + w);
      return a + (c === 'С' ? 'Со' : 'со') + sp + w;
    });
  }

  // ---------------------------------------------------------------- грамотность
  // Наречия «по-…» — через дефис, со строчной и без кавычек: «по-Китайски», «по китайски», «по - китайски», «по–китайски»,
  // «Уха «По - Ростовски»», «Морковь по-корейский» → «по-китайски», «Уха по-ростовски», «Морковь по-корейски».
  // «по домашнему» в конце → «по-домашнему», а «по домашнему рецепту» (по + существительное) не трогаем.
  const PO_RE = /(^|[\s(\/,;:])(«?)([Пп][Оо])(\s*[-‐‑–—]\s*|\s+)([А-ЯЁа-яё]+)(»?)(?![А-Яа-яЁё-])/g;
  const PO_FREE_NEXT = new Set(['с', 'со', 'и', 'или', 'в', 'во', 'на', 'под', 'из', 'а']);
  function fixPoAdverbs(s, notes) {
    return String(s || '').replace(PO_RE, (m, pre, q1, po, sep, w, q2, off, str) => {
      if (po === 'ПО' && w.length > 1 && w === w.toUpperCase()) return m;             // всё прописными — не трогаем
      const lw = w.toLowerCase();
      let adv = null;
      if (/(ски|цки|ьи)$/.test(lw) && lw.length >= 5) adv = lw;                        // «китайски», «немецки», «охотничьи»
      else {
        // форма прилагательного — наречие, только если дальше нет существительного («по корейской технологии» не трогаем)
        const next = (str.slice(off + m.length).match(/^\s+([А-Яа-яЁё]+)/) || [])[1];
        if (next && !PO_FREE_NEXT.has(next.toLowerCase())) return m;
        if (/(ск|цк)(ий|ая|ое|ие|ой|ому|ую|ом|ого)$/.test(lw)) adv = lw.replace(/(ск|цк)(ий|ая|ое|ие|ой|ому|ую|ом|ого)$/, '$1и');
        else if (/(ому|ему)$/.test(lw) && lw.length >= 6) adv = lw;                     // «по-домашнему», «по-новому»
      }
      if (!adv) return m;
      const out = (off === 0 && !pre && po[0] === 'П' ? 'По' : 'по') + '-' + adv;
      const quoted = q1 === '«' && q2 === '»';
      const res = pre + (quoted ? '' : q1) + out + (quoted ? '' : q2);
      if (res !== m && notes) notes.push((q1 + po + sep + w + q2).trim() + ' → ' + out);
      return res;
    });
  }

  // Сложные слова: «кисло сладкий» → «кисло-сладкий», «сливочно томатном» → «сливочно-томатном», «Крем суп» → «Крем-суп»,
  // «суп пюре» → «суп-пюре»; «слабо соленая», «полу-копченая» → «слабосоленая», «полукопченая» (если слово есть в словаре форм).
  // первая часть — основа прилагательного на «-о» («кисло», «сливочно»); «мясо» сюда нельзя: «мясо отварное» — два слова
  const COMPOUND_FIRST = ['кисло', 'сладко', 'остро', 'томатно', 'сливочно', 'сметанно', 'медово', 'горчично', 'чесночно', 'творожно',
    'клубнично', 'фруктово', 'ягодно', 'яично', 'сырно', 'грибно', 'лимонно', 'апельсиново', 'вишнево', 'вишнёво', 'малиново',
    'шоколадно', 'ванильно', 'карамельно', 'орехово', 'пряно', 'ананасово', 'бананово', 'овощно', 'рыбно'];
  const ADJ_END = '(?:ый|ий|ой|ая|яя|ое|ее|ые|ие|ого|его|ому|ему|ым|им|ом|ем|ую|юю|ых|их|ыми|ими)';
  // между частями — пробел или дефис/тире с пробелами: «кисло сладкий», «кисло - сладкий», «Суп – пюре», «Яичница - глазунья»
  const COMPOUND_SEP = '(\\s*[-‐‑–—]\\s*|\\s+)';
  const COMPOUND_ADJ_RE = new RegExp('(^|[^А-Яа-яЁё-])(' + COMPOUND_FIRST.join('|') + ')' + COMPOUND_SEP + '([а-яё]+' + ADJ_END + ')(?![А-Яа-яЁё-])', 'gi');
  const COMPOUND_NOUN_RE = new RegExp('(^|[^А-Яа-яЁё-])(суп|крем|люля|яичница|крок|кус|чак)' + COMPOUND_SEP + '(пюре|суп|крем|кебаб|глазунья|мадам|месье|кус|чак)(?![А-Яа-яЁё-])', 'gi');
  const COMPOUND_NOUN_OK = ['суп пюре', 'крем суп', 'суп крем', 'люля кебаб', 'яичница глазунья', 'крок мадам', 'крок месье', 'кус кус', 'чак чак'];
  const JOIN_RE = /(^|[^А-Яа-яЁё-])(слабо|полу|сыро)[\s‐‑-]+([а-яё]+)(?![А-Яа-яЁё-])/gi;
  function fixCompounds(s, M, notes) {
    const note = (a, b) => { if (notes && a !== b) notes.push(a + ' → ' + b); };
    s = String(s || '').replace(COMPOUND_ADJ_RE, (m, pre, a, sep, b) => {
      if (sep === '-') return m;                                               // уже правильно
      note(a + sep + b, a + '-' + b);
      return pre + a + '-' + b;
    });
    s = s.replace(COMPOUND_NOUN_RE, (m, pre, a, sep, b) => {
      if (COMPOUND_NOUN_OK.indexOf((a + ' ' + b).toLowerCase()) < 0 || sep === '-') return m;
      note(a + sep + b, a + '-' + b);
      return pre + a + '-' + b;
    });
    if (M) s = s.replace(JOIN_RE, (m, pre, a, b) => {
      if (!M.index.has(yoKey(a + b))) return m;
      note(m.slice(pre.length), a + b);
      return pre + a + b;
    });
    return s;
  }

  // Заглавная буква в середине названия — после предлога, во второй части слова через дефис и у существительного в родительном
  // после другого: «в Тайском стиле» → «в тайском стиле», «Сэндвич С Ветчиной И Сыром» → «Сэндвич с ветчиной и сыром»,
  // «Суп-Пюре» → «Суп-пюре», «Филе Минтая» → «Филе минтая». Не трогаем: первое слово, названия в кавычках, латиницу,
  // незнакомые слова, название после главного слова («в соусе Терияки», «с соусом Цезарь») и названия-прилагательные
  // без кавычек («Салат Греческий», «Котлета Особая»).
  const CAP_PREPS = new Set(['с', 'со', 'в', 'во', 'на', 'под', 'из', 'без', 'для', 'к', 'ко', 'от', 'до', 'над', 'при', 'о', 'об', 'у', 'за', 'по']);
  function lowerMidCaps(s, M, notes) {
    if (!M || !s) return s;
    const toks = tokenize(s);
    const before = joinTokens(toks);
    const low = (w) => w[0].toLowerCase() + w.slice(1);
    const titleCase = (w) => /^[А-ЯЁ][а-яё]+$/.test(w);
    let quote = 0, phrase = false, headDone = false, seen = 0, prevNoun = false;
    for (let k = 0; k < toks.length; k++) {
      const tk = toks[k];
      if (!tk.w) {
        for (const ch of tk.t) { if (ch === '«') quote++; else if (ch === '»' && quote > 0) quote--; }
        if (/[\/()«»:;\n]/.test(tk.t)) phrase = false;
        if (/,/.test(tk.t)) headDone = false;                                   // «с курицей, Сыром»
        if (!/^\s+$/.test(tk.t)) prevNoun = false;
        continue;
      }
      const first = seen++ === 0;
      let w = tk.t;
      const lw = yoKey(w);
      if (quote) { prevNoun = false; continue; }
      if (CAP_PREPS.has(lw) || lw === 'и' || lw === 'или') {
        // «Курица В соусе», «С Ветчиной И Сыром»; «Витамин С» в конце — не предлог
        const hasNext = toks.slice(k + 1).some(t => t.w);
        if (!first && hasNext && /^[А-ЯЁ][а-яё]{0,2}$/.test(w)) tk.t = w.toLowerCase();
        if (CAP_PREPS.has(lw)) { phrase = true; headDone = false; } else headDone = false;
        prevNoun = false;
        continue;
      }
      // вторая часть через дефис: «Суп-Пюре», «кисло-Сладкий», «Кисло-Сладком» (всё слово есть в словаре форм)
      if (w.indexOf('-') > 0) {
        const parts = w.split('-'), wholeKnown = M.index.has(yoKey(w));
        for (let i = 1; i < parts.length; i++) {
          const partOk = M.index.has(yoKey(parts[i])) && (M.index.has(yoKey(parts[i - 1])) || parts[i - 1] === parts[i - 1].toLowerCase());
          if (titleCase(parts[i]) && (wholeKnown || partOk)) parts[i] = low(parts[i]);
        }
        w = tk.t = parts.join('-');
      }
      const parses = mParse(M, w), nouns = parses.filter(p => p.pos === 'n');
      const trusted = (p) => M.lemmas[p.id].trusted;                          // слово из меню или списка продуктов, а не редкий омоним
      if (phrase && headDone) phrase = false;                                  // после главного слова — уже название
      if (!first && /^[А-ЯЁ][а-яё]+(?:-[а-яё]+)*$/.test(w) && parses.some(trusted)) {
        if (phrase) tk.t = w = low(w);
        // «Филе Минтая», «Печень Трески»; «Паста Карбонара», «Салат Мимоза» — название, не трогаем
        else if (prevNoun && nouns.some(p => p.cs === GEN && trusted(p)) && !nouns.some(p => p.cs === NOM && p.num === 0)) tk.t = w = low(w);
      }
      if (phrase && nouns.length) headDone = true;
      prevNoun = nouns.length > 0;
    }
    const after = joinTokens(toks);
    if (after !== before && notes) notes.push(before + ' → ' + after);
    return after;
  }

  // Лишняя или пропущенная двойная буква: «маринованых» → «маринованных», «копченностями» → «копченостями», «утреннняя» →
  // «утренняя». Исправляем, только если исходного слова нет в словаре форм, а исправленное — есть и вариант один.
  function fixDoubledLetters(s, M, notes, vocab) {
    if (!M || !s) return s;
    return String(s).replace(/[А-Яа-яЁё]{5,}/g, (word) => {
      const w = yoKey(word);
      if (M.index.has(w)) return word;
      // правильное слово — форма из словаря форм или слово, которое встречалось в меню чаще исходного (и хотя бы дважды)
      const ok = (v) => M.index.has(v) || (!!vocab && vocab[v] >= 2 && vocab[v] > (vocab[w] || 0));
      const cands = new Set();
      for (let i = 0; i + 1 < w.length; i++) if (w[i] === w[i + 1]) { const v = w.slice(0, i) + w.slice(i + 1); if (ok(v)) cands.add(v); }
      if (!cands.size) {
        for (let i = 1; i < w.length - 1; i++) {
          if (!/[нслтржмпфкзв]/.test(w[i]) || w[i] === w[i + 1] || w[i] === w[i - 1]) continue;
          const v = w.slice(0, i + 1) + w[i] + w.slice(i + 1);
          if (ok(v)) cands.add(v);
        }
      }
      if (cands.size !== 1) return word;
      const fix = matchCase(word, cands.values().next().value);                 // заглавная — как в исходном слове
      if (notes) notes.push(word + ' → ' + fix);
      return fix;
    });
  }

  // ВСЁ ПРОПИСНЫМИ → как обычно: «САЛАТ ИЗ КАПУСТЫ» → «Салат из капусты», «САЛАТ «ЦЕЗАРЬ»» → «Салат «Цезарь»»,
  // «КЕТЧУП HEINZ» → «Кетчуп HEINZ». Латиницу не трогаем.
  function fixAllCaps(s, notes) {
    const cyr = (String(s || '').match(/[А-ЯЁа-яё]/g) || []).length;
    if (cyr < 3 || /[а-яё]/.test(s) || !/[А-ЯЁ]{3,}/.test(s)) return s;
    let out = s.replace(/[А-ЯЁ]+/g, (w) => w.toLowerCase());
    out = out.replace(/^([^А-Яа-яЁёA-Za-z]*)([а-яё])/, (m, a, b) => a + b.toUpperCase());
    out = out.replace(/«([а-яё])/g, (m, b) => '«' + b.toUpperCase());
    if (notes) notes.push(s + ' → ' + out);
    return out;
  }

  function fixGrammar(s, M, notes, vocab) {
    s = fixDoubledLetters(s, M, notes, vocab);
    s = fixCompounds(s, M, notes);
    s = fixPoAdverbs(s, notes);
    return lowerMidCaps(s, M, notes);
  }

  // ---------------------------------------------------------------- штуки
  // «Котлеты «Домашние» 1 шт.» → «Котлета «Домашняя»» (одна штука — название в единственном числе, без количества);
  // «Сырники 2шт» + «со сметаной» → «Сырники / 2 штуки со сметаной». «1/2 шт» (половинка) не трогаем.
  const PIECES_RE = /\s*\(?(?:по\s+)?(?<![\d.,/А-Яа-яЁёA-Za-z])(\d+)\s*(?:штук[аи]?|шт)\.?(?![А-Яа-яЁёA-Za-z])\)?/i;
  function pluralRu(n, one, few, many) {
    const a = n % 10, b = n % 100;
    if (a === 1 && b !== 11) return one;
    if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return few;
    return many;
  }
  function cutOut(s, m) {
    return (s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length))
      .replace(/\s+/g, ' ').replace(/\(\s*\)/g, '').replace(/\s+([,.;:)»])/g, '$1')
      .replace(/^[\s,;:./]+|[\s,;:./]+$/g, '').trim();
  }
  function piecesWord(n) { return n + ' ' + pluralRu(n, 'штука', 'штуки', 'штук'); }
  // «2 штуки» + «со сметаной» → «2 штуки со сметаной», + «пюре» → «2 штуки, пюре»
  function withPieces(n, s) { return piecesWord(n) + (s ? (/^(с|со|в|во|на|под|и|из)\s/i.test(s) ? ' ' : ', ') + s : ''); }

  // Название во множественном числе → в единственное: «Котлеты «Домашние»» → «Котлета «Домашняя»»,
  // «Голубцы ленивые» → «Голубец ленивый», «Котлеты из говядины «Домашние»» → «Котлета из говядины «Домашняя»».
  // Ответ: { text } — переведено; { singular: true } — название и так в ед. ч.; null — не знаю, как (слово не из словаря).
  function singularize(title, M) {
    if (!M) return null;
    const toks = tokenize(title);
    const np = [];
    let inQuote = false;
    const quoted = [];   // слова в кавычках после начальной группы — название блюда, согласуется с ним
    let stopped = false;
    for (let k = 0; k < toks.length; k++) {
      const tk = toks[k];
      if (!tk.w) {
        if ((tk.t.match(/«/g) || []).length > (tk.t.match(/»/g) || []).length) inQuote = true;
        if (/»/.test(tk.t)) inQuote = false;
        if (!inQuote && /[,;:/()]/.test(tk.t)) stopped = true;
        continue;
      }
      const lw = yoKey(tk.t);
      if (!inQuote && (PREP_CASE[lw] !== undefined || lw === 'и')) stopped = true;
      if (!stopped) np.push(k);
      else if (inQuote || (toks[k - 1] && /«\s*$/.test(toks[k - 1].t))) quoted.push(k);
    }
    const plNoun = (k) => mParse(M, toks[k].t).find(p => p.pos === 'n' && p.num === 1 && p.cs === NOM && p.g !== 'p' && M.lemmas[p.id].trusted && mForm(M, p.id, NOM));
    let head = np.find(k => plNoun(k) && !mParse(M, toks[k].t).some(p => p.pos === 'a'));
    if (head === undefined) head = np.find(k => plNoun(k));
    if (head === undefined) {
      // главное слово уже в ед. ч. — переводить нечего; во мн. ч., но не из словаря — не угадываем
      const anyNoun = np.map(k => mParse(M, toks[k].t).filter(p => p.pos === 'n')).find(ps => ps.length);
      if (anyNoun && anyNoun.some(p => p.num === 0 && p.cs === NOM)) return { singular: true };
      return null;
    }
    const hp = plNoun(head), gi = GI[hp.g] !== undefined ? GI[hp.g] : 0;
    // прилагательные группы: все должны быть знакомы, иначе выйдет «Котлета паровые»
    const adjK = np.concat(quoted).filter(k => k !== head);
    for (const k of adjK) {
      const ps = mParse(M, toks[k].t);
      const plAdj = ps.find(p => p.pos === 'a' && p.gi === 3 && p.cs === NOM);
      if (!plAdj && /(ые|ие|ьи)$/i.test(toks[k].t) && np.indexOf(k) >= 0) return null;
    }
    toks[head].t = matchCase(toks[head].t, mForm(M, hp.id, NOM));
    for (const k of adjK) {
      const a = mParse(M, toks[k].t).find(p => p.pos === 'a' && p.gi === 3 && p.cs === NOM);
      const f = a && mForm(M, a.id, gi * 6 + NOM);
      if (f) toks[k].t = matchCase(toks[k].t, f);
    }
    return { text: joinTokens(toks) };
  }

  // subOk — можно ли писать «2 штуки» во второй строке (в выпечке, сэндвичах и т. п. второй строки нет — там не трогаем)
  function applyPieces(t, s, M, notes, subOk) {
    const flat = (x) => x.replace(/\s*\n\s*/g, ' ');
    let m = t.match(PIECES_RE);
    if (m) {
      const n = parseInt(m[1], 10);
      let nt = cutOut(t, m);
      if (!nt || (n !== 1 && !subOk)) return { t, s };
      if (n === 1) {
        const sg = singularize(nt, M);
        if (sg && sg.text) nt = sg.text;
        else if (!sg && subOk) s = withPieces(1, s);   // не знаю единственного числа — «1 штука» во вторую строку
      } else s = withPieces(n, s);
      notes.push(flat(t) + ' → ' + nt + (s && /^\d+ штук/.test(s) ? ' / ' + s.match(/^\d+ штук[аи]?/)[0] : ''));
      return { t: nt, s };
    }
    m = s && s.match(PIECES_RE);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n === 1) {
        const sg = singularize(t, M);
        if (sg && !sg.text && !sg.singular) return { t, s };
        if (!sg) return { t, s };
        const ns = cutOut(s, m);
        notes.push(flat(t) + ' / ' + s + ' → ' + (sg.text || t) + (ns ? ' / ' + ns : ''));
        return { t: sg.text || t, s: ns };
      }
      // «в соусе 2 шт.» → «2 штуки в соусе» (количество — в начало, как у «2 штуки со сметаной»)
      const before = s.slice(0, m.index).replace(/[\s,;:/]+$/, '').trim();
      const after = s.slice(m.index + m[0].length).replace(/^[\s.,;:/]+/, '').trim();
      if (before && !after && /^(с|со|в|во|на|под)\s/i.test(before)) {
        const ns = withPieces(n, before);
        notes.push(s + ' → ' + ns);
        return { t, s: ns };
      }
      s = (s.slice(0, m.index) + ' ' + piecesWord(n) + ' ' + s.slice(m.index + m[0].length).replace(/^\s*\/\s*/, ', '))
        .replace(/\s+/g, ' ').replace(/\s+([,.;:)])/g, '$1').replace(/^[\s,/]+/, '').trim();
    }
    return { t, s };
  }

  // ---------------------------------------------------------------- заправки салатов
  // В описании салата заправку пишем через «с»: «майонез» → «с майонезом», «(масло)» → «… и маслом»,
  // «заправка из сметаны» → «со сметаной». Перечень в именительном падеже («морковь, сыр, майонез») сохраняем,
  // а заправку ставим в конец: «морковь, сыр, с майонезом».
  const DRESSINGS = ['майонез', 'масло', 'сметана', 'йогурт', 'соус', 'заправка', 'уксус', 'бальзамик', 'сливки', 'песто'];
  function joinRu(items) { return items.length < 2 ? (items[0] || '') : items.slice(0, -1).join(', ') + ' и ' + items[items.length - 1]; }
  function withPrep(items) { return soPrep(items[0]) + ' ' + joinRu(items); }
  // перечень по запятым и «и»; «0,3 л», «2,5%» не делим
  function sItems(body) { return body.split(/(?<!\d)\s*,\s*|\s*,\s*(?!\d)|\s+и\s+/).map(x => x.trim()).filter(Boolean); }

  // Группа «существительное + прилагательные» в творительный падеж: «растительное масло» → «растительным маслом»,
  // «масло растительное» → «растительным маслом», «соус чесночный» → «чесночным соусом», «огурец свежий» → «свежим огурцом».
  // После главного слова можно: название («соус терияки», «соус «Цезарь»»), проценты («сметана 15%»),
  // существительное в родительном («филе курицы»). isHead — какое существительное главное. null — не получилось.
  function phraseIns(x, M, isHead, prefCase) {
    const toks = tokenize(x);
    const wordIdx = toks.map((t, i) => (t.w ? i : -1)).filter(i => i >= 0);
    if (!wordIdx.length || wordIdx.length > 5) return null;
    if (toks.some(t => !t.w && !/^[\s«»"%\d.,]*$/.test(t.t))) return null;
    let head = -1, hp = null;
    for (const i of wordIdx) {
      const ps = mParse(M, toks[i].t).filter(q => q.pos === 'n' && isHead(q));
      if (ps.length) {
        head = i;
        hp = (prefCase !== undefined && ps.find(q => q.cs === prefCase && q.num === 0)) || (prefCase !== undefined && ps.find(q => q.cs === prefCase)) ||
          ps.find(q => q.cs === INS) || ps.find(q => q.cs === NOM && q.num === 0) || ps.find(q => q.cs === NOM) || ps[0];
        break;
      }
    }
    if (head < 0) return null;
    const gi = agreeGi(hp);
    // «соус цезарь», «соус сладкий чили» — после «соус» название: оставляем как есть, если в нём есть не только прилагательные
    const sauceName = yoKey(M.lemmas[hp.id].base) === 'соус' && wordIdx.some(i => i > head && !mParse(M, toks[i].t).some(q => q.pos === 'a'));
    // согласованные с главным словом прилагательные встают перед ним; остальное после главного слова — как было
    const adjs = [], keepAfter = new Set();
    let inQuote = false;
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (!t.w) { if (/«|"/.test(t.t)) inQuote = !/»/.test(t.t) || /«[^»]*$/.test(t.t); if (/»/.test(t.t) && !/«[^»]*$/.test(t.t)) inQuote = false; continue; }
      if (i === head) continue;
      if (sauceName && i > head) { keepAfter.add(i); continue; }
      const ps = mParse(M, t.t);
      const a = !inQuote && ps.find(q => q.pos === 'a' && q.gi === gi && q.cs === hp.cs);
      if (a) { adjs.push(a); continue; }
      if (i < head) return null;                                               // «сыр майонез» — два продукта
      if (!inQuote && ps.length && !ps.some(q => (q.pos === 'n' && q.cs === GEN) || q.pos === 'a')) return null;
      keepAfter.add(i);
    }
    let tail = '';
    for (let i = head + 1; i < toks.length; i++) if (!toks[i].w || keepAfter.has(i)) tail += toks[i].t;
    tail = tail.replace(/\s+/g, ' ').trim();
    const out = adjs.map(a => mForm(M, a.id, gi * 6 + INS)).concat([mForm(M, hp.id, (hp.num || 0) * 6 + INS) || toks[head].t]);
    return { text: (out.join(' ') + (tail ? ' ' + tail : '')).trim(), wasIns: hp.cs === INS };
  }

  // заправка ли это (одна заправка с прилагательными) и как она пишется после «с»
  function dressingOf(item, M) {
    if (!M) return null;
    let x = String(item || '').replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[.;:]+$/, '');
    let already = false, mm;
    if ((mm = x.match(/^(с|со)\s+(.+)$/i))) { x = mm[2]; already = true; }
    const isDressing = (q) => DRESSINGS.includes(yoKey(M.lemmas[q.id].base));
    // «заправка: майонез», «заправка из сметаны», «заправка майонез», «заправлен майонезом»
    if ((mm = x.match(/^(?:заправка\s*[:—–-]?\s*(из\s+)?|заправлен[а-яё]*\s+)(.+)$/i))) {
      const inner = phraseIns(mm[2], M, isDressing, mm[1] ? GEN : undefined);
      if (inner) return { text: lowerDressing(inner.text), changed: true };
    }
    const r = phraseIns(x, M, isDressing);
    if (!r) return null;
    if (already) return { text: x, changed: false };
    return { text: lowerDressing(r.text), changed: true };
  }
  function lowerDressing(s) { return /^[A-Z]/.test(s) ? s : s[0].toLowerCase() + s.slice(1); }

  // последнее «с …» в названии — заправка: «Салат с тунцом с майонезом» → «Салат с тунцом» / «с майонезом»
  function dressingTail(ft, M) {
    const re = /\s(?:с|со)\s/gi;
    let mm, at = -1;
    while ((mm = re.exec(ft))) { at = mm.index; re.lastIndex = mm.index + 1; }
    if (at <= 0) return null;
    const title = ft.slice(0, at).trim(), sub = ft.slice(at + 1).trim();
    if (title.split(/\s+/).length < 3 || /[«»()]/.test(sub) || !dressingOf(sub, M)) return null;
    return { title, sub };
  }

  function applyDressing(sub, M, notes) {
    if (!sub || !M) return sub;
    const flat = sub.replace(/\s*\n\s*/g, ' ').trim();
    const m = flat.match(/^(с|со)\s+(.+)$/i);
    let res;
    if (m) {
      // «с яблоком и изюмом (масло)», «с огурцом, масло», «со свежим огурцом с майонезом», «с яблоком заправка из сметаны»,
      // «с черносливом, майонез и чеснок» → «с яблоком, изюмом и маслом», «с огурцом и маслом», «со свежим огурцом
      // и майонезом», «с яблоком и сметаной», «с черносливом, майонезом и чесноком»
      let body = m[2], tail = [];
      const pm = body.match(/^(.*?)\s*\(([^()]*)\)\s*$/);
      if (pm && pm[1] && dressingOf(pm[2], M)) { body = pm[1]; tail = [pm[2]]; }
      const zm = body.match(/^(.*?)[\s,;]+((?:заправка|заправлен[а-яё]*)\s.+)$/i);
      if (zm && zm[1] && dressingOf(zm[2], M)) { body = zm[1]; tail.unshift(zm[2]); }
      const items = [];
      for (const p of sItems(body)) {
        // «свежим огурцом с майонезом»: «с» перед заправкой внутри перечня
        const sp = p.split(/\s+(?:с|со)\s+/i);
        if (sp.length > 1 && sp.slice(1).every(x => dressingOf(x, M))) items.push(...sp); else items.push(p);
      }
      if (items.some(p => /\s(в|во|на|под|из|по)\s/i.test(' ' + p + ' '))) return sub;   // «с курицей в соусе …» — не перечень
      let changed = tail.length > 0 || items.length > sItems(body).length;
      const out = items.concat(tail).map(p => {
        const d = dressingOf(p, M);
        if (d) { if (d.changed) changed = true; return d.text; }
        // обычный продукт в именительном падеже внутри «с …»: «чеснок» → «чесноком»
        const g = phraseIns(p, M, () => true);
        if (g && !g.wasIns && g.text !== p) { changed = true; return g.text; }
        return p;
      });
      if (!changed) return sub;
      res = withPrep(out);
    } else {
      const keep = [], dress = [];
      for (const p of flat.split(/(?<!\d)\s*,\s*|\s*,\s*(?!\d)/).filter(Boolean)) {
        const d = dressingOf(p, M);
        if (d) { dress.push(d.text); continue; }
        const both = p.split(/\s+и\s+/);   // «майонез и сметана»
        const ds = both.length > 1 ? both.map(x => dressingOf(x, M)) : [];
        if (ds.length && ds.every(Boolean)) ds.forEach(x => dress.push(x.text)); else keep.push(p);
      }
      if (!dress.length) return sub;
      if (keep.length === 1 && /^\d+ штук[аи]?$/.test(keep[0])) res = keep[0] + ' ' + withPrep(dress);
      else res = (keep.length ? keep.join(', ') + ', ' : '') + withPrep(dress);
    }
    if (res === flat) return sub;
    if (notes) notes.push(flat + ' → ' + res);
    return res;
  }

  // ---------------------------------------------------------------- оформление позиции
  // Добавка из названия + описание: «с перцем» + «с маслом» → «с перцем и маслом», «с курицей» + «и сметаной»,
  // «с пекинкой» + «в тайском стиле». Описание другого рода («карбонад», перечень продуктов) — не смешиваем.
  // В кашах «на молоке» / «молочная» остаются первыми: «на молоке с маслом», «молочная с изюмом».
  function mergeSub(add, s, sectionKey) {
    if (!s) return add;
    if (/^\d+\s+штук/i.test(s)) return s + ' ' + add;   // «2 штуки» + «со сметаной» → «2 штуки со сметаной»
    if (sectionKey === 'porridge' && /^(на\s|молочн)/i.test(s)) return s + ' ' + add;
    const m1 = add.match(/^(с|со)\s+(.*)$/i), m2 = s.match(/^(с|со)\s+(.*)$/i);
    const otherPrep = (x) => /\s(в|во|на|под|из|по)\s/i.test(' ' + x + ' ');
    if (m1 && m2 && !otherPrep(m1[2]) && !otherPrep(m2[2])) return withPrep(sItems(m1[2]).concat(sItems(m2[2])));
    if (/^(и|в|во|на|под|из|по|с|со)\s/i.test(s)) return add + ' ' + s;
    return null;
  }

  // «Салат Сырный морковь, сыр, майонез», «Салат с тунцом фасоль, горох» — состав без «/» и скобок.
  // Название — главное существительное, согласованные с ним прилагательные, слова с заглавной буквы («Салат Мимоза»),
  // существительные в родительном падеже («Печень трески») и предлоги с зависимыми словами («Салат из филе курицы»).
  // Перечень начинается с первого слова в именительном падеже, которое к названию не относится.
  function listBoundary(title, M) {
    const ci = title.indexOf(',');
    if (!M || ci < 0) return null;
    const head = title.slice(0, ci);
    if (/[«»()/:]/.test(head)) return null;
    const words = head.split(' ').filter(Boolean);
    let hi = -1, hp = null;
    for (let i = 0; i < words.length && hi < 0; i++) {
      const p = mParse(M, words[i]).find(q => q.pos === 'n' && q.cs === NOM);
      if (p) { hi = i; hp = p; }
    }
    if (hi < 0) return null;
    const gi = agreeGi(hp);
    const isGenAfterNoun = (i) => i > 0 && mParse(M, words[i - 1]).some(q => q.pos === 'n') && mParse(M, words[i]).some(q => q.pos === 'n' && q.cs === GEN);
    for (let i = hi + 1; i < words.length; i++) {
      if (PREP_CASE[yoKey(words[i])] !== undefined) {   // предлог: пропускаем его существительное, согласованные с ним
        let j = i + 1;                                    // прилагательные и родительный после него
        while (j < words.length && !mParse(M, words[j]).some(q => q.pos === 'n')) j++;
        while (j + 1 < words.length && (isGenAfterNoun(j + 1) || mParse(M, words[j + 1]).some(q => q.pos === 'a' && q.cs !== NOM))) j++;
        i = j;
        continue;
      }
      if (/^[А-ЯЁA-Z]/.test(words[i])) continue;                                       // «Салат Мимоза», «Салат Оливье»
      const ps = mParse(M, words[i]);
      if (ps.some(q => q.pos === 'a' && q.cs === NOM && q.gi === gi)) continue;      // «Салат сырный»
      if (isGenAfterNoun(i)) continue;                                                // «Печень трески», «Филе сельди»
      if (ps.some(q => q.cs === NOM)) return { title: words.slice(0, i).join(' '), sub: (words.slice(i).join(' ') + title.slice(ci)).trim() };
      return null;   // незнакомое слово — не угадываем
    }
    // до запятой только название («Салат Цезарь, курица, …», «Печень трески, яйцо, …», «Сельдь, лук, масло»):
    // делим по запятой, если перечень начинается со слова в именительном падеже (а не «Салат с ананасом, курицей …»).
    // «Салат из свеклы с черносливом, майонез и чеснок» — это добавки «с …», их разберёт перенос добавок
    if (splitByPreposition(head.trim(), 'salads')) return null;
    const first = (title.slice(ci + 1).match(new RegExp(WORD_SRC)) || [''])[0];
    if (first && mParse(M, first).some(q => q.cs === NOM)) return { title: head.trim(), sub: title.slice(ci + 1).trim() };
    return null;
  }

  // ---------------------------------------------------------------- из чего блюдо
  // «Гуляш (индейка)» → «Гуляш из индейки», «Котлета (свинина/говядина)» → «Котлета из свинины и говядины», «Гуляш индейка» →
  // «Гуляш из индейки», «Азу по-татарски/говядина» → «Азу по-татарски / из говядины», «Филе (минтай)» → «Филе минтая»,
  // «Блины (творог)» → «Блины с творогом», «Рагу (овощи)» → «Рагу с овощами», «Котлета (куриная)» → «Котлета куриная».
  // Уточнение вида («Свинина (карбонад)», «Рыба (минтай)») и гарнир после «/» («Котлета/пюре») не трогаем.
  const INGR_FROM = ['котлета', 'котлетка', 'тефтеля', 'тефтель', 'тефтели', 'тефтелька', 'фрикаделька', 'биточек', 'суфле', 'рулет', 'рулетик', 'гуляш',
    'плов', 'рагу', 'шашлык', 'шашлычок', 'зраза', 'бифштекс', 'шницель', 'бефстроганов', 'азу', 'поджарка', 'жаркое', 'кебаб',
    'люля-кебаб', 'наггетс', 'паштет', 'колбаска', 'купаты', 'фарш', 'стейк', 'медальон', 'отбивная', 'эскалоп', 'чахохбили', 'пастрома'];
  const INGR_WITH = ['салат', 'суп', 'крем-суп', 'суп-пюре', 'суп-крем', 'борщ', 'щи', 'солянка', 'рассольник', 'бульон', 'лапша',
    'паста', 'спагетти', 'макароны', 'удон', 'фунчоза', 'рис', 'гречка', 'булгур', 'кускус', 'перловка', 'картофель', 'пюре', 'блин',
    'блинчик', 'оладья', 'оладушек', 'сырник', 'омлет', 'скрембл', 'яичница', 'каша', 'запеканка', 'пирожок', 'пирог', 'булочка',
    'ватрушка', 'слойка', 'круассан', 'сэндвич', 'бутерброд', 'тост', 'шаурма', 'ролл', 'лаваш', 'пицца', 'хачапури', 'кесадилья',
    'бургер', 'голубец', 'пельмень', 'вареник', 'манты', 'хинкали', 'чебурек', 'беляш', 'самса', 'сочник', 'кекс', 'маффин'];
  // из чего можно сделать котлету, гуляш, плов: мясо, птица, рыба, субпродукты
  const FROM_SRC = MEAT_SRC.concat(['фарш', 'филе', 'бедро', 'грудка', 'окорок', 'шея', 'вырезка', 'мякоть', 'сердце', 'язык',
    'гусь', 'цыпленок', 'цыплёнок', 'кура', 'мясо', 'рыба', 'семга', 'сёмга', 'скумбрия', 'сельдь', 'навага', 'пангасиус', 'тилапия']);

  // группа «прилагательные + существительное-продукт» в нужный падеж: «индейка» → «индейки», «свиная шея» → «свиной шеи»,
  // «грибы» → «грибами». null — не продукт (нет в словаре форм) или там есть что-то ещё.
  // strict — слово не должно быть похоже на родительный падеж («Филе индейки» — это уже «чего?», а не «индейки» мн. ч.)
  function foodPhraseCase(x, M, target, strict) {
    const toks = tokenize(String(x || '').trim());
    const words = toks.filter(t => t.w);
    if (!words.length || words.length > 3 || toks.some(t => !t.w && !/^\s+$/.test(t.t))) return null;
    let hi = -1, hp = null;
    for (let i = 0; i < words.length; i++) {
      const all = mParse(M, words[i].t);
      const ps = all.filter(p => p.pos === 'n' && p.cs === NOM && M.lemmas[p.id].trusted);
      if (ps.length) {
        if (strict && all.some(p => p.pos === 'n' && p.cs === GEN && ps.some(q => q.id === p.id))) return null;
        hi = i; hp = ps.find(p => p.num === 0) || ps[0]; break;
      }
    }
    if (hi < 0) return null;
    const gi = agreeGi(hp), out = [];
    for (let i = 0; i < words.length; i++) {
      if (i === hi) continue;
      const a = mParse(M, words[i].t).find(p => p.pos === 'a' && p.cs === NOM && p.gi === gi && M.lemmas[p.id].trusted);
      if (!a) return null;                                                     // «свиная шея», «шея свиная»; другое — не трогаем
      out.push(mForm(M, a.id, gi * 6 + target));
    }
    const head = mForm(M, hp.id, hp.num * 6 + target);
    if (!head || out.some(f => !f)) return null;
    return { text: out.concat([head]).join(' '), base: yoKey(M.lemmas[hp.id].base) };
  }
  function foodList(inner, M, target) {
    const items = String(inner || '').split(/\s*[,/]\s*|\s+и\s+/).map(z => z.trim()).filter(Boolean);
    if (!items.length || items.length > 4) return null;
    const out = [];
    for (const it of items) { const f = foodPhraseCase(it, M, target); if (!f) return null; out.push(f); }
    return { items: out.map(f => f.text), meat: out.every(f => FROM_SRC.some(z => yoKey(z) === f.base)), n: out.length };
  }

  function applyIngredients(t, s, sectionKey, M, notes, splitOn) {
    if (!M || ['drinks', 'coffee'].includes(sectionKey)) return { t, s };
    const ft = t.replace(/\s*\n\s*/g, ' ').trim();
    const headOf = (x) => {
      const w = (x.match(/^[А-ЯЁа-яё-]+/) || [''])[0];
      if (INGR_FROM.includes(yoKey(w)) || INGR_WITH.includes(yoKey(w))) return yoKey(w);   // «Отбивная», «Хачапури», «Скрембл»
      for (const cand of [w, w.split('-').pop()]) {
        const ps = mParse(M, cand).filter(q => q.pos === 'n' && M.lemmas[q.id].trusted);
        const known = ps.find(q => INGR_FROM.includes(yoKey(M.lemmas[q.id].base)) || INGR_WITH.includes(yoKey(M.lemmas[q.id].base)));
        if (known || ps.length) return yoKey(M.lemmas[(known || ps[0]).id].base);
      }
      return '';
    };
    const head = headOf(ft);
    const kind = INGR_FROM.includes(head) ? 'from' : head === 'филе' ? 'gen' : INGR_WITH.includes(head) ? 'with' : '';
    const joinSub = (part, rest) => part + (rest ? (/^(с|со|в|во|на|под|и)\s/i.test(rest) ? ' ' : ', ') + rest : '');
    const done = (from, nt, ns) => { notes.push(from + ' → ' + (nt + (ns ? ' / ' + ns : '')).replace(/\s*\n\s*/g, ' ')); return { t: nt, s: ns }; };
    // «из …» — в название, если оно из одного слова («Гуляш из индейки»), иначе — во вторую строку («Гуляш по-венгерски / из свинины»)
    const placeFrom = (base, phrase, tail, sub) => {
      const tl = tail ? ' ' + tail : '';
      if (kind === 'gen' || !splitOn || !/\s/.test(base)) return { t: base + ' ' + phrase + tl, s: sub };
      return { t: base, s: joinSub(phrase + tl, sub) };
    };
    const fromPhrase = (L) => (kind === 'gen' ? '' : 'из ') + joinRu(L.items);
    // 1) в скобках: «Гуляш (индейка)», «Котлета (свинина/говядина) с пюре», «Блины (творог)», «Котлета (куриная)»
    const pm = ft.match(/^(.*?\S)\s*\(([^()]+)\)\s*(.*)$/);
    if (pm) {
      const base = pm[1].trim(), inner = pm[2].trim(), tail = pm[3].trim(), was = ft + (s ? ' / ' + s : '');
      if (kind && /^из\s/i.test(inner) && kind !== 'with') { const r = placeFrom(base, inner[0].toLowerCase() + inner.slice(1), tail, s); return done(was, r.t, r.s); }
      // «Котлета (по-киевски)» → «Котлета по-киевски»; «Пирожок (с капустой)» в разделах без второй строки → «Пирожок с капустой»
      if (/^по-[а-яё]+$/i.test(inner) || (!splitOn && /^(с|со|в|во|на|под)\s/i.test(inner))) {
        return done(was, base + ' ' + inner[0].toLowerCase() + inner.slice(1) + (tail ? ' ' + tail : ''), s);
      }
      if (/^[А-ЯЁа-яё-]+$/.test(inner) && mParse(M, inner).some(p => p.pos === 'a' && p.cs === NOM) && !mParse(M, inner).some(p => p.pos === 'n')) {
        return done(was, base + ' ' + inner.toLowerCase() + (tail ? ' ' + tail : ''), s);   // «Котлета (куриная)» → «Котлета куриная»
      }
      if (kind === 'from' || kind === 'gen') {
        const G = foodList(inner, M, GEN);
        if (G && G.meat) { const r = placeFrom(base, fromPhrase(G), tail, s); return done(was, r.t, r.s); }
      }
      if (kind) {
        const I = foodList(inner, M, INS);
        // перечень в салатах и супах — это состав, его разберут ниже («Салат Сырный (морковь, сыр, майонез)»)
        if (I && (I.n === 1 || !['salads', 'soups'].includes(sectionKey))) return done(was, base + ' ' + withPrep(I.items) + (tail ? ' ' + tail : ''), s);
      }
      return { t, s };
    }
    if (kind !== 'from' && kind !== 'gen') return { t, s };
    // в записи словаря «/» может стоять прямо в названии: «Азу по-татарски/говядина»
    let tt = ft, ss = s;
    if (!ss && tt.indexOf('/') > 0) { const sl = splitSlash(tt); if (sl) { tt = sl.title; ss = sl.sub; } }
    const was = tt + (ss ? ' / ' + ss : '');
    const S = ss ? foodList(ss, M, GEN) : null;
    // 2) мясо в конце названия: «Гуляш индейка», «Шашлык свиная шея», «Азу по-татарски свинина» (+ «/говядина» после него)
    const words = tt.split(' ');
    // уже написано, из чего («Котлета из свинины и говядины», «Шашлык из свиной шеи»), — не трогаем
    for (let n = /(^|\s)из\s/i.test(tt) ? 0 : Math.min(3, words.length - 1); n >= 1; n--) {
      const tailW = words.slice(words.length - n), baseW = words.slice(0, words.length - n);
      const lastBase = yoKey(baseW[baseW.length - 1]);
      if (PREP_CASE[lastBase] !== undefined || NOT_DOTTED.has(lastBase) || /[«»()\/]/.test(tailW.join(' '))) continue;
      const F = foodPhraseCase(tailW.join(' '), M, GEN, true);
      if (!F || !FROM_SRC.some(z => yoKey(z) === F.base)) continue;
      const items = [F.text].concat(S && S.meat ? S.items : []);
      const r = placeFrom(baseW.join(' '), fromPhrase({ items }), '', S && S.meat ? '' : ss);
      return done(was, r.t, r.s);
    }
    // 3) мясо после «/»: «Котлета/говядина», «Азу по-татарски/свинина» (гарнир — «Котлета/пюре» — не трогаем)
    if (S && S.meat) { const r = placeFrom(tt, fromPhrase(S), '', ''); return done(was, r.t, r.s); }
    return { t, s };
  }

  // Согласование прилагательных с главным словом: «Котлеты куриная» → «Котлеты куриные», «Каша рисовый» → «Каша рисовая»,
  // «Котлеты «Домашняя»» → «Котлеты «Домашние»». Не трогаем несклоняемые («кофе», «пюре»), слова-омонимы и прилагательные,
  // которые относятся к следующему слову («Салат летние овощи»).
  function fixAgreement(t, M, notes) {
    if (!M || !t) return t;
    const toks = tokenize(t);
    const wi = toks.map((x, i) => (x.w ? i : -1)).filter(i => i >= 0);
    if (wi.length < 2) return t;
    const hps = mParse(M, toks[wi[0]].t).filter(p => p.pos === 'n' && p.cs === NOM && M.lemmas[p.id].trusted);
    if (!hps.length || hps.some(p => p.id !== hps[0].id)) return t;
    const L = M.lemmas[hps[0].id];
    if (new Set(L.ends.filter(e => e !== null && e !== undefined)).size <= 1) return t;
    const gis = new Set(hps.map(agreeGi));
    if (gis.size !== 1) return t;
    const gi = gis.values().next().value;
    const run = [];
    for (let k = 1; k < wi.length; k++) {
      const between = toks.slice(wi[k - 1] + 1, wi[k]).map(x => x.t).join('');
      const quoted = /^\s*«$/.test(between) && toks[wi[k] + 1] && /^»/.test(toks[wi[k] + 1].t);
      if (!/^\s+$/.test(between) && !quoted) break;
      const all = mParse(M, toks[wi[k]].t);
      const ps = all.filter(p => p.pos === 'a' && p.cs === NOM && M.lemmas[p.id].trusted);
      if (!ps.length || all.some(p => p.pos === 'n')) {
        // прилагательные относятся к следующему существительному: «Салат летние овощи»
        if (run.length && all.some(p => p.pos === 'n' && p.cs === NOM && run.every(r => r.ps.some(q => q.gi === agreeGi(p))))) return t;
        break;
      }
      run.push({ i: wi[k], ps });
      if (quoted) break;
    }
    let changed = false;
    for (const r of run) {
      if (r.ps.some(p => p.gi === gi)) continue;
      const f = mForm(M, r.ps[0].id, gi * 6 + NOM);
      if (!f) continue;
      toks[r.i].t = matchCase(toks[r.i].t, f);
      changed = true;
    }
    if (!changed) return t;
    const out = joinTokens(toks);
    if (notes) notes.push(t.replace(/\s*\n\s*/g, ' ') + ' → ' + out.replace(/\s*\n\s*/g, ' '));
    return out;
  }

  // Правила оформления, общие для словаря и новых блюд: штуки, состав в скобках, добавки «с …» во вторую строку,
  // заправки салатов, «со». Правки, которые пользователь сделал сам (explicit), не трогаем — кроме заправок и «со».
  function styleItem(title, sub, sectionKey, dict, settings, notes, opts) {
    const M = dict.morph;
    let t = String(title || ''), s = String(sub || '');
    const t0 = t, s0 = s;
    const flatT = () => t.replace(/\s*\n\s*/g, ' ');
    const splitOn = (settings.subSections || []).includes(sectionKey);
    const explicit = !!(opts && opts.explicit);
    if (!explicit) {
      // в словаре могли остаться записи с сокращениями (запомненные старой версией плагина)
      t = expandAbbr(t, dict, notes); s = expandAbbr(s, dict, notes);
      // В старых записях «из …» могло быть вынесено из названия супа.
      if (sectionKey === 'soups' && /^из\s/i.test(s.trim())) {
        t = flatT() + ' ' + s.trim();
        s = '';
      }
      ({ t, s } = applyPieces(t, s, M, notes, splitOn));
      // из чего блюдо: «Гуляш (индейка)» → «Гуляш из индейки», «Блины (творог)» → «Блины с творогом»
      ({ t, s } = applyIngredients(t, s, sectionKey, M, notes, splitOn));
      // «Котлеты куриная» → «Котлеты куриные»
      t = fixAgreement(t, M, notes);
      // часть названия уходит в описание; перечень отделяем от описания запятой
      const toSub = (title2, part) => {
        t = title2;
        s = s ? part + (part.indexOf(',') < 0 && /^(с|со|в|во|на|под|и)\s/i.test(s) ? ' ' : ', ') + s : part;
      };
      if (splitOn) {
        // состав в скобках: «Салат Сырный (морковь, сыр, майонез, чеснок)», «Салат «Фитнес» (…, йогурт)»
        const pm = flatT().match(/^(.*?)\s*\(([^()]*)\)\s*$/);
        if (pm && pm[1] && (pm[2].indexOf(',') >= 0 || /^(с|со|в|во|на|под)\s/i.test(pm[2]) || dressingOf(pm[2], M))) toSub(pm[1], pm[2]);
      }
      // «Салат Сырный морковь, сыр, майонез» — состав без «/» и скобок
      if (sectionKey === 'salads' && !s) { const lb = listBoundary(flatT(), M); if (lb) { t = lb.title; s = lb.sub; } }
      if (splitOn) {
        // заправка после названия: «Салат из капусты с огурцом, масло», «… заправка из сметаны», «Сырники, сметана»
        const i = flatT().lastIndexOf(',');
        const tail = i > 0 ? flatT().slice(i + 1) : '';
        if (tail && !/[()«»]/.test(tail) && dressingOf(tail, M)) toSub(flatT().slice(0, i).trim(), tail.trim());
        const zm = flatT().match(/^(.+?)[\s,;]+((?:заправка|заправлен[а-яё]*)\s[^()]+)$/i);
        if (zm && dressingOf(zm[2], M)) toSub(zm[1].trim(), zm[2].trim());
      }
      if (splitOn) {
        // после названия в кавычках: «Салат «Эдем» ветчина, …», «Салат «Витаминный»: капуста, …», «Суп «Овощной» постный»;
        // «из …» остаётся в названии, «с …» разберёт перенос добавок ниже
        const qm = flatT().match(/^(.*?»)\s*[:—–-]?\s+(.+)$/);
        if (qm && !/^(с|со|в|во|на|под|из)\s/i.test(qm[2]) && !/^[\d(]?\d/.test(qm[2]) && !/[«»]/.test(qm[2])) toSub(qm[1], qm[2].replace(/^\((.*)\)$/, '$1'));
        // «Минестроне постный», «Крем-суп овощной постный с гренками»
        const lm = flatT().match(/^(.+?)\s+(постн(?:ый|ая|ое|ые)(?:\s.*)?)$/i);
        if (lm && !/[«»]/.test(lm[2])) toSub(lm[1], lm[2]);
      }
    }
    if (splitOn) s = applyDressing(s, M, notes);
    if (!explicit && splitOn) {
      const sp = splitByPreposition(flatT(), sectionKey);
      if (sp) {
        const ns = mergeSub(sp.sub, s, sectionKey);
        if (ns !== null) { notes.push('«' + sp.sub + '» — во вторую строку'); t = sp.title; s = ns; }
      } else if (sectionKey === 'salads' && !s) {
        // «Салат с рукколой и пармезаном с бальзамическим соусом»: после общего слова не делим, но заправку в конце уносим
        const dt = dressingTail(flatT(), M);
        if (dt) { notes.push('«' + dt.sub + '» — во вторую строку'); t = dt.title; s = dt.sub; }
      }
      s = applyDressing(s, M, notes);
    }
    // грамотность («по-китайски», «в тайском стиле», «кисло-сладкий») — и для правок пользователя тоже
    t = fixGrammar(t, M, notes, dict.vocab); s = fixGrammar(s, M, notes, dict.vocab);
    t = fixSo(t, notes); s = fixSo(s, notes);
    return { title: t, sub: s, changed: t !== t0 || s !== s0 };
  }

  // ---------------------------------------------------------------- нормализация меню
  function normalizeName(raw, dict, notes) {
    let s = normSpaces(raw);
    s = fixQuotes(s);
    s = s.replace(/(^|\s)c(?=\s)/g, '$1с').replace(/(^|\s)C(?=\s)/g, '$1С');      // латинская «c» вместо предлога «с»
    // латинские буквы-двойники внутри русского слова: «cметана» → «сметана»
    const LAT = { a: 'а', c: 'с', e: 'е', o: 'о', p: 'р', x: 'х', y: 'у', k: 'к', m: 'м', t: 'т', h: 'н', b: 'в', A: 'А', C: 'С', E: 'Е', O: 'О', P: 'Р', X: 'Х', K: 'К', M: 'М', T: 'Т', H: 'Н', B: 'В' };
    s = s.replace(/[A-Za-zА-Яа-яЁё]+/g, (w) => (/[А-Яа-яЁё]/.test(w) && /[A-Za-z]/.test(w) ? w.replace(/[A-Za-z]/g, (ch) => LAT[ch] || ch) : w));
    s = fixAllCaps(s, notes);
    // одно и то же слово два раза подряд: «Котлета котлета куриная» (короткие «кус кус», «чак чак» не трогаем)
    s = s.replace(/(^|[\s(«])([А-Яа-яЁё]{4,})(\s+\2)+(?=$|[\s,.;:)»])/gi, (m, a, w) => { notes.push(m.trim() + ' → ' + w); return a + w; });
    // вес пишется в своей колонке, в названии он лишний: «Котлета 1шт/100гр», «Сырники 2 шт.(150 гр)»
    s = s.replace(/\s*\/\s*\d+(?:[.,/]\d+)*\s*(?:гр|г|мл|кг|л)\.?(?=$|[\s,;)])/gi, '').replace(/\s*\(\s*\d+(?:[.,/]\d+)*\s*(?:гр|г|мл|кг|л)\.?\s*\)/gi, '')
      .replace(/\s+по\s+\d+(?:[.,]\d+)?\s*(?:гр|г|мл)\.?(?=$|[\s,;)])/gi, '');
    s = s.replace(/(^|\s)([сСвВкКуУоО])\.\s+(?=[а-яё])/g, '$1$2 ');                // «Салат с. огурцом» — лишняя точка
    s = applyRules(s, dict.rules, notes);
    s = fixPunct(s);
    if (dict.morph) s = expandAbbr(s, dict, notes);
    else for (const a of dict.abbr) s = s.replace(a.re, (m) => { notes.push(m + ' → ' + a.rep); return a.rep; });
    s = fixGrammar(s, dict.morph, notes, dict.vocab);
    s = fixSo(s, notes);
    s = fixPunct(s).trim();
    // точка в конце после обычного слова не нужна: «Салат из капусты.», «Пирожок с повидлом.»
    s = s.replace(/([А-Яа-яЁё]{2,})\.$/, (m, w) => (dict.morph && dict.morph.index.has(yoKey(w))) || NOT_ABBR.has(yoKey(w)) || w.length >= 7 ? w : m);
    return s;
  }

  function applyYo(s, settings) { return settings.yoToE ? s.replace(/ё/g, 'е').replace(/Ё/g, 'Е') : s; }

  function groupBySizes(rows, sectionKey, menuType) {
    const out = [];
    const byKey = new Map();
    for (const r of rows) {
      const k = dictKey(r.cleanName);
      const size = { price: r.price, weight: formatWeight(r.weight, sectionKey, menuType) };
      if (byKey.has(k)) {
        const g = byKey.get(k);
        if (!g.sizes.some(x => x.price === size.price && x.weight === size.weight)) g.sizes.push(size);
        g.raws.push(r);
        continue;
      }
      const g = { cleanName: r.cleanName, raw: r.originalName || r.name, sizes: [size], raws: [r], notes: r.notes.slice() };
      byKey.set(k, g);
      out.push(g);
    }
    for (const g of out) g.sizes.sort((a, b) => volumeOf(a.weight) - volumeOf(b.weight));
    return out;
  }

  function sizesSig(g) { return g.sizes.map(s => s.price + '@' + s.weight).join('|'); }

  function mergeVariants(groups, sectionKey, menuType, dict, settings) {
    if (!['drinks', 'hearty'].includes(sectionKey) || !settings.mergeSections.includes(sectionKey)) return groups;
    const out = [];
    const used = new Set();
    for (let i = 0; i < groups.length; i++) {
      if (used.has(i)) continue;
      const g = groups[i];
      const words = g.cleanName.split(' ');
      const base = words[0];
      if (words.length < 2 || (sectionKey === 'hearty' && yoKey(base) !== 'сосиска')) { out.push(g); continue; }
      const members = [i];
      for (let j = i + 1; j < groups.length; j++) {
        if (used.has(j)) continue;
        const w2 = groups[j].cleanName.split(' ');
        if (w2.length >= 2 && w2[0].toLowerCase() === base.toLowerCase() && sizesSig(groups[j]) === sizesSig(g)) members.push(j);
      }
      if (members.length < 2) { out.push(g); continue; }
      members.forEach(k => used.add(k));
      const variants = members.map(k => {
        let rest = groups[k].cleanName.split(' ').slice(1).join(' ');
        rest = rest.replace(/^(из|со|с)\s+/i, '');
        // В «из вишни с клубникой» только первая часть зависит от «из».
        const key = yoKey(rest);
        if (Object.hasOwn(GEN_TO_NOM, key)) return GEN_TO_NOM[key];
        if (yoKey(base) === 'компот') {
          const pair = rest.match(/^(.+?)(\s+с(?:о)?\s+.+)$/iu);
          if (pair && Object.hasOwn(GEN_TO_NOM, yoKey(pair[1]))) {
            return GEN_TO_NOM[yoKey(pair[1])] + pair[2];
          }
        }
        return rest;
      });
      const mkey = menuType + '|' + dictKey(base) + '|' + variants.map(v => dictKey(v)).sort().join('+');
      // Напитки на обоих листах перечисляем в порядке исходной книги.
      let sub;
      if (sectionKey === 'drinks' && yoKey(base) === 'чай') {
        sub = variants.map(lowerFirst).join(', ');
      } else if (sectionKey === 'drinks' && yoKey(base) === 'компот') {
        sub = variants.map(lowerFirst).join(variants.some(v => /\s/u.test(v)) ? ' / ' : '/');
      } else {
        sub = dict.merges[mkey];
      }
      if (!sub) sub = variants.map(v => lowerFirst(v)).join('/');
      out.push({
        cleanName: base, raw: members.map(k => groups[k].raw).join(' + '), sizes: g.sizes,
        raws: [].concat.apply([], members.map(k => groups[k].raws)),
        notes: [].concat.apply([], members.map(k => groups[k].notes)).concat(['объединено: ' + members.map(k => groups[k].cleanName).join(' + ')]),
        merged: { base: cap(base), sub, key: mkey }
      });
    }
    return out;
  }

  function formatItem(g, sectionKey, menuType, dict, settings) {
    const notes = g.notes.slice();
    let title, sub = '', source = 'rules', suggestions = [], explicit = false, restyled = false;
    const key = dictKey(g.cleanName);
    if (g.merged) {
      title = g.merged.base; sub = g.merged.sub; source = 'merge';
    } else {
      const originalHit = dictHit(dict, dictKey(g.raw), sectionKey);
      const sourceCorrected = g.raws[0].sourceCorrected;
      const hit = (originalHit && originalHit.explicit ? originalHit : null) ||
        dictHit(dict, key, sectionKey) || (!sourceCorrected ? originalHit : null);
      if (hit) { title = hit.e[0]; sub = hit.e[1] || ''; source = 'dict'; explicit = hit.explicit; }
      else {
        const fz = sourceCorrected ? null : fuzzyLookup(dict, key, sectionKey);
        if (fz) {
          title = fz.entry[0]; sub = fz.entry[1] || ''; source = 'fuzzy';
          notes.push('похоже на «' + (fz.entry[0] + (fz.entry[1] ? ' ' + fz.entry[1] : '')).replace(/\n/g, ' ') + '» из словаря');
        } else {
          let parts = null;
          const extra = g.raws[0] && g.raws[0].extra;
          if (extra) parts = { title: g.cleanName, sub: extra };
          if (!parts) parts = splitSlash(g.cleanName);
          if (!parts && sectionKey === 'porridge') parts = splitPorridge(g.cleanName);
          title = parts ? parts.title : g.cleanName;
          sub = parts ? parts.sub : '';
        }
      }
      // штуки, состав в скобках, добавки «с …» во вторую строку, заправки — одинаково для словаря и новых блюд
      const st = styleItem(title, sub, sectionKey, dict, settings, notes, { explicit });
      if (st.changed) { title = st.title; sub = st.sub; restyled = source === 'dict' || source === 'fuzzy'; }
      if (source === 'rules') suggestions = wordSuggestions(dict, title + ' ' + sub);
    }
    if (!explicit) title = correctSourceName(title, sectionKey);
    title = cap(applyYo(title.trim(), settings));
    sub = applyYo((sub || '').trim(), settings);
    // Описание (вторая строка) — со строчной буквы во всех разделах, в том числе у блюд из словаря («Хлеб / в ассортименте»,
    // «Компот / каркаде/шиповник»). С заглавной — только разделы, отмеченные в «Настройках»; «Heinz», «ГОСТ» не трогаем.
    if (sub) {
      const capList = (settings.capSub && settings.capSub[menuType]) || [];
      const before = sub;
      sub = capList.includes(sectionKey) ? cap(sub) : lowerFirst(sub);
      // перечень тоже со строчной: «курица, Айсберг, Сухарики» → «курица, айсберг, сухарики» (бренды и незнакомые слова не трогаем)
      if (!capList.includes(sectionKey) && dict.morph) {
        sub = sub.split(/(,\s*)/).map(part => {
          const w = (part.match(/^[А-ЯЁ][а-яё-]+/) || [])[0];
          return w && dict.morph.index.has(yoKey(w)) ? part[0].toLowerCase() + part.slice(1) : part;
        }).join('');
      }
      if (sub !== before && (source === 'dict' || source === 'fuzzy')) restyled = true;
    }
    const rows = g.sizes.map(s => ({ price: s.price, weight: formatWeight(s.weight, sectionKey, menuType) }));
    return { key, raw: g.raw, title, sub, rows, source, notes: dedupe(notes), suggestions, mergeKey: g.merged ? g.merged.key : null, restyled };
  }

  function dedupe(a) { return a.filter((x, i) => a.indexOf(x) === i); }

  // Правки по фактическим формулировкам из меню. Уточняют орфографию
  // и форму слова без догадок о составе блюда.
  function correctSourceName(raw, sectionKey) {
    if (sectionKey === 'salads') {
      return raw
        .replace(/^(салат из (?:огурцов,\s*)?)помидор(?=$|[\s,])/iu, '$1помидоров')
        .replace(/^(салат\s+)(греческий|крабовый|сырный)(?=$|[\s(])/iu,
          (_, head, word) => head + word.toLowerCase());
    }
    if (sectionKey === 'garnish') {
      return raw
        .replace(/^сотэ(?=$|\s)/iu, 'Соте')
        .replace(/^(соте из кабачков и )баклажан(?=$|[\s,])/iu, '$1баклажанов');
    }
    if (sectionKey === 'mains') {
      return raw.replace(/^биточки\s+свин(?:ина)?\.?\s*\/\s*гов(?:ядина)?\.?(?=$|\s)/iu, 'Биточки из свинины и говядины');
    }
    if (sectionKey === 'soups') {
      return raw
        .replace(/^суп[-\s]+лапша куриная(?=$|\s)/iu, 'Куриный суп с лапшой')
        .replace(/^суп[-\s]+лапша грибная(?=$|\s)/iu, 'Грибной суп с лапшой');
    }
    if (sectionKey === 'bakery') return raw.replace(/^(печенье\s+)овсяное(?=$|\s)/iu, '$1овсяное');
    return raw;
  }

  function normalizeMenu(menu, dict, settings) {
    settings = Object.assign({}, DEFAULT_SETTINGS, settings || {});
    const warnings = [];
    const sections = [];
    for (const sec of menu.sections) {
      if (!sec.rows.length) {
        if (sec.title && sec.key!=="pancakes") warnings.push('Раздел «' + sec.title + '» в файле пустой — в меню его не будет.');
        continue;
      }
      if (!sec.key) warnings.push('Не понял, куда поставить раздел «' + sec.title + '» — выберите раздел вручную.');
      const rows = sec.rows.map(r => {
        const notes = [];
        const input = normSpaces(r.name);
        const fields = sourceFields(input, clean(r.weight));
        if(fields.unclear)warnings.push('Проверьте порцию в строке '+r.row+' у «'+input+'».');
        if(fields.embedded&&clean(r.weight)&&formatWeight(fields.embedded)!==formatWeight(r.weight))
          warnings.push('У «'+fields.name+'» порция в названии отличается от колонки A. Использована порция из A'+r.row+'.');
        const corrected = correctSourceName(expandCabbage(fields.name), sec.key);
        const sourceCorrected = corrected !== input;
        if (sourceCorrected) notes.push(input + ' → ' + corrected);
        const cleanName = normalizeName(corrected, dict, notes);
        if (!r.price) warnings.push('У позиции «' + cleanName + '» нет цены.');
        if (/^\d+(?:[.,/]\d+)*$/.test(clean(r.weight).replace(/\s/g, ''))) {
          warnings.push('У позиции «' + cleanName + '» в A' + r.row + ' указана порция «' + r.weight + '» без единицы измерения.');
        }
        return Object.assign({}, r, { weight:fields.portion, cleanName, notes, sourceCorrected });
      });
      let groups = groupBySizes(rows, sec.key, menu.type);
      if (settings.mergeSections.includes(sec.key)) groups = mergeVariants(groups, sec.key, menu.type, dict, settings);
      const items = groups.map(g => formatItem(g, sec.key, menu.type, dict, settings));
      const existing = sections.find(s => s.key && s.key === sec.key);
      if (existing) existing.items = existing.items.concat(items);
      else sections.push({ key: sec.key, fileTitle: sec.title, title: SECTION_NAMES[sec.key] || sec.title, items });
    }
    return { type: menu.type, sections, warnings };
  }

  // Ключ для запоминания правок пользователя
  function learnEntry(item, sectionKey) {
    return { key: dictKey(item.raw.split(' + ')[0] ? item.raw : item.title), value: [item.title, item.sub || '', sectionKey, 1] };
  }

  const api = {
    MONTHS_GEN, WEEKDAYS, SECTION_NAMES, SECTION_SYNONYMS, DEFAULT_SETTINGS, GEN_TO_NOM,
    unzip, parseXlsx, extractMenus, normalizeMenu, buildDict, dictKey, formatWeight, dateInfo,
    normalizeName, splitByPreposition, splitPorridge, levenshtein, sectionKeyOf, learnEntry, clean, cap, lowerFirst,
    buildMorph, expandAbbr, singularize, applyPieces, applyDressing, dressingOf, styleItem, fixSo, fixGrammar, fixPoAdverbs, fixCompounds, lowerMidCaps
  };
  return api;
})();

const SEED = {"dishes":{"помидоры со сметаной":["Помидоры со сметаной","","salads",6],"салат нептун крабовые палочки морская капуста яйцо":["Салат «Нептун»","крабовые палочки, морская капуста, яйцо","salads",5],"салат эстафета ветчина фасоль":["Салат «Эстафета»","ветчина, фасоль","salads",13],"салат из капусты с морковью":["Салат из капусты","с морковью","salads",32],"суп лапша куриная":["Суп лапша куриная","","soups",18],"сырный крем суп":["Сырный крем-суп","","soups",5],"хлеб в ассортименте":["Хлеб","В ассортименте","extras",100],"кетчуп heinz":["Кетчуп","Heinz","extras",99],"хрен":["Хрен","","extras",99],"соус мясной":["Соус мясной","","extras",99],"горчица столовая":["Горчица","Столовая","extras",99],"соус сырный":["Соус сырный","","extras",99],"сметана":["Сметана","","extras",99],"масло растительное":["Масло растительное","","extras",99],"куриный рулет со шпинатом и сыром":["Куриный рулет","со шпинатом и сыром","mains",10],"свинина запеченная с помидором":["Свинина запеченная","с помидором","mains",8],"свинина жареная с шампиньонами и луком в соусе бешамель":["Свинина жареная","с шампиньонами и луком в соусе Бешамель","mains",6],"шницель венский":["Шницель Венский","","mains",1],"пирожок с курицей":["Пирожок с курицей","","bakery",13],"булочка с маком сдобная":["Булочка с маком сдобная","","bakery",18],"кекс творожный с изюмом":["Кекс творожный с изюмом","","bakery",13],"пирожок с яйцом и луком":["Пирожок с яйцом и луком","","bakery",20],"пирожок с клубникой":["Пирожок с клубникой","","bakery",16],"пирожок с картошкой и грибами":["Пирожок с картошкой и грибами","","bakery",17],"язычок":["Язычок","","bakery",16],"салат из квашеной капусты с луком":["Салат из квашеной капусты","с луком","salads",11],"салат из моркови с яблоком изюмом и маслом":["Салат из моркови","с яблоком, изюмом и маслом","salads",3],"салат из свеклы с сыром":["Салат из свеклы","с сыром","salads",17],"филе сельди под шубой":["Филе сельди под шубой","","salads",7],"щи из свежей капусты с курицей":["Щи из свежей капусты","с курицей","soups",4],"крем суп из шампиньонов с гренками":["Крем-суп из шампиньонов","с гренками","soups",5],"котлета особая":["Котлета Особая","","mains",30],"курица в кисло сладком соусе":["Курица в кисло-сладком соусе","","mains",1],"паста карбонара":["Паста «Карбонара»","","mains",6],"филе куриное запеченное под сыром":["Филе куриное","запеченное под сыром","mains",10],"маффин с яблоком":["Маффин с яблоком","","bakery",19],"печенье овсяное с изюмом":["Печенье Овсяное с изюмом","","bakery",14],"жареный пирожок с картошкой":["Жареный пирожок с картошкой","","bakery",16],"пирожок с капустой и яйцом":["Пирожок с капустой и яйцом","","bakery",32],"пирожок с черной смородиной":["Пирожок с черной смородиной","","bakery",15],"пирожок с творогом и курагой":["Пирожок с творогом и курагой","","bakery",12],"салат винегрет овощной":["Салат «Винегрет овощной»","","salads",19],"битые огурцы":["Битые огурцы","","salads",3],"салат с ананасом курицей и сыром":["Салат с ананасом, курицей\nи сыром","","salads",15],"салат из капусты с огурцом и маслом":["Салат из капусты","с огурцом и маслом","salads",6],"солянка мясная сборная":["Солянка мясная сборная","","soups",5],"крем суп из чечевицы с гренками":["Крем-суп","из чечевицы с гренками","soups",7],"биточки рыбные 1 штука":["Биточки рыбные","1 штука","mains",4],"котлета куриная":["Котлета куриная","","mains",14],"плов из свинины":["Плов из свинины","","mains",3],"филе куриное тушеное с соусом бешамель":["Филе куриное","тушеное с соусом Бешамель","mains",1],"булочка с корицей":["Булочка с корицей","","bakery",19],"булочка с вишней":["Булочка с вишней","","bakery",17],"кекс морковный":["Кекс морковный","","bakery",18],"песочный треугольник с черной смородиной":["Песочный треугольник","с черной смородиной","bakery",14],"пирожок с рисом яйцом и шпинатом":["Пирожок с рисом, яйцом и шпинатом","","bakery",12],"хачапури с сыром":["Хачапури с сыром","","bakery",19],"салат мимоза с тунцом":["Салат «Мимоза»","с тунцом","salads",6],"салат греческий":["Салат Греческий","","salads",15],"морская капуста с морковью и маслом":["Морская капуста","с морковью и маслом","salads",4],"суп куриный с вермишелью":["Суп куриный с вермишелью","","soups",1],"суп крем тыквенный":["Суп-крем тыквенный","","soups",2],"удон с курицей и овощами в соусе терияки":["Удон с курицей и овощами","в соусе Терияки","mains",7],"филе минтая в яичном суфле":["Филе минтая","в яичном суфле","mains",6],"куриная грудка карри":["Куриная грудка Карри","","mains",5],"пирожок с яблоком":["Пирожок с яблоком","","bakery",21],"пирожок с ветчиной и сыром":["Пирожок с ветчиной и сыром","","bakery",20],"булочка московская с сахаром":["Булочка Московская с сахаром","","bakery",18],"салат нежность пекинская капуста огурец помидор":["Салат «Нежность»","пекинская капуста, огурец, помидор","salads",1],"салат крабовый огурец капуста крабовые палочки майонез":["Салат «Крабовый»","огурец, капуста, крабовые палочки, майонез","salads",5],"салат дальневосточный морская капуста":["Салат «Дальневосточный»","морская капуста","salads",3],"щи из шпината с курицей и яйцом":["Щи из шпината","с курицей и яйцом","soups",10],"суп пюре из чечевицы постный":["Суп-пюре из чечевицы","постный","soups",1],"голень куриная жареная":["Голень куриная жареная","","mains",1],"голубцы ленивые в томатном соусе 1 шт":["Голубцы ленивые","в томатном соусе 1 шт.","mains",3],"филе куриное тушеное в сливочном соусе":["Филе куриное тушеное","в сливочном соусе","mains",8],"шейка свиная запеченная с соусом демиглас":["Шейка свиная запеченная","с соусом Демиглас","mains",12],"королевская ватрушка":["Королевская ватрушка","","bakery",15],"круассан с вареной сгущенкой":["Круассан с вареной сгущенкой","","bakery",12],"булочка с арахисом":["Булочка с арахисом","","bakery",11],"пирожок с творогом":["Пирожок с творогом","","bakery",14],"салат оливье с ветчиной":["Салат «Оливье»","с ветчиной","salads",15],"салат из огурцов и редиса":["Салат из огурцов и редиса","","salads",5],"салат из свеклы с черносливом и сыром и майонезом":["Салат из свеклы","с черносливом и сыром и майонезом","salads",2],"крем суп из овощей и грибов":["Крем-суп","из овощей и грибов","soups",1],"кекс творожный лимонно ореховый":["Кекс творожный","лимонно-ореховый","bakery",7],"пирожок с рисом и яйцом":["Пирожок с рисом и яйцом","","bakery",6],"пирожок с яблоком и курагой":["Пирожок с яблоком и курагой","","bakery",8],"гуляш по венгерски из свинины":["Гуляш по-венгерски","из свинины","mains",4],"свинина карбонад в сухарях":["Свинина (карбонад)","в сухарях","mains",11],"макароны":["Макароны","","garnish",34],"булгур с овощами":["Булгур с овощами","","garnish",3],"брокколи на пару":["Брокколи на пару","","garnish",15],"квашеная капуста с клюквой":["Квашеная капуста","с клюквой","salads",2],"маффин с тыквой":["Маффин с тыквой","","bakery",4],"шарлотка":["Шарлотка","","bakery",7],"беляш":["Беляш","","bakery",20],"курица с пекинкой в тайском стиле":["Курица с пекинкой","в Тайском стиле","mains",4],"филе минтая тушеное с овощами":["Филе минтая","тушеное с овощами","mains",6],"картофельное пюре":["Картофельное пюре","","garnish",10],"рис отварной":["Рис отварной","","garnish",8],"цветная капуста на пару":["Цветная капуста на пару","","garnish",12],"салат из капусты с яблоком":["Салат из капусты","с яблоком","salads",6],"салат сырный морковь сыр майонез":["Салат Сырный","морковь, сыр, майонез","salads",13],"редька с морковью":["Редька с морковью","","salads",10],"суп фасолевый с мясом":["Суп фасолевый","с мясом","soups",1],"суп грибной с перловкой и сметаной":["Суп грибной","с перловкой и сметаной","soups",3],"спагетти болоньез с мясным соусом":["Спагетти «Болоньез»","с мясным соусом","mains",1],"филе куриное в панировке":["Филе куриное","в панировке","mains",13],"тефтели говяжьи в соусе 2 штуки":["Тефтели говяжьи","в соусе 2 штуки","mains",1],"свинина по капитански запеченная с соленым огурцом":["Свинина по-капитански","запеченная с соленым огурцом","mains",2],"каша перловая с овощами":["Каша перловая с овощами","","garnish",6],"кус кус с овощами":["Кус-Кус с овощами","","garnish",5],"сотэ из кабачков":["Сотэ из кабачков","","garnish",6],"слойка с яблоком в карамели":["Слойка с яблоком в карамели","","bakery",2],"творожно смородиновый тарт":["Творожно-смородиновый тарт","","bakery",6],"бантик из слоеного теста":["Бантик из слоеного теста","","bakery",6],"синнабон":["Синнабон","","bakery",7],"салат крабовый с рисом":["Салат «Крабовый»","с рисом","salads",5],"салат овощной с фунчозой":["Салат Овощной с фунчозой","","salads",6],"суп пюре овощной":["Суп-пюре овощной","","soups",1],"бефстроганов из говядины":["Бефстроганов","из говядины","mains",2],"жареный морской окунь":["Жареный морской окунь","","mains",1],"филе куриное с персиком":["Филе куриное","с персиком","mains",1],"тыква запеченная":["Тыква запеченная","","garnish",12],"пирожок с куриной печенью":["Пирожок с куриной печенью","","bakery",6],"пончик с сахарной пудрой":["Пончик с сахарной пудрой","","bakery",6],"салат коул слоу с белокочанной капустой":["Салат «Коул-Слоу»","с белокочанной капустой","salads",2],"салат цезарь":["Салат Цезарь","","salads",1],"борщ сибирский со сметаной":["Борщ «Сибирский»","со сметаной","soups",1],"поджарка свиная":["Поджарка свиная","","mains",8],"голень куриная жареная 2 штуки":["Голень куриная жареная","2 штуки","mains",4],"свинина запеченная под сыром":["Свинина запеченная","под сыром","mains",9],"макароны с зеленью":["Макароны с зеленью","","garnish",6],"гречка отварная":["Гречка отварная","","garnish",37],"фасоль тушеная с овощами":["Фасоль тушеная с овощами","","garnish",11],"пирожок с картошкой и луком":["Пирожок с картошкой и луком","","bakery",22],"пицца с ветчиной":["Пицца с ветчиной","","bakery",5],"салат зебра капуста морковь свекла":["Салат «Зебра»","капуста, морковь, свекла","salads",4],"салат нежность пекинская капуста огурцы помидоры":["Салат «Нежность»","пекинская капуста, огурцы, помидоры","salads",10],"печень куриная в сливочном соусе":["Печень куриная","в сливочном соусе","mains",8],"филе индейки запеченное под сыром":["Филе индейки запеченное","под сыром","mains",2],"шашлык из свиной шейки на шпажке":["Шашлык из свиной шейки","на шпажке","mains",7],"рис по индийски":["Рис по-индийски","","garnish",9],"песочное кольцо с арахисом":["Песочное кольцо с арахисом","","bakery",8],"салат мясной из говядины":["Салат «Мясной»","из говядины","salads",1],"суп гороховый с курицей":["Суп гороховый","с курицей","soups",10],"крем суп овощной с гренками":["Крем-суп овощной","с гренками","soups",10],"тефтели в томатном соусе":["Тефтели в томатном соусе","","mains",9],"говядина со спаржей в сливочном соусе":["Говядина со спаржей","в сливочном соусе","mains",1],"салат из свеклы с майонезом и арахисом":["Салат из свеклы","с майонезом и арахисом","salads",3],"филе сельди с картофелем и луком":["Филе сельди","с картофелем и луком","salads",7],"суп харчо с говядиной":["Суп-харчо","с говядиной","soups",1],"суп пюре томатный с гренками":["Суп-пюре томатный","с гренками","soups",1],"капуста тушеная":["Капуста тушеная","","garnish",11],"стручковая фасоль в яйце":["Стручковая фасоль в яйце","","garnish",7],"песочный треугольник с арахисом и сгущенкой":["Песочный треугольник","с арахисом и сгущенкой","bakery",8],"жареный пирожок с картошкой и грибами":["Жареный пирожок с картошкой и грибами","","bakery",5],"рулетики из ветчины с сыром и чесноком":["Рулетики из ветчины","с сыром и чесноком","salads",2],"ким чили острая":["Ким чили острая","","salads",1],"уха по ростовски":["Уха «По - Ростовски»","","soups",2],"суп крем тыквенный с гренками":["Суп-крем тыквенный","с гренками","soups",3],"котлета полтавская":["Котлета «Полтавская»","","mains",6],"морковь с чесноком и майонезом":["Морковь","с чесноком и майонезом","salads",1],"салат три корочки фасоль сыр сухарики":["Салат «Три корочки»","фасоль, сыр, сухарики","salads",1],"кимчи острое":["Кимчи острое","","salads",1],"крем суп из цветной капусты с гренками":["Крем-суп из цветной капусты","с гренками","soups",3],"котлета домашняя":["Котлета «Домашняя»","","mains",4],"картофель отварной с зеленью":["Картофель отварной с зеленью","","garnish",8],"салат из моркови с яблоком изюмом и сметаной":["Салат из моркови","с яблоком, изюмом и сметаной","salads",2],"ленивая мимоза с тунцом и оливками":["Ленивая мимоза","с тунцом и оливками","salads",1],"суп фасолевый с курицей":["Суп фасолевый","с курицей","soups",8],"филе минтая в кляре":["Филе минтая в кляре","","mains",2],"вермишель жареная":["Вермишель жареная","","garnish",16],"кускус":["Кускус","","garnish",5],"суп лапша грибная":["Суп лапша грибная","","soups",3],"салат дальневосточный морск капуста":["Салат «Дальневосточный»","морск.капуста","salads",1],"рассольник с курицей и сметаной":["Рассольник","с курицей и сметаной","soups",7],"медальон из свиной вырезки":["Медальон из свиной вырезки","","mains",6],"филе куриное в яичном суфле с кунжутом":["Филе куриное","в яичном суфле с кунжутом","mains",8],"филе куриное тушеное в сливочном соусе с грибами":["Филе куриное тушеное","в сливочном соусе с грибами","mains",7],"салат с тунцом фасоль горох масло зелень":["Салат с тунцом","фасоль, горох, масло, зелень","salads",1],"суп пюре томатно сельдереевый":["Суп-пюре томатно-сельдереевый","","soups",5],"жаркое со свининой":["Жаркое со свининой","","mains",3],"зраза куриная с сыром и маслом":["Зраза куриная","с сыром и маслом","mains",5],"филе куриное запеченное под сыром с ветчиной":["Филе куриное запеченное","под сыром с ветчиной","mains",5],"пицца с пепперони":["Пицца с пепперони","","bakery",8],"салат эстафета с ветчиной и фасолью":["Салат «Эстафета»","с ветчиной и фасолью","salads",2],"морская капуста по корейски":["Морская капуста по-корейски","","salads",8],"салат из моркови с изюмом":["Салат из моркови","с изюмом","salads",3],"крем суп овощной постный с гренками":["Крем-суп овощной","постный с гренками","soups",6],"филе индейки в сливочном соусе":["Филе индейки","в сливочном соусе","mains",3],"картофель отварной с грибами":["Картофель отварной","с грибами","garnish",1],"макароны с томатным соусом":["Макароны","с томатным соусом","garnish",1],"пирожок с вишней постный":["Пирожок с вишней","Постный","bakery",1],"пирожок с картошкой постный":["Пирожок с картошкой","Постный","bakery",6],"салат из капусты с морковью и яблоком":["Салат из капусты","с морковью и яблоком","salads",8],"филе сельди под шубой с морковью":["Филе сельди под шубой","с морковью","salads",1],"суп грибной с перловкой":["Суп грибной с перловкой","","soups",1],"щи из квашеной капусты с курицей":["Щи из квашеной капусты","с курицей","soups",4],"плов из бедра индейки":["Плов из бедра индейки","","mains",2],"свинина со шпинатом и медом":["Свинина","со шпинатом и медом","mains",2],"гречка с грибами":["Гречка с грибами","","garnish",1],"пирожок с черной смородиной постный не постный":["Пирожок с черной смородиной","Постный/не постный","bakery",3],"пирожок с капустой постный":["Пирожок с капустой","постный","bakery",3],"салат дальневосточный с морской капустой":["Салат «Дальневосточный»","с морской капустой","salads",1],"салат цезарь с куриной грудкой":["Салат Цезарь","с куриной грудкой","salads",2],"салат из сельдерея с яблоком и маслом":["Салат из сельдерея","с яблоком и маслом","salads",3],"мамин суп из чечевицы с курицей":["Мамин суп из чечевицы","с курицей","soups",5],"крем суп из цветной капусты постный с гренками":["Крем-суп из цветной капусты постный","с гренками","soups",1],"голень куриная жареная 2 шт":["Голень куриная жареная (2 шт)","","mains",1],"котлеты домашние 1 шт":["Котлеты «Домашние» 1 шт.","","mains",6],"скумбрия жареная с чесноком и розмарином":["Скумбрия жареная","с чесноком и розмарином","mains",5],"печень куриная жареная с луком":["Печень куриная жареная","с луком","mains",6],"удон с овощами":["Удон с овощами","","mains",2],"пирожок с клубникой постный не постный":["Пирожок с клубникой","постный / не постный","bakery",2],"салат нежность пекинская капуста огурцы помидор":["Салат «Нежность»","пекинская капуста, огурцы, помидор","salads",3],"квашеная капуста с клюквой и яблоком":["Квашеная капуста","с клюквой и яблоком","salads",4],"салат из свеклы с грецким орехом":["Салат из свеклы","с грецким орехом","salads",4],"суп пюре овощной постный":["Суп-пюре овощной","постный","soups",2],"филе индейки в яичном суфле с кунжутом":["Филе индейки","в яичном суфле с кунжутом","mains",2],"пирожок с яблоком постный не постный":["Пирожок с яблоком","Постный/не постный","bakery",2],"курица в тайском стиле с пекинкой":["Курица в тайском стиле","с пекинкой","mains",2],"филе индейки в сухарях":["Филе индейки","в сухарях","mains",2],"булгур":["Булгур","","garnish",8],"трубочка из слоеного теста с лимонной меренгой":["Трубочка из слоеного теста\nс лимонной меренгой","","bakery",1],"салат нежность пекинская капуста огурцы помидоры майонез":["Салат «Нежность»","пекинская капуста, огурцы, помидоры, майонез","salads",1],"салат крабовый огурцы капуста крабовые палочки майонез":["Салат «Крабовый»","огурцы, капуста, крабовые палочки, майонез","salads",6],"морская капуста с перцем и маслом":["Морская капуста","с перцем и маслом","salads",1],"салат из огурцов и редиса со сметаной":["Салат из огурцов и редиса","со сметаной","salads",5],"компот клубники облепихи":["Компот","клубники/облепихи","drinks",1],"чай черный с лимоном зеленый":["Чай","черный с лимоном/зеленый","drinks",68],"тефтели куриные в томатном соусе":["Тефтели куриные","в томатном соусе","mains",3],"свинина с зеленым горошком в соусе бешамель":["Свинина с зеленым горошком","в соусе Бешамель","mains",1],"спагетти":["Спагетти","","garnish",14],"салат винегрет овощной с перцем и маслом":["Салат «Винегрет овощной»","с перцем и маслом","salads",1],"салат столичный филе куриное яйцо картофель":["Салат «Столичный»","филе куриное, яйцо, картофель","salads",5],"крем суп из брокколи с гренками":["Крем-суп из брокколи","с гренками","soups",5],"компот клубники облепихи сухофрукты":["Компот","клубники/облепихи/сухофрукты","drinks",1],"ватрушка утреннняя заря":["Ватрушка «Утреннняя заря»","","bakery",3],"котлеты домашние 1 штука":["Котлеты «Домашние»","1 штука","mains",2],"бедро куриное н к жареное":["Бедро куриное","н/к жареное","mains",2],"филе куриное по китайски с кунжутом":["Филе куриное по-китайски","с кунжутом","mains",1],"суп харчо из говядины":["Суп-харчо","из говядины","soups",11],"крем суп овощной с грибами":["Крем-суп овощной с грибами","","soups",5],"компот ягоды сухофрукты облепиха":["Компот","ягоды/сухофрукты/облепиха","drinks",1],"булочка с маком в шоколадной глазури":["Булочка с маком","в шоколадной глазури","bakery",3],"гуляш из говядины":["Гуляш из говядины","","mains",1],"печень говяжья жареная":["Печень говяжья жареная","","mains",1],"котлета свиная с капустой":["Котлета свиная с капустой","","mains",1],"салат из свеклы с черносливом сыром и майонезом":["Салат из свеклы","с черносливом, сыром и майонезом","salads",4],"холодный суп таратор":["Холодный суп «Таратор»","","soups",1],"компот ягоды сухофрукты":["Компот","ягоды/сухофрукты","drinks",1],"жареный пирожок с вишней":["Жареный пирожок с вишней","","bakery",3],"маффин сметанный с вишней":["Маффин сметанный с вишней","","bakery",1],"слойка с яблоком":["Слойка с яблоком","","bakery",5],"пирожок с капустой":["Пирожок с капустой","","bakery",8],"филе куриное запеченное с помидором под сыром":["Филе куриное запеченное","с помидором под сыром","mains",3],"котлета куриная с сыром":["Котлета куриная","с сыром","mains",1],"свинина с ананасом в соусе сладкий чили":["Свинина с ананасом","в соусе Сладкий чили","mains",1],"картофель запеченный":["Картофель запеченный","","garnish",5],"щи из шпината с курицей и стручковой фасолью":["Щи из шпината","с курицей и стручковой фасолью","soups",1],"компот ягоды шиповник":["Компот","ягоды/шиповник","drinks",1],"кекс творожный":["Кекс творожный","","bakery",4],"курица с пекинкой в тайском стиле с арахисом":["Курица с пекинкой","в тайском стиле с арахисом","mains",1],"цветная капуста жареная":["Цветная капуста жареная","","garnish",1],"салат эдем ветчина пекинская капуста яйцо соленый огурец":["Салат «Эдем»","ветчина, пекинская капуста, яйцо,\nсоленый огурец","salads",2],"окрошка на квасе":["Окрошка на квасе","","soups",1],"компот каркаде сухофрукты облепиха":["Компот","каркаде/сухофрукты/облепиха","drinks",1],"салат из капусты с перцем":["Салат из капусты с перцем","","salads",3],"суп лапша куриная из говядины":["Суп лапша куриная","из говядины","soups",1],"компот каркаде апельсинов":["Компот","каркаде/апельсинов","drinks",1],"салат из капусты с редисом":["Салат из капусты","с редисом","salads",6],"суп грибной с перловкой со сметаной":["Суп грибной с перловкой","со сметаной","soups",1],"компот вишневый из сухофруктов из апельсинов":["Компот","вишневый/из сухофруктов/из апельсинов","drinks",1],"суп овощной постный":["Суп «Овощной»","постный","soups",2],"компот вишневый из сухофруктов":["Компот","вишневый/из сухофруктов","drinks",1],"слойка с вишней":["Слойка с вишней","","bakery",3],"улитка с корицей":["Улитка с корицей","","bakery",3],"котлета из индейки":["Котлета из индейки","","mains",3],"плов из куриного филе":["Плов из куриного филе","","mains",3],"салат овощной редис пекинская капуста помидоры огурцы":["Салат «Овощной»","редис, пекинская капуста, помидоры, огурцы","salads",4],"компот из шиповника фруктово ягодный":["Компот","из шиповника/фруктово-ягодный","drinks",1],"компот шиповник черная смородина":["Компот","шиповник/черная смородина","drinks",1],"кекс манник":["Кекс Манник","","bakery",5],"пицца пепперони":["Пицца пепперони","","bakery",1],"азу по татарски из говядины":["Азу по-татарски","из говядины","mains",2],"салат из свеклы с черносливом и маслом":["Салат из свеклы","с черносливом и маслом","salads",2],"компот сухофрукты черная смородина":["Компот","сухофрукты/черная смородина","drinks",1],"чахохбили из курицы":["Чахохбили","из курицы","mains",1],"салат из баклажан с помидором":["Салат из баклажан","с помидором","salads",1],"бульон куриный с яйцом":["Бульон куриный","с яйцом","soups",1],"компот сухофрукты каркаде":["Компот","сухофрукты/каркаде","drinks",1],"филе минтая жареное":["Филе минтая жареное","","mains",1],"борщ с курицей":["Борщ","с курицей","soups",3],"компот сухофрукты каркаде шиповник":["Компот","сухофрукты/каркаде/шиповник","drinks",1],"ватрушку утренняя заря":["Ватрушку «Утренняя заря»","","bakery",1],"перец фаршированный мясом с сметаной":["Перец фаршированный","мясом с сметаной","mains",1],"компот черная смородина шиповник":["Компот","черная смородина/шиповник","drinks",3],"крем суп из цветной капусты":["Крем-суп из цветной капусты","","soups",7],"сосиска в тесте":["Сосиска в тесте","","bakery",6],"голубцы ленивые в томатном соусе":["Голубцы ленивые","в томатном соусе","mains",1],"филе трески жареное":["Филе трески жареное","","mains",1],"компот вишня сухофрукты":["Компот","вишня/сухофрукты","drinks",5],"рулет из свиной вырезки со шпинатом и сыром":["Рулет из свиной вырезки","со шпинатом и сыром","mains",1],"компот черная смородина сухофрукты":["Компот","черная смородина/сухофрукты","drinks",4],"тефтели мясные в соусе 2 шт":["Тефтели","мясные в соусе 2 шт.","mains",1],"салат с ветчиной огурцом и сыром":["Салат с ветчиной,\nогурцом и сыром","","salads",2],"салат сырный с ветчиной":["Салат сырный","с ветчиной","salads",1],"компот черная смородина сухофрукты шиповник":["Компот","Черная смородина/сухофрукты/шиповник","drinks",1],"сочник с творогом":["Сочник с творогом","","bakery",4],"говядина тушеная с черносливом":["Говядина тушеная","с черносливом","mains",4],"салат столичный куриное филе яйцо картофель":["Салат «Столичный»","куриное филе, яйцо, картофель","salads",3],"салат коул слоу":["Салат «Коул-Слоу»","","salads",2],"салат из редиса с пекинской капустой":["Салат из редиса","с пекинской капустой","salads",1],"минестроне постный":["Минестроне","постный","soups",2],"компот клюква шиповник":["Компот","Клюква/шиповник","drinks",1],"соте из кабачков и баклажанов":["Соте из кабачков и баклажанов","","garnish",3],"дайкон с морковью":["Дайкон","с морковью","salads",1],"компот клюква сухофрукты":["Компот","Клюква/сухофрукты","drinks",5],"ватрушка утренняя заря":["Ватрушка «Утренняя заря»","","bakery",2],"биточек рыбный":["Биточек рыбный","","mains",1],"оладьи печеночные со сметаной":["Оладьи печеночные","со сметаной","mains",1],"овощи на пару брокколи цветная капуста":["Овощи на пару","брокколи, цветная капуста","garnish",3],"салат нисуаз с тунцом":["Салат «Нисуаз»","с тунцом","salads",2],"салат из маринованых опят с ветчиной":["Салат из маринованых опят","с ветчиной","salads",1],"пирожок с мясом и яйцом":["Пирожок с мясом и яйцом","","bakery",5],"салат шанхай":["Салат «Шанхай»","","salads",1],"редька с маслом":["Редька с маслом","","salads",3],"яйцо со свежим огурцом с майонезом":["Яйцо со свежим огурцом","с майонезом","salads",2],"грибной суп лапша":["Грибной суп-лапша","","soups",1],"гуляш из говяжьего сердца":["Гуляш из говяжьего сердца","","mains",1],"компот вишни сухофрукты":["Компот","Вишни/сухофрукты","drinks",1],"курица по азиатски с овощами":["Курица по-азиатски","с овощами","mains",1],"свинина запеченная с сыром и ветчиной":["Свинина запеченная","с сыром и ветчиной","mains",1],"рис со шпинатом":["Рис со шпинатом","","garnish",1],"салат из свеклы с апельсином и черносливом":["Салат из свеклы","с апельсином и черносливом","salads",5],"компот каркаде шиповник":["Компот","Каркаде/шиповник","drinks",1],"паприкаш из свинины":["Паприкаш из свинины","","mains",5],"лангет из свиной шеи":["Лангет из свиной шеи","","mains",5],"геркулесовая на воде":["Геркулесовая","на воде","porridge",9],"пшенная молочная":["Пшенная","молочная","porridge",1],"с ветчиной и сыром":["С ветчиной и сыром","","pancakes",3],"с яблоком":["С яблоком","","pancakes",2],"яйцо отварное":["Яйцо отварное","","hearty",11],"яичница глазунья 2 яйца":["Яичница-глазунья","2 яйца","hearty",11],"скрембл с сыром":["Скрембл с сыром","","hearty",2],"сосиска жареная":["Сосиска жареная","","hearty",3],"шакшука с брынзой и зеленью":["Шакшука","с брынзой и зеленью","hearty",10],"запеканка творожная со сметаной":["Запеканка творожная","со сметаной","hearty",2],"бутерброд с сыром":["Бутерброд с сыром","","quick",3],"бутерброд с форелью":["Бутерброд с форелью","","quick",7],"сэндвич с ветчиной и сыром":["Сэндвич с ветчиной и сыром","","quick",11],"сэндвич с тунцом яйцом и соусом тартар":["Сэндвич с тунцом, яйцом\nи соусом тартар","","quick",10],"горячий тост с курицей и грибами":["Горячий тост с курицей\nи грибами","","quick",2],"бекон":["Бекон","","addons",37],"ветчина":["Ветчина","","addons",37],"сыр":["Сыр","","addons",37],"масло сливочное":["Масло сливочное","","addons",37],"молоко":["Молоко","","drinks",34],"эспрессо":["Эспрессо","","coffee",34],"американо":["Американо","","coffee",34],"горячий шоколад":["Горячий шоколад","","coffee",28],"капучино":["Капучино","","coffee",39],"кофе с молоком":["Кофе с молоком","","coffee",28],"латте":["Латте","","coffee",39],"мокачино":["Мокачино","","coffee",28],"шоколад с молоком":["Шоколад с молоком","","coffee",28],"гречневая молочная":["Гречневая","молочная","porridge",1],"сэндвич с курицей и маринованным огурцом":["Сэндвич с курицей\nи маринованным огурцом","","quick",10],"манная молочная":["Манная","молочная","porridge",1],"с вишней":["С вишней","","pancakes",1],"с курицей и грибами":["С курицей и грибами","","pancakes",2],"скрембл с шпинатом и сыром":["Скрембл","с шпинатом и сыром","hearty",2],"сосиска отварная":["Сосиска отварная","","hearty",2],"картофель жареный с луком беконом и яйцом пашот":["Картофель жареный","с луком, беконом и яйцом пашот","hearty",2],"сырники 2шт со сметаной":["Сырники 2шт","со сметаной","hearty",1],"горячий сэндвич крок мадам":["Горячий сэндвич «Крок-мадам»","","quick",5],"пшенная с тыквой молочная":["Пшенная с тыквой","молочная","porridge",2],"с клубникой":["С клубникой","","pancakes",1],"скрембл с брокколи и сыром":["Скрембл","с брокколи и сыром","hearty",3],"сосиска запеченная с сыром":["Сосиска запеченная","с сыром","hearty",1],"рисовая молочная":["Рисовая","молочная","porridge",1],"скрембл с сыром и ветчиной":["Скрембл","с сыром и ветчиной","hearty",1],"картофельные драники со сметаной и зеленью":["Картофельные драники","со сметаной и зеленью","hearty",1],"горячий сэндвич крок месье":["Горячий сэндвич «Крок-месье»","","quick",5],"сырники 2 штуки со сметаной":["Сырники","2 штуки со сметаной","quick",2],"с черной смородиной":["С черной смородиной","","pancakes",1],"питтипанна с луком беконом и яйцом пашот":["Питтипанна","с луком, беконом и яйцом пашот","hearty",6],"запеканка творожная с персиком":["Запеканка творожная","с персиком","hearty",5],"каша рисовая молочная":["Каша рисовая","молочная","porridge",1],"яйцо пашот":["Яйцо пашот","","addons",31],"сосиска отварная жареная":["Сосиска","отварная/жареная","hearty",5],"запеканка творожная с ананасом":["Запеканка творожная","с ананасом","hearty",2],"каша гречневая молочная":["Каша гречневая","молочная","porridge",2],"каша манная молочная":["Каша манная","молочная","porridge",1],"скрембл с фасолью и сыром":["Скрембл","с фасолью и сыром","hearty",1],"каша геркулесовая на воде":["Каша геркулесовая","на воде","porridge",5],"скрембл с цветной капустой и сыром":["Скрембл","с цветной капустой и сыром","hearty",1],"каша пшенная молочная":["Каша пшенная","молочная","porridge",1],"скрембл со шпинатом и сыром":["Скрембл","со шпинатом и сыром","hearty",5],"салат из моркови с яблоком и изюмом заправка из сметаны":["Салат из моркови\nс яблоком и изюмом","Заправка из сметаны","salads",1],"свинина запеченная по капитански с соленым огурцом":["Свинина запеченная","«По-капитански» с соленым огурцом","mains",2],"спагетти болоньез с индейкой":["Спагетти «Болоньез»","с индейкой","mains",1],"компот из ягод в ассортименте":["Компот из ягод","В ассортименте","drinks",1],"компот из шиповника":["Компот из шиповника","","drinks",4],"суп крем из овощей и грибов":["Суп-крем из овощей и грибов","","soups",1],"компот из каркаде":["Компот из каркаде","","drinks",5],"компот из апельсинов":["Компот из апельсинов","","drinks",2],"пирожок с клубнично ананасовой начинкой":["Пирожок с клубнично-ананасовой начинкой","","bakery",1],"салат с ветчиной и сыром":["Салат с ветчиной и сыром","","salads",1],"свинина в сухарях карбонад":["Свинина в сухарях","карбонад","mains",1],"филе куриное по кавказски":["Филе куриное по-Кавказски","","mains",4],"рис с овощами":["Рис с овощами","","garnish",1],"песочный треугольник с яблоком и курагой":["Песочный треугольник с яблоком и курагой","","bakery",2],"салат из свеклы с майонезом и чесноком":["Салат из свеклы","с майонезом и чесноком","salads",1],"салат куриный с перцем":["Салат куриный с перцем","","salads",1],"суп сибирский с говядиной и сливками":["Суп Сибирский","с говядиной и сливками","soups",1],"филе минтая в кляре с соусом тартар":["Филе минтая","в кляре с соусом Тартар","mains",1],"салат коул слоу с капустой":["Салат «Коул-Слоу»","с капустой","salads",1],"азу по татарски говядина":["Азу по-татарски/говядина","","mains",4],"котлета куриная в сливочном соусе":["Котлета куриная","в сливочном соусе","mains",1],"зеленый горошек на пару с перцем":["Зеленый горошек на пару","с перцем","garnish",1],"компот из яблок":["Компот из яблок","","drinks",1],"песочное печенье с вишней":["Песочное печенье с вишней","","bakery",1],"салат нежность крабовые палочки морская капуста яйцо":["Салат «Нежность»","крабовые палочки, морская капуста, яйцо","salads",1],"филе куриное гриль":["Филе куриное гриль","","mains",1],"куриная грудка корден блю в панировке":["Куриная грудка Корден блю","в панировке","mains",1],"пирожок с ягодами":["Пирожок с ягодами","","bakery",1],"рулет из свинины в беконе":["Рулет из свинины","в беконе","mains",1],"салат из моркови с яблоком и изюмом и сметаной":["Салат из моркови","с яблоком и изюмом и сметаной","salads",1],"шоколадный маффин ватрушка":["Шоколадный маффин «Ватрушка»","","bakery",1],"суп 5 бобовых с копченностями":["Суп 5 бобовых","с копченностями","soups",1],"чикен бол":["Чикен бол","","mains",1],"бифштекс из курицы с капустой":["Бифштекс из курицы с капустой","","mains",1],"салат с ветчиной с огурцом и сыром":["Салат с ветчиной","с огурцом и сыром","salads",1],"салат крабовый с консервированной фасолью":["Салат Крабовый","с консервированной фасолью","salads",1],"гречка с грибами и спаржей":["Гречка","с грибами и спаржей","mains",1],"куриное филе с грибным жульеном":["Куриное филе","с грибным жульеном","mains",1],"морковь по корейски":["Морковь по-корейски","","salads",1],"свинина запеченная с ананасами":["Свинина запеченная","с ананасами","mains",1],"рагу овощное":["Рагу овощное","","garnish",1],"пирожок с капустой постный не постный":["Пирожок с капустой","Постный/не постный","bakery",1],"крем суп из брокколи постный с гренками":["Крем-суп из брокколи","постный с гренками","soups",3],"филе минтая под сыром с помидором":["Филе минтая под сыром","с помидором","mains",1],"печень куриная с запеченным картофелем":["Печень куриная","с запеченным картофелем","mains",1],"батат с тыквой":["Батат с тыквой","","mains",1],"салат крабовый огур капуста краб пал майон":["Салат «Крабовый»","огур, капуста, краб.пал., майон","salads",2],"салат нежность пекинскаякапуста огурцы помидоры":["Салат «Нежность»","пекинская капуста, огурцы, помидоры","salads",5],"свинина с пекинкой в тайском стиле":["Свинина с пекинкой","в Тайском стиле","mains",2],"баклажаны запеченные с сыром и помидором":["Баклажаны запеченные","с сыром и помидором","mains",1],"пирожок с горохом постный":["Пирожок с горохом постный","","bakery",1],"салат из квашеной капусты с маслом":["Салат из квашеной капусты","с маслом","salads",1],"салат из свеклы с черносливом":["Салат из свеклы","с черносливом","salads",1],"пирожок с черной смородиной постный":["Пирожок с черной смородиной","постный","bakery",2],"свинина под соусом тартар":["Свинина","под соусом Тартар","mains",1],"пирожок с черной смородиной постный непостный":["Пирожок с черной смородиной","Постный/непостный","bakery",1],"куриное филе в сливочно томатном соусе":["Куриное филе","в сливочно-томатном соусе","mains",1],"баклажаны постные фаршированные грецким орехом":["Баклажаны","постные фаршированные грецким орехом","mains",1],"салат мясной с говядиной":["Салат «Мясной»","с говядиной","salads",1],"суп пюре из батата и тыквы постный":["Суп-пюре из батата и тыквы","постный","soups",2],"голень куриная жаренная 2 штуки":["Голень куриная","жаренная 2 штуки","mains",1],"кускус с овощами":["Кускус с овощами","","garnish",2],"индейка тушеная с овощами":["Индейка тушеная","с овощами","mains",1],"лазанья":["Лазанья","","mains",2],"жареный пирожок с капустой":["Жареный пирожок с капустой","","bakery",1],"свинина шея жареная":["Свинина шея жареная","","mains",1],"азу по татарски свинина":["Азу по-татарски\nсвинина","","mains",1],"сотэ из овощей":["Сотэ из овощей","","garnish",1],"суп крем тыквенный постный":["Суп-крем тыквенный","постный","soups",2],"свинина жареная с шампиньонами луком в соусе бешамель":["Свинина жареная с шампиньонами луком","в соусе Бешамель","mains",1],"фасоль в томатном соусе":["Фасоль в томатном соусе","","garnish",1],"свиная шейка жареная":["Свиная шейка жареная","","mains",1],"фунчоза с овощами":["Фунчоза с овощами","","garnish",1],"гуляш по венгерски из говядины":["Гуляш по-Венгерски из говядины","","mains",1],"голубцы ленивые 1шт в томатном соусе":["Голубцы ленивые 1шт","в томатном соусе","mains",1],"навага жареная с соусом тартар":["Навага жареная","с соусом Тартар","mains",1],"салат из капусты с огурцом и майонезом":["Салат из капусты","с огурцом и майонезом","salads",1],"свинина шея жареная в сливочном соусе":["Свинина шея жареная","в сливочном соусе","mains",1],"плов постный с сухофруктами":["Плов","постный с сухофруктами","mains",1],"свинина запеченная по капитански с солеными огурцами":["Свинина запеченная","«По-капитански» с солеными огурцами","mains",1],"пирожок с картошкой и грибами постный":["Пирожок с картошкой и грибами","постный","bakery",2],"суп рыбный со сливками":["Суп рыбный со сливками","","soups",3],"чахохбили из куриной голени":["Чахохбили из куриной голени","","mains",1],"пирожок с клубникой постный":["Пирожок с клубникой","постный","bakery",1],"редька с морковью и майонезом":["Редька с морковью и майонезом","","salads",1],"суп рисовый с овощами":["Суп рисовый с овощами","","soups",1],"суп крем из чечевицы":["Суп-крем из чечевицы","","soups",1],"сосиска в слоеном тесте с кунжутом":["Сосиска в слоеном тесте","с кунжутом","bakery",4],"слойка с черной смородиной":["Слойка с черной смородиной","","bakery",3],"тефтели мясные в томатном соусе":["Тефтели мясные","в томатном соусе","mains",1],"овощи на пару брокколи и цветная капуста":["Овощи на пару","Брокколи и цветная капуста","garnish",1],"суп фасолевый с курице":["Суп фасолевый","с курице","soups",1],"пирожок с курицей яйцом и зеленым луком":["Пирожок с курицей, яйцом\nи зеленым луком","","bakery",2],"голубцы ленивые в томатном соусе 1шт":["Голубцы ленивые","в томатном соусе 1шт","mains",1],"шейка свиная жареная":["Шейка свиная жареная","","mains",3],"котлеты домашние":["Котлеты «Домашние»","","mains",2],"фасоль стручковая с овощами":["Фасоль стручковая\nс овощами","","garnish",1],"салат из сельдерея с яблоком масло":["Салат из сельдерея с яблоком","масло","salads",1],"салат столичный филе куриное яйцо картошка":["Салат «Столичный»","филе куриное, яйцо, картошка","salads",1],"салат из капусты с огурцом масло":["Салат из капусты с огурцом","масло","salads",1],"салат из моркови с яблоком и изюмом масло":["Салат из моркови","с яблоком и изюмом (масло)","salads",2],"крем суп картофельный сырный":["Крем-суп картофельный «Сырный»","","soups",1],"салат из свежих овощей помидор огурец перец":["Салат из свежих овощей","помидор, огурец, перец","salads",2],"скумбрия запеченная с чесноком и розмарином":["Скумбрия запеченная","с чесноком и розмарином","mains",2],"салат мимоза тунец":["Салат «Мимоза»","тунец","salads",1],"филе индейки запеченное под сыром с помидором":["Филе индейки запеченное","под сыром с помидором","mains",1],"куриные крылья с грибами в сливочном соусе":["Куриные крылья с грибами","в сливочном соусе","mains",1],"жаркое с индейкой картофель лук зелень":["Жаркое с индейкой","картофель, лук, зелень","mains",1],"песочный рогалик":["Песочный рогалик","","bakery",1],"крем суп из цветной капусты с гренками постный":["Крем-суп из цветной капусты с гренками","постный","soups",1],"кус кус":["Кус-Кус","","garnish",1],"крем суп из брокколи с гренками постный":["Крем-суп из брокколи","с гренками (постный)","soups",1],"филе индейки":["Филе индейки","","mains",1],"суп овощной с курицей и сметаной":["Суп овощной","с курицей и сметаной","soups",1],"суп пюре томатный":["Суп-пюре томатный","","soups",1],"шаурма с курицей и овощами":["Шаурма с курицей и овощами","","mains",1],"каша":["Каша","","coffee",15],"кофе":["Кофе","","coffee",1],"компот клубника вишня шиповник":["Компот","клубника/вишня/шиповник","drinks",2],"компот облепиха вишня":["Компот","облепиха/вишня","drinks",1],"компот черной смородины сухофруктов":["Компот","черной смородины/сухофруктов","drinks",1],"компот вишня шиповник":["Компот","вишня/шиповник","drinks",1],"салат нептун крабровые палочки морская капуста яйцо":["Салат «Нептун»","крабовые палочки, морская капуста, яйцо","salads",5],"кетчуп хайнс":["Кетчуп","Heinz","extras",99],"шейка свиная запеченая с соусом демиглас":["Шейка свиная запеченная","с соусом Демиглас","mains",12],"квашенная капуста с клюквой":["Квашеная капуста","с клюквой","salads",2],"квашенная капуста с клюквой и яблоком":["Квашеная капуста","с клюквой и яблоком","salads",4],"салат столичный филе куриное яйцо картфель":["Салат «Столичный»","филе куриное, яйцо, картофель","salads",5],"картофель запеченый":["Картофель запеченный","","garnish",3],"филе минтая жаренное":["Филе минтая жареное","","mains",1],"салат из маркови с яблоком изюмом и маслом":["Салат из моркови","с яблоком, изюмом и маслом","salads",3],"салат с ветчиной огрурцом и сыром":["Салат с ветчиной,\nогурцом и сыром","","salads",2],"салат из квашенной капусты с луком":["Салат из квашеной капусты","с луком","salads",11],"сосиска жаренная":["Сосиска жареная","","hearty",3],"сендвич с ветчиной и сыром":["Сэндвич с ветчиной и сыром","","quick",11],"сендвич с тунцом яйцом и соусом тар тар":["Сэндвич с тунцом, яйцом\nи соусом Тартар","","quick",10],"сендвич с курицей и маринованным огурцом":["Сэндвич с курицей\nи маринованным огурцом","","quick",10],"горячий сендвич крок мадам":["Горячий сэндвич «Крок-мадам»","","quick",5],"горячий сендвич крок месье":["Горячий сэндвич «Крок-месье»","","quick",4],"сэндвич с тунцом яйцом и соусом тар тар":["Сэндвич с тунцом, яйцом\nи соусом Тартар","","quick",10],"филе минтая в кляре с соусом тар тар":["Филе минтая","в кляре с соусом Тартар","mains",1],"салат с ветчиной с огрурцом и сыром":["Салат с ветчиной","с огурцом и сыром","salads",1],"салат нежность пекин капуста огурцы помид":["Салат «Нежность»","пекинскаякапуста, огурцы, помидоры","salads",1],"баклажаны запеченые с сыром и помидором":["Баклажаны запеченные","с сыром и помидором","mains",1],"свинина под соусом тар тар":["Свинина","под соусом Тартар","mains",1],"крем суп из брокколи постный с гренкамиу":["Крем-суп из брокколи","постный с гренками","soups",3],"филе куриное тушеное с сливочном соусе с грибами":["Филе куриное тушеное","в сливочном соусе с грибами","mains",7],"свинина жареная с шампиньонамии луком в соусе бешамель":["Свинина жареная с шампиньонами луком","в соусе Бешамель","mains",1],"навага жареная с соусом тар тар":["Навага жареная","с соусом Тартар","mains",1],"компот черная смородина сухофрукы":["Компот","черная смородина/сухофрукты","drinks",4],"моккачино":["Мокачино","","coffee",28],"mains::свинина по капитански запеченная с соленым огурцом":["Свинина «По-капитански»","запеченная с соленым огурцом","mains",2],"mains::бефстроганов из говядины":["Бефстроганов из говядины","","mains",2],"mains::филе индейки запеченное под сыром":["Филе индейки","запеченное под сыром","mains",2],"bakery::жареный пирожок с картошкой и грибами":["Жареный пирожок","с картошкой и грибами","bakery",5],"soups::уха по ростовски":["Уха по-ростовски","","soups",2],"salads::морская капуста по корейски":["Морская капуста","по-корейски","salads",8],"salads::салат цезарь с куриной грудкой":["Салат «Цезарь»","с куриной грудкой","salads",2],"bakery::пирожок с клубникой постный не постный":["Пирожок с клубникой","Постный / не постный","bakery",2],"bakery::пирожок с яблоком постный не постный":["Пирожок с яблоком","Постный / не постный","bakery",2],"mains::бедро куриное н к жареное":["Бедро куриное н/к жареное","","mains",2],"salads::салат эдем ветчина пекинская капуста яйцо соленый огурец":["Салат «Эдем»","ветчина, пекинская капуста, яйцо, соленый огурец","salads",2],"addons::хлеб в ассортименте":["Хлеб в ассортименте","","addons",100],"mains::свинина запеченная по капитански с соленым огурцом":["Свинина запеченная\n«По-капитански»","с соленым огурцом","mains",2],"bakery::песочный треугольник с яблоком и курагой":["Песочный треугольник\nс яблоком и курагой","","bakery",2],"salads::салат крабовый огур капуста краб пал майон":["Салат «Крабовый»","огур, капуста, краб.пал., майон.","salads",2],"bakery::пирожок с черной смородиной постный":["Пирожок с черной смородиной","Постный","bakery",2],"garnish::кускус с овощами":["Кускус","с овощами","garnish",2],"каша молочная пшенная":["Каша пшенная","молочная","porridge",5],"яичница глазунья 2шт":["Яичница-глазунья","2 яйца","hearty",5],"яичница глазунья 2 шт":["Яичница-глазунья","2 яйца","hearty",5]},"merges":{"lunch|чай|зеленый+черный с лимоном":"Черный с лимоном, зеленый","breakfast|чай|зеленый+черный с лимоном":"черный с лимоном/зеленый"},"vocab":{"помидоры":22,"сметаной":35,"салат":334,"нептун":5,"крабовые":17,"палочки":17,"морская":22,"капуста":95,"яйцо":61,"эстафета":15,"ветчина":52,"фасоль":35,"капусты":95,"морковью":57,"суп":159,"лапша":23,"куриная":68,"сырный":119,"крем":70,"хлеб":136,"ассортименте":137,"кетчуп":99,"heinz":99,"хрен":99,"соус":198,"мясной":101,"горчица":99,"столовая":99,"сметана":99,"масло":141,"растительное":99,"куриный":13,"рулет":12,"шпинатом":29,"сыром":161,"свинина":53,"запеченная":51,"помидором":15,"жареная":57,"шампиньонами":7,"луком":83,"соусе":70,"бешамель":9,"шницель":1,"венский":1,"пирожок":301,"курицей":105,"булочка":86,"маком":21,"сдобная":18,"кекс":47,"творожный":24,"изюмом":39,"яйцом":106,"клубникой":20,"картошкой":68,"грибами":44,"язычок":16,"квашеной":16,"моркови":12,"яблоком":92,"маслом":29,"свеклы":36,"филе":119,"сельди":15,"под":39,"шубой":8,"свежей":4,"шампиньонов":5,"гренками":46,"котлета":60,"особая":30,"курица":9,"кисло":1,"сладком":1,"паста":6,"карбонара":6,"куриное":74,"запеченное":20,"маффин":25,"печенье":15,"овсяное":14,"жареный":28,"капустой":53,"черной":40,"смородиной":39,"творогом":30,"курагой":22,"винегрет":20,"овощной":57,"битые":3,"огурцы":28,"ананасом":18,"огурцом":27,"солянка":5,"мясная":5,"сборная":5,"чечевицы":14,"биточки":4,"рыбные":4,"штука":6,"плов":9,"свинины":9,"тушеное":22,"соусом":28,"корицей":22,"вишней":27,"морковный":18,"песочный":25,"треугольник":24,"рисом":23,"хачапури":19,"мимоза":8,"тунцом":20,"греческий":15,"вермишелью":1,"тыквенный":7,"удон":9,"овощами":49,"терияки":7,"минтая":17,"яичном":16,"суфле":16,"грудка":6,"карри":5,"ветчиной":68,"московская":18,"сахаром":18,"нежность":17,"пекинская":21,"огурец":10,"помидор":6,"крабовый":19,"майонез":25,"дальневосточный":5,"шпината":11,"пюре":23,"постный":57,"голень":7,"голубцы":6,"ленивые":6,"томатном":21,"сливочном":30,"шейка":16,"свиная":25,"демиглас":12,"королевская":15,"ватрушка":21,"круассан":12,"вареной":12,"сгущенкой":20,"арахисом":31,"оливье":15,"огурцов":10,"редиса":11,"черносливом":15,"майонезом":15,"овощей":5,"грибов":2,"лимонно":7,"ореховый":7,"гуляш":7,"венгерски":5,"карбонад":12,"сухарях":14,"макароны":41,"булгур":11,"брокколи":31,"пару":32,"квашеная":6,"клюквой":6,"тыквой":7,"шарлотка":7,"беляш":20,"пекинкой":9,"тайском":9,"стиле":9,"картофельное":10,"рис":19,"отварной":17,"цветная":17,"морковь":19,"сыр":51,"редька":14,"фасолевый":10,"мясом":7,"грибной":6,"перловкой":5,"спагетти":16,"болоньез":2,"мясным":1,"панировке":14,"тефтели":15,"говяжьи":1,"штуки":8,"капитански":5,"соленым":4,"каша":28,"перловая":6,"кус":12,"сотэ":7,"кабачков":9,"слойка":13,"карамели":2,"творожно":6,"смородиновый":6,"тарт":6,"бантик":6,"слоеного":7,"теста":7,"синнабон":7,"фунчозой":6,"бефстроганов":2,"говядины":19,"морской":2,"окунь":1,"персиком":3,"тыква":12,"куриной":9,"печенью":6,"пончик":6,"сахарной":6,"пудрой":6,"коул":5,"слоу":5,"белокочанной":2,"цезарь":3,"борщ":4,"сибирский":2,"поджарка":8,"зеленью":25,"гречка":39,"отварная":44,"тушеная":27,"пицца":14,"зебра":4,"свекла":4,"печень":16,"индейки":16,"шашлык":7,"свиной":15,"шейки":7,"шпажке":7,"индийски":9,"песочное":9,"кольцо":8,"гороховый":10,"говядина":9,"спаржей":2,"картофелем":8,"харчо":12,"говядиной":3,"томатный":2,"стручковая":8,"яйце":7,"рулетики":2,"ветчины":2,"чесноком":11,"ким":1,"чили":2,"острая":1,"уха":2,"ростовски":2,"полтавская":6,"три":1,"корочки":1,"сухарики":1,"кимчи":1,"острое":1,"цветной":13,"домашняя":4,"картофель":23,"ленивая":1,"оливками":1,"кляре":3,"вермишель":16,"кускус":7,"грибная":3,"морск":1,"рассольник":7,"медальон":6,"вырезки":7,"кунжутом":15,"горох":1,"зелень":2,"томатно":5,"сельдереевый":5,"жаркое":4,"свининой":3,"зраза":5,"пепперони":9,"фасолью":5,"корейски":9,"томатным":1,"бедра":2,"медом":2,"грудкой":2,"сельдерея":4,"мамин":5,"котлеты":10,"домашние":10,"скумбрия":7,"розмарином":7,"грецким":5,"орехом":5,"трубочка":1,"лимонной":1,"меренгой":1,"перцем":7,"компот":53,"клубники":2,"облепихи":2,"чай":68,"черный":68,"лимоном":68,"зеленый":69,"куриные":4,"зеленым":3,"горошком":1,"столичный":9,"сухофрукты":23,"утреннняя":3,"заря":6,"бедро":2,"жареное":4,"китайски":1,"ягоды":3,"облепиха":3,"шоколадной":3,"глазури":3,"говяжья":1,"холодный":1,"таратор":1,"сметанный":1,"сладкий":1,"запеченный":3,"стручковой":1,"шиповник":12,"эдем":2,"соленый":2,"окрошка":1,"квасе":1,"каркаде":10,"апельсинов":4,"редисом":6,"вишневый":2,"сухофруктов":3,"улитка":3,"куриного":3,"редис":4,"шиповника":5,"фруктово":1,"ягодный":1,"черная":10,"смородина":10,"манник":5,"азу":7,"татарски":7,"чахохбили":2,"курицы":2,"баклажан":1,"бульон":1,"ватрушку":1,"утренняя":3,"перец":3,"фаршированный":1,"сосиска":21,"тесте":10,"трески":1,"вишня":9,"мясные":2,"сочник":4,"пекинской":1,"минестроне":2,"клюква":6,"соте":3,"баклажанов":3,"дайкон":1,"биточек":1,"рыбный":4,"оладьи":1,"печеночные":1,"овощи":4,"нисуаз":2,"маринованых":1,"опят":1,"шанхай":1,"свежим":2,"говяжьего":1,"сердца":1,"вишни":1,"азиатски":1,"апельсином":2,"паприкаш":1,"лангет":1,"шеи":1,"геркулесовая":11,"воде":11,"пшенная":4,"молочная":11,"отварное":11,"яичница":11,"глазунья":11,"яйца":11,"скрембл":11,"шакшука":10,"брынзой":10,"запеканка":6,"творожная":6,"бутерброд":10,"форелью":7,"сэндвич":40,"тартар":13,"горячий":39,"тост":2,"бекон":37,"сливочное":37,"молоко":34,"эспрессо":34,"американо":34,"шоколад":56,"капучино":39,"кофе":29,"молоком":56,"латте":39,"мокачино":28,"гречневая":3,"маринованным":10,"манная":2,"беконом":8,"пашот":39,"сырники":3,"2шт":1,"крок":9,"мадам":5,"рисовая":2,"картофельные":1,"драники":1,"месье":4,"питтипанна":6,"заправка":1,"сметаны":1,"индейкой":2,"ягод":1,"клубнично":1,"ананасовой":1,"начинкой":1,"кавказски":4,"сливками":4,"горошек":1,"яблок":1,"гриль":1,"корден":1,"блю":1,"ягодами":1,"беконе":1,"шоколадный":1,"бобовых":1,"копченностями":1,"чикен":1,"бол":1,"бифштекс":1,"консервированной":1,"грибным":1,"жульеном":1,"ананасами":1,"рагу":1,"овощное":1,"запеченным":1,"батат":1,"огур":2,"краб":2,"пал":2,"майон":2,"пекинскаякапуста":1,"баклажаны":2,"запеченные":1,"горохом":1,"непостный":1,"сливочно":1,"постные":1,"фаршированные":1,"батата":2,"тыквы":2,"жаренная":1,"индейка":1,"лазанья":2,"шея":2,"фунчоза":1,"1шт":2,"навага":1,"сухофруктами":1,"солеными":1,"огурцами":1,"голени":1,"рисовый":1,"слоеном":4,"курице":1,"картошка":1,"картофельный":1,"свежих":2,"тунец":1,"крылья":1,"лук":1,"рогалик":1,"шаурма":1,"клубника":2,"смородины":1},"typos":[["шакшуш(а|и|у|ей|е)","шакшук$1","Шакшуша → Шакшука"],["запечён(ый|ая|ое|ые|ого|ой|ую|ым|ых)","запеченн$1","запечёный → запеченный"],["запечен(ый|ая|ое|ые|ого|ой|ую|ым|ых)","запеченн$1","запеченый → запеченный"],["сендвич","сэндвич","Сендвич → Сэндвич"],["огрурц","огурц","огрурцом → огурцом"],["крабров","крабов","крабровые → крабовые"],["хайнс(?![а-яёa-z])","Heinz","Хайнс → Heinz"],["хайнц(?![а-яёa-z])","Heinz","Хайнц → Heinz"],["тар-тар(?![а-яёa-z])","тартар","тар-тар → тартар"],["(?<!«)крок-(месье|мадам)(?!»)","«Крок-$1»","Крок-Мадам → «Крок-мадам»"],["картфел","картофел","картфель → картофель"],["квашенн(ой|ая|ую|ые|ых|ым)","квашен$1","квашенная → квашеная"],["маркови","моркови","маркови → моркови"],["марков(ь|ью)","морков$1","марковь → морковь"],["моккачино","мокачино","моккачино → мокачино"],["сухофрукы","сухофрукты","сухофрукы → сухофрукты"],["гренкамиу","гренками","гренкамиу → гренками"],["шампиньонамии","шампиньонами","шампиньонамии → шампиньонами"],["жаренн(ая|ое|ый|ые)(?=\\s*$|\\s*[/,])","жарен$1","жаренная → жареная"],["с (сливочном|томатном|сырном|грибном|соевом|чесночном|ореховом|сметанном) соусе","в $1 соусе","с сливочном соусе → в сливочном соусе"]],"abbr":[["карт\\.","картофель"],["пекин\\.","пекинская"],["помид\\.","помидоры"],["морк\\.","морковь"],["огурц\\.","огурцы"]],"lex":{"c":[["ый","ого","ому","ый","ым","ом","ая","ой","ой","ую","ой","ой","ое","ого","ому","ое","ым","ом","ые","ых","ым","ые","ыми","ых"],["ий","ого","ому","ий","им","ом","ая","ой","ой","ую","ой","ой","ое","ого","ому","ое","им","ом","ие","их","им","ие","ими","их"],["ий","ьего","ьему","ий","ьим","ьем","ья","ьей","ьей","ью","ьей","ьей","ье","ьего","ьему","ье","ьим","ьем","ьи","ьих","ьим","ьи","ьими","ьих"],["ий","его","ему","ий","им","ем","яя","ей","ей","юю","ей","ей","ее","его","ему","ее","им","ем","ие","их","им","ие","ими","их"],["ий","его","ему","ий","им","ем","ая","ей","ей","ую","ей","ей","ее","его","ему","ее","им","ем","ие","их","им","ие","ими","их"],["ой","ого","ому","ой","ым","ом","ая","ой","ой","ую","ой","ой","ое","ого","ому","ое","ым","ом","ые","ых","ым","ые","ыми","ых"],["","ого","ому","","ым","ом","а","ой","ой","у","ой","ой","о","ого","ому","о","ым","ом","ы","ых","ым","ы","ыми","ых"],["ой","ого","ому","ой","им","ом","ая","ой","ой","ую","ой","ой","ое","ого","ому","ое","им","ом","ие","их","им","ие","ими","их"],["","а","у","","ом","е","ы","ов","ам","ы","ами","ах"],["","","","","","","","","","","",""],["а","ы","е","у","ой","е","ы","","ам","ы","ами","ах"],["","а","у","","ом","е","и","ов","ам","и","ами","ах"],["","а","у","","ом","е",null,null,null,null,null,null],["а","и","е","у","ой","е","и","","ам","и","ами","ах"],["едро","едра","едру","едро","едром","едре","ёдра","ёдер","ёдрам","ёдра","ёдрами","ёдрах"],["ко","ка","ку","ко","ком","ке","ки","ек","кам","ки","ками","ках"],["","а","у","","ом","е","и","ей","ам","и","ами","ах"],["ь","и","и","ь","ью","и","и","ей","ям","и","ями","ях"],["ек","ка","ку","ек","ком","ке","ки","ков","кам","ки","ками","ках"],["","а","у","а","ом","е","ы","ов","ам","ов","ами","ах"],["ка","ки","ке","ку","кой","ке","ки","ек","кам","ки","ками","ках"],["ье","ья","ью","ье","ьем","ье","ья","ий","ьям","ья","ьями","ьях"],["ля","ли","ле","лю","лей","ле","ли","ель","лям","ли","лями","лях"],["ка","ки","ке","ку","кой","ке","ки","ок","кам","ок","ками","ках"],["ня","ни","не","ню","ней","не","ни","ен","ням","ни","нями","нях"],["ка","ки","ке","ку","кой","ке","ки","ок","кам","ки","ками","ках"],["ья","ьи","ье","ью","ьей","ье","ьи","ий","ьям","ьи","ьями","ьях"],["ец","ца","цу","ец","цом","це","цы","цов","цам","цы","цами","цах"],["а","и","е","у","ей","е","и","","ам","и","ами","ах"],["а","ы","е","у","ей","е","ы","","ам","ы","ами","ах"],["ь","я","ю","ь","ем","е","и","ей","ям","и","ями","ях"],[null,null,null,null,null,null,"е","х","м","х","ми","х"],["я","и","е","ю","ей","е","и","ь","ям","и","ями","ях"],["ое","ого","ому","ое","им","ом","ие","их","им","ие","ими","их"],["ок","ка","ку","ок","ком","ке","ки","ков","кам","ки","ками","ках"],["аря","ари","аре","арю","арёй","аре","ори","орь","орям","ори","орями","орях"],["а","ы","е","у","ой","е","ы","","ам","","ами","ах"],["ь","я","ю","ь","ём","е","и","ей","ям","и","ями","ях"],["йка","йки","йке","йку","йкой","йке","йки","ек","йкам","ек","йками","йках"],["","","","","","",null,null,null,null,null,null],["ька","ьки","ьке","ьку","ькой","ьке","ьки","ек","ькам","ьки","ьками","ьках"],["ьцо","ьца","ьцу","ьцо","ьцом","ьце","ьца","ец","ьцам","ьца","ьцами","ьцах"],["йка","йки","йке","йку","йкой","йке","йки","ек","йкам","йки","йками","йках"],["ый","ого","ому","ого","ым","ом","ые","ых","ым","ых","ыми","ых"],["","а","у","а","ом","е","и","ов","ам","ов","ами","ах"],["о","а","у","о","ом","е","ья","ьев","ьям","ья","ьями","ьях"],[null,null,null,null,null,null,"ы","","ам","ы","ами","ах"],["а","и","е","у","ой","е",null,null,null,null,null,null],["а","ы","е","у","ей","е","ы","","ам","","ами","ах"],["","а","у","","ем","е","и","ей","ам","и","ами","ах"],["а","и","е","у","ой","е","и","ей","ам","и","ами","ах"],["ка","ки","ке","ку","кой","ке","ки","ек","кам","ек","ками","ках"],["ь","я","ю","я","ем","е","и","ей","ям","ей","ями","ях"],[null,null,null,null,null,null,"ы","ов","ам","ы","ами","ах"],["ло","ла","лу","ло","лом","ле","ла","ел","лам","ла","лами","лах"],["я","и","и","ю","ей","и","и","й","ям","й","ями","ях"],["й","я","ю","я","ем","е","и","ев","ям","ев","ями","ях"],["о","а","у","о","ом","е",null,null,null,null,null,null],["ая","ой","ой","ую","ой","ой","ые","ых","ым","ые","ыми","ых"],["ёд","ёда","ёду","ёд","ёдом","ёде","еды","едов","едам","еды","едами","едах"],["а","и","е","у","ой","е","и","","ам","","ами","ах"],["","а","у","","ом","е","а","ов","ам","а","ами","ах"],["ок","ка","ку","ок","ком","ке","ка","ков","кам","ка","ками","ках"],["ёнок","ёнка","ёнку","ёнок","ёнком","ёнке","ята","ят","ятам","ята","ятами","ятах"],["ец","ца","цу","ец","цем","це","цы","цев","цам","цы","цами","цах"],["ое","ого","ому","ое","ым","ом","ые","ых","ым","ые","ыми","ых"],["о","а","у","о","ом","е","а","","ам","а","ами","ах"],["ебро","ебра","ебру","ебро","ебром","ебре","ёбра","ёбер","ёбрам","ёбра","ёбрами","ёбрах"],["а","ы","е","у","ой","е",null,null,null,null,null,null],["й","я","ю","й","ем","е","и","ев","ям","и","ями","ях"],["це","ца","цу","це","цем","це","ца","ец","цам","ца","цами","цах"],[null,null,null,null,null,null,"ки","ок","кам","ки","ками","ках"],[null,null,null,null,null,null,"и","ей","ям","и","ями","ях"],["я","и","е","ю","ей","е","и","ей","ям","и","ями","ях"],["",null,"ти","",null,null,null,null,null,null,null,null],["я","и","и","ю","ей","и","и","й","ям","и","ями","ях"],["ец","ца","цу","ца","цом","це","цы","цов","цам","цов","цами","цах"],["хо","ха","ху","хо","хом","хе","ши","шей","шам","ши","шами","шах"],["ь","и","и","ь","ью","и","и","ей","ям","ей","ями","ях"],[null,null,null,null,null,null,"","","","","",""],[null,null,null,null,null,null,"я","ев","ям","я","ями","ях"],["ой","ого","ому","ого","ым","ом","ые","ых","ым","ых","ыми","ых"],["ёнок","ёнка","ёнку","ёнка","ёнком","ёнке","ята","ят","ятам","ят","ятами","ятах"],["й","я","ю","й","ем","е","и","ёв","ям","и","ями","ях"],["я","и","е","ю","ей","е","и","й","ям","и","ями","ях"],[null,null,null,null,null,null,"и","ей","ам","и","ами","ах"],["о","а","у","о","ом","е","и","","ам","и","ами","ах"],["йцо","йца","йцу","йцо","йцом","йце","йца","иц","йцам","йца","йцами","йцах"]],"n":[["абрикос",8,"m",1],["авокадо",9,"n",1],["азу",9,"n",1],["айв",10,"f",1],["айсберг",11,"m",1],["ананас",8,"m",1],["апельсин",8,"m",1],["арахис",8,"m",1],["арбуз",8,"m",1],["ассорти",9,"n",1],["ассортимент",8,"m",1],["багет",8,"m",1],["базилик",11,"m",1],["баклажан",8,"m",1],["бальзамик",12,"m",1],["бальзамик",13,"f",0],["банан",8,"m",1],["бантик",11,"m",1],["баранин",10,"f",1],["барбарис",8,"m",1],["батат",8,"m",1],["батон",8,"m",1],["б",14,"n",1],["бедрыш",15,"n",1],["бекон",8,"m",1],["беляш",16,"m",1],["бефстроганов",8,"m",1],["бешамел",17,"f",1],["биточ",18,"m",1],["бифштекс",8,"m",1],["блин",8,"m",1],["блинчик",11,"m",1],["бол",8,"m",1],["борщ",16,"m",1],["брусник",13,"f",1],["брынз",10,"f",1],["буженин",10,"f",1],["булгур",19,"m",1],["булоч",20,"f",1],["бульон",8,"m",1],["бурат",8,"m",0],["бутерброд",8,"m",1],["ванил",17,"f",1],["вареник",11,"m",1],["варен",21,"n",1],["ватруш",20,"f",1],["ваф",22,"f",1],["вермишел",17,"f",1],["ветчин",10,"f",1],["вешен",23,"f",1],["винегрет",8,"m",1],["виноград",8,"m",1],["виш",24,"f",1],["вод",10,"f",1],["вырез",25,"f",0],["гарнир",8,"m",1],["геркулес",8,"m",1],["глазун",26,"f",1],["глазур",17,"f",0],["говядин",10,"f",1],["голен",17,"f",1],["голуб",27,"m",1],["голубик",13,"f",1],["горбуш",28,"f",1],["горох",11,"m",1],["горош",18,"m",1],["горчиц",29,"f",1],["гранат",8,"m",1],["грейпфрут",8,"m",1],["грен",25,"f",1],["греч",20,"f",1],["гриб",8,"m",1],["грил",30,"m",1],["грудин",25,"f",1],["груд",25,"f",1],["груш",28,"f",1],["гуляш",16,"m",1],["дайкон",8,"m",1],["десерт",8,"m",1],["джем",8,"m",1],["домашни",31,"p",1],["драник",11,"m",0],["дын",32,"f",1],["ежевик",13,"f",1],["жарк",33,"n",1],["желуд",34,"m",1],["жульен",8,"m",0],["закус",25,"f",1],["запекан",25,"f",1],["заправ",25,"f",1],["з",35,"f",1],["зебр",36,"f",1],["зелен",17,"f",1],["зраз",10,"f",1],["зубат",23,"f",1],["изюм",8,"m",1],["икр",10,"f",1],["имбир",37,"m",1],["инде",38,"f",1],["инжир",8,"m",1],["йогурт",8,"m",1],["кабач",34,"m",1],["какао",9,"n",1],["кальмар",19,"m",1],["камбал",36,"f",1],["каперс",8,"m",0],["капуст",10,"f",1],["карамел",17,"f",0],["карбонад",8,"m",1],["карбонар",19,"m",0],["карп",19,"m",1],["карри",39,"n",1],["картофел",30,"m",1],["картош",20,"f",1],["каш",28,"f",1],["квас",8,"m",0],["кебаб",8,"m",1],["кекс",8,"m",1],["кет",36,"f",1],["кетчуп",8,"m",1],["кефир",8,"m",1],["кешью",9,"m",1],["киви",9,"m",1],["кил",40,"f",1],["кинз",10,"f",1],["киноа",39,"m",1],["кисел",37,"m",1],["клубник",13,"f",1],["клюкв",10,"f",1],["кляр",8,"m",0],["клёц",20,"f",1],["кокос",8,"m",1],["коктейл",30,"m",1],["колбас",10,"f",1],["колбас",25,"f",1],["кольраби",9,"f",1],["кол",41,"n",1],["компот",8,"m",1],["копчёност",17,"f",0],["коре",42,"f",1],["кориц",29,"f",1],["корнишон",8,"m",1],["короч",20,"f",0],["котлет",10,"f",1],["кофе",9,"m",1],["краб",19,"m",1],["красн",43,"m",1],["кревет",23,"f",1],["крем",8,"m",1],["кролик",44,"m",1],["круассан",8,"m",1],["круп",10,"f",1],["крыжовник",11,"m",1],["крыл",45,"n",1],["крылыш",15,"n",1],["кукуруз",10,"f",1],["кунжут",8,"m",1],["купат",8,"m",0],["купат",46,"p",1],["кураг",47,"f",1],["куриц",48,"f",1],["кус",8,"m",1],["кускус",8,"m",1],["лаваш",49,"m",1],["лазан",26,"f",1],["лайм",8,"m",1],["лангет",8,"m",1],["лапш",50,"f",1],["лимон",8,"m",1],["лимонад",8,"m",1],["лисич",51,"f",1],["лопат",25,"f",1],["лосос",52,"m",1],["лук",11,"m",1],["мадам",9,"f",1],["майонез",8,"m",1],["мак",11,"m",1],["макарон",46,"p",1],["малин",10,"f",1],["манго",9,"n",1],["мандарин",8,"m",1],["ман",25,"f",1],["манник",11,"m",1],["мант",36,"f",0],["мант",53,"p",1],["маринад",8,"m",1],["маскарпон",8,"m",0],["маслин",10,"f",1],["мас",54,"n",1],["медальон",8,"m",1],["меренг",13,"f",0],["месье",39,"m",1],["миди",55,"f",1],["мимоз",10,"f",1],["миндал",37,"m",1],["минта",56,"m",1],["молок",57,"n",1],["молочн",58,"f",1],["морепродукт",8,"m",0],["морков",17,"f",1],["морс",8,"m",1],["моцарелл",10,"f",1],["мюсли",9,"n",1],["мякот",17,"f",1],["мяс",57,"n",1],["мят",10,"f",1],["м",59,"m",1],["наваг",60,"f",1],["наггетс",8,"m",1],["нарез",25,"f",1],["начин",25,"f",0],["нежност",17,"f",1],["нож",20,"f",1],["нут",8,"m",1],["облепих",13,"f",1],["овощ",49,"m",1],["овсян",25,"f",1],["огур",27,"m",1],["окор",25,"f",0],["окорок",61,"m",1],["окороч",62,"m",1],["окороч",34,"m",1],["окрош",20,"f",1],["окун",52,"m",1],["оладуш",18,"m",1],["оладуш",20,"f",0],["олад",26,"f",1],["олив",25,"f",1],["омлет",8,"m",1],["оп",63,"m",1],["орех",11,"m",1],["осьминог",44,"m",1],["палоч",20,"f",1],["палтус",19,"m",1],["паниров",25,"f",0],["пар",10,"f",0],["пармезан",8,"m",1],["паст",10,"f",1],["пастернак",11,"m",1],["патиссон",8,"m",1],["пашот",9,"m",1],["пельмен",30,"m",1],["пепперони",9,"f",1],["пер",64,"m",1],["перлов",25,"f",1],["персик",11,"m",1],["песто",39,"n",1],["петруш",20,"f",1],["петруш",51,"m",1],["печен",17,"f",1],["печен",21,"n",1],["пирог",11,"m",1],["пирожн",65,"n",1],["пирож",34,"m",1],["пицц",29,"f",1],["плов",8,"m",1],["плюш",20,"f",1],["повидл",66,"n",1],["поджар",25,"f",1],["подлив",8,"m",0],["подлив",10,"f",1],["подлив",25,"f",1],["помидор",8,"m",1],["пончик",11,"m",1],["поч",20,"f",1],["пряник",11,"m",1],["пудр",10,"f",0],["пшен",57,"n",1],["пюре",9,"n",1],["рагу",9,"n",1],["рассольник",11,"m",1],["р",67,"n",1],["редис",8,"m",1],["редис",25,"f",1],["ред",40,"f",1],["реп",10,"f",1],["рис",8,"m",1],["рогалик",11,"m",1],["розмарин",8,"m",1],["ролл",8,"m",1],["руккол",8,"m",0],["рулет",8,"m",1],["рулетик",11,"m",1],["рулетик",11,"m",1],["рул",40,"f",1],["рыб",36,"f",1],["ряжен",25,"f",1],["рёбрыш",15,"n",1],["салат",8,"m",1],["салями",9,"f",1],["самс",68,"f",1],["сардел",40,"f",1],["сахар",61,"m",0],["сборн",58,"f",1],["свинин",10,"f",1],["свёкл",10,"f",1],["сгущён",25,"f",1],["сельдере",69,"m",1],["сельд",17,"f",1],["селёд",23,"f",1],["семеч",15,"n",0],["серд",70,"n",1],["сибас",19,"m",1],["скрембл",10,"f",0],["скумбри",55,"f",1],["слив",10,"f",1],["слив",25,"f",0],["слив",71,"p",1],["сло",42,"f",1],["сметан",10,"f",1],["смородин",10,"f",1],["сок",11,"m",1],["солян",25,"f",1],["сосис",25,"f",1],["соте",9,"n",1],["соус",8,"m",1],["сочник",11,"m",1],["спагетти",9,"n",1],["спарж",28,"f",1],["стейк",11,"m",1],["стил",30,"m",0],["столов",58,"f",1],["судак",44,"m",1],["сулугуни",9,"n",1],["суп",8,"m",1],["суфле",9,"n",1],["сухарик",11,"m",1],["сухар",37,"m",1],["сухофрукт",53,"p",1],["сыр",8,"m",1],["сырник",11,"m",1],["сэндвич",49,"m",1],["сёмг",60,"f",1],["тар",10,"f",0],["таратор",36,"p",0],["тартар",8,"m",1],["творог",11,"m",1],["телятин",10,"f",1],["тест",8,"m",0],["тест",66,"n",1],["тефтел",72,"p",1],["тефтел",73,"f",1],["тефтеля",74,"n",1],["тилапи",75,"f",1],["тимьян",8,"m",1],["томат",8,"m",1],["торт",8,"m",1],["тост",8,"m",1],["треск",11,"m",0],["треск",47,"f",1],["треугольник",11,"m",1],["трубоч",20,"f",1],["тун",76,"m",1],["туш",20,"f",1],["тыкв",10,"f",1],["удон",19,"m",1],["укроп",8,"m",1],["уксус",8,"m",1],["улит",23,"f",1],["ут",23,"f",1],["ух",47,"f",1],["у",77,"n",0],["фарш",49,"m",1],["фасол",17,"f",1],["филе",9,"n",1],["финик",11,"m",1],["фисташ",20,"f",1],["форел",78,"f",1],["фрикадел",40,"f",1],["фрукт",8,"m",1],["фундук",11,"m",1],["фунчоз",8,"m",0],["хамон",8,"m",1],["харчо",9,"n",1],["хек",44,"m",1],["хинкали",79,"p",1],["хлеб",61,"m",1],["хлопь",80,"p",1],["хрен",8,"m",1],["хурм",10,"f",1],["цветн",81,"m",1],["цезар",52,"m",1],["цитрус",8,"m",1],["цыпл",82,"m",1],["ча",83,"m",1],["чахохбили",9,"n",1],["чебурек",11,"m",1],["черемш",50,"f",1],["череш",24,"f",1],["черник",13,"f",1],["чернослив",8,"m",1],["чеснок",11,"m",1],["чечевиц",29,"f",1],["чёрн",43,"m",1],["шампиньон",8,"m",1],["шарлот",25,"f",1],["шаурм",10,"f",1],["шашлык",11,"m",1],["шашлыч",34,"m",1],["шейк",11,"m",0],["ше",42,"f",1],["ше",84,"f",1],["шиповник",11,"m",1],["шницел",30,"m",1],["шоколад",8,"m",1],["шпаж",20,"f",0],["шпинат",8,"m",1],["шпрот",19,"m",0],["шпрот",46,"p",1],["штук",13,"f",1],["шуб",10,"f",0],["щавел",37,"m",1],["щ",85,"p",1],["щук",60,"f",1],["щёч",20,"f",1],["эдем",8,"m",1],["эскалоп",8,"m",1],["эстафет",10,"f",1],["яблок",86,"n",1],["ягод",10,"f",1],["язык",11,"m",1],["языч",34,"m",1],["яичниц",29,"f",1],["я",87,"n",1]],"a":[["абрикосов",0,1],["ананасов",0,1],["апельсинов",0,1],["баварск",1,1],["бальзамическ",1,1],["баран",2,1],["белокочанн",0,1],["бел",0,1],["бит",0,0],["бобов",0,0],["болгарск",1,1],["брусничн",0,1],["ванильн",0,1],["варён",0,1],["венск",1,1],["весенн",3,1],["витаминн",0,1],["вишнёв",0,1],["восточн",0,1],["вялен",0,1],["геркулесов",0,0],["говяж",2,1],["горохов",0,1],["горчичн",0,1],["горяч",4,1],["грецк",1,1],["греческ",1,1],["гречнев",0,1],["грибн",5,1],["грушев",0,1],["дальневосточн",0,1],["деревенск",1,1],["домашн",3,1],["жаренн",0,0],["жарен",0,1],["жёлт",0,1],["заварн",5,1],["запечённ",0,1],["зелён",0,1],["зимн",3,1],["имбирн",0,1],["индюшин",0,1],["итальянск",1,1],["йогуртов",0,1],["капустн",0,1],["картофельн",0,1],["квашенн",0,0],["квашен",0,1],["кедров",0,1],["киевск",1,1],["кисло-сладк",1,1],["кисл",0,1],["классическ",1,1],["клубничн",0,1],["клюквенн",0,1],["консервированн",0,1],["копчён",0,1],["корейск",1,1],["королевск",1,0],["крабов",0,1],["краснокочанн",0,1],["красн",0,1],["крестьянск",1,1],["кукурузн",0,1],["кунжутн",0,1],["купеческ",1,1],["курин",0,1],["ленив",0,1],["летн",3,1],["лимонн",0,1],["луков",0,1],["льнян",5,1],["лёгк",1,1],["малинов",0,1],["мамин",6,1],["манн",0,1],["маринованн",0,1],["медово-горчичн",0,1],["медов",0,1],["молочн",0,1],["морковн",0,1],["морск",7,1],["московск",1,0],["мюнхенск",1,1],["мясн",5,1],["мясо-растительн",0,1],["натуральн",0,1],["нежн",0,1],["непостн",0,1],["облепихов",0,1],["овощн",5,1],["овсян",0,1],["оливков",0,1],["орехов",0,1],["осенн",3,1],["особ",0,1],["остр",0,1],["отбивн",5,0],["отварн",5,1],["панированн",0,1],["паров",5,1],["пекинск",1,1],["перечн",0,1],["перлов",0,1],["персиков",0,1],["песочн",0,1],["печёночн",0,0],["печён",0,1],["пикантн",0,1],["подсолнечн",0,1],["пожарск",1,1],["полтавск",1,1],["полукопчён",0,1],["постн",0,1],["праздничн",0,1],["пшеничн",0,1],["пшённ",0,1],["растительн",0,1],["репчат",0,1],["ржан",5,1],["рисов",0,1],["рублен",0,1],["рыбн",0,1],["сахарн",0,0],["свеж",4,1],["свекольн",0,1],["свин",5,1],["сдобн",0,1],["сибирск",1,1],["слабосолён",0,1],["сладк",1,1],["сливочн",0,1],["слоён",0,1],["сметанно-чесночн",0,1],["сметанн",0,1],["смородинов",0,1],["смётанн",0,1],["соев",0,1],["солён",0,1],["сочн",0,1],["столичн",0,1],["столов",0,1],["стручков",0,0],["сушён",0,1],["сырн",0,1],["сырокопчён",0,1],["тайск",1,1],["творожн",0,1],["теляч",2,1],["томатн",0,1],["тушён",0,1],["тыквенн",0,1],["тёрт",0,1],["укропн",0,1],["утренн",3,0],["фаршированн",0,1],["фасолев",0,1],["фирменн",0,1],["французск",1,1],["фруктов",0,1],["холодн",0,1],["хрустящ",4,1],["цветн",5,1],["черничн",0,1],["чесночн",0,1],["чёрн",0,1],["шоколадн",0,1],["яблочн",0,1],["ягодн",0,1],["яичн",0,1],["японск",1,1]]}};


for(const entry of Object.values(SEED.dishes)){
  if(entry[0]==="Яичница-глазунья"&&entry[1]==="2 яйца")entry[1]="из двух яиц";
}
const dictionary = core.buildDict(SEED, {});
export const catalog={sections:core.SECTION_NAMES,dishes:SEED.dishes,
  typos:SEED.typos.map(t=>t[2])};

function menuDate(date) {
  if (!date) return '';
  const { y, m, d, iso } = core.dateInfo(date);
  const calendar = new Date(y, m - 1, d);
  return calendar.getFullYear() === y && calendar.getMonth() + 1 === m && calendar.getDate() === d
    ? iso : '';
}

export function displayMenu(menu,user) {
  const correct=spelling(user);
  for(const sec of menu.sections)for(const row of sec.rows){
    row.originalName=row.name;
    row.name=correct(row.name);
  }
  const { sections, warnings } = core.normalizeMenu(menu, dictionary);
  return {
    sections: sections.map(({ key, title, items }) => ({
      key,
      title: title || 'Без раздела',
      items: items.map(({ title, sub, rows, suggestions, source, raw, key:normalized, mergeKey }) => {
        const original=core.dictKey(raw);
        const origin={key:original,section:key,merge:mergeKey};
        if(mergeKey){
          if(Object.hasOwn(user.merges,mergeKey))return {title:user.mergeTitles[mergeKey]||title,
            sub:user.merges[mergeKey],rows,origin};
        }else{
          // Правка для конкретного раздела важнее общего совпадения. Не меняем цены и порции.
          const candidates=[original,normalized].filter(Boolean);
          // Не переносим личную правку с похожего блюда на неизвестное.
          if(source!=="fuzzy")candidates.push(core.dictKey([title,sub].join(" ")));
          const keys=[...candidates.map(k=>key+"::"+k),...candidates];
          for(const k of keys){
            if(!Object.hasOwn(user.dishes,k))continue;
            const [name,description,section]=user.dishes[k];
            if(!k.includes("::")&&section&&section!=="*"&&section!==key)continue;
            return {title:name,sub:description,rows,origin};
          }
        }
        if(!mergeKey){
          const entry=publishedDish(key+"::"+original)||publishedDish(key+"::"+normalized);
          if(entry&&(!sub||entry.sub||core.dictKey(title+" "+sub)===core.dictKey(entry.title)))
            return {...entry,rows,origin};
        }
        const checkStart=warnings.length;
        if (source === 'fuzzy') {
          const full = [title, sub].filter(Boolean).join(' ').replace(/\s+/g, ' ');
          const compare = text => text.trim().toLowerCase().replace(/\s+/g, ' ')
            .replace(/(\d+)\s*шт(?:\.|уки|ук|ука)?(?=$|\s)/gu, '$1 шт');
          if (compare(raw) !== compare(full)) warnings.push('Проверьте замену «' + raw + '» на «' + full + '».');
        }
        for (const [word, fix] of suggestions) {
          warnings.push('В позиции «' + title + '» проверьте написание «' + word + '». Возможно, «' + fix + '».');
        }
        if((key==="drinks"&&/^компот$/iu.test(title))||(key==="hearty"&&/^сосиска$/iu.test(title)))sub=sub.replace(/\s*\/\s*/g," / ");
        if(key==="bakery")title=title.replace(/картошкой/giu,"картофелем");
        title=title.replace(/^Спагетти «Б[ао]лоньез»/iu,"Спагетти «Болоньезе»").replace(/^Котлета Особая$/u,"Котлета «Особая»");
        sub=sub.replace(/(^|, )филе куриное(?=,|$)/gu,"$1куриное филе");
        if(/^каша /iu.test(title)&&sub==="молочная")sub="на молоке";
        if(title==="Яйцо отварное")title="Отварное яйцо";
        if(title==="Запеканка творожная")title="Творожная запеканка";
        const printed=eggText(raw,menuTitle(title),sub);
        if(source==="rules"||source==="fuzzy")origin.review=source;
        const result={title:printed.title.replace(/\*+/g,"").trim(),sub:printed.sub.replace(/\*+/g,"").trim(),rows,origin};
        if(warnings.length>checkStart&&original&&key){
          if(warnings[checkStart].startsWith("Проверьте замену «")){
            const value=[result.title,result.sub].filter(Boolean).join(" ");
            warnings[checkStart]="Проверьте замену «"+raw+"» на «"+value+"».";
          }
          origin.checks=warnings.slice(checkStart);
          origin.raw=raw;
        }
        return result;
      })
    })),
    warnings
  };
}

/** Разбор файла локально. Даты без года получают текущий год, как в плагине. */
export async function importMenu(arrayBuffer,user=emptyDictionary()) {
  if (!arrayBuffer?.byteLength) throw new Error('Файл пуст. Выберите заполненное меню в формате .xlsx.');
  if (arrayBuffer.byteLength > 25 * 1024 * 1024) throw new Error('Выберите файл меню размером до 25 МБ.');
  let parsed;
  try {
    parsed = await core.parseXlsx(arrayBuffer);
  } catch (error) {
    if (error instanceof TypeError || error instanceof RangeError || error.name === 'DataError') {
      throw new Error('Не удалось прочитать книгу. Откройте её в Excel и сохраните в формате .xlsx.');
    }
    throw error;
  }
  const menus = {};
  const notes = [];
  const dates = new Set();
  for (const sheet of parsed.sheets) {
    const result = core.extractMenus({ sheets: [sheet] });
    const menu = result.menus.lunch || result.menus.breakfast;
    if (!menu) {
      if (sheet.rows.some(row => row?.[1] && row[2] != null)) {
        notes.push('Лист «' + sheet.name + '» пропущен. Проверьте, нет ли в нём позиций меню.');
      }
      continue;
    }
    const formatted = displayMenu(menu,user);
    if (!formatted.sections.length) {
      notes.push('Лист «' + sheet.name + '» пуст или не содержит названий блюд в столбце B.');
      continue;
    }
    if (menus[menu.type]) {
      const type = menu.type === 'lunch' ? 'обеда' : 'завтрака';
      throw new Error('В книге несколько меню для ' + type + '. Оставьте один лист для каждого приёма пищи.');
    }
    for (const [index, row] of sheet.rows.entries()) {
      if (row && !core.clean(row[1]) && row[2] != null && core.clean(row[2])) {
        formatted.warnings.push('На листе «' + sheet.name + '» в строке ' + index + ' есть цена без названия блюда. Проверьте эту строку.');
      }
    }
    const iso = menuDate(result.date);
    if (iso) dates.add(iso);
    else if (result.date) formatted.warnings.push('Некорректная дата на листе «' + sheet.name + '». Укажите дату вручную.');
    menus[menu.type] = formatted;
  }
  if (!Object.keys(menus).length) {
    throw new Error('Не найдены позиции меню. Проверьте листы «меню обед» и «завтраки». В столбце A укажите порцию, в B — название блюда, в C — цену.');
  }
  if (dates.size > 1) notes.push('У завтрака и обеда разные даты. Проверьте книгу и выберите общую дату.');
  for (const menu of Object.values(menus)) menu.warnings.push(...notes);
  return { date: dates.size === 1 ? [...dates][0] : '', menus };
}
