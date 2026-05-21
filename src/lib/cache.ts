import crypto from "node:crypto";
import path from "node:path";
import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";

import type { AppConfig, SourceState } from "@/lib/types";

type CacheEnvelope<T> = {
  cachedAt: string;
  value: T;
};

export type CachedLoadResult<T> = {
  value: T | null;
  state: SourceState;
  cachedAt?: string;
  message?: string;
};

export function hashValue(value: string) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

async function ensureDirectory(directory: string) {
  await mkdir(directory, { recursive: true });
}

function resolveCachePath(config: AppConfig, relativePath: string) {
  return path.join(config.runtime.cacheDir, relativePath);
}

export async function readJsonCache<T>(config: AppConfig, relativePath: string) {
  const absolutePath = resolveCachePath(config, relativePath);

  try {
    const raw = await readFile(absolutePath, "utf8");
    return JSON.parse(raw) as CacheEnvelope<T>;
  } catch {
    return null;
  }
}

export async function writeJsonCache<T>(config: AppConfig, relativePath: string, value: T) {
  const absolutePath = resolveCachePath(config, relativePath);
  await ensureDirectory(path.dirname(absolutePath));

  const envelope: CacheEnvelope<T> = {
    cachedAt: new Date().toISOString(),
    value,
  };

  await writeFile(absolutePath, JSON.stringify(envelope, null, 2), "utf8");
  return envelope;
}

export async function loadCachedResource<T>(options: {
  config: AppConfig;
  cachePath: string;
  maxAgeMs: number;
  fetchFresh: () => Promise<T>;
  forceFresh?: boolean;
}) {
  const { config, cachePath, maxAgeMs, fetchFresh, forceFresh = false } = options;
  const cached = await readJsonCache<T>(config, cachePath);

  if (cached && !forceFresh) {
    const age = Date.now() - new Date(cached.cachedAt).getTime();
    if (age <= maxAgeMs) {
      return {
        value: cached.value,
        state: "fresh",
        cachedAt: cached.cachedAt,
      } satisfies CachedLoadResult<T>;
    }
  }

  try {
    const fresh = await fetchFresh();
    const saved = await writeJsonCache(config, cachePath, fresh);

    return {
      value: saved.value,
      state: "fresh",
      cachedAt: saved.cachedAt,
    } satisfies CachedLoadResult<T>;
  } catch (error) {
    if (cached) {
      return {
        value: cached.value,
        state: "stale",
        cachedAt: cached.cachedAt,
        message: error instanceof Error ? error.message : "Using last good cache.",
      } satisfies CachedLoadResult<T>;
    }

    return {
      value: null,
      state: "missing",
      message: error instanceof Error ? error.message : "No cached data available.",
    } satisfies CachedLoadResult<T>;
  }
}

export async function readLatestJsonFromDirectory<T>(config: AppConfig, directory: string) {
  const absoluteDirectory = resolveCachePath(config, directory);

  try {
    const entries = await readdir(absoluteDirectory);
    const jsonFiles = entries.filter((entry) => entry.endsWith(".json"));

    const candidates = await Promise.all(
      jsonFiles.map(async (entry) => {
        const filePath = path.join(absoluteDirectory, entry);
        const stats = await stat(filePath);
        return { entry, filePath, time: stats.mtimeMs };
      }),
    );

    const latest = candidates.sort((left, right) => right.time - left.time)[0];
    if (!latest) {
      return null;
    }

    const raw = await readFile(latest.filePath, "utf8");
    return JSON.parse(raw) as CacheEnvelope<T>;
  } catch {
    return null;
  }
}

export async function readBinaryCache(config: AppConfig, relativePath: string) {
  try {
    return await readFile(resolveCachePath(config, relativePath));
  } catch {
    return null;
  }
}

export async function writeBinaryCache(config: AppConfig, relativePath: string, value: Buffer) {
  const absolutePath = resolveCachePath(config, relativePath);
  await ensureDirectory(path.dirname(absolutePath));
  await writeFile(absolutePath, value);
}
