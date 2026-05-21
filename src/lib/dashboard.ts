import type { DashboardData } from "@/lib/types";
import { getAppConfig } from "@/lib/config";
import { getArtworkOfTheDay } from "@/lib/artwork";
import { getGoogleAgenda, getGoogleTasks } from "@/lib/google";
import { getSpotifyNowPlaying } from "@/lib/spotify";
import { getThemeForTime } from "@/lib/time";
import { getWeather } from "@/lib/weather";

export async function getDashboardData(options?: { artworkSelectionIndex?: number; forceFresh?: boolean }): Promise<DashboardData> {
  const config = await getAppConfig();
  const now = new Date();
  const artworkSelectionIndex = options?.artworkSelectionIndex ?? 0;
  const forceFresh = options?.forceFresh ?? false;

  const [artwork, weather, agenda, tasks, spotify] = await Promise.all([
    config.enabledModules.artwork ? getArtworkOfTheDay(config, artworkSelectionIndex) : Promise.resolve({
      title: "Artwork disabled",
      artist: "",
      year: "",
      source: "Disabled in configuration",
      imageAlt: "Artwork disabled",
      status: { state: "missing" as const },
    }),
    config.enabledModules.weather ? getWeather(config, { forceFresh }) : Promise.resolve({
      condition: "Weather disabled",
      status: { state: "missing" as const },
    }),
    config.enabledModules.calendar ? getGoogleAgenda(config, { forceFresh }) : Promise.resolve({
      events: [],
      hiddenCount: 0,
      needsReconnect: false,
      status: { state: "missing" as const, message: "Calendar disabled in configuration." },
    }),
    config.enabledModules.tasks ? getGoogleTasks(config, { forceFresh }) : Promise.resolve({
      items: [],
      hiddenCount: 0,
      needsReconnect: false,
      status: { state: "missing" as const, message: "Tasks disabled in configuration." },
    }),
    config.enabledModules.spotify ? getSpotifyNowPlaying(config, { forceFresh }) : Promise.resolve({
      title: "Spotify disabled",
      artist: "",
      album: "Disabled in configuration.",
      isPlaying: false,
      needsReconnect: false,
      status: { state: "missing" as const, message: "Spotify disabled in configuration." },
    }),
  ]);

  return {
    generatedAt: now.toISOString(),
    timezone: config.timezone,
    locale: config.locale,
    theme: getThemeForTime(now, config.timezone),
    weatherLocation: config.weatherLocation.name,
    artwork,
    weather,
    agenda,
    tasks,
    spotify,
    shortcuts: config.shortcuts,
  };
}
