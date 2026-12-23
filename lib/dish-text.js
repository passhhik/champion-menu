// Принимаем только явную массу или объём. Цифры в названиях и число штук сохраняем.
const measure=/(^|[\s(/,])(\d+(?:[.,]\d+)?(?:\s*\/\s*\d+(?:[.,]\d+)?)*)\s*(грамм(?:а|ов)?|гр|г|кг|мл|л)\.?(?=$|[\s),;])/giu;
export function sourceFields(input,portion){
  const text=input.replace(/(\d)\s*\*\s*(?=\d)/g,"$1 × ").replace(/\*+/g," ").replace(/\s+/g," ").trim();
  const matches=[...text.matchAll(measure)];
  if(!matches.length)return {name:text,portion};
  if(matches.length!==1||/(?:^|\s)(?:по|от|до)\s+\d|(?:\d|шт\.?)\s*[х×x*]\s*\d|\d\s*[-–—]\s*\d/iu.test(input))
    return {name:text,portion,unclear:true};
  const [all,sep,number,unit]=matches[0];
  const at=matches[0].index;
  const embedded=number.replace(/\s/g,"")+" "+unit.toLowerCase().replace(/^грамм.*$/,"г");
  const name=(text.slice(0,at)+(sep==="("?" (":" ")+text.slice(at+all.length))
    .replace(/\(\s*\)/g," ").replace(/\s+([,;)])/g,"$1").replace(/\s+/g," ").replace(/^[,; ]+|[,; ]+$/g,"");
  if(!name)return {name:text,portion,unclear:true};
  return {name,embedded,portion:portion?.trim()?portion:embedded};
}

const cabbage={
  "капуста":"белокочанная","капусты":"белокочанной","капусту":"белокочанную",
  "капустой":"белокочанной","капусте":"белокочанной"
};
export function expandCabbage(text){
  return text.replace(/(^|[\s,(])(?:б\s*\/\s*к\.?\s+(капуст(?:а|ы|у|ой|е))|(капуст(?:а|ы|у|ой|е))\s+б\s*\/\s*к\.?)(?=$|[\s,).;])/giu,
    (_,prefix,a,b)=>{const k=(a||b).toLowerCase();return prefix+cabbage[k]+" "+k});
}

export function eggText(raw,title,sub){
  if(!/^(?:яичница|глазунья|омлет|скр[эе]мбл)(?:$|[\s-])/iu.test(raw))return {title,sub};
  const two=/(?:^|[\s(,])(?:из\s+)?(?:2(?:-х)?|двух|два)\s*я(?:йца|иц)(?=$|[\s,.)])/iu;
  const pair=/(?:^|[\s(,])2\s*шт(?:\.|уки)?(?=$|[\s,.)])/iu;
  if(!two.test(raw)&&!(/^(?:яичница|глазунья)/iu.test(raw)&&pair.test(raw)))return {title,sub};
  const strip=s=>s.replace(/(?:^|[\s(,])(?:из\s+)?(?:2(?:-х)?|двух|два)\s*(?:яйца|яиц|шт(?:\.|уки)?)(?=$|[\s,.)])\)?/iu," ").replace(/\s+/g," ").trim();
  return {title:strip(title),sub:["из двух яиц",strip(sub)].filter(Boolean).join(" ")};
}

// Меняем порядок слов только для проверенных сочетаний. Ручной словарь приоритетнее.
export function menuTitle(text){
  const flip=(_,noun,adj)=>adj[0].toUpperCase()+adj.slice(1)+" "+noun.toLowerCase();
  return text
    .replace(/^Паровая котлета куриная$/u,"Паровая куриная котлета")
    .replace(/^(Филе|Бедро|Голень|Печень|Котлета|Котлеты|Оладьи|Тефтели|Шейка|Шницель|Наггетсы|Рулет|Бульон|Зраза|Рагу|Ломтики|Шашлык) (куриное|куриная|куриные|куриный|говяжья|говяжьи|рыбная|рыбные|мясные|свиная|капустные|печеночные)(?= |$)/u,flip)
    .replace(/^(Суп) (гороховый|грибной|картофельный|куриный|овощной|рисовый|рыбный|сибирский|фасолевый)(?= |$)/u,flip)
    .replace(/^(Каша) (перловая|геркулесовая|манная|рисовая|пшенная|овсяная)(?= |$)/u,flip)
    .replace(/^(Говядина|Свинина|Индейка|Капуста|Свиная шейка|Куриная голень|Куриная печень|Говяжья печень|Куриные оладьи|Куриное филе|Филе (?:бедра индейки|индейки|горбуши|минтая|окуня|пикши|сайды|трески)) (жареная|жареные|жареное|тушеная|тушеное|запеченная|запеченное)(?= |$)/u,flip);
}
