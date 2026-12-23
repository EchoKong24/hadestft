import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFavorites } from "./domain/favorites";
import { mergeSameSignatureComps } from "./domain/mergeComps";
import { buildView } from "./domain/view";
import { formatCutoff, formatUpdated, rankFloorLabel } from "./domain/format";
import { CompareBar } from "./ui/CompareBar";
import { Home } from "./ui/Home";
import { HomeSkeleton, PageSkeleton } from "./ui/Skeleton";
import { formatHash, readStoredFilter, useDataset, useRoute, useTheme, type Route } from "./state";

const loadArtifactPage = () => import("./ui/ArtifactPage");
const loadChampionPage = () => import("./ui/ChampionPage");
const loadCommandPalette = () => import("./ui/CommandPalette");
const loadCompareModal = () => import("./ui/CompareModal");
const loadDataPage = () => import("./ui/DataPage");
const loadDetail = () => import("./ui/Detail");
const loadForecastPage = () => import("./ui/ForecastPage");
const loadTeamBuilder = () => import("./ui/TeamBuilder");

const ArtifactPage = lazy(() => loadArtifactPage().then((m) => ({ default: m.ArtifactPage })));
const ChampionPage = lazy(() => loadChampionPage().then((m) => ({ default: m.ChampionPage })));
const CommandPalette = lazy(() => loadCommandPalette().then((m) => ({ default: m.CommandPalette })));
const CompareModal = lazy(() => loadCompareModal().then((m) => ({ default: m.CompareModal })));
const DataPage = lazy(() => loadDataPage().then((m) => ({ default: m.DataPage })));
const Detail = lazy(() => loadDetail().then((m) => ({ default: m.Detail })));
const ForecastPage = lazy(() => loadForecastPage().then((m) => ({ default: m.ForecastPage })));
const TeamBuilder = lazy(() => loadTeamBuilder().then((m) => ({ default: m.TeamBuilder })));

export function App() {
  const { route, navigate } = useRoute();
  const theme = useTheme();
  const data = useDataset();
  const favorites = useFavorites();
  const [championTitle, setChampionTitle] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const navRef = useRef<HTMLElement>(null);
  const handleChampionTitle = useCallback((name: string | null) => setChampionTitle(name), []);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav || nav.scrollWidth <= nav.clientWidth + 2) return;
    const active = nav.querySelector<HTMLElement>('[aria-current="page"]');
    active?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [route]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const merged = useMemo(
    () => (data.status === "ready" ? mergeSameSignatureComps(data.dataset) : null),
    [data],
  );

  useEffect(() => {
    if (route.name === "artifacts") {
      document.title = "神器適配 · Hades";
      return;
    }
    if (route.name === "forecast") {
      document.title = "版本預測 · Hades";
      return;
    }
    if (route.name === "builder") {
      document.title = "陣容模擬器 · Hades";
      return;
    }
    if (route.name === "champion") {
      document.title = championTitle ? `${championTitle} · 英雄資料 · Hades` : "英雄資料 · Hades";
      return;
    }
    if (route.name === "data") {
      document.title = route.section === "collab" ? "合作查詢 · Hades" : "數據圖鑑 · Hades";
      return;
    }
    if (!merged || route.name !== "comp") {
      document.title = "Hades · 聯盟戰棋 S19 陣容攻略";
      return;
    }
    const resolvedId = merged.aliases.get(route.id) ?? route.id;
    const comp = merged.dataset.comps.find((item) => item.id === resolvedId);
    document.title = comp ? `${comp.name} · Hades` : "Hades · 聯盟戰棋 S19 陣容攻略";
  }, [merged, route, championTitle]);

  const activeFilter = route.name === "home" || route.name === "comp" ? route.filter : readStoredFilter();
  const dataRanked = useMemo(
    () => (merged ? buildView(merged.dataset, activeFilter).ranked : null),
    [merged, activeFilter],
  );

  const toggleCompare = useCallback((id: string) => {
    setCompareIds((cur) => {
      if (cur.includes(id)) {
        const next = cur.filter((x) => x !== id);
        if (next.length < 2) setCompareOpen(false);
        return next;
      }
      return cur.length >= 2 ? [cur[1]!, id] : [...cur, id];
    });
  }, []);

  const comparedComps = useMemo(() => {
    if (!dataRanked || compareIds.length === 0) return [];
    const byId = new Map(dataRanked.map((v) => [v.comp.id, v]));
    return compareIds.map((id) => byId.get(id)).filter((v): v is NonNullable<typeof v> => Boolean(v));
  }, [dataRanked, compareIds]);

  const isCollab = route.name === "data" && route.section === "collab";
  const isData = route.name === "data" && route.section !== "collab";

  return (
    <>
      <a className="skip" href="#content">
        跳至內容
      </a>
      {data.status === "ready" && data.dataset.meta.isSample && (
        <p className="banner" role="status">
          {data.dataset.meta.disclaimer}
        </p>
      )}
      <header className="site-header">
        <div className="brand">
          <a className="wordmark" href="#/">
            Hades
          </a>
        </div>
        <nav className="site-nav" aria-label="主導覽" ref={navRef}>
          <a href="#/" aria-current={route.name === "home" || route.name === "comp" ? "page" : undefined}>
            陣容攻略
          </a>
          <a
            href="#/artifacts"
            aria-current={route.name === "artifacts" ? "page" : undefined}
            onMouseEnter={() => void loadArtifactPage()}
            onFocus={() => void loadArtifactPage()}
          >
            神器適配
          </a>
          <a
            href="#/forecast"
            aria-current={route.name === "forecast" ? "page" : undefined}
            onMouseEnter={() => void loadForecastPage()}
            onFocus={() => void loadForecastPage()}
          >
            版本預測
          </a>
          <a
            href={formatHash({ name: "data", section: "champions" })}
            aria-current={isData ? "page" : undefined}
            onMouseEnter={() => void loadDataPage()}
            onFocus={() => void loadDataPage()}
          >
            數據圖鑑
          </a>
          <a
            href={formatHash({ name: "data", section: "collab" })}
            aria-current={isCollab ? "page" : undefined}
            onMouseEnter={() => void loadDataPage()}
            onFocus={() => void loadDataPage()}
          >
            合作查詢
          </a>
          <a
            href={formatHash({ name: "builder" })}
            aria-current={route.name === "builder" ? "page" : undefined}
            onMouseEnter={() => void loadTeamBuilder()}
            onFocus={() => void loadTeamBuilder()}
          >
            陣容模擬器
          </a>
        </nav>
        <div className="header-tools">
          <button
            type="button"
            className="cmd-trigger"
            aria-label="開啟全站快速搜尋"
            onMouseEnter={() => void loadCommandPalette()}
            onFocus={() => void loadCommandPalette()}
            onClick={() => setPaletteOpen(true)}
          >
            <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true">
              <path
                fill="currentColor"
                fillRule="evenodd"
                d="M9 3.5a5.5 5.5 0 1 0 3.473 9.766l3.63 3.63a.75.75 0 1 0 1.06-1.06l-3.63-3.63A5.5 5.5 0 0 0 9 3.5ZM5 9a4 4 0 1 1 8 0 4 4 0 0 1-8 0Z"
                clipRule="evenodd"
              />
            </svg>
            <span className="cmd-trigger-label">搜尋</span>
            <kbd>⌘K</kbd>
          </button>
          {data.status === "ready" && (
            <span className="ticket" title={`圖鑑基準 Set 19（${data.dataset.meta.patch.label}）`}>
              {data.dataset.meta.patch.label} · {data.dataset.meta.patch.setName}
            </span>
          )}
          <button
            type="button"
            className="theme-toggle"
            aria-pressed={theme.theme === "light"}
            onClick={theme.toggle}
          >
            {theme.theme === "dark" ? "淺色" : "深色"}
          </button>
        </div>
      </header>

      <div id="content">
        <Suspense fallback={<PageSkeleton />}>
          {route.name === "not-found" ? (
            <main className="detail">
              <h1>找不到這個頁面（404）</h1>
              <p className="empty">
                網址 <code>{route.path}</code> 不存在。
                <a href="#/"> 返回陣容攻略首頁</a>
              </p>
            </main>
          ) : route.name === "artifacts" ? (
            <ArtifactPage
              mode={route.mode}
              selectedArtifactId={route.artifactId ?? ""}
              selectedChampionId={route.championId ?? ""}
              selectedCompId={route.compId ?? ""}
              ranked={dataRanked}
              onNavigate={navigate}
            />
          ) : route.name === "builder" ? (
            <TeamBuilder
              encoded={route.u ?? ""}
              collab={route.collab ?? []}
              onChange={(u, collab) => navigate({ name: "builder", u, collab })}
            />
          ) : route.name === "forecast" ? (
            merged ? (
              <ForecastPage dataset={merged.dataset} />
            ) : data.status === "error" ? (
              <p className="empty">{data.message}</p>
            ) : (
              <PageSkeleton label="正在載入版本預測" />
            )
          ) : route.name === "champion" ? (
            <ChampionPage
              championId={route.id}
              ranked={dataRanked}
              onTitle={handleChampionTitle}
            />
          ) : route.name === "data" ? (
            <DataPage
              section={route.section}
              query={route.q ?? ""}
              collab={route.collab ?? []}
              ranked={dataRanked}
              onSection={(section) => navigate({ name: "data", section, q: "", collab: route.collab })}
              onQuery={(q) => navigate({ name: "data", section: route.section, q, collab: route.collab })}
              onCollab={(collab) => navigate({ name: "data", section: "collab", collab })}
            />
          ) : (
            <>
              {data.status === "loading" && (route.name === "home" ? <HomeSkeleton /> : <PageSkeleton label="正在載入陣容詳情" />)}
              {data.status === "error" && <p className="empty">{data.message}</p>}
              {merged && (
                <Ready
                  datasetView={merged.dataset}
                  aliases={merged.aliases}
                  route={route}
                  navigate={navigate}
                  favoriteIds={favorites.ids}
                  onToggleFavorite={favorites.toggle}
                  onClearFavorites={favorites.clear}
                  compareIds={compareIds}
                  onToggleCompare={toggleCompare}
                  onPreloadArtifacts={() => void loadArtifactPage()}
                  onPreloadDetail={() => void loadDetail()}
                  onPreloadData={() => void loadDataPage()}
                  onPreloadForecast={() => void loadForecastPage()}
                  onPreloadBuilder={() => void loadTeamBuilder()}
                />
              )}
            </>
          )}
        </Suspense>
      </div>

      <CompareBar
        comps={comparedComps}
        onRemove={toggleCompare}
        onClear={() => {
          setCompareIds([]);
          setCompareOpen(false);
        }}
        onOpen={() => setCompareOpen(true)}
        onPreload={() => void loadCompareModal()}
      />

      <Suspense fallback={null}>
        {paletteOpen && (
          <CommandPalette
            open={paletteOpen}
            onClose={() => setPaletteOpen(false)}
            ranked={dataRanked}
            filter={activeFilter}
          />
        )}
        {compareOpen && comparedComps.length === 2 && (
          <CompareModal
            open={compareOpen}
            comps={[comparedComps[0]!, comparedComps[1]!]}
            filter={activeFilter}
            onClose={() => setCompareOpen(false)}
            onSwap={() => setCompareIds((cur) => (cur.length === 2 ? [cur[1]!, cur[0]!] : cur))}
          />
        )}
      </Suspense>

      <footer className="site-footer">
        {data.status === "ready" && (
          <p className="footer-meta">
            最後更新：
            <time dateTime={data.dataset.meta.generatedAt}>
              {formatUpdated(data.dataset.meta.generatedAt)}
            </time>
            {" · "}平衡切點：
            <time dateTime={data.dataset.meta.patch.balanceCutoff}>
              {formatCutoff(data.dataset.meta.patch.balanceCutoff)}
            </time>
            {" · "}對局窗 {data.dataset.meta.patch.label} · 圖鑑基準 Set 19（Data Dragon 16.23.1）
          </p>
        )}
        <p>
          綜合分 = 0.6 × 前四率 + 0.4 × (3 × 冠軍率)。
          {data.status === "ready"
            ? `台服（TW2）、美服（NA1）${rankFloorLabel(data.dataset.meta.rankFilter)}各自計算比率後等權平均，不按對局數加權。韓服不計入。`
            : null}
        </p>
        <p>
          右上角小標是官方羈絆六角圖或必要英雄專屬符文圖。英雄頭像是 Set 19 官方商店圖。中國伺服器不在官方 API 內，這裡不提供國服數據。
        </p>
        <p className="legal">
          本站為非官方攻略工具，未獲 Riot Games 背書，亦不代表 Riot Games 或任何《英雄聯盟》／《聯盟戰棋》官方人員立場。Hades isn&apos;t endorsed by Riot Games and doesn&apos;t reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
        </p>
      </footer>
    </>
  );
}

function Ready({
  datasetView,
  aliases,
  route,
  navigate,
  favoriteIds,
  onToggleFavorite,
  onClearFavorites,
  compareIds,
  onToggleCompare,
  onPreloadArtifacts,
  onPreloadDetail,
  onPreloadData,
  onPreloadForecast,
  onPreloadBuilder,
}: {
  datasetView: Parameters<typeof buildView>[0];
  aliases: ReadonlyMap<string, string>;
  route: Extract<Route, { name: "home" | "comp" }>;
  navigate: (route: Route) => void;
  favoriteIds: string[];
  onToggleFavorite: (id: string) => void;
  onClearFavorites: () => void;
  compareIds: string[];
  onToggleCompare: (id: string) => void;
  onPreloadArtifacts: () => void;
  onPreloadDetail: () => void;
  onPreloadData: () => void;
  onPreloadForecast: () => void;
  onPreloadBuilder: () => void;
}) {
  const view = useMemo(() => buildView(datasetView, route.filter), [datasetView, route.filter]);
  if (route.name === "home") {
    return (
      <Home
        view={view}
        meta={datasetView.meta}
        filter={route.filter}
        query={route.q ?? ""}
        onFilter={(filter) => navigate({ name: "home", filter, q: route.q })}
        onQuery={(q) => navigate({ name: "home", filter: route.filter, q })}
        favoriteIds={favoriteIds}
        onToggleFavorite={onToggleFavorite}
        onClearFavorites={onClearFavorites}
        compareIds={compareIds}
        onToggleCompare={onToggleCompare}
        onPreloadArtifacts={onPreloadArtifacts}
        onPreloadDetail={onPreloadDetail}
        onPreloadData={onPreloadData}
        onPreloadForecast={onPreloadForecast}
        onPreloadBuilder={onPreloadBuilder}
      />
    );
  }
  const resolvedId = aliases.get(route.id) ?? route.id;
  const current =
    view.ranked.find((comp) => comp.comp.id === resolvedId) ??
    view.weakHidden.find((comp) => comp.comp.id === resolvedId);
  if (!current) {
    const existsInDataset = datasetView.comps.some((comp) => comp.id === resolvedId);
    return (
      <main className="detail">
        <h1>{existsInDataset ? "樣本不足" : "找不到這套陣容"}</h1>
        <p className="empty">
          {existsInDataset ? (
            <>
              這套陣容在目前的樣本門檻下場數不足。
              <a
                href="#/"
                onClick={(e) => {
                  e.preventDefault();
                  navigate({ name: "comp", id: resolvedId, filter: "all" });
                }}
              >
                {" "}切換至「全部」檢視
              </a>
            </>
          ) : (
            <>
              找不到代號為「{route.id}」的陣容，可能已隨版本調整或網址有誤。
              <a href="#/"> 返回陣容攻略</a>
            </>
          )}
        </p>
      </main>
    );
  }
  return (
    <Detail
      view={current}
      ordered={view.ranked}
      filter={route.filter}
      favorite={favoriteIds.includes(current.comp.id)}
      onToggleFavorite={() => onToggleFavorite(current.comp.id)}
      compared={compareIds.includes(current.comp.id)}
      onToggleCompare={() => onToggleCompare(current.comp.id)}
    />
  );
}
