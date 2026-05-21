import type { NextRequest } from "next/server";

import { getAppConfig } from "@/lib/config";
import { hashValue, readBinaryCache, readJsonCache, writeBinaryCache, writeJsonCache } from "@/lib/cache";

export const runtime = "nodejs";

const allowedHosts = new Set(["images.metmuseum.org", "www.artic.edu"]);

const browserLikeAccept = "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8";

function buildUpstreamHeaders(url: URL) {
  const headers = new Headers({
    accept: browserLikeAccept,
    "user-agent":
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36",
  });

  if (url.hostname === "www.artic.edu") {
    headers.set("referer", "https://www.artic.edu/");
  }

  return headers;
}

type ImageCacheMetadata = {
  contentType: string;
};

export async function GET(request: NextRequest) {
  const source = request.nextUrl.searchParams.get("url");
  if (!source) {
    return new Response("Missing image URL.", { status: 400 });
  }

  let parsed: URL;
  try {
    parsed = new URL(source);
  } catch {
    return new Response("Invalid image URL.", { status: 400 });
  }

  if (parsed.protocol !== "https:" || !allowedHosts.has(parsed.hostname)) {
    return new Response("Image host is not allowed.", { status: 400 });
  }

  const config = await getAppConfig();
  const key = hashValue(parsed.toString());
  const metadataPath = `images/${key}.json`;
  const binaryPath = `images/${key}.bin`;

  const cachedMetadata = await readJsonCache<ImageCacheMetadata>(config, metadataPath);
  const cachedBinary = await readBinaryCache(config, binaryPath);
  if (cachedMetadata && cachedBinary) {
    return new Response(cachedBinary, {
      headers: {
        "content-type": cachedMetadata.value.contentType,
        "cache-control": "public, max-age=86400, stale-while-revalidate=604800",
      },
    });
  }

  const upstream = await fetch(parsed, {
    cache: "no-store",
    headers: buildUpstreamHeaders(parsed),
  });
  if (!upstream.ok) {
    return new Response("Unable to load artwork image.", { status: upstream.status });
  }

  const contentType = upstream.headers.get("content-type") || "image/jpeg";
  if (!contentType.startsWith("image/")) {
    return new Response("Unable to load artwork image.", { status: 502 });
  }

  const buffer = Buffer.from(await upstream.arrayBuffer());

  try {
    await Promise.all([
      writeJsonCache(config, metadataPath, { contentType }),
      writeBinaryCache(config, binaryPath, buffer),
    ]);
  } catch {
    // Keep serving the fetched image even when the cache directory is read-only.
  }

  return new Response(buffer, {
    headers: {
      "content-type": contentType,
      "cache-control": "public, max-age=86400, stale-while-revalidate=604800",
    },
  });
}
