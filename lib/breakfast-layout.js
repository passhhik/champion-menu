// Координаты шаблона A4. В обеих темах одна область для пары открыток.
export const breakfastDefaults={breakfastMin:10,breakfastMax:28,breakfastFooter:26};

export function breakfastOptions(info={}){
  const value=(k,low,high)=>Math.max(low,Math.min(high,
    Number.isFinite(info[k])?Math.round(info[k]):breakfastDefaults[k]));
  const breakfastMin=value("breakfastMin",8,28);
  return {breakfastMin,breakfastMax:value("breakfastMax",breakfastMin,44),
    breakfastFooter:value("breakfastFooter",12,60)};
}

// Вычисляем размеры после переноса строк. Сначала резервируем нижний ряд,
// затем раздаём свободное место промежуткам и строкам каждой колонки.
export function breakfastLayout({columns,lower,photoHeight,scale,info}){
  const {breakfastMin:min,breakfastMax:max,breakfastFooter:reserve}=breakfastOptions(info);
  const footer=794; // верх белого поля QR-кода
  const lowerHeight=Math.max(...lower);
  const sizes=columns.map((blocks,i)=>({
    height:blocks.reduce((h,b)=>h+b.height,i===0?photoHeight:0),
    gaps:Math.max(0,blocks.length+(i===0?1:0)-(lowerHeight?0:1)),
    spaces:blocks.reduce((n,b)=>n+b.rows-1,0)
  }));
  const need=Math.max(...sizes.map(c=>c.height+c.gaps*min));
  // На плотном листе сначала уменьшаем поля до безопасного предела.
  const top=Math.max(80,Math.min(96,footer-reserve-lowerHeight-need));
  const available=Math.max(need,footer-reserve-lowerHeight-top);
  const capacity=c=>c.height+c.gaps*max+c.spaces*5*scale;
  const height=Math.min(available,Math.max(need,capacity(sizes[0])));
  const slots=sizes.map(({height:h,gaps,spaces},i)=>{
    const rest=height-h;
    const extra=spaces?Math.max(0,Math.min((i===0?5:7)*scale,(rest-gaps*max)/spaces)):0;
    const gap=gaps?Math.min(max,(rest-extra*spaces)/gaps):0;
    // При короткой правой колонке оставшееся место делим вокруг «Добавок».
    const slack=Math.max(0,rest-gap*gaps-extra*spaces);
    return {extra,gap,slack};
  });
  const bottom=top+height;
  return {top,bottom,slots,photoY:bottom-photoHeight-(lowerHeight?slots[0].gap:0),
    footerGap:footer-bottom-lowerHeight,end:bottom+lowerHeight};
}
