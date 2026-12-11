import { getStore } from "@netlify/blobs";

const STORE_NAME = "nabd-alwatan-store";
const ADMIN_PIN = process.env.ADMIN_PIN || "2030";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function makeKey(prefix) {
  const ts = String(Date.now()).padStart(14, "0");
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}/${ts}-${rand}.json`;
}

async function collectState(store) {
  const [{ blobs: pledgeBlobs }, { blobs: postBlobs }] = await Promise.all([
    store.list({ prefix: "pledge/" }),
    store.list({ prefix: "post/" }),
  ]);

  // Sort newest first by timestamp-prefixed key
  const sortedPledges = [...pledgeBlobs].sort((a, b) => b.key.localeCompare(a.key));
  const sortedPosts = [...postBlobs].sort((a, b) => b.key.localeCompare(a.key));

  const recentPledges = await Promise.all(
    sortedPledges.slice(0, 10).map((b) => store.get(b.key, { type: "json" }).catch(() => null))
  );

  // Read up to 60 latest posts for wall & type counts, keeping each post's blobKey for admin deletion
  const loadedPosts = (
    await Promise.all(
      sortedPosts.slice(0, 60).map(async (b) => {
        const doc = await store.get(b.key, { type: "json" }).catch(() => null);
        return doc ? { ...doc, blobKey: b.key } : null;
      })
    )
  ).filter(Boolean);

  let iCount = 0;
  let mCount = 0;
  for (const post of loadedPosts) {
    if (post.type === "img") iCount += 1;
    else mCount += 1;
  }

  // If there are more than 60 posts, count remaining via metadata or fallback
  const counts = {
    p: pledgeBlobs.length,
    i: iCount,
    m: mCount,
  };

  const tickerEvents = [];
  for (const p of recentPledges.filter(Boolean)) {
    tickerEvents.push({ ts: p.ts || 0, text: `🔴 ${p.name} وقّعت وثيقة العهد 📜` });
  }
  for (const post of loadedPosts.slice(0, 10)) {
    const icon = post.type === "img" ? "شاركت لقطة ولاء 📸" : "كتبت رسالة فخر ✉️";
    tickerEvents.push({ ts: post.ts || 0, text: `🔴 ${post.name} ${icon}` });
  }
  tickerEvents.sort((a, b) => b.ts - a.ts);

  const ticker =
    tickerEvents.length > 0
      ? tickerEvents.slice(0, 12).map((e) => e.text)
      : [
          "🇸🇦 مرحباً بكم في مبادرة نبض الوطن · الحدود الشمالية · تعليم رفحاء",
          "✨ شاركي في المهام الثلاث لتظهر مشاركتكِ مباشرة في الجدارية والعداد",
        ];

  return { counts, wall: loadedPosts, ticker };
}

export default async (req) => {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/(\.netlify\/functions\/api|api)/, "") || "/";
  const store = getStore(STORE_NAME);

  // GET /api/info -> live counts, wall, ticker
  if (req.method === "GET" && path === "/info") {
    const data = await collectState(store);
    return json(data);
  }

  // GET /api/media?key=media/... -> serve uploaded photo from Blobs
  if (req.method === "GET" && path === "/media") {
    const key = url.searchParams.get("key") || "";
    if (!key.startsWith("media/")) {
      return new Response("Invalid key", { status: 400 });
    }
    const entry = await store.getWithMetadata(key, { type: "arrayBuffer" });
    if (!entry) return new Response("Not found", { status: 404 });
    return new Response(entry.data, {
      headers: {
        "Content-Type": entry.metadata?.contentType || "image/jpeg",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  }

  // POST /api/sign -> record a new pledge
  if (req.method === "POST" && path === "/sign") {
    const body = await req.json().catch(() => ({}));
    const name = String(body.name || "").trim().slice(0, 50);
    if (!name) return json({ error: "الاسم مطلوب" }, 400);

    await store.setJSON(makeKey("pledge"), { name, ts: Date.now() });
    const data = await collectState(store);
    return json(data, 201);
  }

  // POST /api/post -> record a new wall message or photo
  if (req.method === "POST" && path === "/post") {
    const body = await req.json().catch(() => ({}));
    const name = String(body.name || "").trim().slice(0, 45);
    const role = String(body.role || "طالبة").trim().slice(0, 20);
    const type = body.type === "img" ? "img" : "msg";
    const text = String(body.text || "").trim().slice(0, 240);

    if (!name) return json({ error: "الاسم مطلوب" }, 400);

    let mediaSrc = "";
    if (type === "img") {
      const rawSrc = String(body.src || "");
      const match = rawSrc.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (!match) return json({ error: "صيغة الصورة غير صالحة" }, 400);
      const mime = match[1];
      const buf = Buffer.from(match[2], "base64");
      const mediaKey = `media/${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      await store.set(mediaKey, buf, { metadata: { contentType: mime } });
      mediaSrc = `/api/media?key=${encodeURIComponent(mediaKey)}`;
    } else if (!text) {
      return json({ error: "نص الرسالة مطلوب" }, 400);
    }

    await store.setJSON(makeKey("post"), {
      id: Date.now(),
      type,
      name,
      role,
      text: text || "لقطة ولاء وفخر للوطن 🇸🇦",
      ...(mediaSrc ? { src: mediaSrc } : {}),
      ts: Date.now(),
    });

    const data = await collectState(store);
    return json(data, 201);
  }

  // POST /api/admin/delete -> delete a specific wall post (and its media blob if any)
  if (req.method === "POST" && path === "/admin/delete") {
    const body = await req.json().catch(() => ({}));
    const pin = String(req.headers.get("x-admin-pin") || body.pin || "");
    if (pin !== ADMIN_PIN) return json({ error: "رمز الإدارة غير صحيح" }, 403);

    const key = String(body.blobKey || "");
    if (!key.startsWith("post/")) return json({ error: "مفتاح غير صالح" }, 400);

    const existing = await store.get(key, { type: "json" }).catch(() => null);
    if (existing && existing.src && existing.src.includes("key=media/")) {
      const mKey = decodeURIComponent(existing.src.split("key=")[1] || "");
      if (mKey.startsWith("media/")) await store.delete(mKey).catch(() => {});
    }
    await store.delete(key);

    const data = await collectState(store);
    return json(data, 200);
  }

  // POST /api/admin/reset -> reset all pledges, posts, and media to 0
  if (req.method === "POST" && path === "/admin/reset") {
    const body = await req.json().catch(() => ({}));
    const pin = String(req.headers.get("x-admin-pin") || body.pin || "");
    if (pin !== ADMIN_PIN) return json({ error: "رمز الإدارة غير صحيح" }, 403);

    const [{ blobs: pledges }, { blobs: posts }, { blobs: media }] = await Promise.all([
      store.list({ prefix: "pledge/" }),
      store.list({ prefix: "post/" }),
      store.list({ prefix: "media/" }),
    ]);
    await Promise.all([
      ...pledges.map((b) => store.delete(b.key)),
      ...posts.map((b) => store.delete(b.key)),
      ...media.map((b) => store.delete(b.key)),
    ]);

    const data = await collectState(store);
    return json(data, 200);
  }

  return json({ error: "Not found" }, 404);
};
