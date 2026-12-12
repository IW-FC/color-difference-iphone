const CACHE='color-iphone-v1';
const FILES=['./','./index.html','./style.css','./core.js','./worker.js','./image-input.js','./app.js','./manifest.webmanifest','./icon-192.png','./icon-512.png','./README.html','./selftest.html','./selftest.js','./selftest-vectors.js'];
// Static assets of the separate tone/ app for clients controlled by this scope.
FILES.push(...["./tone/","./tone/app.js","./tone/core.js","./tone/icon-192.png","./tone/icon-512.png","./tone/imaging.js","./tone/index.html","./tone/manifest.webmanifest","./tone/offline.js","./tone/sample.png","./tone/selftest-vectors.js","./tone/style.css","./tone/worker.js"]);
self.addEventListener('install',e=>e.waitUntil((async()=>{const c=await caches.open(CACHE);await c.addAll(FILES.map(p=>new Request(p,{cache:'reload',credentials:'omit'})));await self.skipWaiting();})()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
// After installation: cache only, no network fallback, no image or result uploads.
self.addEventListener('fetch',e=>{e.respondWith((async()=>{if(e.request.method!=='GET')return new Response('Blocked',{status:403});const u=new URL(e.request.url);if(u.origin!==self.location.origin)return new Response('Blocked',{status:403});const c=await caches.open(CACHE),r=await c.match(e.request,{ignoreSearch:false});return r||new Response('Offline resource not bundled',{status:404});})());});
