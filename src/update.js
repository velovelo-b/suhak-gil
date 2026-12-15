// 업데이트 확인: 평소엔 기기 안에서만 돌고, 이 버튼을 누를 때만 인터넷에서 새 판을 찾는다
const SITE = "https://velovelo-b.github.io/suhak-gil/";
const REL = "https://github.com/velovelo-b/suhak-gil/releases/download/app-latest/";
export const kind = () => window.Capacitor?.getPlatform?.() === "android" ? "android" : /Electron/.test(navigator.userAgent) ? "windows" : "web";

export async function check() {
  const k = kind();
  if (k === "web") {
    // 홈 화면 앱: 서비스 워커에게 새 판을 받게 하고, 받으면 저절로 새로 고침
    const reg = await navigator.serviceWorker?.getRegistration?.();
    if (!reg) return { msg: "이 화면은 항상 최신 판입니다" };
    await reg.update();
    if (reg.installing || reg.waiting) return { msg: "새 판을 받는 중입니다. 잠시 뒤 저절로 새로 고쳐집니다" };
    return { msg: "이미 최신 판입니다" };
  }
  const r = await fetch(SITE + "version.json?t=" + Date.now(), { cache: "no-store" });
  if (!r.ok) throw new Error("http " + r.status);
  const v = await r.json();
  if (!(v.build > __BUILD__)) return { msg: "이미 최신 판입니다" };
  return { newer: v.build, url: REL + (k === "android" ? "suhak-gil.apk" : "suhak-gil-setup.exe") };
}
// 설치 파일 받기: 안드로이드는 기본 브라우저로 넘겨 받은 뒤 설치, Windows는 브라우저에서 받아 실행
export function download(url) { if (kind() === "android") location.href = url; else window.open(url, "_blank"); }
