import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();
const pkgPath = path.join(rootDir, "package.json");
const lockPath = path.join(rootDir, "package-lock.json");
const manifestPath = path.join(rootDir, "extension", "manifest.json");
const bridgePath = path.join(rootDir, "src", "utils", "eraporExtensionBridge.ts");
const appVersionPath = path.join(rootDir, "src", "version.ts");
const serverVersionPath = path.join(rootDir, "backup-server", "version.json");

function parseVersion(ver) {
  const m = String(ver || "").trim().match(/^(\d+)\.(\d+)\.(\d+)$/);
  if (!m) {
    throw new Error(`Format versi tidak valid "${ver}" (harus X.Y.Z).`);
  }
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/**
 * Aturan naik versi base-10:
 * digit paling kanan (patch) naik 0..9; setelah 9 kembali ke 0 dan memicu digit tengah (minor) +1;
 * digit tengah naik 0..9; setelah 9 kembali ke 0 dan memicu digit paling kiri (major) +1.
 * Contoh: 0.1.0 -> ... -> 0.1.9 -> 0.2.0 -> ... -> 0.9.9 -> 1.0.0
 */
export function nextRolloverVersion(current) {
  let [major, minor, patch] = parseVersion(current);
  patch += 1;
  if (patch > 9) {
    patch = 0;
    minor += 1;
  }
  if (minor > 9) {
    minor = 0;
    major += 1;
  }
  return `${major}.${minor}.${patch}`;
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const setIdx = args.indexOf("--set");
  const explicitTarget = setIdx >= 0 ? args[setIdx + 1] : null;

  const manifestRaw = await readFile(manifestPath, "utf8");
  const manifest = JSON.parse(manifestRaw);
  const currentVersion = manifest.version;

  let targetVersion;
  if (explicitTarget) {
    parseVersion(explicitTarget);
    targetVersion = explicitTarget.trim();
  } else {
    targetVersion = nextRolloverVersion(currentVersion);
  }

  console.log(`Versi saat ini : v${currentVersion}`);
  console.log(`Versi berikutnya: v${targetVersion}`);

  if (dryRun) {
    console.log("(dry-run: tidak ada file yang diubah)");
    return;
  }

  // 1. extension/manifest.json
  manifest.version = targetVersion;
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

  // 2. package.json
  const pkgRaw = await readFile(pkgPath, "utf8");
  const pkg = JSON.parse(pkgRaw);
  pkg.version = targetVersion;
  await writeFile(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, "utf8");

  // 3. package-lock.json (jika ada)
  try {
    const lockRaw = await readFile(lockPath, "utf8");
    const lock = JSON.parse(lockRaw);
    lock.version = targetVersion;
    if (lock.packages && lock.packages[""]) {
      lock.packages[""].version = targetVersion;
    }
    await writeFile(lockPath, `${JSON.stringify(lock, null, 2)}\n`, "utf8");
  } catch {
    // Abaikan jika package-lock.json tidak ada
  }

  // 4. src/utils/eraporExtensionBridge.ts
  const bridgeRaw = await readFile(bridgePath, "utf8");
  const bridgeNext = bridgeRaw.replace(
    /REQUIRED_EXTENSION_VERSION\s*=\s*["'][^"']+["']/,
    `REQUIRED_EXTENSION_VERSION = "${targetVersion}"`
  );
  if (bridgeNext === bridgeRaw && !bridgeRaw.includes(`"${targetVersion}"`)) {
    throw new Error("REQUIRED_EXTENSION_VERSION tidak ditemukan di eraporExtensionBridge.ts");
  }
  await writeFile(bridgePath, bridgeNext, "utf8");

  // 4b. src/version.ts
  await writeFile(appVersionPath, `export const APP_VERSION = "${targetVersion}";\n`, "utf8");

  // 4c. backup-server/version.json (jika folder backup-server ada)
  try {
    await writeFile(
      serverVersionPath,
      `${JSON.stringify({ app_version: targetVersion, updated_at: new Date().toISOString() }, null, 2)}\n`,
      "utf8"
    );
  } catch {
    // Abaikan jika folder backup-server belum dibuat
  }

  // 5. Kemas ulang ZIP ekstensi agar selalu sinkron
  execFileSync(process.execPath, [path.join(rootDir, "scripts", "pack-extension.mjs")], {
    stdio: "inherit",
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
