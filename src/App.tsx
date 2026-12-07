import { useEffect } from "react";
import { buildView } from "./domain/view";
import { formatCutoff, formatUpdated } from "./domain/format";
import { DataPage } from "./ui/DataPage";
import { Detail } from "./ui/Detail";
import { Home } from "./ui/Home";
import { formatHash, readStoredFilter, useDataset, useRoute, useTheme, type Route } from "./state";

export function App() {
  const { route, navigate } = useRoute();
  const theme = useTheme();
  const data = useDataset();

  useEffect(() => {
    if (route.name === "data") {
      document.title = "數據 · Hades";
      return;
    }
    if (data.status !== "ready" || route.name !== "comp") {
      document.title = "Hades · 陣容強度";
      return;
    }
    const comp = data.dataset.comps.find((item) => item.id === route.id);
    document.title = comp ? `${comp.name} · Hades` : "Hades · 陣容強度";
  }, [data, route]);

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
          <p className="kicker">聯盟戰棋 · 陣容強度</p>
          <a className="wordmark" href="#/">
            Hades
          </a>
          <nav className="site-nav" aria-label="頁面">
            <a href="#/" aria-current={route.name === "home" ? "page" : undefined}>
              分層
            </a>
            <a href={formatHash({ name: "data", section: "champions" })} aria-current={route.name === "data" ? "page" : undefined}>
              數據
            </a>
          </nav>
        </div>
        {data.status === "ready" && (
          <div className="patch">
            <span className="ticket">{data.dataset.meta.patch.label}</span>
            <p>
              {data.dataset.meta.patch.setName}（圖鑑基準 19.1）
              <span>鑽石以上 · 台服 TW2 · 韓服 KR · 美服 NA1</span>
            </p>
          </div>
        )}
        <div className="header-tools">
          {data.status === "ready" && (
            <>
              <p className="updated">
                陣容資料
                <time dateTime={data.dataset.meta.generatedAt}>
                  {formatUpdated(data.dataset.meta.generatedAt)}
                </time>
              </p>
              <p className="updated">
                平衡切點
                <time dateTime={data.dataset.meta.patch.balanceCutoff}>
                  {formatCutoff(data.dataset.meta.patch.balanceCutoff)}
                </time>
              </p>
            </>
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
        {route.name === "data" ? (
          <DataPage
            section={route.section}
            query={route.q ?? ""}
            collab={route.collab ?? []}
            ranked={data.status === "ready" ? buildView(data.dataset, readStoredFilter()).ranked : null}
            onSection={(section) => navigate({ name: "data", section, q: "", collab: route.collab })}
            onQuery={(q) => navigate({ name: "data", section: route.section, q, collab: route.collab })}
            onCollab={(collab) => navigate({ name: "data", section: "collab", collab })}
          />
        ) : (
          <>
            {data.status === "loading" && <p className="empty">正在讀取陣容資料。</p>}
            {data.status === "error" && <p className="empty">{data.message}</p>}
            {data.status === "ready" && (
              <Ready datasetView={data.dataset} route={route} navigate={navigate} />
            )}
          </>
        )}
      </div>

      <footer className="site-footer">
        <p>
          綜合分 = 0.6 × 前四率 + 0.4 × (3 × 冠軍率)。三個伺服器先各自計算，再等權平均，不按對局數加權。
        </p>
        {data.status === "ready" && (
          <p>
            {data.dataset.meta.patch.note} 手動切點 {formatCutoff(data.dataset.meta.patch.balanceCutoff)}。
            右上角小標通常是關鍵羈絆；如果沒有某顆英雄專屬符文這條線就不成立，小標會改放那顆符文。
          </p>
        )}
        <p>
          右上角小標是官方羈絆六角圖或官方符文圖。英雄頭像是 Set 19 的官方商店圖。中國伺服器不在官方 API 內，這裡不提供國服數據。
        </p>
        <p className="legal">
          Hades isn&apos;t endorsed by Riot Games and doesn&apos;t reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
        </p>
      </footer>
    </>
  );
}

function Ready({
  datasetView,
  route,
  navigate,
}: {
  datasetView: Parameters<typeof buildView>[0];
  route: Exclude<Route, { name: "data" }>;
  navigate: (route: Route) => void;
}) {
  const view = buildView(datasetView, route.filter);
  if (route.name === "home") {
    return (
      <Home
        view={view}
        filter={route.filter}
        query={route.q ?? ""}
        onFilter={(filter) => navigate({ name: "home", filter, q: route.q })}
        onQuery={(q) => navigate({ name: "home", filter: route.filter, q })}
      />
    );
  }
  const current = view.ranked.find((comp) => comp.comp.id === route.id);
  if (!current) {
    return (
      <main className="detail">
        <p className="empty">
          這套陣容不在目前的樣本門檻裡。
          <a href={`#/?f=${route.filter}`}> 返回分層</a>
        </p>
      </main>
    );
  }
  return <Detail view={current} ordered={view.ranked} filter={route.filter} />;
}
