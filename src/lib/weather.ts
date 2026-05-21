import type { AppConfig, WeatherData } from "@/lib/types";
import { loadCachedResource } from "@/lib/cache";

const weatherCodeMap: Record<number, string> = {
  0: "Clear",
  1: "Mostly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Fog",
  48: "Icy fog",
  51: "Light drizzle",
  53: "Drizzle",
  55: "Dense drizzle",
  56: "Freezing drizzle",
  57: "Heavy freezing drizzle",
  61: "Light rain",
  63: "Rain",
  65: "Heavy rain",
  66: "Freezing rain",
  67: "Heavy freezing rain",
  71: "Light snow",
  73: "Snow",
  75: "Heavy snow",
  77: "Snow grains",
  80: "Rain showers",
  81: "Heavy showers",
  82: "Intense showers",
  85: "Snow showers",
  86: "Heavy snow showers",
  95: "Thunderstorm",
  96: "Storm and hail",
  99: "Severe storm and hail",
};

type OpenMeteoResponse = {
  current: {
    temperature_2m: number;
    apparent_temperature: number;
    weather_code: number;
    wind_speed_10m: number;
    is_day: number;
  };
  daily: {
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    weather_code: number[];
    precipitation_probability_max: number[];
    sunrise: string[];
    sunset: string[];
  };
};

async function fetchOpenMeteo(config: AppConfig): Promise<WeatherData> {
  const { latitude, longitude } = config.weatherLocation;
  const params = new URLSearchParams({
    latitude: latitude.toString(),
    longitude: longitude.toString(),
    timezone: config.timezone,
    forecast_days: "1",
    current: [
      "temperature_2m",
      "apparent_temperature",
      "weather_code",
      "wind_speed_10m",
      "is_day",
    ].join(","),
    daily: [
      "temperature_2m_max",
      "temperature_2m_min",
      "weather_code",
      "precipitation_probability_max",
      "sunrise",
      "sunset",
    ].join(","),
  });

  const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params.toString()}`, {
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`Open-Meteo returned ${response.status}.`);
  }

  const payload = (await response.json()) as OpenMeteoResponse;
  return {
    temperatureC: payload.current.temperature_2m,
    feelsLikeC: payload.current.apparent_temperature,
    condition: weatherCodeMap[payload.current.weather_code] ?? "Unknown conditions",
    highC: payload.daily.temperature_2m_max[0],
    lowC: payload.daily.temperature_2m_min[0],
    precipitationChance: payload.daily.precipitation_probability_max[0],
    windKph: payload.current.wind_speed_10m,
    isDaytime: payload.current.is_day === 1,
    sunrise: payload.daily.sunrise[0],
    sunset: payload.daily.sunset[0],
    status: {
      state: "fresh",
      updatedAt: new Date().toISOString(),
    },
  };
}

export async function getWeather(config: AppConfig, options?: { forceFresh?: boolean }): Promise<WeatherData> {
  const result = await loadCachedResource({
    config,
    cachePath: "weather/current.json",
    maxAgeMs: config.refreshIntervals.weatherMinutes * 60 * 1000,
    forceFresh: options?.forceFresh,
    fetchFresh: () => fetchOpenMeteo(config),
  });

  if (!result.value) {
    return {
      condition: "Weather unavailable",
      status: {
        state: "missing",
        message: result.message,
      },
    };
  }

  return {
    ...result.value,
    status: {
      state: result.state,
      updatedAt: result.cachedAt,
      message: result.message,
    },
  };
}
