// 파일 내보내기: 안드로이드 앱은 공유 창(드라이브 저장 등), 브라우저는 공유 메뉴, 안 되면 다운로드
import { Capacitor } from "@capacitor/core";

const b64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
export const canSend = files => Capacitor.isNativePlatform() || (() => { try { return !!navigator.canShare?.({ files }); } catch (e) { return false; } })();

export function download(f) {
  const u = URL.createObjectURL(f), l = document.createElement("a");
  l.href = u; l.download = f.name; document.body.append(l); l.click(); l.remove();
  setTimeout(() => URL.revokeObjectURL(u), 10000);
}

// 공유 창으로 보내기. 사용자가 취소하면 false
export async function sendFiles(files, title, text) {
  try {
    if (Capacitor.isNativePlatform()) {
      const [{ Filesystem, Directory }, { Share }] = await Promise.all([import("@capacitor/filesystem"), import("@capacitor/share")]);
      const uris = [];
      for (const f of files) uris.push((await Filesystem.writeFile({ path: f.name, data: await b64(f), directory: Directory.Cache })).uri);
      await Share.share({ title, text, files: uris, dialogTitle: title });
      return true;
    }
    if (navigator.canShare?.({ files })) { await navigator.share(text ? { files, title, text } : { files, title }); return true; }
  } catch (e) {
    if (e?.name === "AbortError" || /cancel/i.test(e?.message || "")) return false;
    throw e;
  }
  files.forEach((f, i) => setTimeout(() => download(f), i * 400));
  return true;
}
