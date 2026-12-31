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
  const v = await remote();
  if (!(v.build > __BUILD__)) return { msg: "이미 최신 판입니다" };
  // 안드로이드: 설치 파일 쪽이 같으면 화면 묶음만 받아 바로 적용(설치 필요 없음)
  if (k === "android" && v.native === __NATIVE__) { const b = await fetchBundle(v); return { live: v.build, apply: () => applyNow(b) }; }
  return { newer: v.build, url: REL + (k === "android" ? "suhak-gil.apk" : "suhak-gil-setup.exe") };
}
// 설치 파일 받기: 안드로이드는 기본 브라우저로 넘겨 받은 뒤 설치, Windows는 브라우저에서 받아 실행
export function download(url) { if (kind() === "android") location.href = url; else window.open(url, "_blank"); }

async function remote() {
  const r = await fetch(SITE + "version.json?t=" + Date.now(), { cache: "no-store" });
  if (!r.ok) throw new Error("http " + r.status);
  return r.json();
}

// ---------- 안드로이드 자동 적용 ----------
// 앱을 열 때 인터넷이 되면 새 화면 묶음(app-bundle.zip)을 받아 두고, 다음에 열 때(앱을 내렸다 다시 열 때) 적용한다.
// 기록(IndexedDB)은 같은 자리에 그대로 남는다. 새 묶음이 15초 안에 정상으로 뜨지 않으면 플러그인이 이전 판으로 되돌린다.
// 설치 파일(안드로이드 쪽)이 바뀐 판은 자동으로 적용하지 않고, 지금처럼 '업데이트 확인'으로 설치한다.
const U = () => import("@capgo/capacitor-updater").then(m => m.CapacitorUpdater);

async function fetchBundle(v) {
  const up = await U();
  const { bundles } = await up.list();
  const have = bundles.find(b => b.version === v.build && b.status !== "error");
  return have || up.download({ url: SITE + "app-bundle.zip?b=" + encodeURIComponent(v.build), version: v.build });
}
const applyNow = async b => (await U()).set({ id: b.id });

export async function autoUpdate(note) {
  if (kind() !== "android") return;
  const up = await U();
  try { await up.notifyAppReady(); } catch (e) {} // 이 판은 정상으로 떴음(되돌리기 막기)
  await new Promise(r => setTimeout(r, 3000)); // 앱이 다 뜬 뒤에
  if (!navigator.onLine) return;
  try {
    const v = await remote();
    if (!(v.build > __BUILD__)) return;
    if (v.native !== __NATIVE__) {
      if (localStorage.getItem("apk-note") !== v.build) { localStorage.setItem("apk-note", v.build); note?.("새 설치 파일이 나왔습니다. 문제집 화면의 '업데이트 확인'으로 설치해 주세요"); }
      return;
    }
    const b = await fetchBundle(v);
    await up.next({ id: b.id });
    if (localStorage.getItem("live-note") !== v.build) { localStorage.setItem("live-note", v.build); note?.("새 판을 받아 두었습니다. 다음에 앱을 열 때 적용됩니다"); }
  } catch (e) { /* 인터넷이 끊기거나 받기에 실패하면 다음에 다시 시도 */ }
}
