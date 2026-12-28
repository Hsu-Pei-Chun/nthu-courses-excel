// Cloudflare Worker：清大開放課程 JSON 的 CORS proxy。
//
// 為什麼存在：清大 server 沒給 Access-Control-Allow-Origin，
// 瀏覽器直接 fetch 會被 CORS 擋；免費公開 proxy 又會截斷大檔。
//
// 為什麼不在使用者按下時才抓：Cloudflare 向清大抓檔偶爾會慢到幾乎停住（實測 6 分鐘不到 1 MB）。
// 所以由排程每小時抓好存進 KV，使用者一律拿存好的；抓失敗就沿用上一份。
//
// 使用者：全校課程 Excel 下載頁、nthu-syllabus-search 的課程異動申請單。
// 部署方式請看 DEPLOY.md。

const UPSTREAM = 'https://www.ccxp.nthu.edu.tw/ccxp/INQUIRE/JH/OPENDATA/open_course_data.json';
const KEY = 'open_course_data.json';
const ATTEMPTS = 3;
const TIMEOUT_MS = 60_000;  // 正常約 6 秒；含讀完內容的時間，才擋得住「有回應但傳到一半停住」

// 抓一次完整檔案；清大說檔案沒變（304）時回傳 null
async function download(env, etag) {
  const response = await fetch(env.UPSTREAM ?? UPSTREAM, {
    headers: etag ? { 'If-None-Match': etag } : {},
    // 不走 Cloudflare 快取：否則重試會接到同一個卡住的傳輸
    cache: 'no-store',
    signal: AbortSignal.timeout(Number(env.TIMEOUT_MS ?? TIMEOUT_MS)),
  });
  if (response.status === 304) return null;
  if (!response.ok) throw new Error(`清大回應 ${response.status}`);
  const body = await response.arrayBuffer();
  // 免費方案每次只有 10ms CPU，不解析整份 JSON，只確認是頭尾完整、非空的陣列
  const text = part => new TextDecoder().decode(part).trim();
  if (!/^\[\s*\{/.test(text(body.slice(0, 64))) || !/\}\s*\]$/.test(text(body.slice(-64)))) {
    throw new Error(`內容不是完整的課程資料（${body.byteLength} bytes）`);
  }
  return {
    body,
    metadata: {
      etag: response.headers.get('ETag'),
      lastModified: response.headers.get('Last-Modified'),
    },
  };
}

async function refresh(env) {
  const saved = await env.COURSES.getWithMetadata(KEY, 'stream');
  await saved.value?.cancel();
  let error;
  for (let i = 0; i < ATTEMPTS; i++) {
    try {
      const fresh = await download(env, saved.metadata?.etag);
      if (fresh) await env.COURSES.put(KEY, fresh.body, { metadata: fresh.metadata });
      return;
    } catch (e) {
      error = e;
      console.error(`第 ${i + 1} 次抓取失敗：${e.message}`);
    }
  }
  throw error;  // 讓這次排程在 Cloudflare 顯示為失敗；KV 裡的上一份不受影響
}

function reply(body, metadata) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'public, max-age=600',
  };
  if (metadata?.lastModified) headers['Last-Modified'] = metadata.lastModified;
  return new Response(body, { headers });
}

export default {
  async scheduled(_event, env) {
    await refresh(env);
  },

  async fetch(_request, env, ctx) {
    const saved = await env.COURSES.getWithMetadata(KEY, { type: 'stream', cacheTtl: 300 });
    if (saved.value) return reply(saved.value, saved.metadata);

    // 只有剛部署、排程還沒跑過時會走到這裡
    try {
      const fresh = await download(env);
      ctx.waitUntil(env.COURSES.put(KEY, fresh.body, { metadata: fresh.metadata }));
      return reply(fresh.body, fresh.metadata);
    } catch (e) {
      console.error(`抓取失敗：${e.message}`);
      return new Response('無法取得課程資料', {
        status: 502,
        headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' },
      });
    }
  },
};
