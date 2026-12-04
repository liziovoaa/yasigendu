const CACHE='yasigendu-voice-v1',base=self.registration.scope;
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
 const req=event.request;if(req.method!=='GET'||!req.url.startsWith(base))return;
 const path=req.url.slice(base.length);
 // Keep the live application updateable; only use the shell snapshot when offline.
 if(req.mode==='navigate'||/^(?:natural\.js|offline-pack\.js|[^/]+\.js)(?:\?|$)/.test(path)){
   event.respondWith(fetch(req).catch(async()=>{
     const key=req.mode==='navigate'?new URL(path.split('?')[0]==='yasigendu.html'?'yasigendu.html':'index.html',base):req;
     return await (await caches.open(CACHE)).match(key)||Response.error();
   }));return;
 }
 if(path.startsWith('kokoro/'))event.respondWith((async()=>{
   return await (await caches.open(CACHE)).match(req)||fetch(req);
 })());
});
