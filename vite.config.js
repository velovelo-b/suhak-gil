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
    const list = ["./", ...files.filter(f => f !== "./sw.js" && !f.includes("LICENSE"))];
    writeFileSync(join(out, "sw.js"), readFileSync("sw-template.js", "utf8").replace("__VERSION__", "v" + Date.now()).replace("__FILES__", JSON.stringify(list)));
  }
});
export default defineConfig({ base: "./", plugins: [sw()], build: { outDir: "dist", target: "es2019", assetsInlineLimit: 0, chunkSizeWarningLimit: 2000 } });
