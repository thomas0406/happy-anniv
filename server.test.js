"use strict";

const { test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { createServer } = require("./server");
const webpush = require("web-push");

const ADMIN_PASSWORD = "rahasia-admin-untuk-test";
let server;
let dataDir;
let baseUrl;
let vapidKeys;
let sentNotifications;

beforeEach(async () => {
  dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "undangan-rsvp-"));
  vapidKeys = webpush.generateVAPIDKeys();
  sentNotifications = [];
  server = createServer({
    dataDir,
    adminPassword: ADMIN_PASSWORD,
    vapidPublicKey: vapidKeys.publicKey,
    vapidPrivateKey: vapidKeys.privateKey,
    pushSender: async (_subscription, payload) => sentNotifications.push(JSON.parse(payload))
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterEach(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  await fs.rm(dataDir, { recursive: true, force: true });
});

test("RSVP tersimpan dan rekapan hanya dapat dibuka setelah login admin", async () => {
  const publicRead = await fetch(`${baseUrl}/api/admin/responses`);
  assert.equal(publicRead.status, 401);

  const submission = await fetch(`${baseUrl}/api/rsvp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "  Bunga   Hati ", answer: "yes", message: "Sampai ketemu!" })
  });
  assert.equal(submission.status, 201);

  const login = await fetch(`${baseUrl}/api/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password: ADMIN_PASSWORD })
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const dashboard = await fetch(`${baseUrl}/api/admin/responses`, { headers: { Cookie: cookie } });
  const result = await dashboard.json();

  assert.equal(dashboard.status, 200);
  assert.equal(result.responses.length, 1);
  assert.equal(result.responses[0].name, "Bunga Hati");
  assert.equal(result.responses[0].answer, "yes");
  assert.equal(result.responses[0].message, "Sampai ketemu!");
});

test("RSVP menolak nama kosong dan jawaban yang tidak dikenal", async () => {
  for (const body of [
    { name: " ", answer: "yes" },
    { name: "Nama", answer: "maybe" }
  ]) {
    const response = await fetch(`${baseUrl}/api/rsvp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    assert.equal(response.status, 400);
  }
});

test("GitHub Pages assets use relative paths and Node reports backend availability", async () => {
  const health = await fetch(`${baseUrl}/api/health`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { backend: true, pushConfigured: true });

  const page = await fetch(`${baseUrl}/web.html`);
  const html = await page.text();
  assert.equal(page.status, 200);
  assert.match(html, /href="\.\/manifest\.webmanifest"/);
  assert.match(html, /fetch\("\.\/api\/health"/);
  assert.match(html, /fetch\("\.\/api\/rsvp"/);
  assert.match(html, /GitHub Pages hanya menampilkan undangan/);
});

test("dashboard dapat mengikat perangkat dan push dikirim setelah RSVP baru", async () => {
  const protectedConfig = await fetch(`${baseUrl}/api/admin/push/config`);
  assert.equal(protectedConfig.status, 401);

  const login = await fetch(`${baseUrl}/api/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password: ADMIN_PASSWORD })
  });
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const subscription = {
    endpoint: "https://push.example.com/subscription/device-1",
    keys: { p256dh: "B".repeat(88), auth: "C".repeat(24) }
  };
  const subscribed = await fetch(`${baseUrl}/api/admin/push/subscribe`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify(subscription)
  });
  assert.equal(subscribed.status, 201);

  const submission = await fetch(`${baseUrl}/api/rsvp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Pengunjung", answer: "yes" })
  });
  assert.equal(submission.status, 201);

  for (let attempt = 0; attempt < 30 && sentNotifications.length === 0; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.equal(sentNotifications.length, 1);
  assert.equal(sentNotifications[0].title, "Ada jawaban baru 🌷");
  assert.equal(sentNotifications[0].url, "./admin.html");

  const config = await fetch(`${baseUrl}/api/admin/push/config`, { headers: { Cookie: cookie } });
  const result = await config.json();
  assert.equal(result.configured, true);
  assert.equal(result.publicKey, vapidKeys.publicKey);
  assert.equal(result.deviceCount, 1);
});
