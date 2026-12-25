// scripts/generate-icon.mjs
// Generates a crisp 256x256 GoJobSync navy-teal icon wrapped as a valid Windows .ico file (electron/icon.ico).
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const SIZE = 64;
const raw = Buffer.alloc(SIZE * (1 + SIZE * 4));

for (let y = 0; y < SIZE; y++) {
  const rowStart = y * (1 + SIZE * 4);
  raw[rowStart] = 0; // PNG filter type 0
  for (let x = 0; x < SIZE; x++) {
    const idx = rowStart + 1 + x * 4;
    // Rounded square mask
    const dx = Math.max(0, Math.abs(x - 31.5) - 21);
    const dy = Math.max(0, Math.abs(y - 31.5) - 21);
    const dist = Math.hypot(dx, dy);
    if (dist > 10.5) {
      raw[idx] = 0; raw[idx + 1] = 0; raw[idx + 2] = 0; raw[idx + 3] = 0;
      continue;
    }

    // Diagonal navy (#071F45) to ocean teal (#057B95) gradient
    const t = (x + y) / (2 * SIZE);
    let r = Math.round(7 + (5 - 7) * t);
    let g = Math.round(31 + (123 - 31) * t);
    let b = Math.round(69 + (149 - 69) * t);

    // Crisp white biometric sync ring emblem in center
    const cd = Math.hypot(x - 31.5, y - 31.5);
    if ((cd >= 12 && cd <= 16.5 && !(x > 33 && y < 30)) || (cd >= 4.5 && cd <= 8.5)) {
      r = 255; g = 255; b = 255;
    }

    raw[idx] = r;
    raw[idx + 1] = g;
    raw[idx + 2] = b;
    raw[idx + 3] = 255;
  }
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crcBuf]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
const idat = zlib.deflateSync(raw);
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  pngChunk("IHDR", ihdr),
  pngChunk("IDAT", idat),
  pngChunk("IEND", Buffer.alloc(0)),
]);

// Wrap PNG inside standard Windows ICO container (Vista+ PNG-in-ICO format)
const icoHeader = Buffer.alloc(6);
icoHeader.writeUInt16LE(0, 0);
icoHeader.writeUInt16LE(1, 2); // ICO
icoHeader.writeUInt16LE(1, 4); // 1 image

const dirEntry = Buffer.alloc(16);
dirEntry[0] = SIZE;
dirEntry[1] = SIZE;
dirEntry[2] = 0;
dirEntry[3] = 0;
dirEntry.writeUInt16LE(1, 4);
dirEntry.writeUInt16LE(32, 6);
dirEntry.writeUInt32LE(png.length, 8);
dirEntry.writeUInt32LE(22, 12); // 6 + 16

const ico = Buffer.concat([icoHeader, dirEntry, png]);
const outPath = path.resolve(process.cwd(), "electron", "icon.ico");
fs.writeFileSync(outPath, ico);
console.log(`Generated ${outPath} (${ico.length} bytes)`);
