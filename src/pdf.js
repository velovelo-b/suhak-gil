import * as pdfjs from "pdfjs-dist/legacy/build/pdf.min.mjs";
import * as db from "./db.js";
export const base = new URL(".", document.baseURI).href;
pdfjs.GlobalWorkerOptions.workerSrc = base + "pdf.worker.min.js";
export const opts = { cMapUrl: base + "cmaps/", cMapPacked: true, standardFontDataUrl: base + "standard_fonts/", isEvalSupported: false };
export { pdfjs };

// 필기 없는 원본 문제 그림 (다시 풀기용)
export async function cleanCrop(bookId, page, rect, maxW = 1200) {
  const f = await db.get("files", bookId); if (!f) return "";
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await f.blob.arrayBuffer()), ...opts }).promise;
  try {
    const pg = await doc.getPage(page);
    const w0 = pg.view[2] - pg.view[0];
    const scale = Math.min(4, maxW / (rect[2] * w0));
    const vp = pg.getViewport({ scale });
    const c = document.createElement("canvas"); c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
    await pg.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
    const W = vp.width, [x, y, w, h] = rect.map(v => v * W);
    const o = document.createElement("canvas"); o.width = Math.round(w); o.height = Math.round(h);
    const ctx = o.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, o.width, o.height);
    ctx.drawImage(c, x, y, w, h, 0, 0, o.width, o.height);
    return o.toDataURL("image/jpeg", .9);
  } finally { doc.destroy(); }
}
