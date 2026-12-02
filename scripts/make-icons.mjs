// Generates PWA icons (coin mark on paisa green) with no image dependencies.
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
};

function icon(size, { maskable = false } = {}) {
  const bg = [15, 122, 92], fg = [246, 247, 244], ring = [52, 192, 143];
  const raw = Buffer.alloc(size * (size * 4 + 1));
  const r = size / 2, radius = maskable ? 0 : size * 0.22;
  const coin = size * (maskable ? 0.27 : 0.33), inner = coin * 0.72, bar = coin * 0.16;
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const i = y * (size * 4 + 1) + 1 + x * 4;
      // rounded-square mask
      const dx = Math.max(Math.abs(x + 0.5 - r) - (r - radius), 0), dy = Math.max(Math.abs(y + 0.5 - r) - (r - radius), 0);
      const inside = radius === 0 || dx * dx + dy * dy <= radius * radius;
      if (!inside) { raw[i + 3] = 0; continue; }
      const d = Math.hypot(x + 0.5 - r, y + 0.5 - r);
      let c = bg;
      if (d <= coin) c = fg;
      if (d <= inner) c = ring;
      // ₹-like mark: two horizontal strokes and a diagonal leg
      const px = x + 0.5 - r, py = y + 0.5 - r;
      const inBar = (cy) => Math.abs(py - cy) <= bar / 2 && px >= -inner * 0.55 && px <= inner * 0.55;
      if (d <= inner && (inBar(-inner * 0.45) || inBar(-inner * 0.12))) c = fg;
      // diagonal from (-0.25, 0.05) to (0.45, 0.7) of inner
      const ax = -inner * 0.25, ay = inner * 0.05, bx = inner * 0.45, by = inner * 0.7;
      const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
      if (d <= inner && Math.hypot(px - (ax + t * (bx - ax)), py - (ay + t * (by - ay))) <= bar / 2) c = fg;
      raw[i] = c[0]; raw[i + 1] = c[1]; raw[i + 2] = c[2]; raw[i + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

writeFileSync("public/icons/icon-192.png", icon(192));
writeFileSync("public/icons/icon-512.png", icon(512));
writeFileSync("public/icons/maskable-512.png", icon(512, { maskable: true }));
writeFileSync("public/icons/apple-touch-icon.png", icon(180, { maskable: true }));
console.log("icons written");
