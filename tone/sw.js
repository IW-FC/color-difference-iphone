'use strict';
const CACHE='iro-tone-2.0.0';
const FILES=['./index.html','./style.css','./core.js','./worker.js','./imaging.js','./app.js',
  './offline.js','./selftest-vectors.js','./manifest.webmanifest','./icon-192.png','./icon-512.png','./sample.png'];
const urls=FILES.map(path=>new URL(path,self.registration.scope).href);
async function installFiles(){
  const cache=await caches.open(CACHE);
  await cache.addAll(urls.map(url=>new Request(url,{cache:'reload',credentials:'omit',redirect:'error'})));
}
self.addEventListener('install',e=>e.waitUntil(installFiles().then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  await self.clients.claim();
  for(const key of await caches.keys()){
    if(key.startsWith('iro-tone-') && key!==CACHE) await caches.delete(key);
  }
})()));
self.addEventListener('message',e=>{
  if(!e.ports[0] || !['check','repair'].includes(e.data))return;
  e.waitUntil((async()=>{
    try{
      if(e.data==='repair')await installFiles();
      const cache=await caches.open(CACHE);
      const keys=new Set((await cache.keys()).map(r=>r.url));
      e.ports[0].postMessage(urls.every(url=>keys.has(url))?CACHE:'');
    }catch{e.ports[0].postMessage('');}
  })());
});
self.addEventListener('fetch',e=>{
  // Only explicitly bundled resources. Never forward a request or its parameters.
  e.respondWith((async()=>{
    const url=new URL(e.request.url);
    if(e.request.method!=='GET'||url.origin!==self.location.origin)return new Response('Blocked',{status:403});
    const key=e.request.mode==='navigate' && url.pathname===new URL(self.registration.scope).pathname
      ? urls[0] : url.href;
    if(!urls.includes(key))return new Response('Blocked',{status:404});
    const cache=await caches.open(CACHE);
    return await cache.match(key)||new Response('保存が不完全です。回線を確認して保存し直してください。',{status:503,headers:{'Content-Type':'text/plain;charset=utf-8'}});
  })());
});
