/* Image encoders (BD.imagex, BlueMolecule's): PNG, TIFF, JPEG, WebP and picture PDF. */
'use strict';
const { load, check, done } = require('./harness');
const BD = load('util', 'imagex');
const { imagex } = BD;
const w = 16, h = 12, rgba = new Uint8Array(w * h * 4);
for (let i = 0; i < rgba.length; i += 4) { rgba[i] = (i / 4) % w * 16; rgba[i + 1] = 120; rgba[i + 2] = 240; rgba[i + 3] = 255; }
const img = { width: w, height: h, data: rgba };
const png = imagex.png(img, { dpi: 300 });
check('PNG signature', png[0] === 137 && Buffer.from(png.subarray(1, 4)).toString('ascii') === 'PNG');
check('PNG resolution and end', Buffer.from(png).includes('pHYs') && Buffer.from(png).includes('IEND'));
const tiff = imagex.tiff(img, { dpi: 300, level: 6 });
check('TIFF header', Buffer.from(tiff.subarray(0, 2)).toString('ascii') === 'II' && tiff[2] === 42);
const jpg = imagex.jpeg(img, { dpi: 300, quality: 90 });
check('JPEG markers', jpg[0] === 0xff && jpg[1] === 0xd8 && jpg[jpg.length - 2] === 0xff && jpg[jpg.length - 1] === 0xd9);
const webp = imagex.webp(img, {});
check('WebP container', Buffer.from(webp.subarray(0, 4)).toString() === 'RIFF' && Buffer.from(webp.subarray(8, 12)).toString() === 'WEBP');
const pdf = Buffer.from(imagex.pdf(img, { dpi: 300 })).toString('latin1');
check('picture PDF', pdf.startsWith('%PDF') && pdf.includes('/Image'));
done('imagex');
