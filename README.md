# realufo.org — 所有官方 UAP archive，匯聚一處

**[繁體中文](README.md) | [English](README.en.md)**

**線上版本：[release.realufo.org](https://release.realufo.org/)** · 來自 14 個 archive 的官方政府 UAP
releases，並列保存 — offline-first、mobile-first、一字不改。

主 archive — 可搜尋的美國紀錄（PURSUE、AARO、FBI、CIA、NASA），附全文、
引用至頁的專題、release tracker 及經事實查核的個案故事 — 位於
**[realufo.org](https://realufo.org)**（[source](https://github.com/hectorchanht/realufo)）。

以 **Astro 5**（靜態輸出）建構，部署於 **Cloudflare Pages**。
Binary 檔案（PDF、影片）存放於 **GitHub Releases** + **Cloudflare R2**；
搜尋採用 **Pagefind**；每個頁面均附 **service worker**，故 archive
在沒有網絡時仍可運作。

---

## Archives

**4 個 ACTIVE** — 由 Astro 渲染，已接入導覽列、頁尾及搜尋：

| # | Archive | 來源 | Route |
| --: | --- | --- | --- |
| 1 | **PURSUE — Department of War / Releases 01–06** | <https://www.war.gov/UFO/> | [`/`](https://release.realufo.org/) |
| 2 | **AARO — All-domain Anomaly Resolution Office** | <https://www.aaro.mil/> | [`/aaro/`](https://release.realufo.org/aaro/) |
| 3 | **NASA UAP Independent Study Team** | <https://science.nasa.gov/uap/> | [`/nasa/`](https://release.realufo.org/nasa/) |
| 4 | **NARA — Project Blue Book + JFK + UAP** | <https://catalog.archives.gov/> | [`/nara/`](https://release.realufo.org/nara/) |

**11 個 DORMANT** — 完整的程式碼 + 資料 + content-collection entry 均保留於
repo；暫未由導覽列／頁尾／搜尋連結，但仍可直接以 URL 開啟。
`nz` + `uruguay` 已移植至 Astro；其餘 9 個以 git 追蹤的 legacy HTML 形式發佈。

| Archive | 來源 | Route |
| --- | --- | --- |
| 法國 — GEIPAN (CNES) | <https://www.cnes-geipan.fr/> | `/geipan/` |
| 英國 — National Archives MoD 檔案 | <https://discovery.nationalarchives.gov.uk/> | `/uk/` |
| 巴西 — Força Aérea Brasileira | <https://www.fab.mil.br/> | `/brazil/` |
| 智利 — CEFAA / SEFAA (DGAC) | <https://www.sefaa.cl/> | `/chile/` |
| 阿根廷 — CEFAe | <https://www.argentina.gob.ar/fuerzaaerea/cefae> | `/argentina/` |
| 加拿大 — LAC / Project Magnet | <https://www.bac-lac.gc.ca/> | `/canada/` |
| 意大利 — Aeronautica Militare | <https://www.aeronautica.difesa.it/> | `/italy/` |
| 紐西蘭 — NZ Defence Force | <https://www.nzdf.mil.nz/> | `/nz/` |
| 秘魯 — OIFAA (Fuerza Aérea) | <https://www.gob.pe/fap> | `/peru/` |
| 西班牙 — Ejército del Aire | <https://ejercitodelaire.defensa.gob.es/> | `/spain/` |
| 烏拉圭 — CRIDOVNI | <https://www.fau.mil.uy/> | `/uruguay/` |

跨 archive 搜尋位於 [`/search/`](https://release.realufo.org/search/)。
重新啟用 dormant archive 只需改 3 行（將其 slug 加入 `Nav.astro`、
`Footer.astro` 及 `RootLayout.astro`）。

所有 archive 共用同一套視覺語言及控制邏輯 — 由真實解密影像構成的
電影感 hero carousel、頭條列，以及
可篩選、可排序、分頁的 **evidence browser**，展示每一件
artifact 及其完整脈絡（機構、地點、事件日期、VIRIN / DVIDS ID、
遮蔽狀態、個案狀態）。檔案如存在於 archive，即由 archive 提供，
否則退回官方來源 URL。

---

## Repo 內容

```
.
├── src/                        # Astro 原始碼 — 4 個 ACTIVE archive + 共用 chrome
│   ├── pages/                  # 以檔案為本的 route
│   │   ├── index.astro         # wargov (/) — War.gov/PURSUE
│   │   ├── aaro|nasa|nara/index.astro
│   │   ├── nz|uruguay/index.astro          # dormant，但由 Astro 負責
│   │   ├── stories/index.astro, [slug].astro   # 精選個案（擷取自 legacy HTML）
│   │   ├── search.astro                    # /search/ — Pagefind UI
│   │   └── about|foia|glossary|map|timeline|whatsnew.astro   # 6 個 site-page
│   ├── layouts/                # RootLayout.astro（shell + tone map）、BaseHead.astro（head + SW 註冊）
│   ├── components/             # Card, CatalogCard, Nav, Footer, HeroCarousel, Lightbox, StructuredData
│   ├── scripts/                # invariants.ts, extractLegacyBody.ts, jsonldSchemas.ts
│   ├── styles/                 # global.css + 各 archive 的 css
│   ├── data/                   # stories.json, site-pages.json — 導覽／route manifest
│   ├── content.config.ts       # Content Collections schema（15 個 archive）
│   └── sw.ts                   # Workbox injectManifest 原始碼 → dist/sw.js
│
├── data/                       # Content-collection 資料 — data/<slug>.json（+ shard）
├── public/                     # 靜態檔直通 → dist/ 根目錄（favicon、_headers、robots、runtime data mirror）
├── legacy/                     # git 追蹤的 Astro 前 HTML — 11 個 dormant archive + site-page 原始檔
├── scripts/                    # normalise / scrape / verify（Python + bash）— 見下文
├── tests/                      # Playwright spec + 視覺 baseline + fidelity 樣本
├── slideshow/ slideshow-2/ 3/ 4/ 6/  # Releases 01–04 + 06 的 hero-carousel 影像（R05 沒有提供；git 追蹤）
├── bundles/                    # PDF/zip 來源 bundle（大多 gitignored；以 sync.sh 還原）
│
├── uap-data.csv                # ⭐ source-of-truth manifest（絕不手動編輯 — CLAUDE.md §11）
├── uap-release001.csv          # 原始 Release 01 manifest（158 條紀錄）
├── astro.config.mjs            # Astro 5 + Cloudflare adapter + AstroPWA (injectManifest) + swRelocator
├── package.json                # prebuild / build / postbuild 的 pnpm script
├── URL-CONTRACT.txt + _redirects   # canonical route（CI 設有 drift gate）
└── CLAUDE.md                   # 主規格 — 作任何改動前必讀
```

> **注意：**根目錄下各 archive 的資料夾（`aaro/`、`geipan/`、`uk/`……）
> 是**只存在於本機、已 gitignored 的下載 cache** — 沒有任何 git 追蹤的檔案，絕不
> 部署。Dormant archive 實際發佈的 HTML 位於 `legacy/<slug>/`。

---

## 快速開始

```bash
git clone https://github.com/hectorchanht/gov-ufo-archive
cd gov-ufo-archive          # 本機資料夾或名為 war-gov-ufo-release（歷史原因）

pnpm install                # Node 22.x + pnpm 9.15.9（兩者均固定版本）
pnpm dev                    # http://localhost:4321 — Astro dev server，hot reload
```

在本機 build 完整的 deploy artifact：

```bash
pnpm build                  # prebuild → astro build → postbuild
pnpm preview                # 以與 Cloudflare Pages 完全相同的方式提供 dist/
```

在瀏覽器測試 control（`pnpm build` 最後會刪去頁面 HTML，故只用 Astro build）：

```bash
pnpm exec astro build
python3 -m http.server 4329 --directory dist &
PREVIEW_URL=http://localhost:4329 pnpm exec playwright test -c tests/playwright.config.ts kit-controls lightbox pagination
```

`pnpm build` 分三個階段執行：

1. **`prebuild`** — `python3 scripts/normalize-csv.py` 解析 `uap-data.csv`
   （source of truth），將 PDF／影片 URL 改寫至 Cloudflare R2，並輸出
   `data/wargov.json` + shard。
2. **`astro build`** — 由 content collections 將 4 個 active archive 渲染
   至 `dist/`（`output: 'static'`，沒有 SSR）。
3. **`postbuild`** — `bash scripts/copy-legacy-archives.sh` 對 `dist/` 執行
   Pagefind，將 11 個 dormant archive 以 git 追蹤的 legacy HTML 複製至
   `dist/<slug>/`（經 `git ls-files`，故 gitignored 的 PDF／影片絕不會
   被複製），並建立 sitemap。強制執行 CF Pages 每檔 25 MiB 上限。

### 填充龐大的本機 mirror（可選）

Binary 檔案不納入 Git，在 production 由 GitHub Releases + R2
提供。如要下載 PDF／影片的完整本機副本：

```bash
pip install curl_cffi        # 唯一的非 stdlib 依賴（Akamai TLS impersonation）
./scripts/sync.sh            # 互動式選單；idempotent — 略過磁碟上已有的檔案
```

可選 flag：

```bash
./scripts/sync.sh --all          # 完整執行
./scripts/sync.sh --aaro-only    # 只處理一個 archive（替換 slug）
./scripts/sync.sh --no-videos    # 略過多 GB 的影片
./scripts/sync.sh --no-build     # 只下載
```

---

## 運作方式

**靜態網站，沒有 hydration framework。** 零 React/Vue/Svelte。所有
互動均為 `<script is:inline>` vanilla JS，遵循 CLAUDE.md §7
invariant（lightbox、hamburger 導覽、`/` 聚焦搜尋、篩選／排序、`?q=`
持久保存）。Card 均預先渲染 — 停用 JS 或離線時，archive 仍可
瀏覽。

### 資料 pipeline

```
uap-data.csv ──(prebuild)──► scripts/normalize-csv.py ──► data/wargov.json (+shards)
                                                          │
per-archive JSON  ◄──(normalize-<slug>.py)               │
                                                          ▼
                                    src/content.config.ts  (Zod-strict schema, 15 collections)
                                                          │
                                    astro build ──► dist/  (4 active archives rendered)
                                                          │
                              copy-legacy-archives.sh ──► dist/<slug>/  (11 dormant, from legacy/)
                                                          │
                              pagefind --site dist ──► dist/pagefind/  (search index)
                                                          ▼
                                    wrangler pages deploy dist/  ──►  Cloudflare Pages
```

- **Content collections**（`src/content.config.ts`）為每個 archive slug
  定義一個 collection。採用 `.strict()` Zod schema — 未知欄位會令 build
  硬性失敗，而非靜默丟棄。任何地方均**不使用 `z.transform()`/`z.preprocess()`**，
  故彎引號、em-dash 及重音符號均可 byte-exact 往返（content-fidelity
  guard，由 115 個樣本的測試驗證）。
- **搜尋** — Pagefind 只索引帶有 `data-pagefind-body` 的頁面（4 個
  active archive）；dormant 頁面輸出 `data-pagefind-ignore`。
- **離線** — `@vite-pwa/astro` 以 `injectManifest` 編譯 `src/sw.ts`
  （Workbox 7，5 層 runtime cache）。註冊程式在
  `BaseHead.astro` 內手寫，並設 `updateViaCache: 'none'`（kill-switch invariant）。

### `scripts/` 清單

保留（Astro 時代）：`normalize-*.py`（content-collection writer）、
`copy-legacy-archives.sh`（postbuild）、`build-redirects.py`（URL-contract drift
gate）、`dl-*.sh` + `scrape-*.py` + `spider.py`（本機 sync／Phase 5 scrape）、
`verify-*.{py,sh}`（CI gate）、`sync.sh`（互動式 sync 入口）。

已由 Plan 04-20 退役（CI 經 `scripts/verify-python-retired.sh` 強制確保不存在）：
舊有的 `build-wargov.py`、`build-details.py`、`sync-nav.py`、`sync-footer.py`、
`parse-aaro.py`，以及各 archive 的 `build-*.py` HTML generator — 已由 Astro +
content collections 取代。見
`.planning/decisions/python-build-retired.md`。

---

## 持續整合（`.github/workflows/`）

| Workflow | 觸發 | 工作 |
| --- | --- | --- |
| `deploy-cf-pages.yml` | push 至 `main`、手動 | `pnpm build` → `wrangler pages deploy dist/`（後備 deploy 途徑）。 |
| `kit-controls.yml` | 涉及網站路徑的 push | 以 Playwright 在 320px 測試 `@dawn-studio/components` 的 filter、select、搜尋及 archive viewer；並在 desktop 測試 viewer 與分頁。 |
| `lighthouse.yml` | 涉及網站路徑的 push / PR | Lighthouse CI Core Web Vitals + a11y + SEO。設定檔 `.lighthouserc.json`。 |
| `links.yml` | push、PR、每週 | [lychee] 失效連結檢查。忽略的 host 列於 `.lycheeignore`。 |
| `quality-gates.yml` | （matrix；`deployment_status` trigger 目前停用） | fidelity / tone-colours / redirects / 流動版 Lighthouse budget gate。 |
| `r2-sync.yml` | 手動／限定路徑 | 將 binary 鏡像至 Cloudflare R2（`assets.realufo.org`）。 |
| `scrape.yml` | 每週 + 手動 | 重新 scrape dormant 來源（Phase 5 範圍 — 待重寫）。 |

CI 使用的 secret：`CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID`、
`CLOUDFLARE_R2_ACCESS_KEY`、`CLOUDFLARE_R2_SECRET_KEY`、`LHCI_GITHUB_APP_TOKEN`。

---

## Hosting

**Cloudflare Pages**（project `realufo`，production branch `main`）。Build
指令 `pnpm build`，輸出 `dist/`。自訂域名 `release.realufo.org`；每次 deploy 的
預覽位於 `https://<sha>.realufo.pages.dev/`。Apex `realufo.org` 由
另一個 `realufo-superpower` Cloudflare Worker 提供（route `realufo.org/*`），
並非由此 repo 提供。

**Binary CDN。** 已 commit 的圖片留在 Git（體積小、經常顯示）。PDF 及
影片均排除（`.gitignore` §5.2：任何 > 100 MB 的檔案、所有 PDF 資料夾、所有
影片資料夾），並由以下途徑提供：

- **GitHub Releases** — `videos-v1`（mp4）、`pdfs-v1`（PDF），以及各 archive 的
  tag。URL 格式：
  `https://github.com/hectorchanht/gov-ufo-archive/releases/download/<tag>/<file>`。
- **Cloudflare R2** — bucket `realufo`，經 `assets.realufo.org` 提供。用於
  4 個 active archive 的 binary 及 >2 GB 的超額檔案。

本機沒有的 asset 會以 `SOURCE` badge 顯示，並連結至
官方 URL。圖片以 `<img onerror>` 自動退回；影片則使用
兩個 `<source>` 子元素（本機 + 遠端）。HTML 從不需要更改 —
每次 build 均根據磁碟／R2 的現況重新產生 manifest。

---

## 為何採用兩種 scrape 策略？

| 來源 | 難處 | 採用方法 |
| --- | --- | --- |
| `www.war.gov`, `www.aaro.mil` | Akamai TLS fingerprinting 封鎖 `curl`/`wget`/`requests`。 | `curl_cffi`（Chrome TLS impersonation），以 Wayback 作後備。 |
| `cdn.dvidshub.net`、AARO cloudfront | 公開 CDN。 | 直接 `curl`。 |
| `discovery.nationalarchives.gov.uk` | 官方 Discovery JSON API。 | 直接讀取分頁 JSON。 |
| `cnes-geipan.fr`, `sefaa.cl`, `fab.mil.br`, … | 純 HTML，部分前置 Cloudflare。 | `spider.py`（BFS crawl + rate limit）。 |

若 `curl_cffi` 仍從 war.gov 收到 403，所用 IP 很可能屬於 Akamai 封鎖的已知
data-center／VPN IP — 請改由住宅網絡執行。

---

## 頁面功能（所有 archive）

- **電影感 hero carousel**，輪播解密影像及影片。
- **頭條列** — 以 4–6 張 card 濃縮任務重點。
- **Evidence browser** — 類型 tab，按狀態／標題／日期／機構排序，按
  地區／機構／個案狀態／遮蔽情況篩選，全文搜尋，每頁 12/24/48/96 項，
  並設分頁。
- **每件 asset 均附完整脈絡** — 機構、事件日期及地點、發佈日期、
  VIRIN、DVIDS ID、PDF／影片配對、alt text、個案狀態 badge。
- **Click 即預覽的 lightbox** — 圖片、影片、音訊、PDF 均在原位開啟；
  `Esc` 關閉，←/→ 切換，流動裝置可 swipe。
- **`LOCAL`／`SOURCE` badge**，清楚顯示檔案是存於
  archive，抑或連結至官方 URL。
- **跨 archive 搜尋**位於 `/search/`，支援 `?q=` deep link 及 `/` 快捷鍵。

---

## 備註及限制

- **按司法管轄區標明公有領域歸屬** — 美國 17 U.S.C. § 105、英國 OGL
  v3、法國 Loi 78-753、巴西 LAI 12.527/2011、智利 20.285、阿根廷
  27.275、意大利 D.lgs. 33/2013、西班牙 19/2013、烏拉圭 18.381。內容
  均按原始刊物一字不改地轉載。
- **Releases 03–06**（war.gov，2026 年 6 月 12 日 – 9 月 18 日）新增 228 行（72 + 40 +
  41 + 75）。所有連結的 PDF 及影片均已在 R2。超出 wrangler 單次 PUT 300 MiB
  上限的檔案（例如 `DOD_111764796.mp4` ≈ 2.99 GiB、`DOD_111985823.mp4`
  ≈ 765 MiB）以 aws CLI 經 S3 multipart 上載。Ingest 步驟：
  `.agents/skills/wargov-release-ingest/SKILL.md`。
- 部分 AARO PDF／圖片從未獲 Wayback Machine 存檔，亦已無法
  直接由 aaro.mil 取得（Akamai）— 這些項目顯示 `SOURCE` badge；
  點擊後可能出現 403。

---

## 授權條款

`scripts/` 及 `src/` 內的程式碼：MIT。
存檔內容：各來源所屬國家的公有領域制度（見上文）。

## 聯絡

- hello@realufo.org
