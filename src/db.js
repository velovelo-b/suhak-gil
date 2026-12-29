// IndexedDB 저장소. 모든 데이터는 기기 안에만 저장된다.
const NAME = "suhak-gil", VER = 1;
const STORES = {
  books: "id",      // {id,name,size,pages,added,lastPage}
  files: "id",      // {id, blob}  PDF 원본
  ink: "key",       // {key:`${bookId}:${page}`, strokes:[...]}
  problems: "id",   // 문제 기록(오답노트·풀이의 길)
  notes: "id",      // 계통도 노드별 연구 노트 {id:nodeId, def, path, proof}
  routes: "id",     // 길 사전에 직접 적은 길 {id, goal, route, note, nodes:[]}
  meta: "key"
};
let dbp = null;
function open() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open(NAME, VER);
    r.onupgradeneeded = () => {
      const db = r.result;
      for (const [s, k] of Object.entries(STORES)) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: k });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx(store, mode, fn) {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode), s = t.objectStore(store);
    const out = fn(s);
    t.oncomplete = () => res(out && "result" in out ? out.result : out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}
export const get = (s, k) => tx(s, "readonly", st => st.get(k));
export const all = s => tx(s, "readonly", st => st.getAll());
export const put = (s, v) => tx(s, "readwrite", st => st.put(v));
export const del = (s, k) => tx(s, "readwrite", st => st.delete(k));
export async function delWhere(s, pred) {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(s, "readwrite"), st = t.objectStore(s);
    st.openCursor().onsuccess = e => { const c = e.target.result; if (!c) return; if (pred(c.value)) c.delete(); c.continue(); };
    t.oncomplete = res; t.onerror = () => rej(t.error);
  });
}
// 문제집 하나와 딸린 PDF·필기·문제 기록을 함께 지우기
export async function removeBook(id) {
  await del("books", id); await del("files", id);
  await delWhere("ink", v => v.key.startsWith(id + ":")); await delWhere("problems", v => v.bookId === id);
}
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export async function persist() { try { if (navigator.storage?.persist) await navigator.storage.persist(); } catch (e) {} }

// 백업: PDF까지 포함한 JSON 하나
const b64 = blob => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); });
export async function exportAll(withPdf) {
  const out = { app: "suhak-gil", v: 1, at: new Date().toISOString() };
  for (const s of Object.keys(STORES)) {
    if (s === "files") continue;
    out[s] = await all(s);
  }
  if (withPdf) {
    out.files = [];
    for (const f of await all("files")) out.files.push({ id: f.id, data: await b64(f.blob) });
  }
  return new Blob([JSON.stringify(out)], { type: "application/json" });
}
export async function importAll(file) {
  const d = JSON.parse(await file.text());
  if (d.app !== "suhak-gil") throw new Error("이 앱의 백업 파일이 아닙니다");
  for (const s of Object.keys(STORES)) {
    if (!Array.isArray(d[s])) continue;
    for (const v of d[s]) {
      if (s === "files") {
        const [h, b] = v.data.split(","), bin = atob(b), u = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        await put("files", { id: v.id, blob: new Blob([u], { type: (h.match(/data:([^;]+)/) || [])[1] || "application/pdf" }) });
      }
      else await put(s, v);
    }
  }
}
