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
