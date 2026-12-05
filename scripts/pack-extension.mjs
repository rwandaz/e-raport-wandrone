import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { deflateRawSync } from "node:zlib";

const rootDir = process.cwd();
const extDir = path.join(rootDir, "extension");
const outDir = path.join(rootDir, "public", "extensions");
const outFile = path.join(outDir, "wandrone-erapor-bridge.zip");

const IGNORED_NAMES = new Set([".DS_Store", "Thumbs.db", "desktop.ini"]);
const STORE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp", ".zip"]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

async function assertVersionSync() {
  const manifestRaw = await readFile(path.join(extDir, "manifest.json"), "utf8");
  const manifest = JSON.parse(manifestRaw);
  const bridgeSrc = await readFile(
    path.join(rootDir, "src", "utils", "eraporExtensionBridge.ts"),
    "utf8"
  );
  const m = bridgeSrc.match(/REQUIRED_EXTENSION_VERSION\s*=\s*["']([^"']+)["']/);
  if (!m) {
    throw new Error("REQUIRED_EXTENSION_VERSION tidak ditemukan di eraporExtensionBridge.ts");
  }
  if (manifest.version !== m[1]) {
    throw new Error(
      `Versi ekstensi tidak sinkron! extension/manifest.json=${manifest.version} vs REQUIRED_EXTENSION_VERSION=${m[1]}`
    );
  }
  return manifest.version;
}

async function collectFiles(dirPath, basePrefix = "") {
  const out = [];
  const entries = (await readdir(dirPath)).sort();
  for (const entry of entries) {
    if (entry.startsWith(".") || IGNORED_NAMES.has(entry)) continue;
    const full = path.join(dirPath, entry);
    const info = await stat(full);
    const rel = basePrefix ? `${basePrefix}/${entry}` : entry;
    if (info.isDirectory()) {
      out.push(...(await collectFiles(full, rel)));
    } else {
      out.push({ rel, data: await readFile(full) });
    }
  }
  return out;
}

function buildZipBuffer(files) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.rel, "utf8");
    const raw = file.data;
    const ext = path.extname(file.rel).toLowerCase();
    const useStore = STORE_EXTS.has(ext);
    const payload = useStore ? raw : deflateRawSync(raw, { level: 9 });
    const method = useStore ? 0 : 8;
    const crc = crc32(raw);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0x5421, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(raw.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, payload);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0x5421, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(raw.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

async function main() {
  const version = await assertVersionSync();
  await mkdir(outDir, { recursive: true });
  const files = await collectFiles(extDir, "wandrone-erapor-bridge");
  const buffer = buildZipBuffer(files);
  await writeFile(outFile, buffer);
  console.log(
    `Packed ${files.length} files (v${version}) -> ${path.relative(rootDir, outFile)} (${buffer.length} bytes)`
  );
}

main().catch((err) => {
  console.error("Failed to pack extension:", err);
  process.exit(1);
});
