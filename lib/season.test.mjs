import {test} from "node:test";
import assert from "node:assert/strict";
import {defaultTheme,openMenu} from "./season.js";

test("Новогоднее оформление до полуночи 1 февраля по Москве",()=>{
  for(const [date,expected] of [
    ["2026-11-30T20:59:59.999Z","regular"],
    ["2026-11-30T21:00:00.000Z","holiday"],
    ["2026-12-22T12:00:00.000Z","holiday"],
    ["2027-01-31T20:59:59.999Z","holiday"],
    ["2027-01-31T21:00:00.000Z","regular"],
    ["2027-12-31T12:00:00.000Z","regular"]
  ])assert.equal(defaultTheme(Date.parse(date)),expected,date);
});

test("Тема при открытии не зависит от даты блюда и не меняет исходный черновик",()=>{
  const draft=Object.freeze({date:"2025-12-19",theme:"regular",menus:{lunch:{sections:[]}}});
  const january=openMenu(draft,Date.parse("2027-01-31T23:59:59+03:00"));
  assert.deepEqual(january,{...draft,theme:"holiday"});
  assert.equal(draft.theme,"regular");
  assert.deepEqual(openMenu(january,Date.parse("2027-02-01T00:00:00+03:00")),draft);
  assert.equal(january.theme,"holiday");
});
