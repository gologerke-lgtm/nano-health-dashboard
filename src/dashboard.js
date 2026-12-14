const http = require("node:http");
const https = require("node:https");

const HOST = "http://127.0.0.1:";
const DEFAULT_SERVICES = [
  { name: "nano-pulse-monitor", url: HOST + "3000/health" },
  { name: "nano-uptime-probe", url: HOST + "8070/health" },
  { name: "nano-chaos-proxy", url: HOST + "8080/_chaos/stats" },
  { name: "nano-webhook-relay", url: HOST + "8090/health" },
  { name: "nano-rate-limit", url: HOST + "8100/_ratelimit/stats" },
  { name: "nano-circuit", url: HOST + "8110/_circuit/stats" },
  { name: "nano-worker-pool", url: HOST + "8120/_pool/stats" },
  { name: "nano-cron", url: HOST + "8130/jobs" },
  { name: "nano-kv-cache", url: HOST + "8140/_kv/stats" },
  { name: "nano-event-bus", url: HOST + "8150/_bus/stats" },
  { name: "nano-log-shipper", url: HOST + "8160/_shipper/stats" },
  { name: "nano-config-vault", url: HOST + "8170/health" },
  { name: "nano-jwt", url: HOST + "8180/health" },
  { name: "nano-router", url: HOST + "8190/health" }
];

function probeService(service, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const start = Date.now();
    let parsed;
    try {
      parsed = new URL(service.url);
    } catch (err) {
      resolve({
        name: service.name,
        url: service.url,
        up: false,
        statusCode: 0,
        latencyMs: 0,
        error: "Invalid URL",
        data: null
      });
      return;
    }

    const transport = parsed.protocol === "https:" ? https : http;
    const req = transport.get({
      hostname: parsed.hostname,
      port: parsed.port || (parsed.protocol === "https:" ? 443 : 80),
      path: parsed.pathname + parsed.search,
      timeout: timeoutMs
    }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        const latencyMs = Date.now() - start;
        const raw = Buffer.concat(chunks).toString("utf8");
        let data = null;
        try { data = JSON.parse(raw); } catch { data = raw.slice(0, 200); }
        const code = res.statusCode || 0;
        resolve({
          name: service.name,
          url: service.url,
          up: code >= 200 && code < 300,
          statusCode: code,
          latencyMs,
          error: code >= 200 && code < 300 ? null : "HTTP " + code,
          data
        });
      });
    });

    req.on("timeout", () => req.destroy(new Error("Timeout after " + timeoutMs + "ms")));
    req.on("error", (err) => {
      resolve({
        name: service.name,
        url: service.url,
        up: false,
        statusCode: 0,
        latencyMs: Date.now() - start,
        error: err.code || err.message,
        data: null
      });
    });
  });
}

function renderHtml() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>nano-health-dashboard</title>
  <style>
    body { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; background: #0d1117; color: #e6edf3; margin: 0; padding: 24px; }
    header { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #30363d; padding-bottom: 16px; margin-bottom: 20px; }
    h1 { font-size: 20px; margin: 0; color: #58a6ff; }
    .summary { display: flex; gap: 16px; font-size: 14px; }
    .pill { padding: 4px 10px; border-radius: 999px; background: #161b22; border: 1px solid #30363d; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 14px; }
    .card { background: #161b22; border: 1px solid #30363d; border-radius: 8px; padding: 14px; }
    .card.up { border-left: 4px solid #3fb950; }
    .card.down { border-left: 4px solid #f85149; opacity: 0.85; }
    .top { display: flex; justify-content: space-between; font-weight: bold; margin-bottom: 6px; }
    .badge-up { color: #3fb950; }
    .badge-down { color: #f85149; }
    .meta { font-size: 12px; color: #8b949e; margin-bottom: 8px; }
    pre { margin: 0; font-size: 11px; background: #0d1117; padding: 8px; border-radius: 4px; overflow-x: auto; max-height: 90px; }
  </style>
</head>
<body>
  <header>
    <h1>nano-health-dashboard</h1>
    <div class="summary" id="summary">Loading fleet...</div>
  </header>
  <div class="grid" id="grid"></div>
  <script>
    async function refresh() {
      const res = await fetch("/api/fleet");
      const fleet = await res.json();
      document.getElementById("summary").innerHTML =
        '<span class="pill">UP: ' + fleet.upCount + ' / ' + fleet.totalCount + '</span>' +
        '<span class="pill">Updated: ' + new Date(fleet.checkedAt).toLocaleTimeString() + '</span>';
      document.getElementById("grid").innerHTML = fleet.services.map(function (s) {
        const cls = s.up ? "card up" : "card down";
        const badge = s.up ? '<span class="badge-up">UP (' + s.latencyMs + 'ms)</span>' : '<span class="badge-down">DOWN (' + (s.error || "offline") + ')</span>';
        const body = s.data ? JSON.stringify(s.data, null, 2) : (s.error || "No response");
        return '<div class="' + cls + '"><div class="top"><span>' + s.name + '</span>' + badge + '</div><div class="meta">' + s.url + '</div><pre>' + body + '</pre></div>';
      }).join("");
    }
    refresh();
    setInterval(refresh, 3000);
  </script>
</body>
</html>`;
}

class HealthDashboard {
  constructor(opts = {}) {
    this.port = Number(opts.port ?? 8200);
    this.timeoutMs = Number(opts.timeoutMs ?? 1500);
    this.services = Array.isArray(opts.services) && opts.services.length > 0
      ? opts.services
      : DEFAULT_SERVICES;
    this.server = http.createServer((req, res) => this.#handle(req, res));
  }

  async checkFleet() {
    const results = await Promise.all(this.services.map((s) => probeService(s, this.timeoutMs)));
    const upCount = results.filter((r) => r.up).length;
    return {
      checkedAt: new Date().toISOString(),
      totalCount: results.length,
      upCount,
      downCount: results.length - upCount,
      services: results
    };
  }

  async #handle(req, res) {
    if (req.url === "/health" && req.method === "GET") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ status: "ok", trackedServices: this.services.length }));
      return;
    }

    if (req.url === "/api/fleet" && req.method === "GET") {
      const report = await this.checkFleet();
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(report, null, 2));
      return;
    }

    if ((req.url === "/" || req.url === "/index.html") && req.method === "GET") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(renderHtml());
      return;
    }

    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "Not found" }));
  }

  start() {
    return new Promise((resolve) => {
      this.server.listen(this.port, () => resolve(this.server.address()));
    });
  }

  stop() {
    return new Promise((resolve) => {
      this.server.closeAllConnections?.();
      this.server.close(() => resolve());
    });
  }
}

module.exports = { HealthDashboard, probeService, DEFAULT_SERVICES };
