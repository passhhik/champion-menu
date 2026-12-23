import {Snowflake} from "lucide-react";
import {memo} from "react";

const flakes=Array.from({length:30},(_,i)=>{
  const duration=11+i*7%12;
  return <i key={i} style={{
    left:(i*37%100)+"%",animationDuration:duration+"s",
    animationDelay:-(duration*((i*17)%31)/31)+"s",
    "--drift":(i%2?1:-1)*(12+i*11%31)+"px",
    "--size":(i%3===0?10+i%7:3+i%4)+"px",
    "--opacity":i%3===0 ? .53 : .62
  }}>{i%3===0&&<Snowflake/>}</i>
});
export default memo(function Snowfall(){
  return <div aria-hidden="true" className="snowfall">{flakes}</div>
});
