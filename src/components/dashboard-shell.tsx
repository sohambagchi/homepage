"use client";

import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import type { AgendaEvent, DashboardData, SourceStatus, TaskItem } from "@/lib/types";
import { formatDateTimeInZone, formatTimeInZone, getDisplayDate, getThemeForTime } from "@/lib/time";

import styles from "./dashboard-shell.module.css";

const GOOGLE_CONNECT_PATH = "/api/google/connect";
const SPOTIFY_CONNECT_PATH = "/api/spotify/connect";

type RgbColor = {
  red: number;
  green: number;
  blue: number;
};

type ArtworkPalette = {
  accent: string;
  dayText: string;
  dayTextSoft: string;
  dayTextMuted: string;
  nightText: string;
  nightTextSoft: string;
  nightTextMuted: string;
  artText: string;
  artTextSoft: string;
};

const DAY_BACKGROUND: RgbColor = { red: 236, green: 228, blue: 216 };
const NIGHT_BACKGROUND: RgbColor = { red: 27, green: 23, blue: 20 };

function formatStatus(status: SourceStatus, timezone: string) {
  if (status.state === "sample") {
    return "Sample data";
  }

  if (status.state === "missing") {
    return "Unavailable";
  }

  if (!status.updatedAt) {
    return status.state === "stale" ? "Stale" : "Live";
  }

  const prefix = status.state === "stale" ? "Stale" : "Updated";
  return `${prefix} ${formatDateTimeInZone(new Date(status.updatedAt), timezone)}`;
}

function renderEventTime(event: AgendaEvent) {
  if (event.allDay) {
    return "All day";
  }

  return event.end ? `${event.start} to ${event.end}` : event.start;
}

function renderTaskDue(task: TaskItem) {
  return task.dueLabel || "No due date";
}

function renderHiddenCount(kind: "event" | "task", count: number) {
  if (count <= 0) {
    return null;
  }

  const label = count === 1 ? kind : `${kind}s`;
  return `${count} more ${label} hidden`;
}

function normalizeLabelText(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function cleanSubtitle(value: string) {
  const normalized = normalizeLabelText(value)
    .replace(/^[,.;:\-\s]+/, "")
    .replace(/[,.;:\-\s]+$/, "");

  if (!normalized) {
    return null;
  }

  return normalized.split(/(?<=\S)[.;]\s+/)[0] || null;
}

function buildArtworkLabels(title: string, artist: string, year: string) {
  const trimmedTitle = normalizeLabelText(title) || "Untitled";
  const quotedMatch = trimmedTitle.match(/["“]([^"”]+)["”]/);

  if (quotedMatch && quotedMatch[1]) {
    const fullMatch = quotedMatch[0];
    const titleText = normalizeLabelText(quotedMatch[1]);
    const matchIndex = trimmedTitle.indexOf(fullMatch);
    const before = matchIndex >= 0 ? trimmedTitle.slice(0, matchIndex) : "";
    const after = matchIndex >= 0 ? trimmedTitle.slice(matchIndex + fullMatch.length) : "";
    const subtitle = cleanSubtitle(`${before} ${after}`);

    return {
      title: titleText || trimmedTitle,
      subtitle,
      artist: normalizeLabelText(artist),
      year: normalizeLabelText(year),
    };
  }

  const parentheticalMatch = trimmedTitle.match(/^(.+?)\s+\(([^()]{2,80})\)$/);
  const mainTitle = normalizeLabelText(parentheticalMatch?.[1] || trimmedTitle);
  const subtitle = cleanSubtitle(parentheticalMatch?.[2] || "");

  return {
    title: mainTitle || "Untitled",
    subtitle,
    artist: normalizeLabelText(artist),
    year: normalizeLabelText(year),
  };
}

function getContainedImageSize(
  containerWidth: number,
  containerHeight: number,
  imageWidth: number,
  imageHeight: number,
) {
  if (containerWidth === 0 || containerHeight === 0 || imageWidth === 0 || imageHeight === 0) {
    return {
      width: containerWidth,
      height: containerHeight,
    };
  }

  const containerRatio = containerWidth / containerHeight;
  const imageRatio = imageWidth / imageHeight;

  if (imageRatio > containerRatio) {
    const height = containerWidth / imageRatio;
    return {
      width: containerWidth,
      height,
    };
  }

  const width = containerHeight * imageRatio;
  return {
    width,
    height: containerHeight,
  };
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function toRgbString(color: RgbColor) {
  return `rgb(${color.red}, ${color.green}, ${color.blue})`;
}

function toRgbaString(color: RgbColor, alpha: number) {
  return `rgba(${color.red}, ${color.green}, ${color.blue}, ${alpha})`;
}

function getRelativeLuminance({ red, green, blue }: RgbColor) {
  const channels = [red, green, blue].map((value) => {
    const normalized = value / 255;
    return normalized <= 0.04045
      ? normalized / 12.92
      : ((normalized + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function getContrastRatio(foreground: RgbColor, background: RgbColor) {
  const foregroundLuminance = getRelativeLuminance(foreground);
  const backgroundLuminance = getRelativeLuminance(background);
  const lighter = Math.max(foregroundLuminance, backgroundLuminance);
  const darker = Math.min(foregroundLuminance, backgroundLuminance);

  return (lighter + 0.05) / (darker + 0.05);
}

function rgbToHsl({ red, green, blue }: RgbColor) {
  const redChannel = red / 255;
  const greenChannel = green / 255;
  const blueChannel = blue / 255;
  const maxChannel = Math.max(redChannel, greenChannel, blueChannel);
  const minChannel = Math.min(redChannel, greenChannel, blueChannel);
  const lightness = (maxChannel + minChannel) / 2;
  const delta = maxChannel - minChannel;

  if (delta === 0) {
    return { hue: 0, saturation: 0, lightness };
  }

  const saturation =
    lightness > 0.5 ? delta / (2 - maxChannel - minChannel) : delta / (maxChannel + minChannel);

  let hue = 0;
  if (maxChannel === redChannel) {
    hue = (greenChannel - blueChannel) / delta + (greenChannel < blueChannel ? 6 : 0);
  } else if (maxChannel === greenChannel) {
    hue = (blueChannel - redChannel) / delta + 2;
  } else {
    hue = (redChannel - greenChannel) / delta + 4;
  }

  return {
    hue: hue * 60,
    saturation,
    lightness,
  };
}

function hueToRgb(channelA: number, channelB: number, hue: number) {
  let normalizedHue = hue;

  if (normalizedHue < 0) {
    normalizedHue += 1;
  }

  if (normalizedHue > 1) {
    normalizedHue -= 1;
  }

  if (normalizedHue < 1 / 6) {
    return channelA + (channelB - channelA) * 6 * normalizedHue;
  }

  if (normalizedHue < 1 / 2) {
    return channelB;
  }

  if (normalizedHue < 2 / 3) {
    return channelA + (channelB - channelA) * (2 / 3 - normalizedHue) * 6;
  }

  return channelA;
}

function hslToRgb(hue: number, saturation: number, lightness: number): RgbColor {
  const normalizedHue = ((hue % 360) + 360) % 360 / 360;

  if (saturation === 0) {
    const value = Math.round(lightness * 255);
    return { red: value, green: value, blue: value };
  }

  const channelB =
    lightness < 0.5
      ? lightness * (1 + saturation)
      : lightness + saturation - lightness * saturation;
  const channelA = 2 * lightness - channelB;

  return {
    red: Math.round(hueToRgb(channelA, channelB, normalizedHue + 1 / 3) * 255),
    green: Math.round(hueToRgb(channelA, channelB, normalizedHue) * 255),
    blue: Math.round(hueToRgb(channelA, channelB, normalizedHue - 1 / 3) * 255),
  };
}

function buildContrastColor(baseColor: RgbColor, background: RgbColor, preferredTone: "dark" | "light") {
  const { hue, saturation } = rgbToHsl(baseColor);
  const adjustedSaturation = clamp(saturation || 0.46, 0.38, 0.82);
  const targetContrast = 7;

  if (preferredTone === "dark") {
    let lowerLightness = 0.08;
    let upperLightness = 0.36;
    let bestColor = hslToRgb(hue, adjustedSaturation, lowerLightness);

    for (let index = 0; index < 18; index += 1) {
      const lightness = (lowerLightness + upperLightness) / 2;
      const candidate = hslToRgb(hue, adjustedSaturation, lightness);

      if (getContrastRatio(candidate, background) >= targetContrast) {
        bestColor = candidate;
        lowerLightness = lightness;
      } else {
        upperLightness = lightness;
      }
    }

    return bestColor;
  }

  let lowerLightness = 0.62;
  let upperLightness = 0.9;
  let bestColor = hslToRgb(hue, adjustedSaturation, upperLightness);

  for (let index = 0; index < 18; index += 1) {
    const lightness = (lowerLightness + upperLightness) / 2;
    const candidate = hslToRgb(hue, adjustedSaturation, lightness);

    if (getContrastRatio(candidate, background) >= targetContrast) {
      bestColor = candidate;
      upperLightness = lightness;
    } else {
      lowerLightness = lightness;
    }
  }

  return bestColor;
}

function buildArtworkPalette(baseColor: RgbColor): ArtworkPalette {
  const dayTextColor = buildContrastColor(baseColor, DAY_BACKGROUND, "dark");
  const nightTextColor = buildContrastColor(baseColor, NIGHT_BACKGROUND, "light");
  const artTextColor = buildContrastColor(baseColor, { red: 38, green: 31, blue: 27 }, "light");

  return {
    accent: toRgbString(baseColor),
    dayText: toRgbString(dayTextColor),
    dayTextSoft: toRgbaString(dayTextColor, 0.72),
    dayTextMuted: toRgbaString(dayTextColor, 0.54),
    nightText: toRgbString(nightTextColor),
    nightTextSoft: toRgbaString(nightTextColor, 0.76),
    nightTextMuted: toRgbaString(nightTextColor, 0.54),
    artText: toRgbString(artTextColor),
    artTextSoft: toRgbaString(artTextColor, 0.82),
  };
}

function pickArtworkColor(data: Uint8ClampedArray) {
  let red = 0;
  let green = 0;
  let blue = 0;
  let count = 0;
  const vividPixels: Array<{ color: RgbColor; score: number }> = [];

  for (let index = 0; index < data.length; index += 4) {
    const alpha = data[index + 3];
    if (alpha < 160) {
      continue;
    }

    const color = {
      red: data[index],
      green: data[index + 1],
      blue: data[index + 2],
    };
    const maximum = Math.max(color.red, color.green, color.blue);
    const minimum = Math.min(color.red, color.green, color.blue);
    const chroma = maximum - minimum;
    const brightness = 0.2126 * color.red + 0.7152 * color.green + 0.0722 * color.blue;

    red += color.red;
    green += color.green;
    blue += color.blue;
    count += 1;

    if (brightness > 22 && brightness < 232 && chroma > 20) {
      vividPixels.push({
        color,
        score: chroma * 2 + (128 - Math.abs(brightness - 128)),
      });
    }
  }

  if (count === 0) {
    return null;
  }

  if (vividPixels.length === 0) {
    return {
      red: Math.round(red / count),
      green: Math.round(green / count),
      blue: Math.round(blue / count),
    };
  }

  vividPixels.sort((left, right) => right.score - left.score);
  const sample = vividPixels.slice(0, Math.min(vividPixels.length, 48));
  let weightedRed = 0;
  let weightedGreen = 0;
  let weightedBlue = 0;
  let weightTotal = 0;

  for (const pixel of sample) {
    weightedRed += pixel.color.red * pixel.score;
    weightedGreen += pixel.color.green * pixel.score;
    weightedBlue += pixel.color.blue * pixel.score;
    weightTotal += pixel.score;
  }

  return {
    red: Math.round(weightedRed / weightTotal),
    green: Math.round(weightedGreen / weightTotal),
    blue: Math.round(weightedBlue / weightTotal),
  };
}

function useArtworkPalette(imageUrl?: string) {
  const [palette, setPalette] = useState<ArtworkPalette | null>(null);

  useEffect(() => {
    if (!imageUrl) {
      return;
    }

    let cancelled = false;
    const image = new window.Image();
    image.crossOrigin = "anonymous";
    image.decoding = "async";
    image.src = imageUrl;

    image.onload = () => {
      if (cancelled) {
        return;
      }

      const canvas = document.createElement("canvas");
      canvas.width = 24;
      canvas.height = 24;

      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) {
        setPalette(null);
        return;
      }

      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);

      const baseColor = pickArtworkColor(data);
      if (!baseColor) {
        setPalette(null);
        return;
      }

      setPalette(buildArtworkPalette(baseColor));
    };

    image.onerror = () => {
      if (!cancelled) {
        setPalette(null);
      }
    };

    return () => {
      cancelled = true;
      image.onload = null;
      image.onerror = null;
    };
  }, [imageUrl]);

  return palette;
}

function ClockBlock({
  timezone,
  onThemeChange,
}: {
  timezone: string;
  onThemeChange?: (theme: "day" | "night") => void;
}) {
  const [now, setNow] = useState(() => new Date());
  const theme = getThemeForTime(now, timezone);

  useEffect(() => {
    onThemeChange?.(theme);
  }, [onThemeChange, theme]);

  useEffect(() => {
    const updateNow = () => setNow(new Date());
    updateNow();
    const intervalId = window.setInterval(updateNow, 1_000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, []);

  return (
    <div className={styles.timeBlock}>
      <div className={styles.timeValue}>{formatTimeInZone(now, timezone)}</div>
      <div className={styles.dateValue}>{getDisplayDate(now, timezone)}</div>
    </div>
  );
}

export default function DashboardShell({ data }: { data: DashboardData }) {
  const [theme, setTheme] = useState<"day" | "night">(data.theme);
  const artViewportRef = useRef<HTMLDivElement | null>(null);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [artworkNaturalSize, setArtworkNaturalSize] = useState<{
    imageUrl: string;
    width: number;
    height: number;
  } | null>(null);
  const [artworkViewportSize, setArtworkViewportSize] = useState({ width: 0, height: 0 });
  const currentArtworkIndex = Number.parseInt(searchParams.get("art") || "0", 10);
  const artworkSelectionIndex = Number.isFinite(currentArtworkIndex) && currentArtworkIndex >= 0 ? currentArtworkIndex : 0;
  const artworkProxyUrl = data.artwork.imageUrl
    ? `/artwork-image?url=${encodeURIComponent(data.artwork.imageUrl)}`
    : undefined;
  const palette = useArtworkPalette(artworkProxyUrl);
  const artworkLabels = buildArtworkLabels(data.artwork.title, data.artwork.artist, data.artwork.year);
  const activeArtworkNaturalSize =
    artworkNaturalSize?.imageUrl === artworkProxyUrl ? artworkNaturalSize : null;

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (!event.shiftKey) {
      return;
    }

    const key = event.key.toLowerCase();
    if (key === "r") {
      event.preventDefault();
      const params = new URLSearchParams(searchParams.toString());
      params.set("refresh", "1");
      router.replace(params.size > 0 ? `${pathname}?${params.toString()}` : pathname);
      router.refresh();
    }
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKeyDown(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  useEffect(() => {
    const node = artViewportRef.current;
    if (!node) {
      return;
    }

    const updateViewportSize = () => {
      setArtworkViewportSize({
        width: node.clientWidth,
        height: node.clientHeight,
      });
    };

    updateViewportSize();

    const observer = new ResizeObserver(() => {
      updateViewportSize();
    });
    observer.observe(node);

    return () => observer.disconnect();
  }, []);

  const effectivePalette = artworkProxyUrl ? palette : null;
  const artworkDisplaySize = activeArtworkNaturalSize
    ? getContainedImageSize(
        artworkViewportSize.width,
        artworkViewportSize.height,
        activeArtworkNaturalSize.width,
        activeArtworkNaturalSize.height,
      )
    : artworkViewportSize;

  const pageStyle = effectivePalette
    ? ({
        ["--page-accent" as const]: effectivePalette.accent,
        ["--day-page-text" as const]: effectivePalette.dayText,
        ["--day-page-text-soft" as const]: effectivePalette.dayTextSoft,
        ["--day-page-text-muted" as const]: effectivePalette.dayTextMuted,
        ["--night-page-text" as const]: effectivePalette.nightText,
        ["--night-page-text-soft" as const]: effectivePalette.nightTextSoft,
        ["--night-page-text-muted" as const]: effectivePalette.nightTextMuted,
        ["--art-text" as const]: effectivePalette.artText,
        ["--art-text-soft" as const]: effectivePalette.artTextSoft,
      } as CSSProperties)
    : undefined;
  const artworkSurfaceStyle = artworkProxyUrl
    ? ({
        width:
          activeArtworkNaturalSize && artworkDisplaySize.width > 0
            ? `${artworkDisplaySize.width}px`
            : "100%",
        height:
          activeArtworkNaturalSize && artworkDisplaySize.height > 0
            ? `${artworkDisplaySize.height}px`
            : "100%",
      } as CSSProperties)
    : undefined;
  const skipArtwork = () => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("art", String(artworkSelectionIndex + 1));
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  return (
    <main
      className={`${styles.page} ${theme === "night" ? styles.pageNight : ""}`}
      style={pageStyle}
    >
      <div className={styles.frame}>
        <div className={styles.layout}>
          <section className={styles.artPanel} aria-label="Artwork of the day">
            <div className={styles.artStack}>
              <div className={styles.artFrame}>
                <div ref={artViewportRef} className={styles.artViewport}>
                  {artworkProxyUrl ? (
                    <div className={styles.artSurface} style={artworkSurfaceStyle}>
                      <Image
                        className={styles.artImage}
                        src={artworkProxyUrl}
                        alt={data.artwork.imageAlt}
                        fill
                        priority
                        unoptimized
                        sizes="(max-width: 700px) 100vw, (max-width: 1100px) 78vw, 38vw"
                        onLoad={(event) => {
                          const image = event.currentTarget;
                          if (artworkProxyUrl && image.naturalWidth > 0 && image.naturalHeight > 0) {
                            setArtworkNaturalSize({
                              imageUrl: artworkProxyUrl,
                              width: image.naturalWidth,
                              height: image.naturalHeight,
                            });
                          }
                        }}
                      />

                      <div className={styles.artMeta}>
                        <div>
                          <h1 className={styles.artTitle}>{artworkLabels.title}</h1>
                          {artworkLabels.subtitle ? <p className={styles.artSubtitle}>{artworkLabels.subtitle}</p> : null}
                        </div>

                        <div>
                          {artworkLabels.artist ? <p className={styles.artByline}>{artworkLabels.artist}</p> : null}
                          {artworkLabels.year ? <p className={styles.artYear}>{artworkLabels.year}</p> : null}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className={styles.artFallback}>{data.artwork.status.message || "Artwork unavailable"}</div>
                  )}
                </div>
              </div>
            </div>
          </section>

          <aside className={styles.column}>
            <header className={styles.masthead}>
              <section className={styles.spotifyStrip} aria-label="Spotify now playing">
                <div className={styles.panelHeader}>
                  <h2 className={styles.panelTitle}>Spotify</h2>
                  <p className={styles.panelMeta}>{formatStatus(data.spotify.status, data.timezone)}</p>
                </div>
                {data.spotify.status.state === "missing" ? (
                  <div className={styles.placeholder}>
                    {data.spotify.status.message || "Spotify data is unavailable."}
                    {data.spotify.needsReconnect ? (
                      <>
                        {" "}
                        <Link className={styles.inlineLink} href={SPOTIFY_CONNECT_PATH}>
                          Connect Spotify
                        </Link>
                        .
                      </>
                    ) : null}
                  </div>
                ) : (
                  <>
                    <p className={styles.spotifyTitle}>{data.spotify.title}</p>
                    <p className={styles.quietText}>
                      {data.spotify.artist}
                      {data.spotify.album ? (
                        <>
                          {" · "}
                          {data.spotify.album}
                        </>
                      ) : null}
                    </p>
                    <p className={styles.quietText}>{data.spotify.isPlaying ? "Now playing" : "Idle state"}</p>
                  </>
                )}
              </section>

              <ClockBlock timezone={data.timezone} onThemeChange={setTheme} />
            </header>

            <div className={styles.middlePanels}>
              <section className={styles.panel} aria-label="Agenda">
                <div className={styles.panelHeader}>
                  <h2 className={styles.panelTitle}>Today</h2>
                  <p className={styles.panelMeta}>{formatStatus(data.agenda.status, data.timezone)}</p>
                </div>

                {data.agenda.events.length === 0 ? (
                  <div className={styles.placeholder}>
                    {data.agenda.status.message || "No events today."}
                    {data.agenda.needsReconnect ? (
                      <>
                        {" "}
                        <Link className={styles.inlineLink} href={GOOGLE_CONNECT_PATH}>
                          Connect Google
                        </Link>
                        .
                      </>
                    ) : null}
                  </div>
                ) : (
                  <div className={styles.list}>
                    {data.agenda.events.map((event) => (
                      <article key={event.id} className={styles.agendaItem}>
                        <p className={styles.agendaTime}>{renderEventTime(event)}</p>
                        <p className={styles.agendaTitle}>{event.title}</p>
                        {event.location ? <p className={styles.quietText}>{event.location}</p> : null}
                      </article>
                    ))}
                    {data.agenda.hiddenCount > 0 ? (
                      <p className={styles.quietText}>{renderHiddenCount("event", data.agenda.hiddenCount)}</p>
                    ) : null}
                  </div>
                )}
              </section>

              <section className={styles.panel} aria-label="Tasks">
                <div className={styles.panelHeader}>
                  <h2 className={styles.panelTitle}>Tasks</h2>
                  <p className={styles.panelMeta}>{formatStatus(data.tasks.status, data.timezone)}</p>
                </div>

                {data.tasks.items.length === 0 ? (
                  <div className={styles.placeholder}>
                    {data.tasks.status.message || "No open tasks."}
                    {data.tasks.needsReconnect ? (
                      <>
                        {" "}
                        <Link className={styles.inlineLink} href={GOOGLE_CONNECT_PATH}>
                          Connect Google
                        </Link>
                        .
                      </>
                    ) : null}
                  </div>
                ) : (
                  <div className={styles.list}>
                    {data.tasks.items.map((task) => (
                      <article key={task.id} className={styles.taskItem}>
                        <p className={styles.taskTitle}>{task.title}</p>
                        <p className={styles.quietText}>{renderTaskDue(task)}</p>
                      </article>
                    ))}
                    {data.tasks.hiddenCount > 0 ? (
                      <p className={styles.quietText}>{renderHiddenCount("task", data.tasks.hiddenCount)}</p>
                    ) : null}
                  </div>
                )}
              </section>
            </div>

            <section className={`${styles.panel} ${styles.weatherPanel}`} aria-label="Weather">
              <div className={styles.panelHeader}>
                <div className={styles.panelTitleRow}>
                  <h2 className={styles.panelTitle}>Weather</h2>
                  <p className={styles.panelMeta}>{formatStatus(data.weather.status, data.timezone)}</p>
                </div>
              </div>

              {data.weather.status.state === "missing" ? (
                <div className={styles.placeholder}>{data.weather.status.message || "Weather data is unavailable."}</div>
              ) : (
                <div className={styles.weatherBody}>
                  <div>
                    <div className={styles.weatherHeadline}>
                      <div className={styles.temperature}>
                        {data.weather.temperatureC !== undefined
                          ? `${Math.round(data.weather.temperatureC)}°C`
                          : "--"}
                      </div>
                      <div className={styles.weatherSummary}>
                        <div className={styles.weatherCondition}>{data.weather.condition}</div>
                        <div className={styles.weatherDetails}>
                          Feels like {data.weather.feelsLikeC !== undefined ? `${Math.round(data.weather.feelsLikeC)}°C` : "--"}
                        </div>
                      </div>
                    </div>
                    <p className={styles.weatherDetails}>
                      High {data.weather.highC !== undefined ? `${Math.round(data.weather.highC)}°C` : "--"}
                      {" · "}
                      Low {data.weather.lowC !== undefined ? `${Math.round(data.weather.lowC)}°C` : "--"}
                      {" · "}
                      Precip {data.weather.precipitationChance !== undefined ? `${Math.round(data.weather.precipitationChance)}%` : "--"}
                      {" · "}
                      Wind {data.weather.windKph !== undefined ? `${Math.round(data.weather.windKph)} km/h` : "--"}
                    </p>
                  </div>
                  <div className={styles.weatherChipWrap}>
                    <button
                      type="button"
                      className={`${styles.chip} ${styles.locationChipButton}`}
                      onClick={skipArtwork}
                      aria-label="Skip current artwork and load another"
                      title="Skip artwork"
                    >
                      <span>{data.weatherLocation}</span>
                      <span className={styles.locationChipHint}>Next artwork</span>
                    </button>
                  </div>
                </div>
              )}
            </section>
          </aside>

          <footer className={styles.footer} />
        </div>
      </div>
    </main>
  );
}
