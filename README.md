# nano-health-dashboard

Zero-dependency fleet health aggregator and live auto-refreshing HTML/JSON status dashboard for `nano-*` microservices.

## Features
- **Concurrent Fleet Probing**: Probes all configured services in parallel with bounded per-target timeouts and latency measurements.
- **Live Web UI & JSON API**: Serves an auto-refreshing dark-mode status grid at `GET /` and machine-readable fleet telemetry at `GET /api/fleet`.
- **One-Shot CLI Mode**: Run `node bin/cli.js --once` for instant JSON fleet health checks in scripts or CI.

## Usage
Start the dashboard with `node bin/cli.js --port 8200` and run tests with `npm test`.
