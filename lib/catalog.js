import {dictKey} from "./dictionary.js";
import {menuTitle} from "./dish-text.js";
import printed from "./menu-catalog.js";

export const categories=[
  ["Завтрак",["porridge","hearty","quick","pancakes","addons"]],
  ["Обед",["salads","soups","mains","garnish","extras","bakery"]],
  ["Напитки",["drinks","coffee"]],
  ["Прочее",["semi","*"]]
];
export const printedIndex=new Map();
for(const [scope,list] of Object.entries(printed))for(const [title,sub] of list){
  printedIndex.set(scope+"::"+dictKey(title+" "+sub),{title,sub});
}

// Keys already supported by the built-in Excel parser, linked to their menu wording.
const builtInNames={
  "mains::свинина запеченная с помидором": "mains::запеченная свинина с помидором",
  "mains::свинина жареная с шампиньонами и луком в соусе бешамель": "mains::жареная свинина с шампиньонами и луком в соусе бешамель",
  "bakery::булочка с маком сдобная": "bakery::сдобная булочка с маком",
  "bakery::пирожок с картошкой и грибами": "bakery::пирожок с картофелем и грибами",
  "salads::салат винегрет овощной": "salads::винегрет овощной",
  "mains::котлета куриная": "mains::куриная котлета",
  "mains::филе куриное тушеное с соусом бешамель": "mains::тушеное куриное филе с соусом бешамель",
  "soups::суп куриный с вермишелью": "soups::куриный суп с вермишелью",
  "soups::суп крем тыквенный": "soups::крем суп тыквенный",
  "salads::салат дальневосточный морская капуста": "salads::салат дальневосточный с морской капустой",
  "soups::суп пюре из чечевицы постный": "soups::постный суп пюре из чечевицы",
  "mains::голень куриная жареная": "mains::жареная куриная голень",
  "mains::филе куриное тушеное в сливочном соусе": "mains::тушеное куриное филе в сливочном соусе",
  "mains::курица с пекинкой в тайском стиле": "mains::курица в тайском стиле с пекинской капустой",
  "mains::филе минтая тушеное с овощами": "mains::тушеное филе минтая с овощами",
  "soups::суп фасолевый с мясом": "soups::фасолевый суп с мясом",
  "soups::суп грибной с перловкой и сметаной": "soups::грибной суп с перловкой и сметаной",
  "mains::филе куриное в панировке": "mains::куриное филе в панировке",
  "garnish::каша перловая с овощами": "garnish::перловая каша с овощами",
  "garnish::сотэ из кабачков": "garnish::соте из кабачков",
  "mains::печень куриная в сливочном соусе": "mains::куриная печень в сливочном соусе",
  "mains::филе индейки запеченное под сыром": "mains::запеченное филе индейки под сыром",
  "soups::суп гороховый с курицей": "soups::гороховый суп с курицей",
  "garnish::капуста тушеная": "garnish::тушеная капуста",
  "salads::ленивая мимоза с тунцом и оливками": "salads::салат ленивая мимоза с тунцом и оливками",
  "soups::суп фасолевый с курицей": "soups::фасолевый суп с курицей",
  "soups::суп лапша грибная": "soups::грибной суп лапша",
  "mains::филе куриное в яичном суфле с кунжутом": "mains::куриное филе в яичном суфле с кунжутом",
  "mains::зраза куриная с сыром и маслом": "mains::куриная зраза с сыром и маслом",
  "bakery::пирожок с капустой постный": "bakery::постный пирожок с капустой",
  "mains::котлеты домашние 1 шт": "mains::котлета домашняя",
  "mains::печень куриная жареная с луком": "mains::жареная куриная печень с луком",
  "soups::суп пюре овощной постный": "soups::постный овощной суп пюре",
  "mains::бедро куриное н к жареное": "mains::жареное куриное бедро на кости",
  "mains::филе куриное по китайски с кунжутом": "mains::куриное филе по китайски с кунжутом",
  "soups::суп харчо из говядины": "soups::харчо из говядины",
  "mains::печень говяжья жареная": "mains::жареная говяжья печень",
  "mains::котлета свиная с капустой": "mains::свиная котлета с капустой",
  "mains::филе куриное запеченное с помидором под сыром": "mains::запеченное куриное филе с помидором под сыром",
  "mains::курица с пекинкой в тайском стиле с арахисом": "mains::курица в тайском стиле с пекинской капустой и арахисом",
  "soups::бульон куриный с яйцом": "soups::куриный бульон с яйцом",
  "mains::филе минтая жареное": "mains::жареное филе минтая",
  "mains::филе трески жареное": "mains::жареное филе трески",
  "mains::тефтели мясные в соусе 2 шт": "mains::мясные тефтели 2 штуки в соусе",
  "mains::говядина тушеная с черносливом": "mains::тушеная говядина с черносливом",
  "soups::минестроне постный": "soups::постный минестроне",
  "mains::свинина запеченная с сыром и ветчиной": "mains::запеченная свинина с сыром и ветчиной",
  "soups::суп крем из овощей и грибов": "soups::крем суп из овощей и грибов",
  "mains::филе куриное по кавказски": "mains::куриное филе по кавказски",
  "salads::салат из свеклы с майонезом и чесноком": "salads::салат из свеклы с чесноком и майонезом",
  "soups::суп сибирский с говядиной и сливками": "soups::сибирский суп с говядиной и сливками",
  "mains::филе куриное гриль": "mains::куриное филе на гриле",
  "soups::суп 5 бобовых с копченностями": "soups::суп из пяти видов бобовых с копченостями",
  "mains::куриное филе с грибным жульеном": "mains::куриное филе с грибным жюльеном",
  "mains::печень куриная с запеченным картофелем": "mains::куриная печень с запеченным картофелем",
  "mains::свинина с пекинкой в тайском стиле": "mains::свинина в тайском стиле с пекинской капустой",
  "mains::баклажаны запеченные с сыром и помидором": "mains::запеченные баклажаны с сыром и помидором",
  "bakery::пирожок с черной смородиной постный": "bakery::постный пирожок с черной смородиной",
  "mains::баклажаны постные фаршированные грецким орехом": "mains::постные баклажаны фаршированные грецким орехом",
  "soups::суп пюре из батата и тыквы постный": "soups::постный суп пюре из батата и тыквы",
  "mains::индейка тушеная с овощами": "mains::тушеная индейка с овощами",
  "mains::свинина шея жареная": "mains::жареная свиная шея",
  "garnish::сотэ из овощей": "garnish::соте из овощей",
  "bakery::пирожок с картошкой и грибами постный": "bakery::постный пирожок с картофелем и грибами",
  "soups::суп рисовый с овощами": "soups::рисовый суп с овощами",
  "soups::суп крем из чечевицы": "soups::крем суп из чечевицы",
  "mains::шейка свиная жареная": "mains::жареная свиная шейка",
  "garnish::фасоль стручковая с овощами": "garnish::стручковая фасоль с овощами",
  "salads::салат из сельдерея с яблоком масло": "salads::салат из сельдерея с яблоком и маслом",
  "mains::филе индейки запеченное под сыром с помидором": "mains::запеченное филе индейки под сыром с помидором",
  "soups::суп овощной с курицей и сметаной": "soups::овощной суп с курицей и сметаной",
  "mains::баклажаны запеченые с сыром и помидором": "mains::запеченные баклажаны с сыром и помидором"
};
export function publishedDish(id){
  return printedIndex.get(id)||printedIndex.get(builtInNames[id]);
}

export function dishesFor(catalog,user){
  const dishes=new Map(),claimed=new Set();
  function add(scope,from,title,sub,rule){
    const id=scope+"::"+dictKey(title+" "+sub);
    if(!dishes.has(id))dishes.set(id,{id,scope,title,sub,group:catalog.sections[scope]||"Без категории",rules:[],mine:false});
    const dish=dishes.get(id);
    dish.rules.push({...rule,scope:scope==="*"?"":scope,from,title,sub,group:dish.group});
    if(rule.mine)dish.mine=true;
  }
  function addRules(map,mine){
    for(let [key,[title,sub,section]] of Object.entries(map)){
      const parts=key.split("::"),from=parts.at(-1);
      const scope=(parts.length>1?parts[0]:section)||"*";
      const id=scope+"::"+from;
      if(!mine&&(claimed.has(id)||claimed.has("*::"+from)))continue;
      sub=sub||"";
      if(!mine){
        title=menuTitle(title);
        const standard=publishedDish(id)||printedIndex.get(scope+"::"+dictKey(title+" "+sub));
        if(standard)({title,sub}=standard);
      }
      add(scope,from,title,sub,{key,mine});
      claimed.add(id);
    }
  }
  addRules(user.dishes,true);
  for(const [id,{title,sub}] of printedIndex){
    const [scope,from]=id.split("::");
    if(!claimed.has(id)&&!claimed.has("*::"+from)&&!dishes.has(id)){
      add(scope,from,title,sub,{key:id,mine:false});
      claimed.add(id);
    }
  }
  addRules(catalog.dishes,false);
  const order=categories.flatMap(([,scopes])=>scopes);
  const collator=new Intl.Collator("ru",{sensitivity:"base",numeric:true});
  return [...dishes.values()].sort((a,b)=>order.indexOf(a.scope)-order.indexOf(b.scope)||
    collator.compare(a.title,b.title)||collator.compare(a.sub,b.sub));
}

export function matchingDishes(all,query,onlyMine=false){
  const words=dictKey(query).split(" ");
  return all.filter(dish=>{
    if(onlyMine&&!dish.mine)return false;
    const haystack=dictKey([dish.title,dish.sub,dish.group,...dish.rules.map(r=>r.from)].join(" "));
    return words.every(w=>haystack.includes(w));
  });
}
