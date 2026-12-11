import { useEffect, useState } from "react";
import { isDataSection, type DataSection } from "./domain/reference";
import { isFilterId, type FilterId } from "./domain/score";
import type { Dataset } from "./domain/types";

export type Route =
  | { name: "home"; filter: FilterId; q?: string }
  | { name: "comp"; id: string; filter: FilterId }
  | { name: "champion"; id: string }
  | { name: "data"; section: DataSection; q?: string; collab?: string[] }
  | { name: "builder"; u?: string; collab?: string[] }
  | { name: "forecast" }
  | { name: "not-found"; path: string };

const FILTER_KEY = "hades-filter";

export function readStoredFilter(): FilterId {
  try {
    const value = localStorage.getItem(FILTER_KEY);
    return isFilterId(value) ? value : "all";
  } catch {
    return "all";
  }
}

export function parseHash(hash: string, fallback: FilterId = "all"): Route {
  const raw = hash.replace(/^#/, "") || "/";
  const [path, query = ""] = raw.split("?");
  const params = new URLSearchParams(query);
  const requested = params.get("f");
  const filter: FilterId = params.has("f") ? (isFilterId(requested) ? requested : "all") : fallback;
  const q = params.get("q") ?? "";
  if (path === "/builder" || path === "/builder/") {
    return {
      name: "builder",
      u: params.get("u") ?? "",
      collab: params.getAll("c").map((name) => name.trim()).filter(Boolean),
    };
  }
  if (path === "/data" || path === "/data/") {
    const section = params.get("s");
    return {
      name: "data",
      section: isDataSection(section) ? section : "champions",
      q,
      collab: params.getAll("c").map((name) => name.trim()).filter(Boolean),
    };
  }
  const comp = path.match(/^\/comp\/([^/]+)\/?$/);
  if (comp?.[1]) return { name: "comp", id: decodeURIComponent(comp[1]), filter };
  const champion = path.match(/^\/champion\/([^/]+)\/?$/);
  if (champion?.[1]) return { name: "champion", id: decodeURIComponent(champion[1]) };
  if (path === "/forecast" || path === "/forecast/") return { name: "forecast" };
  if (path === "/" || path === "") return { name: "home", filter, q };
  return { name: "not-found", path };
}

export function formatHash(route: Route): string {
  if (route.name === "forecast") return "#/forecast";
  if (route.name === "not-found") return `#${route.path}`;
  if (route.name === "champion") return `#/champion/${encodeURIComponent(route.id)}`;
  if (route.name === "builder") {
    const params = new URLSearchParams();
    if (route.u) params.set("u", route.u);
    for (const name of route.collab ?? []) params.append("c", name);
    const qs = params.toString();
    return qs ? `#/builder?${qs}` : "#/builder";
  }
  if (route.name === "comp") {
    const query = route.filter === "all" ? "" : `?f=${route.filter}`;
    return `#/comp/${encodeURIComponent(route.id)}${query}`;
  }
  const params = new URLSearchParams();
  if (route.name === "home") {
    if (route.filter !== "all") params.set("f", route.filter);
    if (route.q) params.set("q", route.q);
    const qs = params.toString();
    return qs ? `#/?${qs}` : "#/";
  }
  if (route.section !== "champions") params.set("s", route.section);
  if (route.q) params.set("q", route.q);
  for (const name of route.collab ?? []) params.append("c", name);
  const qs = params.toString();
  return qs ? `#/data?${qs}` : "#/data";
}

export function useRoute(): { route: Route; navigate: (route: Route) => void } {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash, readStoredFilter()));
  useEffect(() => {
    const onHash = () => setRoute(parseHash(window.location.hash, readStoredFilter()));
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => {
    if (route.name !== "home" && route.name !== "comp") return;
    try {
      localStorage.setItem(FILTER_KEY, route.filter);
    } catch {
      // Private mode can reject storage; the hash still carries the filter.
    }
  }, [route]);
  const navigate = (next: Route) => {
    if (next.name === "home" || next.name === "comp") {
      try {
        localStorage.setItem(FILTER_KEY, next.filter);
      } catch {
        // Ignore storage errors in private mode.
      }
    }
    const hash = formatHash(next);
    if (`#${window.location.hash.replace(/^#/, "")}` === hash || window.location.hash === hash) {
      setRoute(next);
      return;
    }
    window.location.hash = hash;
  };
  return { route, navigate };
}

export function useTheme(): { theme: "dark" | "light"; toggle: () => void } {
  const [theme, setTheme] = useState<"dark" | "light">(() =>
    document.documentElement.dataset.theme === "light" ? "light" : "dark",
  );
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("hades-theme", theme);
    } catch {
      // Private mode can reject storage.
    }
  }, [theme]);
  return {
    theme,
    toggle: () => setTheme((current) => (current === "dark" ? "light" : "dark")),
  };
}

export type DatasetState =
  | { status: "loading" }
  | { status: "ready"; dataset: Dataset }
  | { status: "error"; message: string };

export function useDataset(): DatasetState {
  const [state, setState] = useState<DatasetState>({ status: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    const url = `${import.meta.env.BASE_URL}data/comps.json`;
    fetch(url, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return (await response.json()) as Dataset;
      })
      .then((dataset) => {
        if (!dataset?.meta || !Array.isArray(dataset.comps)) {
          throw new Error("資料格式不完整");
        }
        setState({ status: "ready", dataset });
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setState({
          status: "error",
          message: "讀不到陣容資料。若這是本地預覽，先執行 npm run generate:sample。更新失敗時，網站會繼續顯示上一份成功寫入的靜態檔。",
        });
      });
    return () => controller.abort();
  }, []);
  return state;
}
