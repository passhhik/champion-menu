import test from "node:test";
import assert from "node:assert/strict";
import {todayISO,addDays,addMonths,monthDays,weekIndex,clampDay,inRange} from "./calendar.js";

test("Новый год, високосные годы и последний день месяца",()=>{
  assert.equal(addMonths("2026-12-22",1),"2027-01-22");
  assert.equal(addMonths("2027-01-31",1),"2027-02-28");
  assert.equal(addMonths("2028-03-31",-1),"2028-02-29");
  assert.equal(addMonths("2028-02-29",12),"2029-02-28");
  assert.equal(addDays("2026-12-31",1),"2027-01-01");
  assert.equal(addDays("2028-03-01",-1),"2028-02-29");
  assert.equal(todayISO(new Date(2027,0,1,0,1)),"2027-01-01");
});
test("Календарь начинается с понедельника и заканчивается воскресеньем",()=>{
  const days=monthDays("2026-12-22");
  assert.equal(days.length,42);
  assert.equal(days[0],"2026-11-30");
  assert.equal(days.at(-1),"2027-01-10");
  assert.equal(weekIndex(days[0]),0);
  assert.equal(weekIndex(days.at(-1)),6);
  assert.equal(monthDays("2027-02-03")[0],"2027-02-01");
});
test("Сохранён диапазон дат редактора",()=>{
  assert.ok(!inRange("1999-12-31")&&!inRange("2101-01-01"));
  assert.ok(inRange("2000-01-01")&&inRange("2100-12-31"));
  assert.equal(clampDay("1999-01-01"),"2000-01-01");
  assert.equal(clampDay("2101-05-23"),"2100-12-31");
});
