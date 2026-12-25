// scripts/prepare-electron-build.mjs
// Copies Next.js static assets, public folder, and .env.local into .next/standalone for Electron packaging.
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const standaloneDir = path.join(root, ".next", "standalone");

if (!fs.existsSync(standaloneDir)) {
  console.error("Missing .next/standalone. Run `npm run build` first.");
  process.exit(1);
}

function copyIfExists(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, { recursive: true });
  console.log(`Copied ${path.relative(root, src)} -> ${path.relative(root, dest)}`);
}

copyIfExists(
  path.join(root, ".next", "static"),
  path.join(standaloneDir, ".next", "static")
);

copyIfExists(path.join(root, "public"), path.join(standaloneDir, "public"));

const envLocal = path.join(root, ".env.local");
if (fs.existsSync(envLocal)) {
  fs.copyFileSync(envLocal, path.join(standaloneDir, ".env.local"));
  console.log("Copied .env.local -> .next/standalone/.env.local");
}

console.log("Electron standalone bundle prepared.");
