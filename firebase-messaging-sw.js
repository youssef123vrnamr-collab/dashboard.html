self.addEventListener("install",()=>self.skipWaiting());
self.addEventListener("activate",e=>e.waitUntil(self.clients.claim()));
self.addEventListener("push",e=>e.waitUntil((async()=>{
  let d={};try{d=e.data.json().data||{}}catch{}
  const wins=await self.clients.matchAll({type:"window",includeUncontrolled:true});
  if(wins.some(w=>w.visibilityState==="visible"))return;
  const old=await self.registration.getNotifications({tag:"chat"});
  const n=old.reduce((s,x)=>s+(x.data?.n||1),0)+1;
  const who=d.title||"LANSA Tech";
  await self.registration.showNotification(n>1?`${who} • ${n} رسائل جديدة`:`${who} • رسالة جديدة`,{icon:d.icon,body:d.body||"رسالة جديدة",tag:"chat",renotify:true,dir:"auto",data:{n}});
  try{await self.navigator.setAppBadge?.(n)}catch{}
})()));
self.addEventListener("notificationclick",e=>{e.notification.close();e.waitUntil((async()=>{
  const w=(await self.clients.matchAll({type:"window",includeUncontrolled:true}))[0];
  return w?w.focus():self.clients.openWindow("/");
})())});
