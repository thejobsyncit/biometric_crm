// scripts/simulate-biometric-device.mjs
// Verified biometric terminal simulator for testing device heartbeat + punch ingestion against local or Cloudflare Workers.
// Usage: node scripts/simulate-biometric-device.mjs [baseUrl] [serial] [token] [deviceUserId]

const baseUrl = process.argv[2] || "http://localhost:3000";
const serial = process.argv[3] || "ZKT-MG-0001";
const token = process.argv[4] || "dev-secret-gate-01";
const deviceUserId = process.argv[5] || "114";

async function main() {
  console.log(`1) Sending heartbeat for ${serial} -> ${baseUrl}/api/biometric/heartbeat`);
  const hb = await fetch(`${baseUrl}/api/biometric/heartbeat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Device-Serial": serial,
      "X-Device-Token": token,
    },
    body: JSON.stringify({ firmwareVersion: "sim-1.0" }),
  });
  console.log("Heartbeat:", hb.status, await hb.text());

  const capturedAt = new Date().toISOString();
  console.log(`2) Sending punch for badge ${deviceUserId} at ${capturedAt}`);
  const ev = await fetch(`${baseUrl}/api/biometric/events`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Device-Serial": serial,
      "X-Device-Token": token,
    },
    body: JSON.stringify({
      event: {
        deviceUserId,
        capturedAt,
        verifyMode: "fingerprint",
        hardwareStatusCode: 0,
      },
    }),
  });
  console.log("Event ingest:", ev.status, await ev.text());
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
