"use strict";

const http = require("node:http");
const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const webpush = require("web-push");

const ROOT = __dirname;
const MAX_BODY_BYTES = 8 * 1024;
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

function readEnvFile() {
  const envPath = path.join(ROOT, ".env");
  return fs.readFile(envPath, "utf8").then((content) => {
    for (const line of content.split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (match && process.env[match[1]] === undefined) {
        process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, "$2");
      }
    }
  }).catch((error) => {
    if (error.code !== "ENOENT") throw error;
  });
}

function sendJson(response, status, payload, headers = {}) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...headers
  });
  response.end(JSON.stringify(payload));
}

async function readJson(request) {
  const declaredSize = Number(request.headers["content-length"] || 0);
  if (declaredSize > MAX_BODY_BYTES) {
    request.resume();
    const error = new Error("Data yang dikirim terlalu besar.");
    error.statusCode = 413;
    throw error;
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      const error = new Error("Data yang dikirim terlalu besar.");
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }

  try {
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error();
    return body;
  } catch {
    const error = new Error("Format data tidak valid.");
    error.statusCode = 400;
    throw error;
  }
}

function secureEquals(left, right) {
  const first = Buffer.from(String(left));
  const second = Buffer.from(String(right));
  return first.length === second.length && crypto.timingSafeEqual(first, second);
}

function createServer(options = {}) {
  const dataDir = path.resolve(options.dataDir || process.env.DATA_DIR || path.join(ROOT, "data"));
  const responsesFile = path.join(dataDir, "responses.jsonl");
  const subscriptionsFile = path.join(dataDir, "push-subscriptions.json");
  const adminPassword = options.adminPassword || process.env.ADMIN_PASSWORD || "";
  const isProduction = options.isProduction ?? process.env.NODE_ENV === "production";
  const vapidPublicKey = options.vapidPublicKey || process.env.VAPID_PUBLIC_KEY || "";
  const vapidPrivateKey = options.vapidPrivateKey || process.env.VAPID_PRIVATE_KEY || "";
  const vapidConfigured = Boolean(vapidPublicKey && vapidPrivateKey);
  if (Boolean(vapidPublicKey) !== Boolean(vapidPrivateKey)) {
    throw new Error("VAPID_PUBLIC_KEY dan VAPID_PRIVATE_KEY harus diatur berpasangan.");
  }
  if (vapidConfigured) {
    webpush.setVapidDetails(
      options.vapidSubject || process.env.VAPID_SUBJECT || "mailto:admin@example.com",
      vapidPublicKey,
      vapidPrivateKey
    );
  }
  const pushSender = options.pushSender || ((subscription, payload) =>
    webpush.sendNotification(subscription, payload, { TTL: 60 }));
  const sessions = new Map();
  const rateLimits = new Map();
  let writeQueue = Promise.resolve();
  let subscriptionQueue = Promise.resolve();

  function isRateLimited(key, max, intervalMs) {
    const now = Date.now();
    const recent = (rateLimits.get(key) || []).filter((time) => now - time < intervalMs);
    if (recent.length >= max) {
      rateLimits.set(key, recent);
      return true;
    }
    recent.push(now);
    rateLimits.set(key, recent);
    return false;
  }

  function getSession(request) {
    const cookieHeader = request.headers.cookie || "";
    const match = cookieHeader.match(/(?:^|;\s*)invite_session=([a-f0-9]+)/);
    if (!match) return false;
    const expiresAt = sessions.get(match[1]);
    if (!expiresAt || expiresAt <= Date.now()) {
      sessions.delete(match[1]);
      return false;
    }
    return match[1];
  }

  async function saveResponse(record) {
    await fs.mkdir(dataDir, { recursive: true });
    const write = writeQueue.then(() => fs.appendFile(responsesFile, `${JSON.stringify(record)}\n`, "utf8"));
    writeQueue = write.catch((error) => {
      console.error("Gagal menyimpan RSVP:", error);
    });
    await write;
  }

  async function loadResponses() {
    let content;
    try {
      content = await fs.readFile(responsesFile, "utf8");
    } catch (error) {
      if (error.code === "ENOENT") return [];
      throw error;
    }
    return content.split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line)).reverse();
  }

  async function loadSubscriptions() {
    try {
      const content = await fs.readFile(subscriptionsFile, "utf8");
      const subscriptions = JSON.parse(content);
      if (!Array.isArray(subscriptions)) throw new Error("Format push subscription tidak valid.");
      return subscriptions;
    } catch (error) {
      if (error.code === "ENOENT") return [];
      throw error;
    }
  }

  async function updateSubscriptions(update) {
    const operation = subscriptionQueue.then(async () => {
      const subscriptions = await loadSubscriptions();
      const next = update(subscriptions);
      await fs.mkdir(dataDir, { recursive: true });
      const temporaryFile = `${subscriptionsFile}.${crypto.randomUUID()}.tmp`;
      await fs.writeFile(temporaryFile, JSON.stringify(next), { encoding: "utf8", mode: 0o600 });
      await fs.rename(temporaryFile, subscriptionsFile);
      return next;
    });
    subscriptionQueue = operation.catch((error) => {
      console.error("Gagal menyimpan langganan notifikasi:", error);
    });
    return operation;
  }

  async function notifyOwners() {
    if (!vapidConfigured) return;
    const subscriptions = await loadSubscriptions();
    if (subscriptions.length === 0) return;

    const payload = JSON.stringify({
      title: "Ada jawaban baru 🌷",
      body: "Seseorang sudah menjawab undangan hari jadimu. Ketuk untuk melihat rekapan.",
      url: "./admin.html"
    });
    const results = await Promise.allSettled(
      subscriptions.map((subscription) => pushSender(subscription, payload))
    );
    const expiredEndpoints = new Set();
    results.forEach((result, index) => {
      if (result.status === "rejected") {
        const statusCode = result.reason && (result.reason.statusCode || result.reason.status);
        if (statusCode === 404 || statusCode === 410) {
          expiredEndpoints.add(subscriptions[index].endpoint);
        } else {
          console.error("Gagal mengirim notifikasi push:", result.reason && result.reason.message);
        }
      }
    });
    if (expiredEndpoints.size > 0) {
      await updateSubscriptions((current) =>
        current.filter((subscription) => !expiredEndpoints.has(subscription.endpoint))
      );
    }
  }

  async function handleApi(request, response, pathname) {
    const ip = request.socket.remoteAddress || "unknown";

    if (request.method === "POST" && pathname === "/api/rsvp") {
      if (isRateLimited(`rsvp:${ip}`, 10, 10 * 60 * 1000)) {
        return sendJson(response, 429, { error: "Terlalu banyak percobaan. Coba lagi nanti, ya." });
      }
      const body = await readJson(request);
      const name = typeof body.name === "string" ? body.name.trim().replace(/\s+/g, " ") : "";
      const message = typeof body.message === "string" ? body.message.trim() : "";
      if (name.length < 2 || name.length > 60) {
        return sendJson(response, 400, { error: "Nama harus berisi 2 sampai 60 karakter." });
      }
      if (body.answer !== "yes" && body.answer !== "no") {
        return sendJson(response, 400, { error: "Pilih salah satu jawaban yang tersedia." });
      }
      if (message.length > 400) {
        return sendJson(response, 400, { error: "Pesan maksimal 400 karakter." });
      }

      const record = {
        id: crypto.randomUUID(),
        name,
        answer: body.answer,
        message,
        createdAt: new Date().toISOString()
      };
      await saveResponse(record);
      void notifyOwners().catch((error) => {
        console.error("Gagal memproses notifikasi pemilik:", error.message);
      });
      return sendJson(response, 201, {
        message: record.answer === "yes"
          ? "Yay! Jawabanmu sudah tersimpan. Kita rayakan hari jadi kita bersama! 🌷"
          : "Terima kasih sudah menjawab dengan jujur. Jawabanmu sudah tersimpan. 🌼"
      });
    }

    if (request.method === "POST" && pathname === "/api/admin/login") {
      if (isRateLimited(`login:${ip}`, 8, 15 * 60 * 1000)) {
        return sendJson(response, 429, { error: "Terlalu banyak percobaan masuk. Coba lagi nanti." });
      }
      if (adminPassword.length < 12) {
        return sendJson(response, 503, { error: "Atur ADMIN_PASSWORD (minimal 12 karakter) di file .env terlebih dahulu." });
      }
      const body = await readJson(request);
      if (typeof body.password !== "string" || !secureEquals(body.password, adminPassword)) {
        return sendJson(response, 401, { error: "Password tidak cocok." });
      }
      const token = crypto.randomBytes(32).toString("hex");
      sessions.set(token, Date.now() + SESSION_TTL_MS);
      const secure = isProduction ? "; Secure" : "";
      return sendJson(response, 200, { message: "Berhasil masuk." }, {
        "Set-Cookie": `invite_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL_MS / 1000}${secure}`
      });
    }

    if (request.method === "POST" && pathname === "/api/admin/logout") {
      const token = getSession(request);
      if (token) sessions.delete(token);
      return sendJson(response, 200, { message: "Kamu sudah keluar." }, {
        "Set-Cookie": "invite_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0"
      });
    }

    if (request.method === "GET" && pathname === "/api/admin/responses") {
      if (!getSession(request)) return sendJson(response, 401, { error: "Silakan masuk terlebih dahulu." });
      return sendJson(response, 200, { responses: await loadResponses() });
    }

    if (request.method === "GET" && pathname === "/api/admin/push/config") {
      if (!getSession(request)) return sendJson(response, 401, { error: "Silakan masuk terlebih dahulu." });
      const subscriptions = await loadSubscriptions();
      return sendJson(response, 200, {
        configured: vapidConfigured,
        publicKey: vapidConfigured ? vapidPublicKey : null,
        deviceCount: subscriptions.length
      });
    }

    if (request.method === "POST" && pathname === "/api/admin/push/subscribe") {
      if (!getSession(request)) return sendJson(response, 401, { error: "Silakan masuk terlebih dahulu." });
      if (!vapidConfigured) {
        return sendJson(response, 503, { error: "Kunci VAPID belum diatur di konfigurasi server." });
      }

      const body = await readJson(request);
      const endpoint = typeof body.endpoint === "string" ? body.endpoint : "";
      const keys = body.keys;
      let endpointUrl;
      try {
        endpointUrl = new URL(endpoint);
      } catch {
        return sendJson(response, 400, { error: "Alamat langganan notifikasi tidak valid." });
      }
      if (
        endpoint.length > 2048 ||
        endpointUrl.protocol !== "https:" ||
        !keys ||
        typeof keys.p256dh !== "string" ||
        typeof keys.auth !== "string" ||
        keys.p256dh.length > 256 ||
        keys.auth.length > 256
      ) {
        return sendJson(response, 400, { error: "Data langganan notifikasi tidak valid." });
      }

      const subscription = {
        endpoint,
        keys: { p256dh: keys.p256dh, auth: keys.auth }
      };
      await updateSubscriptions((current) => [
        ...current.filter((item) => item.endpoint !== endpoint),
        subscription
      ]);
      return sendJson(response, 201, { message: "Notifikasi di perangkat ini sudah diaktifkan." });
    }

    if (request.method === "POST" && pathname === "/api/admin/push/unsubscribe") {
      if (!getSession(request)) return sendJson(response, 401, { error: "Silakan masuk terlebih dahulu." });
      const body = await readJson(request);
      if (typeof body.endpoint !== "string") {
        return sendJson(response, 400, { error: "Alamat langganan notifikasi tidak valid." });
      }
      await updateSubscriptions((current) =>
        current.filter((item) => item.endpoint !== body.endpoint)
      );
      return sendJson(response, 200, { message: "Notifikasi di perangkat ini sudah dimatikan." });
    }

    return false;
  }

  return http.createServer(async (request, response) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    response.setHeader("X-Frame-Options", "DENY");
    response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");

    try {
      const pathname = new URL(request.url, "http://localhost").pathname;
      if (request.method === "GET" && pathname === "/api/health") {
        return sendJson(response, 200, { backend: true, pushConfigured: vapidConfigured });
      }
      if (pathname.startsWith("/api/")) {
        const handled = await handleApi(request, response, pathname);
        if (handled !== false) return;
        return sendJson(response, 404, { error: "Endpoint tidak ditemukan." });
      }

      if (request.method !== "GET" && request.method !== "HEAD") {
        return sendJson(response, 405, { error: "Metode tidak diizinkan." }, { Allow: "GET, HEAD" });
      }

      const staticFiles = {
        "/": { file: "index.html", type: "text/html; charset=utf-8" },
        "/index.html": { file: "index.html", type: "text/html; charset=utf-8" },
        "/web.html": { file: "web.html", type: "text/html; charset=utf-8" },
        "/admin": { file: "admin.html", type: "text/html; charset=utf-8" },
        "/admin.html": { file: "admin.html", type: "text/html; charset=utf-8" },
        "/sw.js": { file: "sw.js", type: "application/javascript; charset=utf-8" },
        "/manifest.webmanifest": { file: "manifest.webmanifest", type: "application/manifest+json; charset=utf-8" },
        "/flower.svg": { file: "flower.svg", type: "image/svg+xml" }
      };
      const file = staticFiles[pathname];
      if (!file) return sendJson(response, 404, { error: "Halaman tidak ditemukan." });

      const content = await fs.readFile(path.join(ROOT, file.file));
      response.writeHead(200, {
        "Content-Type": file.type,
        "Cache-Control": "no-cache"
      });
      response.end(request.method === "HEAD" ? undefined : content);
    } catch (error) {
      console.error("Permintaan gagal:", error);
      if (response.headersSent) return response.destroy();
      const status = Number.isInteger(error.statusCode) ? error.statusCode : 500;
      sendJson(response, status, {
        error: status === 500 ? "Terjadi kesalahan di server. Coba lagi nanti." : error.message
      });
    }
  });
}

if (require.main === module) {
  readEnvFile().then(() => {
    const port = Number(process.env.PORT || 3000);
    const server = createServer();
    server.listen(port, "0.0.0.0", () => {
      console.log(`Undangan hari jadi aktif di http://localhost:${port}`);
      console.log(`Dashboard pemilik: http://localhost:${port}/admin`);
    });
  }).catch((error) => {
    console.error("Gagal membaca konfigurasi server:", error);
    process.exitCode = 1;
  });
}

module.exports = { createServer };
