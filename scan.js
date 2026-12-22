// Barcode-Leser: Live-Kamera, Foto oder Eingabe von Hand.
import { validEan } from './core.js';
let reader;
const load = () => reader ??= import('./vendor/zxing/reader/index.js').then(async m => {
  await m.prepareZXingModule({ overrides: { locateFile: f => new URL('./vendor/zxing/' + f, import.meta.url).href }, fireImmediately: true });
  return m;
}).catch(e => { reader = null; throw e; });

async function decode(image) {
  const res = await (await load()).readBarcodes(image, { formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE'], tryHarder: true, maxNumberOfSymbols: 1 });
  let t = res[0]?.text?.replace(/\D/g, '');
  if (t?.length === 12) t = '0' + t; // UPC-A steht in der Datenbank mit führender Null
  return t && validEan(t) ? t : null;
}
export const decodePhoto = async file => {
  const b = await createImageBitmap(file), s = Math.min(1, 1600 / Math.max(b.width, b.height)), c = document.createElement('canvas');
  c.width = b.width * s; c.height = b.height * s; const x = c.getContext('2d'); x.drawImage(b, 0, 0, c.width, c.height); b.close();
  return decode(x.getImageData(0, 0, c.width, c.height));
};

/** Startet die Kamera im <video>. Gibt { stop, torch } zurück; torch ist null, wenn das Gerät kein Licht anbietet. */
export async function start(video, onCode) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
  const track = stream.getVideoTracks()[0], caps = track.getCapabilities?.() || {};
  let on = true, light = false;
  const stop = () => { on = false; stream.getTracks().forEach(t => t.stop()); video.srcObject = null; };
  try {
    video.srcObject = stream; await video.play();
    if (caps.focusMode?.includes('continuous')) track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
    await load();
  } catch (e) { stop(); throw e; }
  const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
  (async () => {
    while (on) {
      const w = video.videoWidth, h = video.videoHeight;
      if (w) {
        const cw = Math.round(w * .9), ch = Math.round(Math.min(h, h > w ? h * .5 : h * .8)), s = Math.min(1, 1100 / cw);
        c.width = cw * s; c.height = ch * s;
        x.drawImage(video, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, c.width, c.height);
        const code = await decode(x.getImageData(0, 0, c.width, c.height)).catch(() => null);
        if (code && on) { stop(); onCode(code); return; }
      }
      await new Promise(r => setTimeout(r, 90));
    }
  })();
  return { stop, torch: caps.torch ? () => track.applyConstraints({ advanced: [{ torch: light = !light }] }).catch(() => {}) : null };
}
