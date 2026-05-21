export type SourceState = "fresh" | "stale" | "missing" | "sample";

export type SourceStatus = {
  state: SourceState;
  updatedAt?: string;
  message?: string;
};

export type ArtworkProvider = "met" | "aic";

export type AppConfig = {
  locale: string;
  timezone: string;
  dateFormat: string;
  googleTasksListTitle?: string;
  weatherLocation: {
    name: string;
    latitude: number;
    longitude: number;
  };
  enabledModules: {
    artwork: boolean;
    weather: boolean;
    calendar: boolean;
    tasks: boolean;
    spotify: boolean;
  };
  artProviderOrder: ArtworkProvider[];
  refreshIntervals: {
    weatherMinutes: number;
    calendarMinutes: number;
    spotifySeconds: number;
  };
  shortcuts: {
    privacy: string;
    refresh: string;
  };
  runtime: {
    cacheDir: string;
    dataDir: string;
  };
};

export type ArtworkData = {
  title: string;
  artist: string;
  year: string;
  source: string;
  sourceUrl?: string;
  imageUrl?: string;
  imageAlt: string;
  provider?: ArtworkProvider;
  status: SourceStatus;
};

export type WeatherData = {
  temperatureC?: number;
  feelsLikeC?: number;
  condition: string;
  highC?: number;
  lowC?: number;
  precipitationChance?: number;
  windKph?: number;
  isDaytime?: boolean;
  sunrise?: string;
  sunset?: string;
  status: SourceStatus;
};

export type AgendaEvent = {
  id: string;
  title: string;
  start: string;
  end?: string;
  allDay?: boolean;
  location?: string;
};

export type TaskItem = {
  id: string;
  title: string;
  dueLabel?: string;
};

export type SpotifyNowPlaying = {
  title: string;
  artist: string;
  album: string;
  isPlaying: boolean;
  needsReconnect: boolean;
  status: SourceStatus;
};

export type DashboardData = {
  generatedAt: string;
  timezone: string;
  locale: string;
  theme: "day" | "night";
  weatherLocation: string;
  artwork: ArtworkData;
  weather: WeatherData;
  agenda: {
    events: AgendaEvent[];
    hiddenCount: number;
    needsReconnect: boolean;
    status: SourceStatus;
  };
  tasks: {
    items: TaskItem[];
    hiddenCount: number;
    needsReconnect: boolean;
    status: SourceStatus;
  };
  spotify: SpotifyNowPlaying;
  shortcuts: {
    privacy: string;
    refresh: string;
  };
};
