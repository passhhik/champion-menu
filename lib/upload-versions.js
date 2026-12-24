// Local snapshots never become public "ready" versions. Keep history flat so
// repeated uploads or switching versions cannot recursively grow the draft.
function entry(model,meal){
  const {previous,...copy}=model;
  return {model:copy,meal};
}

function sameMenu(a,b){
  return a.date===b.date && a.theme===b.theme &&
    JSON.stringify(a.menus)===JSON.stringify(b.menus);
}

export function acceptUpload(next,current,meal,original){
  if(current.example)return next;
  const previous=[];
  function add(model,type){
    if(!model.example&&!sameMenu(model,next)&&!previous.some(x=>sameMenu(x.model,model))){
      previous.push(entry(model,type));
    }
  }
  add(current,meal);
  // An archive page may be open on top of another unfinished workbook.
  if(current.archived&&original)add(original.model,original.meal);
  if(!previous.length)return {...next,previous:current.previous??original?.model.previous};
  return {...next,previous};
}

export function swapUpload(current,meal,index){
  const selected=current.previous?.[index];
  if(!selected)return;
  if(selected.model.archived)return selected;
  const previous=current.previous.map((item,i)=>i===index?entry(current,meal):item);
  return {model:{...selected.model,previous},meal:selected.meal};
}
