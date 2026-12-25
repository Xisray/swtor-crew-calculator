import { readdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const files = readdirSync("dist/assets").map((x) => "assets/" + x);
const version = createHash("sha256")
  .update(files.join("|"))
  .digest("hex")
  .slice(0, 16);
writeFileSync(
  "dist/offline.js",
  `
const base = self.registration.scope
const prefix="orbita-"+base+"-"
const key=prefix+"${version}"
const files=${JSON.stringify(files)}
self.addEventListener("install",event=>event.waitUntil((async()=>{
 const cache=await caches.open(key)
 await cache.addAll(["./",...files].map(x=>new Request(new URL(x,base),{cache:"reload"})))
 await self.skipWaiting()
})()))
self.addEventListener("activate",event=>event.waitUntil((async()=>{
 for(const old of await caches.keys())if(old.startsWith(prefix)&&old!==key)await caches.delete(old)
 await self.clients.claim()
})()))
self.addEventListener("fetch",event=>{
 const req=event.request
 if(req.method!=="GET"||!req.url.startsWith(base))return
 const file=req.url.slice(base.length).split("?")[0]
 if(file!==""&&file!=="index.html"&&!files.includes(file))return
 event.respondWith((async()=>{
 const cached=await (await caches.open(key)).match(new URL(file==="index.html"||file===""?"./":file,base))
 if(files.includes(file)&&cached)return cached
 try{const response=await fetch(req);if(response.ok||!cached)return response}catch(e){if(!cached)throw e}
 return cached
 })())
})`,
);
