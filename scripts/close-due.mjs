import { setTimeout } from "node:timers/promises";

const adminKey = process.env.DEMO_ADMIN_KEY;
const origin = process.env.DEMO_WORKER_URL || "http://localhost:3000";
if (!adminKey) throw new Error("Set DEMO_ADMIN_KEY to match the web application.");

const endpoint = new URL("/api/hosted/close-due", origin);
for (;;) {
  try {
    const response = await fetch(endpoint, {
      method: "POST", headers: { "x-demo-admin-key": adminKey }, signal: AbortSignal.timeout(65_000),
    });
    if (!response.ok) throw new Error(`Campaign closing returned HTTP ${response.status}.`);
    const { campaign, phase } = await response.json();
    if (campaign) console.log(`Campaign ${campaign} → ${phase}`);
  } catch (error) {
    console.error(error.message);
  }
  await setTimeout(15_000);
}
