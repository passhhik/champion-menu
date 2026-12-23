import {lunchLayout} from "./lunch-layout.js";
import {breakfastLayout} from "./breakfast-layout.js";
import {drawTitle} from "./menu-title.js";
import {defaults,vectorImage,drawQR,paperColor} from "./stationery.js";
import {cleanPortion} from "./portions.js";
const assetCache = new Map();
let manifest;
function loadImage(key) {
  if (!assetCache.has(key)) {
    const img = new Image();
    img.src = "./design/" + key + (/-(photos|extra)$/.test(key) ? ".webp" : ".png");
    assetCache.set(key, img.decode().then(() => img).catch(() => {
      assetCache.delete(key);
      throw Error("Не удалось загрузить оформление. Обновите страницу.");
    }));
  }
  return assetCache.get(key);
}
async function artwork(theme,type,sections) {
  if(!manifest) manifest=await fetch("./design/manifest.json").then(r=>r.json());
  // Тема подменяет только изображения, геометрию задаёт обычный макет.
  const prefix=theme+"-"+type+"-";
  const keys={photos:prefix+"photos"};
  if(type==="lunch")keys.extra=prefix+"extra";
  if(theme==="holiday")keys.lights="holiday-lunch-header";
  for(const s of sections){
    const key="headings/"+s.key;
    if(manifest[key])keys[key]=key;
  }
  const images={};
  await Promise.all(Object.entries(keys).map(async ([slot,key])=>{
    images[slot]={img:await loadImage(key),...manifest[key]};
  }));
  await Promise.all(['14px "Menu Book"', '400 8px "Futura UI"', '600 8px "Futura UI"', '600 8px Jost', '300 10px "Menu Light"', '500 8px "Menu Medium"', '14px Jost', '300 10px Jost'].map(font=>document.fonts.load(font,'Блюдо 250 гр').catch(()=>[])));
  return images;
}
const tints=new Map();
function colored(key,asset,color){
  if(!tints.has(key+color)){
    const c=document.createElement('canvas');
    c.width=asset.img.naturalWidth;c.height=asset.img.naturalHeight;
    const g=c.getContext("2d");
    g.drawImage(asset.img,0,0);
    g.globalCompositeOperation="source-in";
    g.fillStyle=color;g.fillRect(0,0,c.width,c.height);
    tints.set(key+color,c);
  }
  return tints.get(key+color);
}
// Поля экспортированных открыток с учётом прозрачной тени.
// [x, y, ширина, высота] видимой части в координатах изображения на А4.
const cards={
  breakfast:{
    photos:{regular:[5.5,12.5,258.25,226.5],holiday:[19.25,11.25,262.5,215.75]}
  },
  lunch:{
    photos:{regular:[12.25,10.25,269,166.25],holiday:[17.5,12.25,258.75,200.25]},
    extra:{regular:[15.25,11.25,114.25,141],holiday:[15.25,9.75,138,108]}
  }
};
function stationery(ctx,images,type,accent){
  const {info,lights,qr}=images;
  ctx.save();
  drawTitle(ctx,info[type+"Title"],lights,accent);
  ctx.textBaseline="alphabetic";
  ctx.textAlign="center";
  ctx.fillStyle="#2b2b2b";
  ctx.font='400 14px "Menu Book", Jost, sans-serif';
  ctx.fillText(info[type+"Time"],297.5,69,300);

  const light='400 8px "Futura UI", Jost, sans-serif';
  const strong='600 8px "Futura UI", Jost, sans-serif';
  ctx.textAlign="left";
  ctx.fillStyle=accent;
  function schedule(key,x,width,count){
    const lines=info[key+"Title"].trim().split("\n");
    ctx.font=strong;
    const bottom=count===2?808:817;
    lines.forEach((line,i)=>ctx.fillText(line,x,bottom-(lines.length-1-i)*8.5,width));
    const rows=Array.from({length:count},(_,i)=>[
      info[key+"Days"+(i+1)].trim(),info[key+"Time"+(i+1)].trim()
    ]);
    ctx.font=light;
    const col=Math.min(43,Math.max(18,...rows.filter(r=>r[1]).map(r=>ctx.measureText(r[0]).width)))+4;
    rows.forEach(([days,time],i)=>{
      const y=830-(count-1-i)*10.5;
      ctx.font=light;
      ctx.fillText(days,x,y,time?col-4:width);
      ctx.font=strong;
      ctx.fillText(time,x+(days?col:0),y,width-(days?col:0));
    });
  }
  schedule("buffet",25,97,2);
  schedule("cafe",131,90,1);
  ctx.font=strong;
  const caption=info.caption.trim().split("\n");
  caption.forEach((line,i)=>ctx.fillText(line,487,815+(i-(caption.length-1)/2)*8.5,89));
  drawQR(ctx,qr,accent,!!info.qr);
  ctx.restore();
}
function wrap(ctx,text,width){
  const lines=[];
  for(const part of text.trim().split(/\r?\n/)){
    const start=lines.length;
    let line="";
    const words=part.replace(/(\d+)\s+(штуки|штук|штука)(?=\s|$)/giu,"$1\u00a0$2").replace(/из двух яиц/giu,"из\u00a0двух\u00a0яиц").replace(/(^|\s)(в|во|с|со|и|на|к|по|из|за|без|для|под|вместо|от|у|а|или)\s+/giu,"$1$2\u00a0").split(/[ \t]+/);
    for(const word of words){
      if(!word)continue;
      const next=line?line+" "+word:word;
      if(ctx.measureText(next).width<=width){line=next;continue}
      if(line)lines.push(line);
      line="";
      if(ctx.measureText(word).width<=width*1.2){
        line=word;
        continue;
      }
      for(const ch of word){
        if(ctx.measureText(line+ch).width>width){lines.push(line);line=""}
        line+=ch;
      }
    }
    // Переносим смысловую пару вместе, если строка заканчивалась одиноким словом.
    if(line)lines.push(line);
    if(lines.length-start===2){
      const [a,b]=lines.slice(start);
      const words=a.split(" ");
      if(words.length>1&&ctx.measureText(b).width<width*.43){
        const tail=words.pop()+" "+b,head=words.join(" ");
        if(ctx.measureText(tail).width<=width&&Math.abs(ctx.measureText(head).width-ctx.measureText(tail).width)<
          Math.abs(ctx.measureText(a).width-ctx.measureText(b).width))lines.splice(start,2,head,tail);
      }
    }
  }
  return lines;
}
function stamp(iso){
  if(!iso)return "Дата не выбрана";
  let text=new Date(iso+"T12:00:00").toLocaleDateString("ru-RU",{weekday:"long",day:"numeric",month:"long"});
  return text.slice(0,1).toUpperCase()+text.slice(1);
}
function buildPage(menu,type,date,theme,images,scale,quality,compact=false){
  const canvas=document.createElement('canvas');
  canvas.width=Math.round(595*quality);
  canvas.height=Math.round(842*quality);
  const ctx=canvas.getContext("2d");
  ctx.scale(canvas.width/595,canvas.height/842);
  ctx.imageSmoothingQuality="high";
  ctx.fillStyle=paperColor;
  ctx.fillRect(0,0,595,842);
  // Цвета фреймов Display P3 (#cf4737 и #f29407) в sRGB, как у PNG шапки.
  const accent=theme==="holiday"?"#e1382c":"#ff8e00";
  const ink="#2b2b2b";
  stationery(ctx,images,type,accent);
  const setFont=(size,thin=false)=>{
    ctx.font=(thin?'300 ':'400 ')+size+'px '+(thin?'"Menu Light"':'"Menu Book"')+', Jost, Arial, sans-serif';
  };
  function write(s,x,y,color,width,align='left'){
    ctx.textAlign=align;
    ctx.textBaseline="alphabetic";
    ctx.fillStyle=color;
    ctx.fillText(s,x,y,width);
  }
  ctx.font='500 8px "Menu Medium", Jost, Arial, sans-serif';
  if(images.info?.showDate!==false)write(stamp(date),297.5,832,accent,176,"center");
  const hit=[];
  const issues=[];
  const sections=menu.sections.map((s,si)=>({...s,si})).filter(s=>s.items.length);
  const get=key=>sections.find(s=>s.key===key);
  const gap=scale*(type==="lunch"?11:16);
  const rowGap=scale*5.5;
  const headingHeight=(type==="breakfast"?32:27)*scale;
  // В Figma стоимость, знак рубля, разделитель и выход — четыре разных слоя.
  // Все размеры даны в координатах А4 (595 × 842) до масштабирования.
  const ruble = new Path2D("M0.695922 5.71201V5.24521e-06H2.19992C2.89859 5.24521e-06 3.41592 0.141339 3.75192 0.424006C4.09326 0.706672 4.26392 1.11734 4.26392 1.65601C4.26392 2.01867 4.18126 2.33067 4.01592 2.59201C3.85059 2.84801 3.60526 3.04534 3.27992 3.18401C2.95992 3.32267 2.56259 3.39201 2.08792 3.39201H1.41592V5.71201H0.695922ZM-7.81193e-05 4.62401V4.10401H2.73592V4.62401H-7.81193e-05ZM-7.81193e-05 3.39201V2.78401H1.83192V3.39201H-7.81193e-05ZM1.98392 2.78401C2.30926 2.78401 2.58392 2.74934 2.80792 2.68001C3.03726 2.61067 3.21326 2.49601 3.33592 2.33601C3.45859 2.17601 3.51992 1.95734 3.51992 1.68001C3.51992 1.31734 3.40792 1.04801 3.18392 0.872005C2.95992 0.696006 2.61059 0.608006 2.13592 0.608006H1.41592V2.78401H1.98392Z");
  const separator = new Path2D("M3.5625 0L0.580078125 9.263671875L0 9.263671875L2.98828125 0L3.5625 0Z");
  function amountLayout(row, small) {
    const price=row.price.trim().replace(/\s*(₽|руб\.?)$/iu,"");
    const weight=cleanPortion(row.weight).trim();
    setFont(12*scale);
    const digits=ctx.measureText(price).width;
    setFont(10*scale,true);
    const gap=small?1:1.5;
    const after=weight ? (2+3.5625+gap)*scale+ctx.measureText(weight).width : 0;
    const leftRub=-(5*scale+after);
    return {price,weight,leftRub,width:digits+2*scale-leftRub};
  }
  function drawAmount(amount,right,baseline,fit,color) {
    const {price,weight,leftRub}=amount;
    ctx.save();
    ctx.translate(right,baseline);
    ctx.scale(fit,1);
    ctx.textAlign="right";
    ctx.textBaseline="alphabetic";
    ctx.fillStyle=color;
    setFont(12*scale);
    ctx.fillText(price,leftRub-2*scale,0);
    if(weight){
      setFont(10*scale,true);
      ctx.fillText(weight,0,0);
    }
    ctx.translate(leftRub,0);
    ctx.scale(scale,scale);
    if(price){
      ctx.save();
      ctx.translate(.08,-5.712);
      ctx.fill(ruble);
      ctx.restore();
    }
    if(weight){
      ctx.translate(7,-7.263671875);
      ctx.fill(separator);
    }
    ctx.restore();
  }
  function measure(item,width,small){
    const fs=(small&&type==="lunch"?12:14)*scale, subSize=10*scale;
    const lineHeight=(small?(type==="lunch"?10:14):12)*scale;
    const costs=item.rows.map(r=>amountLayout(r,small));
    const limit=width*(small ? .54 : .47);
    const outWidth=Math.min(limit,Math.max(...costs.map(cost=>cost.width+3*scale),0));
    const area=width-outWidth-7*scale;
    setFont(fs);
    const bread=small&&type==="lunch"&&!item.sub&&/^хлеб\s+в ассортименте$/i.test(item.title);
    const title=wrap(ctx,bread?"Хлеб":item.title||"Без названия",area);
    setFont(subSize,true);
    const subArea=small&&item.rows.length===1?width:area;
    const sub=wrap(ctx,bread?"в ассортименте":item.sub||"",subArea);
    const subOffset=(title.length-1)*lineHeight+fs*.82+(small&&type==="breakfast"?13:11)*scale;
    const titleHeight=(title.length-1)*lineHeight+fs;
    const textHeight=sub.length?subOffset+(sub.length-1)*subSize*1.07+3*scale:titleHeight;
    const height=Math.max(textHeight,fs+(item.rows.length-1)*13*scale);
    return {height,fs,subSize,lineHeight,subOffset,title,sub,costs,outWidth,area,subArea};
  }
  function heading(sec,x,y,w,color) {
    const a=images["headings/"+sec.key];
    if(a){
      const factor=Math.min(scale,w/a.w);
      ctx.drawImage(colored(sec.key,a,color),x,y-Math.max(0,a.h-17.6)*factor,a.w*factor,a.h*factor);
    }else{
      ctx.font='700 '+18*scale+'px Jost, Arial, sans-serif';
      write(sec.title.toUpperCase(),x,y+16*scale,color,w);
    }
  }
  const isSupplement=sec=>sec.key==="addons"||sec.key==="extras";
  function group(sec,x,y,width,opts={}) {
    if(!sec)return 0;
    const {cols=1,minHeight=0}=opts;
    const highlight=isSupplement(sec);
    const small=highlight;
    const pad=highlight?10*scale:0;
    const gutter=small?14:20;
    const colWidth=(width-2*pad-gutter*(cols-1))/cols;
    const count=Math.ceil(sec.items.length/cols);
    const rows=sec.items.map(item=>measure(item,colWidth,small));
    let offsets=Array(cols).fill(0);
    const spacing=(small?3.8*scale:sec.key==="bakery"?2.25*scale:rowGap)+(opts.extra||0);
    rows.forEach((r,i)=>{
      const col=Math.floor(i/count);
      r.x=x+pad+col*(colWidth+gutter);
      r.y=y+pad+headingHeight+offsets[col];
      offsets[col]+=r.height+spacing;
    });
    const h=Math.max(minHeight,2*pad+headingHeight+Math.max(...offsets)-spacing);
    if(opts.measureOnly)return h;
    if(highlight){
      ctx.fillStyle=accent;
      ctx.beginPath();
      // Прямые углы у правого края листа. Ширину текстовых колонок не меняем.
      ctx.roundRect(x,y,595-x,h,[4,0,0,4]);
      ctx.fill();
    }
    const color=highlight?"#fff":ink;
    heading(sec,x+pad,y+pad,width-2*pad,highlight?"#fff":accent);
    rows.forEach((m,i)=>{
      const item=sec.items[i];
      const {fs,subSize,title,sub,costs,area,outWidth}=m;
      hit.push({x:m.x,y:m.y-2,width:colWidth,height:m.height+4,si:sec.si,ii:i,
        titleLines:title.length,subLines:sub.length,narrow:costs.some(a=>outWidth/(a.width||1)<.7)});
      let top=m.y;
      setFont(fs);
      for(const text of title){write(text,m.x,top+fs*.82,color,area);top+=m.lineHeight}
      setFont(subSize,true);
      top=m.y+m.subOffset;
      for(const text of sub){write(text,m.x,top,highlight?"#fff":ink,m.subArea);top+=subSize*1.07}
      costs.forEach((amount,k)=>{
        const fit=Math.min(1,outWidth/(amount.width||1));
        if(fit<.7)issues.push("Слишком длинная цена или порция у «"+item.title+"».");
        drawAmount(amount,m.x+colWidth,m.y+fs*.82+k*13*scale,fit,color);
      });
    });
    return h;
  }
  // Размеры арта заданы экспортом из Figma. Учитываем прозрачные поля с тенью,
  // но не втискиваем сами открытки в прямоугольник текстовой колонки.
  const breakfast=type==="breakfast";
  const base=80;
  const left=breakfast?20:25, right=308, width=breakfast?267:262;
  const pictureScale=Math.min(1,scale/.94);
  function photo(key,top,bottom){
    const a=images[key],frame=manifest["regular-"+type+"-"+key];
    const bounds=cards[type][key];
    const [left,,width,height]=bounds.regular;
    const [sx,sy,sw,sh]=bounds[theme];
    // Совмещаем центры открыток без растяжения, даже если тени несимметричны.
    // Сохраняем площадь обычной пары. Оставляем зазор до соседней колонки.
    const single=key==="extra";
    const maxWidth=breakfast?width:270;
    // Одиночная открытка над напитками: длинная сторона как у верхних карточек.
    // При плотном меню оставляем зазоры сверху и снизу, не сдвигая текст.
    const k=single
      ? Math.min(166*pictureScale/Math.max(sw,sh),(bottom-top-8*scale)/sh)
      : pictureScale*Math.min(Math.sqrt(width*height/(sw*sh)),maxWidth/sw);
    const cx=single?106:frame.x+frame.w/2+(left+width/2-frame.w/2)*pictureScale;
    const cy=single?(top+bottom)/2:top+height*pictureScale/2;
    ctx.drawImage(a.img,cx-(sx+sw/2)*k,cy-(sy+sh/2)*k,a.w*k,a.h*k);
  }
  let end=0,layout=null;
  if(compact){
    // Сначала резервируем место для плашек справа. Высокие разделы распределяем
    // первыми, а внутри каждой колонки сохраняем порядок исходного меню.
    const rightColumn=new Set();
    const heights=[0,0];
    const blocks=sections.map(sec=>({
      sec, height:group(sec,0,0,width,{measureOnly:true})+gap
    }));
    if(sections.some(isSupplement)){
      blocks.sort((a,b)=>Number(isSupplement(b.sec))-Number(isSupplement(a.sec))||b.height-a.height);
    }
    for(const {sec,height} of blocks){
      const col=isSupplement(sec)||heights[1]<heights[0]?1:0;
      heights[col]+=height;
      if(col)rightColumn.add(sec);
    }
    const bottoms=[base,base];
    for(const sec of sections){
      const col=rightColumn.has(sec)?1:0;
      bottoms[col]+=group(sec,col?right:left,bottoms[col],width)+gap;
    }
    end=Math.max(...bottoms)-gap;
  }else if(breakfast){
    const block=key=>{
      const sec=get(key);
      if(!sec)return null;
      const x=key==="addons"?right-10*scale:right;
      const w=right+width-x;
      return {sec,x,w,rows:sec.items.length,height:group(sec,x,0,w,{measureOnly:true})};
    };
    const columns=[["porridge","quick"],["hearty","pancakes","addons"]]
      .map(keys=>keys.map(block).filter(Boolean));
    const lower=["drinks","coffee"].map(block);
    layout=breakfastLayout({columns,lower:lower.map(b=>b?.height||0),
      photoHeight:cards.breakfast.photos.regular[3]*pictureScale,scale,info:images.info});
    columns.forEach((blocks,i)=>{
      const {gap,extra,slack}=layout.slots[i];
      let cursor=layout.top;
      blocks.forEach(({sec,x,w})=>{
        if(i===1&&sec.key==="addons")cursor+=slack/2;
        cursor+=group(sec,i===0?left:x,cursor,w,{extra})+gap;
      });
    });
    photo("photos",layout.photoY);
    lower.forEach((b,i)=>{if(b)group(b.sec,i===0?left:right,layout.bottom,width)});
    end=layout.end;
  }else{
    const blocks=[
      ["salads",left,262],["soups",left,262],["mains",left,263],["garnish",right,width],
      ["extras",198,382,{cols:2,minHeight:138*pictureScale}],
      ["drinks",left,width],["bakery",right,width]
    ];
    const heights=Object.fromEntries(blocks.map(([key,x,w,opts])=>
      [key,group(get(key),x,0,w,{...opts,measureOnly:true})]));
    layout=lunchLayout({heights,base,pictureScale,scale,info:images.info});
    photo("photos",layout.photoY);
    if(heights.extras)photo("extra",layout.cardTop,layout.cardBottom);
    for(const [key,x,w,opts] of blocks)group(get(key),x,layout.y[key],w,opts);
    end=layout.end;
  }
  return {canvas,hit,issues,end,compact,type,scale,layout};
}
export async function renderMenu(menu,type,date,theme,quality=2,info) {
  const sections=menu.sections.filter(s=>s.items.length);
  const images=await artwork(theme,type,sections);
  images.info=info||defaults;
  images.qr=await vectorImage(images.info.qr);
  const known=type==="breakfast"?["porridge","pancakes","hearty","quick","addons","drinks","coffee"]:["salads","soups","mains","garnish","extras","drinks","bakery"];
  const needsCompact=sections.some(s=>!known.includes(s.key)) || new Set(sections.map(s=>s.key)).size!==sections.length;
  const expected=sections.reduce((total,s)=>total+s.items.length,0);
  const fits=p=>p.hit.length===expected&&p.end<=791&&(!p.layout||p.layout.footerGap>=10);
  for(const compact of needsCompact?[true]:[false,true]){
    let fallback;
    for(const scale of [1,.97,.94,.91,.88,.85,.82,.79]){
      const draft=buildPage(menu,type,date,theme,images,scale,1,compact);
      if(!fits(draft))continue;
      const result=buildPage(menu,type,date,theme,images,scale,quality,compact);
      if(!fits(result))continue;
      if(type!=="lunch"||compact||result.layout.footerGap>=result.layout.reserve-.01)return result;
      // Если заданный запас недостижим, сохраняем самый крупный безопасный вариант.
      fallback??=result;
    }
    if(fallback)return fallback;
  }
  throw Error("Меню не помещается на лист А4. Сократите описания или удалите лишние строки.");
}