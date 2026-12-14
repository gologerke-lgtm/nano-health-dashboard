const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { HealthDashboard } = require("../src/dashboard");

const execFileAsync = promisify(execFile);

test("HealthDashboard aggregates live UP and DOWN services via /api/fleet and renders HTML", async () => {
  const liveSvc = http.createServer((req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ status: "healthy" }));
  });
  await new Promise((r) => liveSvc.listen(0, r));
  const livePort = liveSvc.address().port;

  const dash = new HealthDashboard({
    port: 0,
    timeoutMs: 250,
    services: [
      { name: "svc-up", url: "http://127.0.0.1:" + livePort + "/health" },
      { name: "svc-down", url: "http://127.0.0" }
    ]
  });
  const addr = await dash.start();
  const base = "http://127.0.0.1:" + addr.port;

  const fleetRes = await fetch(base + "/api/fleet");
  assert.equal(fleetRes.status, 200);
  const fleet = await fleetRes.json();
  assert.equal(fleet.totalCount, 2);
  assert.equal(fleet.upCount, 1);
  assert.equal(fleet.downCount, 1);
  assert.equal(fleet.services[0].up, true);
  assert.equal(fleet.services[1].up, false);

  const htmlRes = await fetch(base + "/");
  assert.equal(htmlRes.status, 200);
  assert.match(await htmlRes.text(), /nano-health-dashboard/);

  await dash.stop();
  liveSvc.closeAllConnections?.();
  await new Promise((r) => liveSvc.close(r));
});

test("CLI --help exits 0 and prints usage", async () => {
  const { stdout } = await execFileAsync(process.execPath, ["bin/cli.js", "--help"], { encoding: "utf8" });
  assert.match(stdout, /Usage: nano-dashboard/);
});
