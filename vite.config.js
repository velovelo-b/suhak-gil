import { execSync } from "child_process";
import { defineConfig } from "vite";
import { readFileSync, writeFileSync, readdirSync, statSync } from "fs";
import { join, relative } from "path";
// 빌드 뒤 dist의 모든 파일 목록으로 sw.js를 만든다
const sw = () => ({
  name: "make-sw", apply: "build",
  closeBundle() {
    const out = "dist", files = [];
    const walk = d => readdirSync(d).forEach(f => { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : files.push("./" + relative(out, p).split("\\").join("/")); });
    walk(out);
    const list = ["./", ...files.filter(f => f !== "./sw.js" && f !== "./version.json" && !f.includes("LICENSE"))];
    writeFileSync(join(out, "version.json"), JSON.stringify({ build: stamp }));
    writeFileSync(join(out, "sw.js"), readFileSync("sw-template.js", "utf8").replace("__VERSION__", "v" + Date.now()).replace("__FILES__", JSON.stringify(list)));
  }
});
// 판 표시는 커밋 시각(한국 시간): 웹·안드로이드·Windows가 같은 커밋이면 같은 판으로 보이게
let t = Date.now();
try { t = Date.parse(execSync("git log -1 --format=%cI", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim()) || t; } catch (e) {}
const stamp = new Date(t + 9 * 3600e3).toISOString().slice(0, 16).replace("T", " ");
export default defineConfig({ base: "./", define: { __BUILD__: JSON.stringify(stamp) }, plugins: [sw()], build: { outDir: "dist", target: "es2019", assetsInlineLimit: 0, chunkSizeWarningLimit: 2000 } });
