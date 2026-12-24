const version="5a3927406c2983ca",files=["archive.html","assets/Black-BVhT7mL1.svg","assets/demo-Be2cY5z0.js","assets/demo-qGq81vOz.css","assets/importer-DFMdzPrJ.js","assets/jost-cyrillic-wght-normal-CjwCQKo9.woff2","assets/jost-latin-wght-normal-ObQm3Zd1.woff2","assets/jsQR-SLEJaQZz.js","assets/main-0_28jhyY.css","assets/main-BEmMApvV.js","assets/styles-qSelRQZj.css","assets/styles-y5-SlU-J.js","demo.html","design/headings/addons.png","design/headings/bakery.png","design/headings/coffee.png","design/headings/drinks.png","design/headings/extras.png","design/headings/garnish.png","design/headings/hearty.png","design/headings/mains.png","design/headings/pancakes.png","design/headings/porridge.png","design/headings/quick.png","design/headings/salads.png","design/headings/soups.png","design/holiday-breakfast-extra.webp","design/holiday-breakfast-footer.png","design/holiday-breakfast-header.png","design/holiday-breakfast-photos.webp","design/holiday-lunch-extra.webp","design/holiday-lunch-footer.png","design/holiday-lunch-header.png","design/holiday-lunch-photos.webp","design/manifest.json","design/regular-breakfast-footer.png","design/regular-breakfast-header.png","design/regular-breakfast-photos.webp","design/regular-lunch-extra.webp","design/regular-lunch-footer.png","design/regular-lunch-header.png","design/regular-lunch-photos.webp","favicon.svg","fonts/inter-LICENSE.txt","fonts/jost-LICENSE.txt","index.html","jsqr-LICENSE.txt","wordmark.svg"];
// Только файлы сборки. Не кэшируем API, Excel и адреса с параметрами.
const prefix='champion-menu:'+self.registration.scope+':',name=prefix+version;
const abs=p=>new URL(p,self.registration.scope).href;
const assets=new Set(files.map(abs));
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const cache=await caches.open(name);
  await cache.addAll([...assets].map(url=>new Request(url,{cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith(prefix)&&key!==name)await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  const url=new URL(e.request.url);
  url.hash='';
  const path=url.href===self.registration.scope?abs('index.html'):url.href;
  if(!assets.has(path))return;
  e.respondWith((async()=>{
    const cache=await caches.open(name);
    const hit=await cache.match(path);
    if(hit&&path.includes('/assets/'))return hit;
    try{
      const response=await fetch(e.request);
      return !response.ok&&hit?hit:response;
    }catch(err){if(hit)return hit;throw err}
  })());
});
