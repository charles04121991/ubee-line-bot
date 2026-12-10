/* iUBee Customer V1.8.0 RC4 — Production Reliability & Lifecycle Integrity | Customer SW HF2 (test candidate)
 * Standalone customer worker. Compatible with /order.html and current backend push payloads.
 * No order/draft/API persistence, no rider cache or subscription operations, no forced reload.
 */
'use strict';
const CUSTOMER_RELEASE = '20261210-customer-v1-8-0-rc4-reliability-candidate';
const CACHE_PREFIX = 'ubee-customer-sw-isolated-';
const ICON_CACHE = `${CACHE_PREFIX}${CUSTOMER_RELEASE}-hf2-icons`;
const ORDER_PATH = '/order.html';
const ICON = '/ubee-customer-icon-192.png';
const ICONS = new Set([ICON, '/ubee-customer-icon-512.png']);
const ORIGIN = self.location.origin;
const SCOPED = new URL(self.registration.scope).origin === ORIGIN && new URL(self.registration.scope).pathname === ORDER_PATH;
function customerUrl(value) {
  try {
    const u = new URL(value, ORIGIN);
    return u.origin === ORIGIN && u.pathname === ORDER_PATH && !u.username && !u.password ? u : null;
  } catch (_) { return null; }
}
function cleanId(value, max) {
  return typeof value === 'string' && value.length <= max && /^[A-Za-z0-9_-]+$/.test(value) ? value : '';
}
function pushRoute(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const requested = customerUrl(data.deepLink || data.url || '');
  const inbox = data.type === 'UBEE_CUSTOMER_INBOX';
  const progress = !data.type && typeof data.tag === 'string' && data.tag.startsWith('ubee-customer-') && !!data.status;
  if ((!inbox && !progress) || !requested) return null;
  const orderId = cleanId(data.orderId, 80).toUpperCase();
  const notificationId = cleanId(data.notificationId, 200);
  const linkOrder = cleanId(requested.searchParams.get('orderId'), 80).toUpperCase();
  if (orderId && linkOrder === orderId) {
    return {kind:'order', orderId, notificationId, url:`${ORDER_PATH}?source=push&orderId=${encodeURIComponent(orderId)}`};
  }
  if (inbox && notificationId && requested.searchParams.get('notificationId') === notificationId && requested.searchParams.get('action') === 'notifications') {
    return {kind:'notification', orderId:'', notificationId, url:`${ORDER_PATH}?action=notifications&notificationId=${encodeURIComponent(notificationId)}&source=push`};
  }
  return null;
}
function clickRoute(data) {
  if (!data || data.worker !== 'UBEE_CUSTOMER_SW') return null;
  const orderId = cleanId(data.orderId, 80).toUpperCase();
  const notificationId = cleanId(data.notificationId, 200);
  if (data.kind === 'order' && orderId) return {kind:'order',orderId,notificationId,url:`${ORDER_PATH}?source=push&orderId=${encodeURIComponent(orderId)}`};
  if (data.kind === 'notification' && notificationId) return {kind:'notification',orderId:'',notificationId,url:`${ORDER_PATH}?action=notifications&notificationId=${encodeURIComponent(notificationId)}&source=push`};
  return null;
}
function offlineResponse() {
  return new Response('<!doctype html><html lang="zh-TW"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="theme-color" content="#ffffff"><title>iUBee｜連線中斷</title><style>body{font:17px system-ui,sans-serif;padding:28px;line-height:1.7;color:#111}a{color:#111}</style><h1>目前無法連線</h1><p>請確認網路連線後再開啟 iUBee。此頁無法建立訂單、估價或確認任務。</p><p>若剛才已送出訂單，請恢復連線後先查看訂單狀態，避免重複下單。</p><a href="/order.html">重新開啟 iUBee</a></html>', {status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
}
// No skipWaiting or clients.claim: the browser activates updates after old clients close.
self.addEventListener('activate', event => {
  if (!SCOPED) return;
  event.waitUntil((async () => {
    try {
      const names = await caches.keys();
      await Promise.all(names.filter(n => n.startsWith(CACHE_PREFIX) && n !== ICON_CACHE).map(n => caches.delete(n)));
    } catch (_) { /* cleanup failure does not prevent activation */ }
  })());
});
self.addEventListener('fetch', event => {
  if (!SCOPED) return;
  const request = event.request;
  if (request.method !== 'GET') return;
  const u = new URL(request.url);
  if (u.origin !== ORIGIN) return;
  if (u.pathname === ORDER_PATH && (request.mode === 'navigate' || request.destination === 'document')) {
    event.respondWith(fetch(request, {cache:'no-store'}).catch(() => offlineResponse()));
    return;
  }
  if (!ICONS.has(u.pathname) || request.destination !== 'image') return;
  event.respondWith((async () => {
    try {
      const response = await fetch(request, {cache:'no-cache'});
      if (response.ok && !response.redirected && /^image\/png(?:\s*;|$)/i.test(response.headers.get('content-type') || '')) {
        try { const c = await caches.open(ICON_CACHE); await c.put(request, response.clone()); } catch (_) {}
      }
      return response;
    } catch (_) {
      try { const c = await caches.open(ICON_CACHE); return (await c.match(request)) || Response.error(); } catch (_) { return Response.error(); }
    }
  })());
});
self.addEventListener('push', event => {
  let data;
  try { data = event.data?.json(); } catch (_) { return; }
  const route = pushRoute(data);
  if (!route) return;
  // A legacy root registration may still receive an existing customer subscription.
  const title = typeof data.title === 'string' && data.title.trim() ? data.title.trim().replace(/(^|[^A-Za-z0-9_./@-])UBee(?=$|[^A-Za-z0-9_./@-])/g,'$1iUBee').slice(0,160) : (route.kind === 'order' ? 'iUBee 任務通知' : 'iUBee 跑腿');
  const body = route.kind === 'order' ? '你的 iUBee 任務有新的進度，請開啟用戶端查看。' : '你有一則新的 iUBee 通知，請開啟用戶端查看。';
  const tag = typeof data.tag === 'string' && /^ubee-customer-[A-Za-z0-9_-]{1,240}$/.test(data.tag) ? data.tag : (route.kind === 'notification' ? `ubee-customer-inbox-${route.notificationId}` : `ubee-customer-${route.orderId}-${cleanId(data.status,60) || route.notificationId || 'update'}`);
  event.waitUntil((async () => {
    await self.registration.showNotification(title, {body,icon:ICON+'?v=20261209-iubee-brand-v4',badge:ICON+'?v=20261209-iubee-brand-v4',tag,renotify:false,data:{worker:'UBEE_CUSTOMER_SW',...route}});
    if (SCOPED && typeof self.registration.setAppBadge === 'function') {
      try { await self.registration.setAppBadge(); } catch (_) {}
    }
  })());
});
// C213: URL equality alone is insufficient for a SPA. Reuse only a client that
// confirms the requested view is safe. Otherwise open a new client, never navigate a draft.
function clientAcceptsRoute(client,route){
  if(typeof MessageChannel!=='function')return Promise.resolve(false);
  return new Promise(resolve=>{
    let channel;try{channel=new MessageChannel();}catch(_){resolve(false);return;}
    let settled=false,timer;
    const done=accepted=>{if(settled)return;settled=true;clearTimeout(timer);try{channel.port1.close();channel.port2.close();}catch(_){}resolve(accepted===true);};
    timer=setTimeout(()=>done(false),700);
    channel.port1.onmessage=event=>done(event.data?.accepted===true);
    channel.port1.onmessageerror=()=>done(false);
    try{client.postMessage({type:route.kind==='order'?'UBEE_CUSTOMER_OPEN_ORDER':'UBEE_CUSTOMER_OPEN_NOTIFICATION',orderId:route.orderId,notificationId:route.notificationId,url:route.url},[channel.port2]);}catch(_){done(false);}
  });
}
self.addEventListener('notificationclick', event => {
  const route = clickRoute(event.notification.data);
  if (!route) return;
  event.notification.close();
  event.waitUntil((async () => {
    const target = new URL(route.url, ORIGIN).href;
    let windows=[];try{windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});}catch(_){}
    const matching=windows.find(c=>customerUrl(c.url)?.href===target);
    if(matching && await clientAcceptsRoute(matching,route)){
      try{await matching.focus();return;}catch(_){}
    }
    if(typeof self.clients.openWindow==='function')await self.clients.openWindow(target);
  })());
});
self.addEventListener('message', event => {
  if (!SCOPED || !customerUrl(event.source?.url)) return;
  if (event.data?.type === 'UBEE_CUSTOMER_CLEAR_BADGE' && typeof self.registration.clearAppBadge === 'function') {
    event.waitUntil(Promise.resolve().then(() => self.registration.clearAppBadge()).catch(() => {}));
  }
  // Ignore UBEE_SKIP_WAITING and all rider / unknown commands.
});
