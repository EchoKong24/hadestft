import type { ArtifactGuidesDoc, ArtifactStatsDoc } from "./artifacts";
import type { ChampionDetailsDoc } from "./championDetails";
import type { CuratedGuide } from "./liveBoard";
import type { ReferenceData } from "./reference";
import type { Dataset } from "./types";

interface CacheSlot<T> {
  value: T | null;
  promise: Promise<T> | null;
}

const compsSlot: CacheSlot<Dataset> = { value: null, promise: null };
const referenceSlot: CacheSlot<ReferenceData> = { value: null, promise: null };
const guidesSlot: CacheSlot<CuratedGuide[]> = { value: null, promise: null };
const championDetailsSlot: CacheSlot<ChampionDetailsDoc> = { value: null, promise: null };
const artifactGuidesSlot: CacheSlot<ArtifactGuidesDoc> = { value: null, promise: null };
const artifactStatsSlot: CacheSlot<ArtifactStatsDoc> = { value: null, promise: null };

function defaultBaseUrl(): string {
  try {
    return import.meta.env?.BASE_URL ?? "/";
  } catch {
    return "/";
  }
}

function loadCached<T>(
  slot: CacheSlot<T>,
  url: string,
  parse: (raw: unknown) => T,
  fetcher: typeof fetch = fetch,
): Promise<T> {
  if (slot.value !== null) return Promise.resolve(slot.value);
  if (slot.promise !== null) return slot.promise;

  const pending = fetcher(url)
    .then(async (response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const json: unknown = await response.json();
      const parsed = parse(json);
      slot.value = parsed;
      slot.promise = null;
      return parsed;
    })
    .catch((err) => {
      slot.promise = null;
      throw err;
    });

  slot.promise = pending;
  return pending;
}

export function peekComps(): Dataset | null {
  return compsSlot.value;
}

export function loadComps(baseUrl = defaultBaseUrl(), fetcher: typeof fetch = fetch): Promise<Dataset> {
  return loadCached(
    compsSlot,
    `${baseUrl}data/comps.json`,
    (raw) => {
      const data = raw as Dataset;
      if (!data?.meta || !Array.isArray(data.comps)) {
        throw new Error("資料格式不完整");
      }
      return data;
    },
    fetcher,
  );
}

export function peekReference(): ReferenceData | null {
  return referenceSlot.value;
}

export function loadReference(
  baseUrl = defaultBaseUrl(),
  fetcher: typeof fetch = fetch,
): Promise<ReferenceData> {
  return loadCached(
    referenceSlot,
    `${baseUrl}data/reference.json`,
    (raw) => {
      const data = raw as ReferenceData;
      if (!data?.champions || !data.items || !data.traits || !data.augments) {
        throw new Error("資料格式不完整");
      }
      return data;
    },
    fetcher,
  );
}

export function peekCuratedGuides(): CuratedGuide[] | null {
  return guidesSlot.value;
}

export function loadCuratedGuides(
  baseUrl = defaultBaseUrl(),
  fetcher: typeof fetch = fetch,
): Promise<CuratedGuide[]> {
  return loadCached(
    guidesSlot,
    `${baseUrl}data/curated-guides.json`,
    (raw) => {
      const parsed = raw as { guides?: CuratedGuide[] };
      return Array.isArray(parsed?.guides) ? parsed.guides : [];
    },
    fetcher,
  );
}

export function peekChampionDetails(): ChampionDetailsDoc | null {
  return championDetailsSlot.value;
}

export function loadChampionDetails(
  baseUrl = defaultBaseUrl(),
  fetcher: typeof fetch = fetch,
): Promise<ChampionDetailsDoc> {
  return loadCached(
    championDetailsSlot,
    `${baseUrl}data/champion-details.json`,
    (raw) => {
      const data = raw as ChampionDetailsDoc;
      if (!data?.champions) {
        throw new Error("角色詳細資料格式不完整");
      }
      return data;
    },
    fetcher,
  );
}

export function peekArtifactGuides(): ArtifactGuidesDoc | null {
  return artifactGuidesSlot.value;
}

export function loadArtifactGuides(
  baseUrl = defaultBaseUrl(),
  fetcher: typeof fetch = fetch,
): Promise<ArtifactGuidesDoc> {
  return loadCached(
    artifactGuidesSlot,
    `${baseUrl}data/artifact-guides.json`,
    (raw) => {
      const data = raw as ArtifactGuidesDoc;
      if (!Array.isArray(data?.artifacts)) {
        throw new Error("神器適配資料格式不完整");
      }
      return data;
    },
    fetcher,
  );
}

export function peekArtifactStats(): ArtifactStatsDoc | null {
  return artifactStatsSlot.value;
}

export function loadArtifactStats(
  baseUrl = defaultBaseUrl(),
  fetcher: typeof fetch = fetch,
): Promise<ArtifactStatsDoc> {
  return loadCached(
    artifactStatsSlot,
    `${baseUrl}data/artifact-stats.json`,
    (raw) => {
      const data = raw as ArtifactStatsDoc;
      if (!data || typeof data.artifacts !== "object") {
        throw new Error("神器實測統計格式不完整");
      }
      return data;
    },
    fetcher,
  );
}

let idlePrefetchScheduled = false;

/**
 * Quietly warm reference.json and curated-guides.json during browser idle time
 * so switching to Comp Detail, Champion Page, or Data Reference is instant.
 */
export function prefetchSecondaryData(baseUrl = defaultBaseUrl()): void {
  if (idlePrefetchScheduled) return;
  idlePrefetchScheduled = true;

  const run = () => {
    void loadReference(baseUrl).catch(() => {});
    void loadCuratedGuides(baseUrl).catch(() => {});
  };

  if (typeof window !== "undefined" && "requestIdleCallback" in window) {
    window.requestIdleCallback(run, { timeout: 2500 });
  } else if (typeof setTimeout !== "undefined") {
    setTimeout(run, 800);
  }
}

export function resetDataCache(): void {
  compsSlot.value = null;
  compsSlot.promise = null;
  referenceSlot.value = null;
  referenceSlot.promise = null;
  guidesSlot.value = null;
  guidesSlot.promise = null;
  championDetailsSlot.value = null;
  championDetailsSlot.promise = null;
  artifactGuidesSlot.value = null;
  artifactGuidesSlot.promise = null;
  artifactStatsSlot.value = null;
  artifactStatsSlot.promise = null;
  idlePrefetchScheduled = false;
}
