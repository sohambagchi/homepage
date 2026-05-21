import type { AppConfig, ArtworkData, ArtworkProvider } from "@/lib/types";
import { hashValue, loadCachedResource, readLatestJsonFromDirectory, writeJsonCache } from "@/lib/cache";
import { getLocalDayKey } from "@/lib/time";

type ArtworkCandidate = {
  id: string;
  provider: ArtworkProvider;
  title: string;
  artist: string;
  year: string;
  source: string;
  sourceUrl?: string;
  imageUrl: string;
  imageAlt: string;
  score: number;
};

type CachedArtworkPayload = ArtworkCandidate[] | ArtworkCandidate;

type MetSearchResponse = {
  objectIDs?: number[];
};

type MetObjectResponse = {
  objectID: number;
  title: string;
  artistDisplayName: string;
  objectDate: string;
  primaryImage?: string;
  primaryImageSmall?: string;
  objectURL?: string;
};

type AicSearchResponse = {
  data: Array<{
    id: number;
    title: string;
    image_id?: string;
    artist_display?: string;
    date_display?: string;
    thumbnail?: {
      alt_text?: string;
    };
  }>;
};

function createSeed(input: string) {
  return Number.parseInt(hashValue(input).slice(0, 8), 16);
}

function scoreCandidate(candidate: Omit<ArtworkCandidate, "score">) {
  let score = 0;
  if (candidate.imageUrl) score += 6;
  if (candidate.title) score += 4;
  if (candidate.artist) score += 4;
  if (candidate.year) score += 3;
  if (candidate.sourceUrl) score += 2;
  return score;
}

function normalizeArtwork(candidate: ArtworkCandidate, state: ArtworkData["status"]["state"], updatedAt?: string, message?: string): ArtworkData {
  return {
    title: candidate.title,
    artist: candidate.artist,
    year: candidate.year,
    source: candidate.source,
    sourceUrl: candidate.sourceUrl,
    imageUrl: candidate.imageUrl,
    imageAlt: candidate.imageAlt,
    provider: candidate.provider,
    status: {
      state,
      updatedAt,
      message,
    },
  };
}

async function fetchMetCandidates(dayKey: string): Promise<ArtworkCandidate[]> {
  const searchResponse = await fetch(
    "https://collectionapi.metmuseum.org/public/collection/v1/search?hasImages=true&q=painting",
    { cache: "no-store" },
  );

  if (!searchResponse.ok) {
    throw new Error(`Met search returned ${searchResponse.status}.`);
  }

  const searchPayload = (await searchResponse.json()) as MetSearchResponse;
  const ids = searchPayload.objectIDs ?? [];
  if (ids.length === 0) {
    return [];
  }

  const seed = createSeed(`${dayKey}-met`);
  const start = seed % Math.max(ids.length - 12, 1);
  const selectedIds = ids.slice(start, start + 12);

  const objects = await Promise.allSettled(
    selectedIds.map(async (id) => {
      const objectResponse = await fetch(
        `https://collectionapi.metmuseum.org/public/collection/v1/objects/${id}`,
        { cache: "no-store" },
      );

      if (!objectResponse.ok) {
        throw new Error(`Met object ${id} returned ${objectResponse.status}.`);
      }

      const payload = (await objectResponse.json()) as MetObjectResponse;
      const imageUrl = payload.primaryImage || payload.primaryImageSmall;
      if (!imageUrl) {
        return null;
      }

      const base = {
        id: `met-${payload.objectID}`,
        provider: "met" as const,
        title: payload.title || "Untitled",
        artist: payload.artistDisplayName || "Unknown artist",
        year: payload.objectDate || "Date unknown",
        source: "The Met Collection",
        sourceUrl: payload.objectURL,
        imageUrl,
        imageAlt: `${payload.title || "Artwork"} by ${payload.artistDisplayName || "Unknown artist"}`,
      };

      return {
        ...base,
        score: scoreCandidate(base),
      } satisfies ArtworkCandidate;
    }),
  );

  return objects.flatMap((result) =>
    result.status === "fulfilled" && result.value ? [result.value] : [],
  );
}

async function fetchAicCandidates(dayKey: string): Promise<ArtworkCandidate[]> {
  const seed = createSeed(`${dayKey}-aic`);
  const page = (seed % 10) + 1;

  const params = new URLSearchParams({
    q: "painting",
    page: page.toString(),
    limit: "18",
    fields: ["id", "title", "image_id", "artist_display", "date_display", "thumbnail"].join(","),
  });

  const response = await fetch(`https://api.artic.edu/api/v1/artworks/search?${params.toString()}`, {
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`AIC search returned ${response.status}.`);
  }

  const payload = (await response.json()) as AicSearchResponse;

  return payload.data
    .filter((item) => item.image_id)
    .map((item) => {
      const base = {
        id: `aic-${item.id}`,
        provider: "aic" as const,
        title: item.title || "Untitled",
        artist: item.artist_display || "Unknown artist",
        year: item.date_display || "Date unknown",
        source: "Art Institute of Chicago",
        sourceUrl: `https://www.artic.edu/artworks/${item.id}`,
        imageUrl: `https://www.artic.edu/iiif/2/${item.image_id}/full/1200,/0/default.jpg`,
        imageAlt: item.thumbnail?.alt_text || `${item.title || "Artwork"} from the Art Institute of Chicago`,
      };

      return {
        ...base,
        score: scoreCandidate(base),
      } satisfies ArtworkCandidate;
    });
}

function normalizeCachedCandidates(value: CachedArtworkPayload | null | undefined) {
  if (!value) {
    return [] as ArtworkCandidate[];
  }

  return Array.isArray(value) ? value : [value];
}

function pickArtworkCandidate(candidates: ArtworkCandidate[], selectionIndex: number) {
  const normalizedIndex = Number.isFinite(selectionIndex) ? Math.max(0, Math.trunc(selectionIndex)) : 0;
  return candidates[normalizedIndex % candidates.length];
}

async function fetchArtworkForDay(config: AppConfig, dayKey: string) {
  const providers = await Promise.allSettled(
    config.artProviderOrder.map((provider) =>
      provider === "met" ? fetchMetCandidates(dayKey) : fetchAicCandidates(dayKey),
    ),
  );

  const candidates = providers.flatMap((result, index) => {
    if (result.status !== "fulfilled") {
      return [] as ArtworkCandidate[];
    }

    const providerBonus = (config.artProviderOrder.length - index) * 2;
    return result.value.map((candidate) => ({
      ...candidate,
      score: candidate.score + providerBonus,
    }));
  });

  if (candidates.length === 0) {
    throw new Error("No artwork candidates were available.");
  }

  const seed = createSeed(`${dayKey}-selection`);
  return [...candidates].sort((left, right) => {
    if (right.score !== left.score) {
      return right.score - left.score;
    }

    const leftRank = createSeed(`${left.id}-${seed}`);
    const rightRank = createSeed(`${right.id}-${seed}`);
    return leftRank - rightRank;
  });
}

export async function getArtworkOfTheDay(config: AppConfig, selectionIndex = 0): Promise<ArtworkData> {
  const dayKey = getLocalDayKey(new Date(), config.timezone);
  const cachePath = `artwork/${dayKey}.json`;
  const result = await loadCachedResource<CachedArtworkPayload>({
    config,
    cachePath,
    maxAgeMs: 36 * 60 * 60 * 1000,
    fetchFresh: () => fetchArtworkForDay(config, dayKey),
  });
  let cachedCandidates = normalizeCachedCandidates(result.value);
  let statusState = result.state;
  let statusUpdatedAt = result.cachedAt;
  let statusMessage = result.message;

  if (result.value && !Array.isArray(result.value)) {
    try {
      const freshCandidates = await fetchArtworkForDay(config, dayKey);
      cachedCandidates = freshCandidates;
      statusState = "fresh";
      statusUpdatedAt = new Date().toISOString();
      statusMessage = undefined;

      try {
        const saved = await writeJsonCache(config, cachePath, freshCandidates);
        statusUpdatedAt = saved.cachedAt;
      } catch {
        // Keep serving the refreshed list even if the cache file is currently read-only.
      }
    } catch (error) {
      statusMessage = error instanceof Error ? error.message : result.message;
    }
  }

  if (cachedCandidates.length > 0) {
    return normalizeArtwork(
      pickArtworkCandidate(cachedCandidates, selectionIndex),
      statusState,
      statusUpdatedAt,
      statusMessage,
    );
  }

  const fallback = await readLatestJsonFromDirectory<CachedArtworkPayload>(config, "artwork");
  const fallbackCandidates = normalizeCachedCandidates(fallback?.value);
  if (fallbackCandidates.length > 0 && fallback) {
    return normalizeArtwork(
      pickArtworkCandidate(fallbackCandidates, selectionIndex),
      "stale",
      fallback.cachedAt,
      "Showing the most recent cached artwork.",
    );
  }

  return {
    title: "Artwork unavailable",
    artist: "Source offline",
    year: "",
    source: "Cached artwork not available yet",
    imageAlt: "Artwork unavailable placeholder",
    status: {
      state: "missing",
      message: result.message,
    },
  };
}
