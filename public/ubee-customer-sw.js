/* UBee Driver V5.24.0 — Smooth Flow RC2｜測試候選；只同步快取版號，推播與進行中任務的更新保護均不變。 */
/* ============================================================
 * UBee Driver｜騎士端 Service Worker｜V5.24.0 TaskFlow Home A RC1.1 Completed Performance HF1 測試候選 2026-11-13
 * Release: emma2156-202610｜Four Tab Workbench V5.23.5.3
 * Version: emma2156-20261202-rider-v5240-integrated-stability-rc1-test
 *
 * Canonical responsibilities:
 * - V5.23.5.3 Unified My UI & Readability：僅同步 Rider UI 與快取版號，推播／深層連結契約不變。
 * - Rider PWA Cache / Update（同步 V5.21.0 Native My V2、V5.20.5 Production Hardening、V5.20.4 Production Reliability RC1、V5.20.3 Work Settings Interaction Hardening、V5.18.1 Profile Entry Hotfix、V5.18 Native Profile & Performance、V5.17 Rider Menu Native、V5.16 Native Compact Home 與靜默連線恢復；完整保留 V4.15.3 小U申請車主授權 Hotfix、V4.15.2 福利中心 UI Hotfix、V4.15.1 學習中心、V4.15 Native Quiz、V4.14.2 社群免密碼、V4.13 禁止本人自接、V4.12 縣市分區派單）
 * - Web Push / Notification Inbox Deep Link
 * - Presence 與既有背景通知能力
 * - API / 任務資料維持現行 Network 規則
 *
 * 歷史發版註解已收斂；目前 Rider 可見 UI 以 V5 Workbench / Native Shell 為準。
 * ============================================================ */
const UBEE_CACHE_VERSION = "ubee-rider-pwa-emma2156-20261202-rider-v5240-integrated-stability-rc1-test";
const UBEE_STATIC_CACHE = `${UBEE_CACHE_VERSION}-static`;
const UBEE_RUNTIME_CACHE = `${UBEE_CACHE_VERSION}-runtime`;

const UBEE_PRECACHE_URLS = [
  "/rider.html",
  "/rider-manifest.json",
  "/offline-rider.html",
  "/ubee-rider-icon-180.png",
  "/ubee-rider-icon-192.png",
  "/ubee-rider-icon-512.png",
  "/ubee-driver-preauth-brand-v1.png"
];

const UBEE_RIDER_STATIC_PATHS = new Set([
  "/rider-manifest.json",
  "/offline-rider.html",
  "/ubee-rider-icon-180.png",
  "/ubee-rider-icon-192.png",
  "/ubee-rider-icon-512.png",
  "/ubee-driver-preauth-brand-v1.png"
]);

function isUBeeRiderClientUrl(clientUrl) {
  try {
    const url = new URL(clientUrl);
    return (
      url.origin === self.location.origin &&
      (
        url.pathname === "/rider.html" ||
        url.pathname.endsWith("/rider.html")
      )
    );
  } catch (_) {
    return false;
  }
}

self.addEventListener("install", event => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(UBEE_STATIC_CACHE);

      await Promise.all(
        UBEE_PRECACHE_URLS.map(async url => {
          try {
            const request = new Request(url, {
              method: "GET",
              cache: "reload"
            });

            const response = await fetch(request);

            if (response && response.ok) {
              await cache.put(url, response.clone());
            }
          } catch (error) {
            console.warn(
              "UBee Rider precache skipped:",
              url,
              error
            );
          }
        })
      );

      // Four Tab Workbench V5.23.5.3：
      // 有舊版控制中的 Rider 視窗時先保持 waiting，不在進行中任務期間搶先切版。
      // rider.html 只會在沒有 active task 的安全狀態送 UBEE_SKIP_WAITING。
    })()
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();

      await Promise.all(
        cacheNames
          .filter(name => {
            const isUBeeRiderCache =
              name.startsWith("ubee-rider-pwa-") ||
              name.startsWith("ubee-rider-");

            return (
              isUBeeRiderCache &&
              name !== UBEE_STATIC_CACHE &&
              name !== UBEE_RUNTIME_CACHE
            );
          })
          .map(name => caches.delete(name))
      );

      await self.clients.claim();

      const riderClients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true
      });

      for (const client of riderClients) {
        try {
          if (isUBeeRiderClientUrl(client.url)) {
            client.postMessage({
              type: "UBEE_RIDER_SW_UPDATED",
              version: UBEE_CACHE_VERSION
            });
          }
        } catch (_) {}
      }
    })()
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;

  if (request.method !== "GET") {
    return;
  }

  const url = new URL(request.url);

  if (url.origin !== self.location.origin) {
    return;
  }

  const isRiderNavigation =
    (
      request.mode === "navigate" ||
      request.destination === "document"
    ) &&
    (
      url.pathname === "/rider.html" ||
      url.pathname === "/offline-rider.html"
    );

  const isRiderStaticAsset =
    UBEE_RIDER_STATIC_PATHS.has(url.pathname);

  if (!isRiderNavigation && !isRiderStaticAsset) {
    return;
  }

  // Rider HTML：Network First。
  // 背景 Presence / Session Restore 相關更新必須優先取得最新版 rider.html，
  // 網路真的不可用時才退回目前版本 Cache。
  if (isRiderNavigation) {
    event.respondWith(
      (async () => {
        try {
          const networkResponse = await fetch(
            request,
            { cache: "no-store" }
          );

          if (networkResponse && networkResponse.ok) {
            const cache =
              await caches.open(UBEE_RUNTIME_CACHE);

            if (url.pathname === "/rider.html") {
              try {
                await cache.put(
                  "/rider.html",
                  networkResponse.clone()
                );
              } catch (cacheError) {
                console.warn("UBee Rider HTML cache write skipped:", cacheError);
              }
            } else {
              try {
                await cache.put(
                  request,
                  networkResponse.clone()
                );
              } catch (cacheError) {
                console.warn("UBee Rider offline page cache write skipped:", cacheError);
              }
            }
          }

          return networkResponse;
        } catch (_) {
          return (
            (await caches.match(
              request,
              { ignoreSearch: true }
            )) ||
            (await caches.match(
              "/rider.html",
              { ignoreSearch: true }
            )) ||
            (await caches.match(
              "/offline-rider.html",
              { ignoreSearch: true }
            )) ||
            Response.error()
          );
        }
      })()
    );

    return;
  }

  // Manifest / Offline / Icon：Stale While Revalidate。
  // 只處理 Rider 白名單，不影響同網域其他 UBee 系統資源。
  event.respondWith(
    (async () => {
      const cachedResponse =
        await caches.match(
          request,
          { ignoreSearch: true }
        );

      const networkPromise =
        fetch(request, { cache: "no-cache" })
          .then(async response => {
            if (response && response.ok) {
              const cache =
                await caches.open(UBEE_RUNTIME_CACHE);

              try {
                await cache.put(
                  url.pathname,
                  response.clone()
                );
              } catch (cacheError) {
                console.warn("UBee Rider static cache write skipped:", cacheError);
              }
            }

            return response;
          })
          .catch(() => null);

      // 背景快取更新必須綁定事件生命週期，避免 SW 提早被終止。
      event.waitUntil(networkPromise.then(() => undefined));
      return (
        cachedResponse ||
        (await networkPromise) ||
        Response.error()
      );
    })()
  );
});

self.addEventListener("push", event => {
  let data = {};

  try {
    data =
      event.data
        ? event.data.json()
        : {};
  } catch (_) {
    data = {
      body:
        event.data
          ? event.data.text()
          : "UBee 有新的任務通知"
    };
  }

  try{const target=new URL(data.deepLink||data.url||'/rider.html',self.location.origin);if(target.origin===self.location.origin&&target.pathname==='/order.html')return;}catch(_){}
  const orderId =
    String(data.orderId || "")
      .trim()
      .toUpperCase();
  const notificationId = String(data.notificationId || "").trim();

  const fallbackUrl =
    notificationId
      ? `/rider.html?tab=notify&notificationId=${encodeURIComponent(notificationId)}&source=push`
      : orderId
        ? `/rider.html?orderId=${encodeURIComponent(orderId)}&tab=home&source=push`
        : "/rider.html?tab=notify&source=push";

  let targetUrl = fallbackUrl;

  try {
    const requestedUrl =
      new URL(
        data.deepLink ||
        data.url ||
        fallbackUrl,
        self.location.origin
      );

    if (
      requestedUrl.origin === self.location.origin &&
      requestedUrl.pathname === "/rider.html"
    ) {
      targetUrl =
        requestedUrl.pathname +
        requestedUrl.search +
        requestedUrl.hash;
    }
  } catch (_) {
    targetUrl = fallbackUrl;
  }

  const options = {
    body:
      data.body ||
      "有新的 UBee 跑腿任務等待你查看。",
    icon:
      data.icon ||
      "/ubee-rider-icon-192.png",
    badge:
      data.badge ||
      "/ubee-rider-icon-192.png",
    tag:
      data.tag ||
      (
        notificationId
          ? `ubee-inbox-${notificationId}`
          : orderId
            ? `ubee-order-${orderId}`
            : "ubee-rider"
      ),
    renotify: true,
    requireInteraction: Boolean(orderId),
    data: {
      orderId,
      notificationId,
      category:String(data.category || ""),
      url: targetUrl,
      type:
        data.type ||
        "UBEE_RIDER_PUSH",
      presenceChannel:
        "web_push"
    }
  };

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(
        data.title || "UBee 跑腿",
        options
      ),
      (orderId || notificationId) &&
      self.registration.setAppBadge
        ? self.registration.setAppBadge(1).catch(() => {})
        : Promise.resolve(),
      notificationId
        ? self.clients.matchAll({type:"window",includeUncontrolled:true}).then(list =>
            Promise.all(list.filter(client=>isUBeeRiderClientUrl(client.url)).map(client=>{
              try{client.postMessage({type:"UBEE_RIDER_INBOX_DIRTY",notificationId,orderId});}catch(_){}
              return Promise.resolve();
            }))
          ).catch(()=>{})
        : Promise.resolve()
    ])
  );
});

self.addEventListener("notificationclick", event => {
  event.notification.close();

  const data =
    event.notification.data || {};

  const orderId =
    String(data.orderId || "")
      .trim()
      .toUpperCase();
  const notificationId = String(data.notificationId || "").trim();

  const fallbackUrl =
    notificationId
      ? `/rider.html?tab=notify&notificationId=${encodeURIComponent(notificationId)}&source=push`
      : orderId
        ? `/rider.html?orderId=${encodeURIComponent(orderId)}&tab=home&source=push`
        : "/rider.html?tab=notify&source=push";

  let targetUrl;

  try {
    const requestedUrl =
      new URL(
        data.url || fallbackUrl,
        self.location.origin
      );

    if (
      requestedUrl.origin !== self.location.origin ||
      requestedUrl.pathname !== "/rider.html"
    ) {
      targetUrl =
        new URL(
          fallbackUrl,
          self.location.origin
        ).href;
    } else {
      targetUrl =
        requestedUrl.href;
    }
  } catch (_) {
    targetUrl =
      new URL(
        fallbackUrl,
        self.location.origin
      ).href;
  }

  event.waitUntil(
    (async () => {
      const windowClients =
        await clients.matchAll({
          type: "window",
          includeUncontrolled: true
        });

      const riderClient =
        windowClients.find(client =>
          isUBeeRiderClientUrl(client.url)
        );

      if (riderClient) {
        try {
          let activeClient =
            riderClient;

          if ("navigate" in riderClient) {
            const navigatedClient =
              await riderClient.navigate(
                targetUrl
              );

            if (navigatedClient) {
              activeClient =
                navigatedClient;
            }
          }

          if ("focus" in activeClient) {
            await activeClient.focus();
          }

          try {
            activeClient.postMessage(notificationId ? {
              type:"UBEE_OPEN_NOTIFICATION",
              notificationId,
              orderId,
              url:targetUrl
            } : {
              type:"UBEE_OPEN_ORDER",
              orderId,
              url:targetUrl
            });
          } catch (_) {}

          // V5.3：點開一則 Push 不代表所有通知都已讀；Badge 交由 Rider Inbox 依後端 unreadCount 同步。
          return;
        } catch (_) {}
      }

      if (clients.openWindow) {
        await clients.openWindow(
          targetUrl
        );
      }

      if (
        !notificationId &&
        self.registration.clearAppBadge
      ) {
        await self.registration.clearAppBadge().catch(() => {});
      }
    })()
  );
});

self.addEventListener("message", event => {
  const data =
    event.data || {};

  if (
    data.type === "UBEE_CLEAR_BADGE" &&
    self.registration.clearAppBadge
  ) {
    event.waitUntil(
      self.registration
        .clearAppBadge()
        .catch(() => {})
    );

    return;
  }

  if (
    data.type === "UBEE_SKIP_WAITING"
  ) {
    self.skipWaiting();
  }
});
