const C='quran-app-v10',F=['quran.html','quran-data.json'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(F)));self.skipWaiting()});
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
/* network first so updates show at once; cached copy when offline */
self.addEventListener('fetch',e=>{const n=e.request.mode==='navigate'?'quran.html':F.find(f=>new URL(e.request.url).pathname.endsWith('/'+f));if(!n)return;
e.respondWith(fetch(e.request).then(r=>{if(r.ok){const x=r.clone();caches.open(C).then(c=>c.put(n,x))}return r}).catch(()=>caches.match(n)))});
