export const lunchDefaults={lunchMin:10,lunchMax:28,lunchFooter:26};

export function lunchOptions(info={}){
  const value=(k,low,high)=>Math.max(low,Math.min(high,
    Number.isFinite(info[k])?Math.round(info[k]):lunchDefaults[k]));
  const lunchMin=value("lunchMin",8,28);
  return {lunchMin,lunchMax:value("lunchMax",lunchMin,44),
    lunchFooter:value("lunchFooter",12,60)};
}
// Одинаковая сетка для двух оформлений. Высоты известны после переноса строк.
export function lunchLayout({heights,base,pictureScale,scale,info}){
  const {lunchMin:min,lunchMax:max,lunchFooter:reserve}=lunchOptions(info);
  const {salads,soups,mains,garnish,extras,drinks,bakery}=heights;
  const footer=794, photoY=95;
  // От верхнего края до низа более высокой пары новогодних открыток.
  const photoEnd=photoY+177*pictureScale;
  const mainHeight=Math.max(mains,garnish), lowerHeight=Math.max(drinks,bakery);
  function arrange(gap){
    const soupsY=base+salads+(salads&&soups?gap:0);
    const upperEnd=Math.max(soupsY+soups,photoEnd);
    const middle=upperEnd+gap;
    const mainEnd=mainHeight?middle+mainHeight:upperEnd;
    const extrasY=mainEnd+gap;
    const panelEnd=extras?extrasY+extras:mainEnd;
    const lower=panelEnd+gap;
    const end=lowerHeight?lower+lowerHeight:panelEnd;
    // В photo уже заложено по 4 пункта с каждого края.
    const inset=gap-4*scale;
    const cardTop=Math.max(mainHeight?middle+mains:upperEnd,extrasY-24*pictureScale)+inset;
    const cardBottom=panelEnd+(lowerHeight?gap:0)-inset;
    return {gap,photoY,cardTop,cardBottom,end,footerGap:footer-end,reserve,
      y:{salads:base,soups:soupsY,mains:middle,garnish:middle,extras:extrasY,drinks:lower,bakery:lower}};
  }
  // Находим максимальный допустимый интервал с точностью до десятой пункта.
  let lo=min*10,hi=max*10;
  while(lo<hi){
    const mid=Math.ceil((lo+hi)/2);
    if(arrange(mid/10).footerGap>=reserve)lo=mid;
    else hi=mid-1;
  }
  return arrange(lo/10);
}
