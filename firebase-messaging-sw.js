self.addEventListener("install",()=>self.skipWaiting());
self.addEventListener("activate",e=>e.waitUntil(self.clients.claim()));
// قص الصورة دايرة زي الشات
async function round(url){
  if(!url)return;
  try{
    const r=await fetch(url);if(!r.ok)return;
    const img=await createImageBitmap(await r.blob()),s=Math.min(img.width,img.height);
    const c=new OffscreenCanvas(192,192),g=c.getContext("2d");
    g.beginPath();g.arc(96,96,96,0,Math.PI*2);g.clip();
    g.drawImage(img,(img.width-s)/2,(img.height-s)/2,s,s,0,0,192,192);
    const b=await c.convertToBlob({type:"image/png"});
    return await new Promise(ok=>{const f=new FileReader();f.onload=()=>ok(f.result);f.onerror=()=>ok(url);f.readAsDataURL(b)});
  }catch{return url}
}
self.addEventListener("push",e=>e.waitUntil((async()=>{
  let d={};try{d=e.data.json().data||{}}catch{}
  const wins=await self.clients.matchAll({type:"window",includeUncontrolled:true});
  if(wins.some(w=>w.visibilityState==="visible"))return;
  const old=await self.registration.getNotifications({tag:"chat"});
  const n=old.reduce((s,x)=>s+(x.data?.n||1),0)+1;
  const who=d.title||"LANSA Tech";
  await self.registration.showNotification(n>1?`${who} • ${n} رسائل جديدة`:`${who} • رسالة جديدة`,{icon:await round(d.icon),body:d.body||"رسالة جديدة",tag:"chat",renotify:true,dir:"auto",data:{n}});
  try{await self.navigator.setAppBadge?.(n)}catch{}
})()));
self.addEventListener("notificationclick",e=>{e.notification.close();e.waitUntil((async()=>{
  const w=(await self.clients.matchAll({type:"window",includeUncontrolled:true}))[0];
  return w?w.focus():self.clients.openWindow("/");
})())});
