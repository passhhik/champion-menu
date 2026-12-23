// Menu dates are calendar days. Use UTC for arithmetic to avoid DST offsets.
export const minDay="2000-01-01",maxDay="2100-12-31";
export const inRange=day=>day>=minDay&&day<=maxDay;
export const clampDay=day=>day<minDay?minDay:day>maxDay?maxDay:day;
const iso=ms=>new Date(ms).toISOString().slice(0,10);
export const todayISO=(now=new Date())=>iso(Date.UTC(now.getFullYear(),now.getMonth(),now.getDate()));
export const addDays=(day,delta)=>iso(Date.parse(day+"T00:00:00Z")+delta*86400000);
export const weekIndex=day=>(new Date(day+"T00:00:00Z").getUTCDay()+6)%7;

export function addMonths(day,delta){
  const [year,month,d]=day.split("-").map(Number);
  const end=new Date(Date.UTC(year,month+delta,0)).getUTCDate();
  return iso(Date.UTC(year,month-1+delta,Math.min(d,end)));
}
export function monthDays(day){
  const first=day.slice(0,8)+"01";
  const offset=weekIndex(first);
  return Array.from({length:42},(_,i)=>addDays(first,i-offset));
}
