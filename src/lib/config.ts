import os from "node:os";
import path from "node:path";
import { access, readFile } from "node:fs/promises";

import type { AppConfig } from "@/lib/types";

const defaultRuntimeRoot = process.env.HOMEPAGE_RUNTIME_DIR ?? path.join(os.homedir(), ".homepage-dashboard");

const defaultConfig: AppConfig = {
  locale: "en-US",
  timezone: "America/Denver",
  dateFormat: "MM-DD-YYYY",
  googleTasksListTitle: undefined,
  weatherLocation: {
    name: "Salt Lake City, Utah",
    latitude: 40.7608,
    longitude: -111.891,
  },
  enabledModules: {
    artwork: true,
    weather: true,
    calendar: true,
    tasks: true,
    spotify: true,
  },
  artProviderOrder: ["met", "aic"],
  refreshIntervals: {
    weatherMinutes: 20,
    calendarMinutes: 10,
    spotifySeconds: 30,
  },
  shortcuts: {
    privacy: "Shift+P",
    refresh: "Shift+R",
  },
  runtime: {
    cacheDir: process.env.HOMEPAGE_CACHE_DIR ?? path.join(defaultRuntimeRoot, "cache"),
    dataDir: process.env.HOMEPAGE_DATA_DIR ?? path.join(defaultRuntimeRoot, "data"),
  },
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function mergeConfig<T>(base: T, incoming: unknown): T {
  if (Array.isArray(base)) {
    return (Array.isArray(incoming) ? incoming : base) as T;
  }

  if (!isObject(base) || !isObject(incoming)) {
    return (incoming ?? base) as T;
  }

  const merged: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(incoming)) {
    merged[key] = key in merged ? mergeConfig(merged[key], value) : value;
  }

  return merged as T;
}

export async function getAppConfig(): Promise<AppConfig> {
  const localConfigPath = path.join(process.cwd(), "config", "homepage.config.json");

  try {
    await access(localConfigPath);
  } catch {
    return defaultConfig;
  }

  const raw = await readFile(localConfigPath, "utf8");
  const parsed = JSON.parse(raw) as Partial<AppConfig>;
  return mergeConfig(defaultConfig, parsed);
}
