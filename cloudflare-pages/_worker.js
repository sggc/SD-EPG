/**
 * Cloudflare Pages 高级模式 Worker
 * 把 sggc.zz.cd 的请求反向代理到 GitHub Pages 源站，并用边缘缓存加速。
 *
 * 源站：https://sggc.github.io/SD-EPG/
 * 入口：https://sggc.zz.cd/  （CNAME -> sdepg.pages.dev）
 *
 * 缓存策略：
 * - 软过期（edgeTtl）内直接命中边缘缓存；
 * - 超过软过期后，先返回旧的缓存内容（STALE），同时在后台异步回源刷新（stale-while-revalidate），
 *   这样播放器不会因为等待 GitHub 回源而超时；
 * - 边缘副本保留 30 天，确保总有可用的旧内容兜底。
 */
const UPSTREAM_ORIGIN = 'https://sggc.github.io';
const UPSTREAM_BASE = '/SD-EPG';
const CANONICAL_ORIGIN = 'https://sggc.zz.cd';
const CACHE_RETENTION = 2592000; // 30 天：边缘保留旧副本的时长

const STRIP_REQUEST_HEADERS = new Set([
  'host', 'connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'upgrade',
  'cf-connecting-ip', 'cf-connecting-ipv6', 'cf-ipcountry', 'cf-ray', 'cf-visitor', 'cf-worker',
  'cf-ew-via', 'x-forwarded-for', 'x-forwarded-proto', 'x-forwarded-host', 'x-real-ip', 'cdn-loop',
  'accept-encoding',
]);

function edgeTtl(pathname) {
  if (pathname.startsWith('/epg/')) return 21600; // EPG 节目单：6 小时
  if (pathname.startsWith('/log/')) return 600;   // 仪表盘数据：10 分钟
  if (/\.(?:js|css|json|txt|png|jpe?g|gif|svg|ico|webp|woff2?|m3u8?|xml)$/i.test(pathname)) return 3600;
  return 120; // HTML：2 分钟
}

function browserTtl(pathname) {
  if (pathname.startsWith('/epg/')) return 1800;
  if (pathname.startsWith('/log/')) return 60;
  return 600;
}

function upstreamUrlFor(url) {
  return UPSTREAM_ORIGIN + UPSTREAM_BASE + url.pathname + url.search;
}

function buildUpstreamHeaders(request, forCache) {
  const headers = new Headers();
  for (const [key, value] of request.headers) {
    if (!STRIP_REQUEST_HEADERS.has(key.toLowerCase())) headers.set(key, value);
  }
  if (forCache) {
    headers.delete('if-none-match');
    headers.delete('if-modified-since');
  }
  return headers;
}

function rewriteLocation(location, requestOrigin) {
  let path = location;
  const base = UPSTREAM_ORIGIN + UPSTREAM_BASE;
  if (location.startsWith(base)) {
    path = location.slice(base.length) || '/';
  } else if (location.startsWith(UPSTREAM_BASE + '/')) {
    path = location.slice(UPSTREAM_BASE.length);
  } else if (location.startsWith('/') && !location.startsWith('//')) {
    // 已经是相对根路径
  } else {
    return location; // 外部地址，原样返回
  }
  return requestOrigin + path;
}

function makeRedirectResponse(upstreamResp, requestOrigin) {
  const loc = upstreamResp.headers.get('location');
  if (!loc) return upstreamResp;
  const outHeaders = new Headers(upstreamResp.headers);
  outHeaders.set('location', rewriteLocation(loc, requestOrigin));
  outHeaders.delete('content-length');
  return new Response(null, { status: upstreamResp.status, statusText: upstreamResp.statusText, headers: outHeaders });
}

/** 把上游 200 响应包装成可长期保留的边缘缓存副本（带存入时间戳） */
function toCacheableResponse(upstreamResp) {
  const headers = new Headers(upstreamResp.headers);
  headers.delete('expires');
  headers.delete('etag');
  headers.delete('content-length');
  headers.set('Cache-Control', `public, max-age=${CACHE_RETENTION}`);
  headers.set('X-EPG-Stored-At', String(Math.floor(Date.now() / 1000)));
  return new Response(upstreamResp.body, { status: 200, statusText: upstreamResp.statusText, headers });
}

/** 给客户端的响应：恢复较短的缓存时间，避免浏览器缓存过久 */
function toClientResponse(cachedResp, pathname, state) {
  const headers = new Headers(cachedResp.headers);
  headers.delete('X-EPG-Stored-At');
  headers.set('Cache-Control', `public, max-age=${browserTtl(pathname)}, s-maxage=${edgeTtl(pathname)}`);
  headers.set('X-EPG-Cache', state);
  return new Response(cachedResp.body, { status: cachedResp.status, statusText: cachedResp.statusText, headers });
}

async function refreshInBackground(url, requestHeaders, cacheKey, cache) {
  try {
    const resp = await fetch(upstreamUrlFor(url), { method: 'GET', headers: requestHeaders, redirect: 'manual' });
    if (resp.status !== 200) return;
    await cache.put(cacheKey, toCacheableResponse(resp));
  } catch (_) {
    // 后台刷新失败则保留旧缓存，下次命中再重试
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const method = request.method;
    const hasRange = request.headers.has('range');
    const cacheable = method === 'GET' && !hasRange;
    const cache = caches.default;
    const cacheKey = new Request(CANONICAL_ORIGIN + url.pathname + url.search, { method: 'GET' });

    if (cacheable) {
      const hit = await cache.match(cacheKey);
      if (hit) {
        const storedAt = Number(hit.headers.get('X-EPG-Stored-At') || 0);
        const age = Math.floor(Date.now() / 1000) - storedAt;
        if (storedAt > 0 && age <= edgeTtl(url.pathname)) {
          return toClientResponse(hit, url.pathname, 'HIT');
        }
        // 过期或版本切换：先返回旧内容，后台再刷新
        const stale = toClientResponse(hit, url.pathname, 'STALE');
        ctx.waitUntil(refreshInBackground(url, buildUpstreamHeaders(request, true), cacheKey, cache));
        return stale;
      }
    }

    let upstreamResp;
    try {
      upstreamResp = await fetch(upstreamUrlFor(url), {
        method,
        headers: buildUpstreamHeaders(request, cacheable),
        body: method === 'GET' || method === 'HEAD' ? undefined : request.body,
        redirect: 'manual',
      });
    } catch (err) {
      return new Response('Upstream fetch failed: ' + (err && err.message ? err.message : err), {
        status: 502,
        headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
      });
    }

    if (upstreamResp.status >= 300 && upstreamResp.status < 400) {
      return makeRedirectResponse(upstreamResp, url.origin);
    }

    if (cacheable && upstreamResp.status === 200) {
      const cacheCopy = toCacheableResponse(upstreamResp);
      const clientCopy = toClientResponse(cacheCopy.clone(), url.pathname, 'MISS');
      ctx.waitUntil(cache.put(cacheKey, cacheCopy).catch(() => {}));
      return clientCopy;
    }

    return upstreamResp;
  },
};
