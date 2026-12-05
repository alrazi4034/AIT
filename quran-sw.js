const C='quran-app-v1';
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.add('quran.html')));self.skipWaiting()});
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
/* network first so updates show at once; cached copy when offline */
self.addEventListener('fetch',e=>{if(e.request.mode!=='navigate')return;
e.respondWith(fetch(e.request).then(r=>{if(r.ok){const x=r.clone();caches.open(C).then(c=>c.put('quran.html',x))}return r}).catch(()=>caches.match('quran.html')))});
