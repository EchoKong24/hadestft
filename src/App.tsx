import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
import { mergeSameSignatureComps } from "./domain/mergeComps";
import { buildView } from "./domain/view";
import { formatCutoff, formatUpdated, rankFloorLabel } from "./domain/format";
import { Home } from "./ui/Home";
import { HomeSkeleton, PageSkeleton } from "./ui/Skeleton";
import { formatHash, readStoredFilter, useDataset, useRoute, useTheme, type Route } from "./state";

const loadChampionPage = () => import("./ui/ChampionPage");
const loadDataPage = () => import("./ui/DataPage");
const loadDetail = () => import("./ui/Detail");
const loadForecastPage = () => import("./ui/ForecastPage");
const loadTeamBuilder = () => import("./ui/TeamBuilder");

const ChampionPage = lazy(() => loadChampionPage().then((m) => ({ default: m.ChampionPage })));
const DataPage = lazy(() => loadDataPage().then((m) => ({ default: m.DataPage })));
const Detail = lazy(() => loadDetail().then((m) => ({ default: m.Detail })));
const ForecastPage = lazy(() => loadForecastPage().then((m) => ({ default: m.ForecastPage })));
const TeamBuilder = lazy(() => loadTeamBuilder().then((m) => ({ default: m.TeamBuilder })));

export function App() {
  const { route, navigate } = useRoute();
  const theme = useTheme();
  const data = useDataset();
  const [championTitle, setChampionTitle] = useState<string | null>(null);
  const handleChampionTitle = useCallback((name: string | null) => setChampionTitle(name), []);

  const merged = useMemo(
    () => (data.status === "ready" ? mergeSameSignatureComps(data.dataset) : null),
    [data],
  );

  useEffect(() => {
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

  const dataRanked = useMemo(
    () => (merged ? buildView(merged.dataset, readStoredFilter()).ranked : null),
    [merged],
  );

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
        <nav className="site-nav" aria-label="主導覽">
          <a href="#/" aria-current={route.name === "home" || route.name === "comp" ? "page" : undefined}>
            陣容攻略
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
          {data.status === "ready" && (
            <span className="ticket" title="圖鑑基準 19.1">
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
            {" · "}對局窗 {data.dataset.meta.patch.label} · 圖鑑基準 19.1（Data Dragon 16.23.1）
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
  onPreloadDetail,
  onPreloadData,
  onPreloadForecast,
  onPreloadBuilder,
}: {
  datasetView: Parameters<typeof buildView>[0];
  aliases: ReadonlyMap<string, string>;
  route: Extract<Route, { name: "home" | "comp" }>;
  navigate: (route: Route) => void;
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
  return <Detail view={current} ordered={view.ranked} filter={route.filter} />;
}
