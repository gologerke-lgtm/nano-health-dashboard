#!/usr/bin/env node
const { parseArgs } = require("node:util");
const { HealthDashboard, DEFAULT_SERVICES } = require("../src/dashboard");

const { values } = parseArgs({
  options: {
    port: { type: "string", short: "p", default: "8200" },
    targets: { type: "string", short: "t", default: "" },
    timeout: { type: "string", default: "1500" },
    once: { type: "boolean", default: false },
    help: { type: "boolean", short: "h", default: false }
  }
});

if (values.help) {
  console.log(`Usage: nano-dashboard [options]

Options:
  -p, --port <number>        Dashboard HTTP listen port (default: 8200)
  -t, --targets <list>       Comma-separated name=url pairs (defaults to full nano-* fleet)
      --timeout <ms>         Per-service probe timeout in ms (default: 1500)
      --once                 Run one fleet health check, print JSON, and exit
  -h, --help                 Show this help message
`);
  process.exit(0);
}

const services = values.targets
  ? values.targets.split(",").map((pair) => {
      const idx = pair.indexOf("=");
      return idx === -1
        ? { name: pair.trim(), url: pair.trim() }
        : { name: pair.slice(0, idx).trim(), url: pair.slice(idx + 1).trim() };
    })
  : DEFAULT_SERVICES;

const dash = new HealthDashboard({
  port: Number(values.port),
  timeoutMs: Number(values.timeout),
  services
});

if (values.once) {
  dash.checkFleet().then((report) => {
    console.log(JSON.stringify(report, null, 2));
    process.exit(0);
  });
} else {
  dash.start().then((addr) => {
    console.log("nano-health-dashboard listening on http://127.0.0.1:" + addr.port + " (tracking " + services.length + " services)");
  });
  process.on("SIGINT", async () => {
    await dash.stop();
    process.exit(0);
  });
}
