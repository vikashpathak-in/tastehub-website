const CACHE_NAME='tastehub-pwa-v2';
const APP_SHELL=['./','./index.html','./manifest.json','./icons/tastehub-192.svg','./icons/tastehub-512.svg'];
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE_NAME).then(cache=>cache.addAll(APP_SHELL)));});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('tastehub-pwa-')&&k!==CACHE_NAME).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('message',event=>{if(event.data==='SKIP_WAITING')self.skipWaiting();});
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);
 if(req.method!=='GET'||url.origin!==self.location.origin)return;
 if(/firebase|firestore|identitytoolkit|googleapis|\.json($|\?)/i.test(url.href)&&!url.pathname.endsWith('/manifest.json'))return;
 if(req.mode==='navigate'){
  event.respondWith(fetch(req).then(res=>{if(res&&res.ok)caches.open(CACHE_NAME).then(c=>c.put(req,res.clone()));return res;}).catch(async()=>await caches.match(req)||await caches.match('./index.html')));
  return;
 }
 if(/\.(?:css|js|png|jpg|jpeg|webp|svg|woff2?|ttf|ico)$/i.test(url.pathname)){
  event.respondWith(caches.match(req).then(cached=>{const network=fetch(req).then(res=>{if(res&&res.ok)caches.open(CACHE_NAME).then(c=>c.put(req,res.clone()));return res;}).catch(()=>cached);return cached||network;}));
 }
});
