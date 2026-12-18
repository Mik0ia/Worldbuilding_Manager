// Illustrations : cadre 4:3, image par défaut, envoi depuis l'ordinateur.
import { h, toast } from './ui.js';
import { PATHS, RAW_BASE } from './config.js';
import { putBase64 } from './github.js';
import { state, markDirty } from './store.js';

export const FRAME_W = 400;
export const FRAME_H = 300;

export function imageUrl(path) {
  if (!path) return null;
  if (/^(https?:|data:|blob:)/.test(path)) return path;
  return RAW_BASE + path;
}

function escapeXml(s) {
  return s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[ch]));
}

// Découpe un nom en lignes courtes pour le cadre par défaut.
function wrap(name, max = 18) {
  const words = name.split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    if (!line) line = w;
    else if ((`${line} ${w}`).length <= max) line = `${line} ${w}`;
    else { lines.push(line); line = w; }
  }
  if (line) lines.push(line);
  return lines.slice(0, 4);
}

// Cadre blanc 4:3 avec le nom écrit dessus, en image SVG.
export function placeholderDataUrl(name) {
  const lines = wrap(name || '?');
  const size = lines.length > 2 ? 30 : 36;
  const lh = size * 1.25;
  const y0 = FRAME_H / 2 - ((lines.length - 1) * lh) / 2 + size * 0.35;
  const text = lines.map((l, i) => `<text x="${FRAME_W / 2}" y="${y0 + i * lh}" text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="${size}" font-weight="700" fill="#1a2233">${escapeXml(l)}</text>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${FRAME_W}" height="${FRAME_H}" viewBox="0 0 ${FRAME_W} ${FRAME_H}"><rect width="100%" height="100%" fill="#ffffff"/>${text}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// Cadre HTML : l'image si elle existe, sinon le cadre blanc avec le nom.
export function illustrationFrame(c, extraClass = '') {
  const url = imageUrl(c.image);
  if (url) {
    const img = h('img', { src: url, alt: c.name, loading: 'lazy' });
    img.addEventListener('error', () => { img.replaceWith(blankFrame(c.name)); }, { once: true });
    return h('div', { class: `illus ${extraClass}` }, img);
  }
  return h('div', { class: `illus ${extraClass}` }, blankFrame(c.name));
}

function blankFrame(name) {
  return h('div', { class: 'illus-blank' }, h('span', {}, name));
}

// Recadre au centre en 4:3, réduit à 1600 px de large au plus, encode en WebP.
async function processFile(file) {
  const bitmap = await createImageBitmap(file);
  const target = 4 / 3;
  let sw = bitmap.width;
  let sh = bitmap.height;
  let sx = 0;
  let sy = 0;
  if (sw / sh > target) { sw = Math.round(sh * target); sx = Math.round((bitmap.width - sw) / 2); }
  else { sh = Math.round(sw / target); sy = Math.round((bitmap.height - sh) / 2); }
  const outW = Math.min(1600, sw);
  const outH = Math.round(outW / target);
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, outW, outH);
  bitmap.close && bitmap.close();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.9));
  if (!blob) throw new Error('Impossible de convertir l\'image.');
  const dataUrl = await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
  return dataUrl.split(',')[1];
}

// Ouvre le sélecteur de fichier, envoie l'image sur GitHub et l'associe au personnage.
export function pickAndUpload(project, c, onDone) {
  const input = h('input', { type: 'file', accept: 'image/*', style: { display: 'none' } });
  document.body.appendChild(input);
  input.addEventListener('change', async () => {
    const file = input.files[0];
    input.remove();
    if (!file) return;
    toast('Envoi de l\'image…');
    try {
      const b64 = await processFile(file);
      const path = PATHS.image(project.id, c.id);
      await putBase64(path, b64, `Illustration de ${c.name}`, state.token);
      const old = c.image;
      c.image = path;
      markDirty();
      if (old && !/^(https?:|data:)/.test(old)) state.pendingImageDeletes.push(old);
      toast('Image envoyée. Pense à enregistrer le projet.', 'success');
      onDone && onDone();
    } catch (err) {
      toast(err.message || 'Envoi impossible.', 'error');
    }
  });
  input.click();
}

export function removeImage(c, onDone) {
  const old = c.image;
  c.image = undefined;
  markDirty();
  if (old && !/^(https?:|data:)/.test(old)) state.pendingImageDeletes.push(old);
  onDone && onDone();
}
