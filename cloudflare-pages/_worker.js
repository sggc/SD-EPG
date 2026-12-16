/**
 * Cloudflare Pages 高级模式 Worker
 * 把 sggc.zz.cd 的请求反向代理到 GitHub Pages 源站，并用边缘缓存加速。
 *
 * 源站：https://sggc.github.io/SD-EPG/
 * 入口：https://sggc.zz.cd/  （CNAME -> sdepg.pages.dev）
 *
 * 缓存策略：
 * - EPG 与仪表盘数据边缘缓存 5 分钟，静态资源 1 小时，HTML 2 分钟；
 * - 过期后先向源站发条件请求（If-None-Match / If-Modified-Since）：
 *   源站内容没变（304）就只刷新时间戳，不重新下载几 MB 的文件；
 *   源站内容变了（200）就换用新文件并更新边缘缓存；
 * - 条件请求 4 秒内没结果或源站异常时，退回旧缓存（STALE），避免播放器等待或报错；
 * - 边缘副本保留 30 天，确保总有可用的旧内容兜底。
 *
 * 这样 EPG 每天凌晨更新后，最多几分钟内所有边缘节点就会拿到新文件，
 * 而源站流量只有文件真正变化或部署时的那一次。
 */
const UPSTREAM_ORIGIN = 'https://sggc.github.io';
const UPSTREAM_BASE = '/SD-EPG';
const CANONICAL_ORIGIN = 'https://sggc.zz.cd';
const CACHE_RETENTION = 2592000; // 30 天：边缘保留旧副本的时长
const EPG_TTL = 300;             // EPG 节目单：5 分钟
const LOG_TTL = 300;             // 仪表盘数据：5 分钟
const REVALIDATE_TIMEOUT = 4000; // 条件校验最长等待 4 秒

const STRIP_REQUEST_HEADERS = new Set([
  'host', 'connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'upgrade',
  'cf-connecting-ip', 'cf-connecting-ipv6', 'cf-ipcountry', 'cf-ray', 'cf-visitor', 'cf-worker',
  'cf-ew-via', 'x-forwarded-for', 'x-forwarded-proto', 'x-forwarded-host', 'x-real-ip', 'cdn-loop',
  'accept-encoding',
]);

function isEpgPath(pathname) {
  return /^\/epg(?:\/|$)/i.test(pathname);
}

function isLogPath(pathname) {
  return /^\/log(?:\/|$)/i.test(pathname);
}

function edgeTtl(pathname) {
  if (isEpgPath(pathname)) return EPG_TTL;
  if (isLogPath(pathname)) return LOG_TTL;
  if (/\.(?:js|css|json|txt|png|jpe?g|gif|svg|ico|webp|woff2?|m3u8?|xml)$/i.test(pathname)) return 3600;
  return 120; // HTML：2 分钟
}

function browserTtl(pathname) {
  if (isEpgPath(pathname)) return 60;
  if (isLogPath(pathname)) return 60;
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
    headers.delete('range');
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

/** 把 200 响应包装成可长期保留的边缘缓存副本（带存入时间戳，保留 ETag/Last-Modified 供后续校验） */
function toCacheableResponse(upstreamResp) {
  const headers = new Headers(upstreamResp.headers);
  headers.delete('expires');
  headers.delete('age');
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

/**
 * 用条件请求（ETag / Last-Modified）校验旧缓存是否仍有效。
 * 304：内容未变，只刷新缓存时间戳（不传输文件正文）
 * 200：内容已更新，替换缓存
 * 其他/超时/网络错误：返回 null，由调用方退回旧缓存
 */
async function revalidate(url, baseHeaders, cacheKey, cache, cachedCopy) {
  const headers = new Headers(baseHeaders);
  const etag = cachedCopy.headers.get('etag');
  const lastModified = cachedCopy.headers.get('last-modified');
  if (etag) headers.set('if-none-match', etag);
  else if (lastModified) headers.set('if-modified-since', lastModified);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REVALIDATE_TIMEOUT);
  try {
    const resp = await fetch(upstreamUrlFor(url), {
      method: 'GET',
      headers,
      redirect: 'manual',
      signal: controller.signal,
    });

    if (resp.status === 304) {
      const refreshed = toCacheableResponse(cachedCopy);
      const client = toClientResponse(refreshed.clone(), url.pathname, 'REVALIDATED');
      await cache.put(cacheKey, refreshed);
      return client;
    }

    if (resp.status === 200) {
      const cacheCopy = toCacheableResponse(resp);
      const client = toClientResponse(cacheCopy.clone(), url.pathname, 'REFRESHED');
      await cache.put(cacheKey, cacheCopy);
      return client;
    }

    return null;
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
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

        // 已过新鲜期：尝试条件校验；成功则用新内容/刷新后的缓存响应，失败则退回旧缓存
        const revalidated = await revalidate(url, buildUpstreamHeaders(request, true), cacheKey, cache, hit.clone());
        if (revalidated) return revalidated;

        return toClientResponse(hit, url.pathname, 'STALE');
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
