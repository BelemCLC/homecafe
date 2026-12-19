import { spawn } from "node:child_process";
import type { Server } from "node:http";
import { createInterface } from "node:readline";

const local = "http://localhost:8000";
const downloads = "https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/";

function printLinks(base = local) {
  const lines = [
    "Preview: " + base + "/preview",
    base === local ? "ChatGPT MCP URL: unavailable (local preview only)" : "ChatGPT MCP URL: " + base + "/mcp",
  ];
  const width = Math.max(...lines.map(line => line.length));
  const border = "+" + "-".repeat(width + 2) + "+";
  console.log([border, ...lines.map(line => "| " + line.padEnd(width) + " |"), border].join("\n"));
  console.log("Press Ctrl+C to stop HomeCafe.");
}

// Start only after our own listener binds. Never expose an unrelated app on a busy port.
export function startTunnel(server: Server) {
  console.log("Starting a temporary public Cloudflare tunnel…");
  const { REALTY_API_KEY, RENTCAST_API_KEY, ...env } = process.env;
  const tunnel = spawn("cloudflared", ["tunnel", "--url", local], {
    env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true,
  });
  let stopping = false;
  let finished = false;
  let published = false;
  const deadline = setTimeout(() => {
    fallback("Cloudflare didn’t provide an address within 45 seconds. Check your connection.");
    tunnel.kill();
  }, 45000);

  function fallback(message: string) {
    if (finished || stopping) return;
    finished = true;
    clearTimeout(deadline);
    console.warn(message);
    if (!published) printLinks();
    else console.warn("The tunnel closed. Local preview is still available at " + local + "/preview");
  }

  tunnel.on("error", (error: NodeJS.ErrnoException) => {
    fallback(error.code === "ENOENT" ?
      "cloudflared was not found. On Mac, run brew install cloudflared.\nWindows and Linux downloads: " + downloads +
      "\nAfter installing, restart npm run demo." :
      "Cloudflare couldn’t start: " + error.message);
  });
  tunnel.once("close", code => fallback("Cloudflare stopped (exit " + code + "). Check your connection and restart the demo."));

  for (const stream of [tunnel.stdout, tunnel.stderr]) {
    const lines = createInterface({ input: stream, crlfDelay: Infinity });
    lines.on("line", line => {
      if (published || stopping || finished) return;
      const url = line.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/i)?.[0];
      if (!url) return;
      published = true;
      clearTimeout(deadline);
      printLinks(url);
    });
  }

  function stop() {
    if (stopping) return;
    stopping = true;
    clearTimeout(deadline);
    server.close();
    server.closeAllConnections?.();
    if (tunnel.pid && tunnel.exitCode === null && !tunnel.signalCode) {
      tunnel.kill("SIGTERM");
      const force = setTimeout(() => tunnel.kill("SIGKILL"), 3000);
      force.unref();
      tunnel.once("close", () => clearTimeout(force));
    }
  }
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}
