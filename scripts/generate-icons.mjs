import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

// Rasterize the checked-in, font-independent SVG; no extra image dependencies.
const svg = await readFile(new URL('../public/favicon.svg', import.meta.url), 'utf8');
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const rasterize = size => page.evaluate(async ({ svg, size }) => {
    const image = new Image();
    image.src = `data:image/svg+xml;base64,${btoa(svg)}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (size === 180) {
      ctx.fillStyle = '#234cc6';
      ctx.fillRect(0, 0, size, size);
    }
    ctx.drawImage(image, 0, 0, size, size);
    return { rgba: Array.from(ctx.getImageData(0, 0, size, size).data), png: canvas.toDataURL('image/png').split(',')[1] };
  }, { svg, size });

  const sizes = [16, 32, 48], entries = [], images = [];
  let offset = 6 + sizes.length * 16;
  for (const size of sizes) {
    const { rgba } = await rasterize(size);
    const pixels = Buffer.alloc(size * size * 4), maskStride = Math.ceil(size / 32) * 4;
    const mask = Buffer.alloc(maskStride * size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const src = (y * size + x) * 4, dest = ((size - y - 1) * size + x) * 4;
      pixels[dest] = rgba[src + 2]; pixels[dest + 1] = rgba[src + 1];
      pixels[dest + 2] = rgba[src]; pixels[dest + 3] = rgba[src + 3];
      if (!rgba[src + 3]) mask[(size - y - 1) * maskStride + (x >> 3)] |= 0x80 >> (x % 8);
    }
    const dib = Buffer.alloc(40);
    dib.writeUInt32LE(40, 0); dib.writeInt32LE(size, 4); dib.writeInt32LE(size * 2, 8);
    dib.writeUInt16LE(1, 12); dib.writeUInt16LE(32, 14); dib.writeUInt32LE(pixels.length, 20);
    const image = Buffer.concat([dib, pixels, mask]), entry = Buffer.alloc(16);
    entry[0] = entry[1] = size;
    entry.writeUInt16LE(1, 4); entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(image.length, 8); entry.writeUInt32LE(offset, 12);
    entries.push(entry); images.push(image); offset += image.length;
  }
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2); header.writeUInt16LE(sizes.length, 4);
  await writeFile(new URL('../public/favicon.ico', import.meta.url), Buffer.concat([header, ...entries, ...images]));
  await writeFile(new URL('../public/apple-touch-icon.png', import.meta.url), Buffer.from((await rasterize(180)).png, 'base64'));
  console.log('Generated 16/32/48 px ICO and 180 px Apple touch icon.');
} finally {
  await browser.close();
}
