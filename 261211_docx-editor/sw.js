// Assembly injects the complete immutable app-shell inventory and content digest.
const VERSION = '__TESTLAB_OFFLINE_VERSION__';
const ASSETS = /*__TESTLAB_OFFLINE_ASSETS__*/ [];
const PREFIX='testlab-docx-editor-shell-';
const CACHE=PREFIX+VERSION;
const scope=new URL(self.registration.scope);
const urls=ASSETS.map(path=>new URL(path,scope).href);
const allowed=new Set(urls);
self.addEventListener('install',event=>{
  if(!urls.length){event.waitUntil(Promise.reject(Error('Offline shell is not assembled')));return}
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(urls)));
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for(const key of await caches.keys())if(key.startsWith(PREFIX)&&key!==CACHE)await caches.delete(key);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  const r=event.request;if(r.method!=='GET')return;
  const u=new URL(r.url);
  if(u.origin!==scope.origin)return;
  u.search='';u.hash='';
  const key=r.mode==='navigate'&&(u.href===scope.href||u.href===new URL('index.html',scope).href)?new URL('index.html',scope).href:u.href;
  if(!allowed.has(key))return;
  event.respondWith((async()=>{const cache=await caches.open(CACHE);return await cache.match(key)||fetch(r)})());
});
