---
name: pav-seo-triage-release
description: >-
  Triage daily SEO patrol alerts or GSC drops for pixelartvillage.org and execute
  clean, single-page sequential releases from origin/main with independent review
  and live verification. Use when the user shares a Pixel Art Village SEO dashboard
  alert, asks to audit/fix specific converter or locale pages, or requests sequential
  SEO releases in this repo.
---

# Pixel Art Village SEO 巡检排查与逐页干净发版

## 阶段一：只读排查与优先级分级（默认不改文件）

1. **三方比对（先排除“本地已改未推”）**：
   - 同时核对线上实页 HTML、`origin/main` 与本地 `main` / `docs/ITERATION.md`，避免把未推送改动误判为线上故障。
2. **GSC 词表证据**：
   - 拉取目标页近 28 天与近 7 天 `gsc_page_keywords`（必要时查同类兄弟页，如 `/converter/gif-to-sprite-sheet/`，排除站内抢词）。
   - 区分高性价比真问题（穿帮/英文回退、核心词缺漏）与低优先级零点击速查词（如 `4x6 in pixels`）。
3. **多语言页穿帮扫描**：
   - 涉及 `/<lang>/` 时，全量扫描 `public/locales/<lang>/translation.json` 中的 AI 翻译提示词残留（如 `already in`、`translate`、`I notice the text` 等）、英文回退、`faq.items` 污染及不实的“无大小限制”。

## 阶段二：逐页顺序干净发版（仅在用户明确授权后执行）

每轮严格只动 1 个明确页面或 1 个明确内容源，逐项跑完再进下一项：

1. **切干净工作树**：`git fetch origin`，从最新 `origin/main` 建独立临时 worktree（位于活跃临时区），`package-lock.json` 一致时软链 `node_modules`。
2. **按红线最小改动**：
   - 改目标内容文件 + `docs/ITERATION.md`。
   - 完整标题 **55–60 字符**（品牌不重复，全站唯一）；完整描述 **150–155 字符**（同时满足 150–160 规则且防 `prerender-spa.cjs` 155 字符截断）。
3. **本地构建与双检查**：
   - 使用 Node 20（`/Users/elng/.nvm/versions/node/v20.19.0/bin`）运行 `npm run lint && npm run typecheck && npm run build && npm run sitemap:verify`。
   - 解析 `dist/` 目标 HTML 核对精确字符数、`canonical`、OG/Twitter、JSON-LD 与无穿帮残留。
   - 调用只读 Codex（`codex exec -s read-only`）独立复查本轮 `git diff`。
   - 用 Orca 内置浏览器（`orca browser`）打开本地预览页，执行 DOM 核验并目视核查截图。
4. **干净提交与线上验收**：
   - 回滚 `prebuild` 自动重生成的无关 `public/pseo-og/`、`public/sitemap.xml`、`public/sitemap-hreflang-reference.xml`。
   - 仅提交本轮目标文件与 `docs/ITERATION.md`，推送 `HEAD:main`。
   - 核对 GitHub Actions（CI / Deploy）与正式域名 `https://pixelartvillage.org` 实页 HTTP 200 及最终标签，确认生效后再进入下一项。
5. **收尾清理**：全部完成后 `git worktree remove --force` 并 `git worktree prune`，不污染主工作区。
