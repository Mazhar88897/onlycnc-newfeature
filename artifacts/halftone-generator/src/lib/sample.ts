/** Procedural sample image so the tool is useful before any upload. */
export async function createSampleImage(): Promise<ImageBitmap> {
  const w = 960;
  const h = 720;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#f2f2f2');
  bg.addColorStop(1, '#8a8a8a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  // Shaded sphere
  const g = ctx.createRadialGradient(w * 0.36, h * 0.36, 20, w * 0.44, h * 0.48, 280);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.45, '#7a7a7a');
  g.addColorStop(1, '#0d0d0d');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(w * 0.44, h * 0.5, 250, 0, Math.PI * 2);
  ctx.fill();
  // Tonal step wedge
  for (let i = 0; i < 10; i++) {
    const v = Math.round((i / 9) * 255);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(w * 0.8, 60 + i * 60, 120, 60);
  }
  // Ring
  ctx.strokeStyle = '#1a1a1a';
  ctx.lineWidth = 26;
  ctx.beginPath();
  ctx.arc(w * 0.44, h * 0.5, 300, Math.PI * 1.1, Math.PI * 1.9);
  ctx.stroke();
  return createImageBitmap(c);
}
