import {useId,useLayoutEffect,useRef,useState} from "react";
import {Check,ChevronDown} from "lucide-react";

export function positionList(box,button,selecting=true,align="left"){
  function place(){
    const b=button.getBoundingClientRect(),gap=7;
    if(selecting)box.style.width=b.width+"px";
    const below=window.innerHeight-b.bottom-gap-10,above=b.top-gap-10;
    const up=below<Math.min(box.scrollHeight+2,282)&&above>below;
    box.style.maxHeight=Math.max(40,Math.min(282,up?above:below))+"px";
    box.style.top=(up?b.top-box.offsetHeight-gap:b.bottom+gap)+"px";
    const x=align==="right"?b.right-box.offsetWidth:b.left;
    box.style.left=Math.max(10,Math.min(x,window.innerWidth-10-box.offsetWidth))+"px";
  }
  function scroll(e){if(!box.contains(e.target))place()}
  place();
  document.addEventListener("scroll",scroll,true);
  window.addEventListener("resize",place);
  return ()=>{
    document.removeEventListener("scroll",scroll,true);
    window.removeEventListener("resize",place);
  };
}

// A single floating list for selections and commands, including inside dialogs.
export default function Dropdown({label,options,value,onChange,children,className="",align="left",disabled=false,title}){
  const [open,setOpen]=useState(false);
  const trigger=useRef(null),panel=useRef(null),id=useId(),last=useRef(false);
  const selecting=!!onChange;
  const selected=options.find(o=>o.value===value);
  function close(){
    setOpen(false);
    trigger.current?.focus({preventScroll:true});
  }
  useLayoutEffect(()=>{
    if(!open)return;
    const box=panel.current,button=trigger.current;
    const stopPositioning=positionList(box,button,selecting,align);
    function outside(e){
      if(!box.contains(e.target)&&!button.contains(e.target))setOpen(false);
    }

    const buttons=box.querySelectorAll("button:enabled");
    const first=box.querySelector('[aria-selected="true"]')||buttons[last.current?buttons.length-1:0];
    first?.focus({preventScroll:true});
    if(first)box.scrollTop=Math.max(0,first.offsetTop-box.clientHeight/2);
    document.addEventListener("pointerdown",outside);
    document.addEventListener("focusin",outside);

    return ()=>{
      document.removeEventListener("pointerdown",outside);
      document.removeEventListener("focusin",outside);
      stopPositioning();
    };
  },[open,align,selecting]);
  function navigate(e){
    if(e.key==="Escape"){
      e.preventDefault();e.stopPropagation();close();return;
    }
    if(e.key==="Tab"){close();return}
    const buttons=[...panel.current.querySelectorAll("button:enabled")];
    const count=buttons.length,idx=buttons.indexOf(e.target);
    const keys={ArrowDown:(idx+1)%count,ArrowUp:(idx+count-1)%count,Home:0,End:count-1};
    if(Object.hasOwn(keys,e.key)){
      e.preventDefault();buttons[keys[e.key]]?.focus();
    }else if(e.key.length===1&&!e.ctrlKey&&!e.metaKey&&e.key!==" "){
      const next=[...buttons.slice(idx+1),...buttons.slice(0,idx+1)].find(el=>el.innerText.toLowerCase().startsWith(e.key.toLowerCase()));
      if(next){e.preventDefault();next.focus()}
    }
  }
  return <>
    <button type="button" ref={trigger} className={selecting?"select-trigger "+className:className}
      title={title||label} aria-label={selecting?label+", "+selected?.label:label}
      aria-haspopup={selecting?"listbox":"menu"} aria-expanded={open} aria-controls={open?id:undefined}
      disabled={disabled} onClick={()=>{last.current=false;setOpen(!open)}} onKeyDown={e=>{
        if(["ArrowDown","ArrowUp"].includes(e.key)){e.preventDefault();last.current=e.key==="ArrowUp";setOpen(true)}
      }}>
      {children||<><span>{selected?.label}</span><ChevronDown/></>}
    </button>
    {open&&<div className="menu-flyout" ref={panel} id={id} role={selecting?"listbox":"menu"} aria-label={label} onKeyDown={navigate}>
      {options.map(o=><button key={o.value??o.label} type="button" tabIndex={-1}
        role={selecting?"option":"menuitem"} aria-selected={selecting?o.value===value:undefined}
        disabled={o.disabled} className={o.danger?"danger":""} onClick={()=>{
          close();if(selecting)onChange(o.value);else o.action()
        }}>{o.icon}<span>{o.label}</span>{selecting&&o.value===value&&<Check/>}</button>)}
    </div>}
  </>
}
