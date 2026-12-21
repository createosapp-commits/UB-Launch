import type { IncomingMessage, ServerResponse } from "http";

export interface MapsServerRequest {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
  socket?: { remoteAddress?: string };
}

export interface MapsServerResponse {
  statusCode: number;
  setHeader(name: string, value: string): unknown;
  status(code: number): MapsServerResponse;
  json(body: unknown): unknown;
  end?(chunk?: unknown): unknown;
}

interface RateLimitBucket {
  tokens: number;
  lastRefill: number;
}

interface ApiKeyCandidate {
  slot: string;
  key: string;
}

interface ClassifiedGoogleError {
  httpCode: number;
  errorCode: string;
  status: string;
  error: string;
}

interface CachedRouteMatrixEntry {
  available: boolean;
  distanceMeters?: number;
  duration?: string;
  distanceKm?: number;
  durationSeconds?: number;
  durationMinutes?: number;
  condition: string;
  error?: string;
  expiresAt: number;
}

const ROUTE_MATRIX_CACHE_TTL_MS = 5 * 60 * 1000;
const ROUTE_MATRIX_CACHE_MAX = 2000;
const PLACES_DENIED_BACKOFF_MS = 60_000;
const UPSTREAM_TIMEOUT_MS = 10_000;
const MAX_JSON_BODY_BYTES = 1024 * 1024; // 1MB

const routeMatrixCache = new Map<string, CachedRouteMatrixEntry>();
let placesRestDeniedUntil = 0;

function readHeader(
  headers: Record<string, string | string[] | undefined>,
  name: string
): string {
  const raw = headers[name] ?? headers[name.toLowerCase()];
  if (Array.isArray(raw)) return String(raw[0] || "");
  return typeof raw === "string" ? raw : "";
}

function getClientIp(req: MapsServerRequest): string {
  const forwarded = readHeader(req.headers, "x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim() || "127.0.0.1";
  }
  return req.socket?.remoteAddress || "127.0.0.1";
}

function createInMemoryRateLimiter(options: { max: number; windowMs: number }) {
  const refillRate = options.max / (options.windowMs / 1000);
  const ipBuckets = new Map<string, RateLimitBucket>();

  return (req: MapsServerRequest, res: MapsServerResponse): boolean => {
    const ip = getClientIp(req);
    const now = Date.now();
    let bucket = ipBuckets.get(ip);

    if (!bucket) {
      bucket = { tokens: options.max, lastRefill: now };
    } else {
      const elapsedSeconds = Math.max(0, (now - bucket.lastRefill) / 1000);
      bucket.tokens = Math.min(options.max, bucket.tokens + elapsedSeconds * refillRate);
      bucket.lastRefill = now;
    }

    if (bucket.tokens < 1) {
      if (ipBuckets.size > 5000) ipBuckets.clear();
      ipBuckets.set(ip, bucket);
      res.status(429).json({
        error: "Too Many Requests",
        errorCode: "RATE_LIMIT_EXCEEDED",
        status: "QUOTA_EXCEEDED",
        message: "You have exceeded our safe service frequency limits. Please wait and try again shortly.",
        retryAfterMs: Math.ceil(options.windowMs / 4)
      });
      return false;
    }

    bucket.tokens -= 1;
    if (ipBuckets.size > 5000) ipBuckets.clear();
    ipBuckets.set(ip, bucket);
    return true;
  };
}

const autocompleteRateLimiter = createInMemoryRateLimiter({ max: 120, windowMs: 15 * 60 * 1000 });
const placeDetailsRateLimiter = createInMemoryRateLimiter({ max: 90, windowMs: 15 * 60 * 1000 });
const geocodeRateLimiter = createInMemoryRateLimiter({ max: 60, windowMs: 15 * 60 * 1000 });
const routesRateLimiter = createInMemoryRateLimiter({ max: 120, windowMs: 15 * 60 * 1000 });

function isAllowedCorsOrigin(origin: string, req: MapsServerRequest): boolean {
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return false;
    }

    const reqHost = (readHeader(req.headers, "x-forwarded-host") || readHeader(req.headers, "host"))
      .split(",")[0]
      .trim()
      .toLowerCase();
    if (reqHost && parsed.host.toLowerCase() === reqHost) {
      return true;
    }

    const appUrlRaw = String(process.env.APP_URL || "").trim();
    if (appUrlRaw && appUrlRaw !== "MY_APP_URL") {
      try {
        if (new URL(appUrlRaw).origin === parsed.origin) {
          return true;
        }
      } catch {
        // Ignore invalid APP_URL
      }
    }

    const extraOrigins = String(process.env.ALLOWED_ORIGINS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (extraOrigins.includes(parsed.origin)) {
      return true;
    }

    const hostname = parsed.hostname.toLowerCase();
    if (
      hostname === "urbandash.app" ||
      hostname === "www.urbandash.app" ||
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      (hostname.startsWith("urbandash") && hostname.endsWith(".vercel.app"))
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function applyCorsAndSecurityHeaders(
  req: MapsServerRequest,
  res: MapsServerResponse,
  allowedMethods: string
): boolean {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Allow-Methods", allowedMethods);
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Requested-With");

  const origin = readHeader(req.headers, "origin").trim();
  if (origin && isAllowedCorsOrigin(origin, req)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }

  if (String(req.method || "").toUpperCase() === "OPTIONS") {
    res.status(204);
    if (typeof res.end === "function") {
      res.end();
    } else {
      res.json({});
    }
    return true;
  }

  return false;
}

async function parseJsonBody(req: MapsServerRequest): Promise<Record<string, any>> {
  if (req.body && typeof req.body === "object" && !Array.isArray(req.body)) {
    return req.body as Record<string, any>;
  }
  if (typeof req.body === "string") {
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  const streamReq = req as unknown as IncomingMessage;
  if (typeof streamReq.on === "function" && !streamReq.readableEnded) {
    try {
      const raw = await new Promise<string>((resolve, reject) => {
        const chunks: Buffer[] = [];
        let total = 0;
        streamReq.on("data", (chunk: Buffer | string) => {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          total += buf.length;
          if (total > MAX_JSON_BODY_BYTES) {
            reject(new Error("BODY_TOO_LARGE"));
            return;
          }
          chunks.push(buf);
        });
        streamReq.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
        streamReq.on("error", reject);
      });
      if (raw.trim()) {
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
      }
    } catch {
      return {};
    }
  }

  return {};
}

function getQueryParam(req: MapsServerRequest, key: string): string {
  if (req.query && key in req.query) {
    const val = req.query[key];
    if (Array.isArray(val)) return typeof val[0] === "string" ? val[0] : "";
    return typeof val === "string" ? val : "";
  }
  if (typeof req.url === "string" && req.url.includes("?")) {
    try {
      const u = new URL(req.url, "http://localhost");
      return u.searchParams.get(key) || "";
    } catch {
      return "";
    }
  }
  return "";
}

async function fetchWithTimeout(url: string, init?: RequestInit): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function getCandidateMapsApiKeys(): ApiKeyCandidate[] {
  const placeholders = new Set([
    "",
    "MY_GOOGLE_MAPS_KEY",
    "MY_GEO_MAP_KEY",
    "MY_GOOGLE_ROUTES_API_KEY",
    "YOUR_API_KEY"
  ]);
  const candidates: Array<[string, string | undefined]> = [
    ["GEO_MAP_KEY", process.env.GEO_MAP_KEY],
    ["GOOGLE_PLACES_API_KEY", process.env.GOOGLE_PLACES_API_KEY],
    ["PLACES_API_KEY", process.env.PLACES_API_KEY],
    ["GOOGLE_MAPS_API_KEY", process.env.GOOGLE_MAPS_API_KEY],
    ["GOOGLE_MAPS_PLATFORM_KEY", process.env.GOOGLE_MAPS_PLATFORM_KEY]
  ];
  const seen = new Set<string>();
  const unique: ApiKeyCandidate[] = [];
  for (const [slot, candidate] of candidates) {
    const trimmed = typeof candidate === "string" ? candidate.trim() : "";
    if (trimmed && !placeholders.has(trimmed) && !seen.has(trimmed)) {
      seen.add(trimmed);
      unique.push({ slot, key: trimmed });
    }
  }
  return unique;
}

function getCandidateRoutesApiKeys(): ApiKeyCandidate[] {
  const placeholders = new Set([
    "",
    "MY_GOOGLE_ROUTES_API_KEY",
    "MY_GOOGLE_MAPS_KEY",
    "MY_GEO_MAP_KEY",
    "YOUR_API_KEY"
  ]);
  const candidates: Array<[string, string | undefined]> = [
    ["GOOGLE_ROUTES_API_KEY", process.env.GOOGLE_ROUTES_API_KEY],
    ["GEO_MAP_KEY", process.env.GEO_MAP_KEY],
    ["GOOGLE_MAPS_API_KEY", process.env.GOOGLE_MAPS_API_KEY],
    ["GOOGLE_MAPS_PLATFORM_KEY", process.env.GOOGLE_MAPS_PLATFORM_KEY]
  ];
  const seen = new Set<string>();
  const unique: ApiKeyCandidate[] = [];
  for (const [slot, candidate] of candidates) {
    const trimmed = typeof candidate === "string" ? candidate.trim() : "";
    if (trimmed && !placeholders.has(trimmed) && !seen.has(trimmed)) {
      seen.add(trimmed);
      unique.push({ slot, key: trimmed });
    }
  }
  return unique;
}

function classifyGoogleApiError(
  httpStatus: number,
  rawStatus: string,
  rawMessage: string
): ClassifiedGoogleError {
  const combined = `${rawStatus} ${rawMessage}`.toLowerCase();
  if (
    combined.includes("billing") ||
    combined.includes("enable billing") ||
    combined.includes("billingnotenabled")
  ) {
    return {
      httpCode: 402,
      errorCode: "BILLING_ERROR",
      status: "BILLING_ERROR",
      error: "Google Maps Platform billing must be enabled for this project to look up addresses."
    };
  }
  if (
    httpStatus === 429 ||
    combined.includes("over_query_limit") ||
    combined.includes("over_daily_limit") ||
    combined.includes("resource_exhausted") ||
    combined.includes("quota")
  ) {
    return {
      httpCode: 429,
      errorCode: "QUOTA_EXCEEDED",
      status: "QUOTA_EXCEEDED",
      error: "Location search quota exceeded temporarily. Please try again in a moment."
    };
  }
  if (
    combined.includes("api key not valid") ||
    combined.includes("api_key_invalid") ||
    combined.includes("invalid api key")
  ) {
    return {
      httpCode: 403,
      errorCode: "INVALID_API_KEY",
      status: "REQUEST_DENIED",
      error: "Configured Google Maps API key is invalid."
    };
  }
  if (
    httpStatus === 401 ||
    httpStatus === 403 ||
    combined.includes("permission_denied") ||
    combined.includes("request_denied") ||
    combined.includes("referer") ||
    combined.includes("referrer") ||
    combined.includes("not authorized") ||
    combined.includes("has not been used") ||
    combined.includes("disabled")
  ) {
    return {
      httpCode: 403,
      errorCode: "PERMISSION_DENIED",
      status: "REQUEST_DENIED",
      error: rawMessage
        ? `Google Maps API permission error: ${rawMessage}`
        : "Google Maps API access was denied. Check API enablement and key restrictions."
    };
  }
  if (httpStatus === 400 || combined.includes("invalid_request") || combined.includes("invalid_argument")) {
    return {
      httpCode: 400,
      errorCode: "INVALID_REQUEST",
      status: "INVALID_REQUEST",
      error: rawMessage || "Invalid location request parameters."
    };
  }
  return {
    httpCode: 502,
    errorCode: "UPSTREAM_ERROR",
    status: "UPSTREAM_ERROR",
    error: rawMessage || "Unable to reach Google location services."
  };
}

function extractAddressMeta(components: any[] | undefined) {
  if (!Array.isArray(components)) {
    return { suburb: "", city: "", postalCode: "" };
  }
  const readText = (c: any) =>
    String(c?.longText || c?.long_name || c?.shortText || c?.short_name || "").trim();
  const hasType = (c: any, type: string) => Array.isArray(c?.types) && c.types.includes(type);

  const suburbComp =
    components.find((c) => hasType(c, "sublocality_level_1")) ||
    components.find((c) => hasType(c, "sublocality")) ||
    components.find((c) => hasType(c, "neighborhood"));
  const cityComp =
    components.find((c) => hasType(c, "locality")) ||
    components.find((c) => hasType(c, "administrative_area_level_2"));
  const postalComp = components.find((c) => hasType(c, "postal_code"));

  return {
    suburb: suburbComp ? readText(suburbComp) : "",
    city: cityComp ? readText(cityComp) : "",
    postalCode: postalComp ? readText(postalComp) : ""
  };
}

function isValidCoord(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    (Math.abs(lat) > 0.0001 || Math.abs(lng) > 0.0001)
  );
}

function parseGoogleDurationSeconds(durationStr: unknown): number | undefined {
  if (typeof durationStr !== "string") return undefined;
  const match = durationStr.trim().match(/^(-?\d+(?:\.\d+)?)s$/i);
  if (!match) return undefined;
  const val = Number(match[1]);
  return Number.isFinite(val) && val >= 0 ? val : undefined;
}

export async function handlePlacesAutocomplete(
  req: MapsServerRequest,
  res: MapsServerResponse
): Promise<void> {
  if (applyCorsAndSecurityHeaders(req, res, "POST, OPTIONS")) return;

  if (String(req.method || "").toUpperCase() !== "POST") {
    res.status(405).json({
      status: "METHOD_NOT_ALLOWED",
      errorCode: "METHOD_NOT_ALLOWED",
      error: "Method not allowed. Use POST.",
      suggestions: []
    });
    return;
  }

  if (!autocompleteRateLimiter(req, res)) return;

  const apiKeys = getCandidateMapsApiKeys();
  if (apiKeys.length === 0) {
    res.status(503).json({
      status: "UNCONFIGURED",
      errorCode: "UNCONFIGURED",
      error: "Google Places API is not configured on the server.",
      suggestions: []
    });
    return;
  }

  const body = await parseJsonBody(req);
  const input = typeof body.input === "string" ? body.input.trim() : "";
  if (input.length < 2 || input.length > 250) {
    res.status(400).json({
      status: "INVALID_REQUEST",
      errorCode: "INVALID_REQUEST",
      error: "Search query must be between 2 and 250 characters.",
      suggestions: []
    });
    return;
  }

  const sessionToken =
    typeof body.sessionToken === "string" && body.sessionToken.trim().length <= 128
      ? body.sessionToken.trim()
      : undefined;
  const biasLat = Number(body.biasLat);
  const biasLng = Number(body.biasLng);
  const hasValidBias = isValidCoord(biasLat, biasLng);

  const requestBody: Record<string, any> = {
    input,
    includedRegionCodes: ["za"],
    regionCode: "za",
    languageCode: "en",
    includeQueryPredictions: false
  };
  if (sessionToken) {
    requestBody.sessionToken = sessionToken;
  }
  if (hasValidBias) {
    requestBody.locationBias = {
      circle: {
        center: { latitude: biasLat, longitude: biasLng },
        radius: 50000.0
      }
    };
    requestBody.origin = { latitude: biasLat, longitude: biasLng };
  }

  let lastClassified: ClassifiedGoogleError = {
    httpCode: 502,
    errorCode: "UPSTREAM_ERROR",
    status: "UPSTREAM_ERROR",
    error: "Failed to contact Google Places API (New)."
  };
  let firstAuthError: ClassifiedGoogleError | null = null;
  let shouldTryGeocodeFallback = Date.now() < placesRestDeniedUntil;

  if (!shouldTryGeocodeFallback) {
    for (const { key: apiKey } of apiKeys) {
      try {
        const upstream = await fetchWithTimeout("https://places.googleapis.com/v1/places:autocomplete", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": apiKey,
            "X-Goog-Maps-Solution-ID": "gmp_mcp_codeassist_v1_aistudio",
            "X-Goog-FieldMask":
              "suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat,suggestions.placePrediction.types,suggestions.placePrediction.distanceMeters"
          },
          body: JSON.stringify(requestBody)
        });

        const payload: any = await upstream.json().catch(() => ({}));

        if (!upstream.ok || payload?.error) {
          const rawStatus = String(payload?.error?.status || "");
          const rawMessage = String(payload?.error?.message || "");
          lastClassified = classifyGoogleApiError(upstream.status, rawStatus, rawMessage);
          if (!firstAuthError) {
            firstAuthError = lastClassified;
          }
          if (lastClassified.errorCode === "INVALID_API_KEY" || lastClassified.errorCode === "PERMISSION_DENIED") {
            continue;
          }
          res.status(lastClassified.httpCode).json({
            status: lastClassified.status,
            errorCode: lastClassified.errorCode,
            error: lastClassified.error,
            suggestions: []
          });
          return;
        }

        const rawSuggestions = Array.isArray(payload?.suggestions) ? payload.suggestions : [];
        const suggestions = rawSuggestions
          .map((item: any) => item?.placePrediction)
          .filter((pred: any) => pred && typeof pred.placeId === "string" && pred.placeId.length > 0)
          .map((pred: any) => {
            const fullText = String(pred?.text?.text || "").trim();
            const mainText = String(
              pred?.structuredFormat?.mainText?.text || fullText.split(",")[0] || fullText
            ).trim();
            const secondaryText = String(
              pred?.structuredFormat?.secondaryText?.text ||
                fullText.split(",").slice(1).join(",").trim()
            ).trim();
            return {
              placeId: pred.placeId,
              mainText,
              secondaryText,
              fullText: fullText || (secondaryText ? `${mainText}, ${secondaryText}` : mainText),
              types: Array.isArray(pred?.types) ? pred.types.slice(0, 6) : [],
              distanceMeters:
                typeof pred?.distanceMeters === "number" && pred.distanceMeters > 0
                  ? pred.distanceMeters
                  : undefined,
              source: "places_rest"
            };
          });

        res.status(200).json({
          status: suggestions.length > 0 ? "OK" : "ZERO_RESULTS",
          suggestions
        });
        return;
      } catch {
        lastClassified = {
          httpCode: 502,
          errorCode: "UPSTREAM_ERROR",
          status: "UPSTREAM_ERROR",
          error: "Network error contacting Google Places Autocomplete service."
        };
      }
    }

    const authErr = firstAuthError || lastClassified;
    if (authErr.errorCode === "PERMISSION_DENIED" || authErr.errorCode === "INVALID_API_KEY") {
      placesRestDeniedUntil = Date.now() + PLACES_DENIED_BACKOFF_MS;
      shouldTryGeocodeFallback = true;
    }
  }

  if (shouldTryGeocodeFallback) {
    const boundsParam = hasValidBias
      ? `&bounds=${(biasLat - 0.15).toFixed(4)},${(biasLng - 0.15).toFixed(4)}|${(biasLat + 0.15).toFixed(4)},${(biasLng + 0.15).toFixed(4)}`
      : "";
    const isGenericCountryQuery = /^(south africa|za)$/i.test(input);

    for (const { key: apiKey } of apiKeys) {
      try {
        const geoUrl = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(input)}&components=country:ZA&region=za&language=en${boundsParam}&key=${encodeURIComponent(apiKey)}`;
        const upstream = await fetchWithTimeout(geoUrl);
        if (!upstream.ok) {
          const textPayload = await upstream.text().catch(() => "");
          lastClassified = classifyGoogleApiError(upstream.status, String(upstream.status), textPayload);
          if (lastClassified.errorCode === "INVALID_API_KEY" || lastClassified.errorCode === "PERMISSION_DENIED") {
            continue;
          }
          break;
        }
        const payload: any = await upstream.json();
        const gStatus = String(payload?.status || "ZERO_RESULTS");
        if (
          gStatus === "REQUEST_DENIED" ||
          gStatus === "OVER_QUERY_LIMIT" ||
          gStatus === "OVER_DAILY_LIMIT" ||
          gStatus === "INVALID_REQUEST" ||
          gStatus === "UNKNOWN_ERROR"
        ) {
          lastClassified = classifyGoogleApiError(
            gStatus === "OVER_QUERY_LIMIT" || gStatus === "OVER_DAILY_LIMIT" ? 429 : gStatus === "INVALID_REQUEST" ? 400 : 403,
            gStatus,
            String(payload?.error_message || "")
          );
          if (lastClassified.errorCode === "INVALID_API_KEY" || lastClassified.errorCode === "PERMISSION_DENIED") {
            continue;
          }
          break;
        }

        const rawResults = Array.isArray(payload?.results) ? payload.results : [];
        const filtered = rawResults.filter((item: any) => {
          if (isGenericCountryQuery) return true;
          const types: string[] = Array.isArray(item?.types) ? item.types : [];
          const isCountryOnly =
            types.includes("country") &&
            !types.includes("locality") &&
            !types.includes("sublocality") &&
            !types.includes("administrative_area_level_1") &&
            !types.includes("administrative_area_level_2") &&
            !types.includes("route") &&
            !types.includes("street_address");
          return !isCountryOnly;
        });

        const suggestions = filtered
          .filter((item: any) => typeof item?.geometry?.location?.lat === "number" && typeof item?.geometry?.location?.lng === "number")
          .slice(0, 6)
          .map((item: any) => {
            const fullText = String(item?.formatted_address || input).trim();
            const parts = fullText.split(",");
            const mainText = (parts[0] || fullText).trim();
            const secondaryText = parts.slice(1).join(",").trim();
            const meta = extractAddressMeta(item?.address_components);
            return {
              placeId: String(item?.place_id || ""),
              mainText,
              secondaryText,
              fullText,
              types: Array.isArray(item?.types) ? item.types.slice(0, 6) : [],
              resolvedLat: item.geometry.location.lat,
              resolvedLng: item.geometry.location.lng,
              suburb: meta.suburb || undefined,
              city: meta.city || undefined,
              postalCode: meta.postalCode || undefined,
              source: "geocoding"
            };
          })
          .filter((s: any) => s.placeId.length > 0);

        res.status(200).json({
          status: suggestions.length > 0 ? "OK" : "ZERO_RESULTS",
          suggestions
        });
        return;
      } catch {
        lastClassified = {
          httpCode: 502,
          errorCode: "UPSTREAM_ERROR",
          status: "UPSTREAM_ERROR",
          error: "Network error contacting Google location lookup service."
        };
      }
    }
  }

  const finalErr = firstAuthError || lastClassified;
  res.status(finalErr.httpCode).json({
    status: finalErr.status,
    errorCode: finalErr.errorCode,
    error: finalErr.error,
    suggestions: []
  });
}

export async function handlePlacesDetails(
  req: MapsServerRequest,
  res: MapsServerResponse
): Promise<void> {
  if (applyCorsAndSecurityHeaders(req, res, "GET, OPTIONS")) return;

  if (String(req.method || "").toUpperCase() !== "GET") {
    res.status(405).json({
      status: "METHOD_NOT_ALLOWED",
      errorCode: "METHOD_NOT_ALLOWED",
      error: "Method not allowed. Use GET."
    });
    return;
  }

  if (!placeDetailsRateLimiter(req, res)) return;

  const apiKeys = getCandidateMapsApiKeys();
  if (apiKeys.length === 0) {
    res.status(503).json({
      status: "UNCONFIGURED",
      errorCode: "UNCONFIGURED",
      error: "Google Places API is not configured on the server."
    });
    return;
  }

  const rawPlaceId = getQueryParam(req, "placeId").trim();
  if (!rawPlaceId || rawPlaceId.length > 200 || !/^[a-zA-Z0-9_\-]+$/.test(rawPlaceId)) {
    res.status(400).json({
      status: "INVALID_REQUEST",
      errorCode: "INVALID_REQUEST",
      error: "A valid Google Place ID is required."
    });
    return;
  }

  const rawSessionToken = getQueryParam(req, "sessionToken").trim();
  const sessionToken = rawSessionToken.length <= 128 ? rawSessionToken : "";

  const url = new URL(`https://places.googleapis.com/v1/places/${encodeURIComponent(rawPlaceId)}`);
  url.searchParams.set("languageCode", "en");
  url.searchParams.set("regionCode", "za");
  if (sessionToken) {
    url.searchParams.set("sessionToken", sessionToken);
  }

  let lastClassified: ClassifiedGoogleError = {
    httpCode: 502,
    errorCode: "UPSTREAM_ERROR",
    status: "UPSTREAM_ERROR",
    error: "Failed to contact Google Place Details API."
  };
  let firstAuthError: ClassifiedGoogleError | null = null;
  let shouldTryGeocodeFallback = Date.now() < placesRestDeniedUntil;

  if (!shouldTryGeocodeFallback) {
    for (const { key: apiKey } of apiKeys) {
      try {
        const upstream = await fetchWithTimeout(url.toString(), {
          method: "GET",
          headers: {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": apiKey,
            "X-Goog-Maps-Solution-ID": "gmp_mcp_codeassist_v1_aistudio",
            "X-Goog-FieldMask": "id,displayName,formattedAddress,location,addressComponents,types"
          }
        });

        const payload: any = await upstream.json().catch(() => ({}));

        if (!upstream.ok || payload?.error) {
          const rawStatus = String(payload?.error?.status || "");
          const rawMessage = String(payload?.error?.message || "");
          lastClassified = classifyGoogleApiError(upstream.status, rawStatus, rawMessage);
          if (!firstAuthError) {
            firstAuthError = lastClassified;
          }
          if (lastClassified.errorCode === "INVALID_API_KEY" || lastClassified.errorCode === "PERMISSION_DENIED") {
            continue;
          }
          res.status(lastClassified.httpCode).json({
            status: lastClassified.status,
            errorCode: lastClassified.errorCode,
            error: lastClassified.error
          });
          return;
        }

        const lat = payload?.location?.latitude;
        const lng = payload?.location?.longitude;
        if (typeof lat !== "number" || typeof lng !== "number" || !Number.isFinite(lat) || !Number.isFinite(lng)) {
          res.status(404).json({
            status: "ZERO_RESULTS",
            errorCode: "MISSING_COORDINATES",
            error: "Selected place did not return valid geographic coordinates."
          });
          return;
        }

        const formattedAddress = String(payload?.formattedAddress || "").trim();
        const meta = extractAddressMeta(payload?.addressComponents);
        const displayName = String(
          payload?.displayName?.text || formattedAddress.split(",")[0] || formattedAddress
        ).trim();

        res.status(200).json({
          status: "OK",
          place: {
            placeId: String(payload?.id || rawPlaceId),
            name: displayName,
            formattedAddress: formattedAddress || displayName,
            lat,
            lng,
            suburb: meta.suburb || undefined,
            city: meta.city || undefined,
            postalCode: meta.postalCode || undefined,
            types: Array.isArray(payload?.types) ? payload.types.slice(0, 6) : []
          }
        });
        return;
      } catch {
        lastClassified = {
          httpCode: 502,
          errorCode: "UPSTREAM_ERROR",
          status: "UPSTREAM_ERROR",
          error: "Network error contacting Google Place Details service."
        };
      }
    }

    const authErr = firstAuthError || lastClassified;
    if (authErr.errorCode === "PERMISSION_DENIED" || authErr.errorCode === "INVALID_API_KEY") {
      placesRestDeniedUntil = Date.now() + PLACES_DENIED_BACKOFF_MS;
      shouldTryGeocodeFallback = true;
    }
  }

  if (shouldTryGeocodeFallback) {
    for (const { key: apiKey } of apiKeys) {
      try {
        const geoUrl = `https://maps.googleapis.com/maps/api/geocode/json?place_id=${encodeURIComponent(rawPlaceId)}&language=en&key=${encodeURIComponent(apiKey)}`;
        const upstream = await fetchWithTimeout(geoUrl);
        if (!upstream.ok) {
          const textPayload = await upstream.text().catch(() => "");
          lastClassified = classifyGoogleApiError(upstream.status, String(upstream.status), textPayload);
          if (lastClassified.errorCode === "INVALID_API_KEY" || lastClassified.errorCode === "PERMISSION_DENIED") {
            continue;
          }
          break;
        }
        const payload: any = await upstream.json();
        const gStatus = String(payload?.status || "ZERO_RESULTS");
        if (
          gStatus === "REQUEST_DENIED" ||
          gStatus === "OVER_QUERY_LIMIT" ||
          gStatus === "OVER_DAILY_LIMIT" ||
          gStatus === "INVALID_REQUEST" ||
          gStatus === "UNKNOWN_ERROR"
        ) {
          lastClassified = classifyGoogleApiError(
            gStatus === "OVER_QUERY_LIMIT" || gStatus === "OVER_DAILY_LIMIT" ? 429 : gStatus === "INVALID_REQUEST" ? 400 : 403,
            gStatus,
            String(payload?.error_message || "")
          );
          if (lastClassified.errorCode === "INVALID_API_KEY" || lastClassified.errorCode === "PERMISSION_DENIED") {
            continue;
          }
          break;
        }

        const first = Array.isArray(payload?.results) ? payload.results[0] : null;
        const lat = first?.geometry?.location?.lat;
        const lng = first?.geometry?.location?.lng;
        if (!first || typeof lat !== "number" || typeof lng !== "number") {
          res.status(404).json({
            status: "ZERO_RESULTS",
            errorCode: "MISSING_COORDINATES",
            error: "Selected place did not return valid geographic coordinates."
          });
          return;
        }

        const formattedAddress = String(first?.formatted_address || "").trim();
        const meta = extractAddressMeta(first?.address_components);
        const displayName = (formattedAddress.split(",")[0] || formattedAddress).trim();

        res.status(200).json({
          status: "OK",
          place: {
            placeId: String(first?.place_id || rawPlaceId),
            name: displayName,
            formattedAddress: formattedAddress || displayName,
            lat,
            lng,
            suburb: meta.suburb || undefined,
            city: meta.city || undefined,
            postalCode: meta.postalCode || undefined,
            types: Array.isArray(first?.types) ? first.types.slice(0, 6) : []
          }
        });
        return;
      } catch {
        lastClassified = {
          httpCode: 502,
          errorCode: "UPSTREAM_ERROR",
          status: "UPSTREAM_ERROR",
          error: "Network error contacting Google Geocoding service."
        };
      }
    }
  }

  const finalErr = firstAuthError || lastClassified;
  res.status(finalErr.httpCode).json({
    status: finalErr.status,
    errorCode: finalErr.errorCode,
    error: finalErr.error
  });
}

export async function handleGeocode(
  req: MapsServerRequest,
  res: MapsServerResponse
): Promise<void> {
  if (applyCorsAndSecurityHeaders(req, res, "GET, OPTIONS")) return;

  if (String(req.method || "").toUpperCase() !== "GET") {
    res.status(405).json({
      status: "METHOD_NOT_ALLOWED",
      errorCode: "METHOD_NOT_ALLOWED",
      error: "Method not allowed. Use GET.",
      results: []
    });
    return;
  }

  if (!geocodeRateLimiter(req, res)) return;

  const apiKeys = getCandidateMapsApiKeys();
  if (apiKeys.length === 0) {
    res.status(503).json({
      status: "UNCONFIGURED",
      errorCode: "UNCONFIGURED",
      error: "Google Maps Geocoding service is not configured on the server.",
      results: []
    });
    return;
  }

  const address = getQueryParam(req, "address").trim();
  const latStr = getQueryParam(req, "lat").trim();
  const lngStr = getQueryParam(req, "lng").trim();
  const biasLatStr = getQueryParam(req, "biasLat").trim();
  const biasLngStr = getQueryParam(req, "biasLng").trim();

  const latRaw = latStr ? Number(latStr) : NaN;
  const lngRaw = lngStr ? Number(lngStr) : NaN;
  const biasLat = biasLatStr ? Number(biasLatStr) : NaN;
  const biasLng = biasLngStr ? Number(biasLngStr) : NaN;

  const isForward = Boolean(address);
  if (isForward) {
    if (address.length < 2 || address.length > 300) {
      res.status(400).json({
        status: "INVALID_REQUEST",
        errorCode: "INVALID_REQUEST",
        error: "Address length must be between 2 and 300 characters.",
        results: []
      });
      return;
    }
  } else if (
    !(Number.isFinite(latRaw) && Number.isFinite(lngRaw) && Math.abs(latRaw) <= 90 && Math.abs(lngRaw) <= 180)
  ) {
    res.status(400).json({
      status: "INVALID_REQUEST",
      errorCode: "INVALID_REQUEST",
      error: "Provide a valid address or lat/lng coordinates.",
      results: []
    });
    return;
  }

  const precisionRank: Record<string, number> = {
    ROOFTOP: 4,
    RANGE_INTERPOLATED: 3,
    GEOMETRIC_CENTER: 2,
    APPROXIMATE: 1
  };

  const buildUrl = (apiKey: string, strictReverse: boolean) => {
    if (isForward) {
      const hasBias = isValidCoord(biasLat, biasLng);
      const boundsParam = hasBias
        ? `&bounds=${(biasLat - 0.15).toFixed(4)},${(biasLng - 0.15).toFixed(4)}|${(biasLat + 0.15).toFixed(4)},${(biasLng + 0.15).toFixed(4)}`
        : "";
      return `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&components=country:ZA&region=za&language=en${boundsParam}&key=${encodeURIComponent(apiKey)}`;
    }
    return strictReverse
      ? `https://maps.googleapis.com/maps/api/geocode/json?latlng=${latRaw},${lngRaw}&result_type=street_address|premise|subpremise|route|neighborhood&language=en&key=${encodeURIComponent(apiKey)}`
      : `https://maps.googleapis.com/maps/api/geocode/json?latlng=${latRaw},${lngRaw}&language=en&key=${encodeURIComponent(apiKey)}`;
  };

  let lastClassified: ClassifiedGoogleError = {
    httpCode: 502,
    errorCode: "UPSTREAM_ERROR",
    status: "UPSTREAM_ERROR",
    error: "Failed to contact Google Geocoding API."
  };

  for (const { slot, key: apiKey } of apiKeys) {
    try {
      const upstream = await fetchWithTimeout(buildUrl(apiKey, true));
      if (!upstream.ok) {
        const textPayload = await upstream.text().catch(() => "");
        console.warn(`[Geocode] ${slot} HTTP error (${upstream.status})`);
        lastClassified = classifyGoogleApiError(upstream.status, String(upstream.status), textPayload);
        if (lastClassified.errorCode === "INVALID_API_KEY" || lastClassified.errorCode === "PERMISSION_DENIED") {
          continue;
        }
        res.status(lastClassified.httpCode).json({
          status: lastClassified.status,
          errorCode: lastClassified.errorCode,
          error: lastClassified.error,
          results: []
        });
        return;
      }

      let payload: any = await upstream.json();

      if (!isForward && payload?.status === "ZERO_RESULTS") {
        const fallbackRes = await fetchWithTimeout(buildUrl(apiKey, false));
        if (fallbackRes.ok) {
          payload = await fallbackRes.json();
        }
      }

      const gStatus = String(payload?.status || "ZERO_RESULTS");
      if (
        gStatus === "REQUEST_DENIED" ||
        gStatus === "OVER_QUERY_LIMIT" ||
        gStatus === "OVER_DAILY_LIMIT" ||
        gStatus === "INVALID_REQUEST" ||
        gStatus === "UNKNOWN_ERROR"
      ) {
        lastClassified = classifyGoogleApiError(
          gStatus === "OVER_QUERY_LIMIT" || gStatus === "OVER_DAILY_LIMIT" ? 429 : gStatus === "INVALID_REQUEST" ? 400 : 403,
          gStatus,
          String(payload?.error_message || "")
        );
        if (lastClassified.errorCode === "INVALID_API_KEY" || lastClassified.errorCode === "PERMISSION_DENIED") {
          continue;
        }
        res.status(lastClassified.httpCode).json({
          status: lastClassified.status,
          errorCode: lastClassified.errorCode,
          error: lastClassified.error,
          results: []
        });
        return;
      }

      const isGenericCountryQuery = /^(south africa|za)$/i.test(address);
      const sanitizedResults = Array.isArray(payload.results)
        ? [...payload.results]
            .filter((item: any) => {
              if (!isForward || isGenericCountryQuery) return true;
              const types: string[] = Array.isArray(item?.types) ? item.types : [];
              const isCountryOnly =
                types.includes("country") &&
                !types.includes("locality") &&
                !types.includes("sublocality") &&
                !types.includes("administrative_area_level_1") &&
                !types.includes("administrative_area_level_2") &&
                !types.includes("route") &&
                !types.includes("street_address");
              return !isCountryOnly;
            })
            .sort((a: any, b: any) => {
              const rankA = precisionRank[a?.geometry?.location_type || ""] || 0;
              const rankB = precisionRank[b?.geometry?.location_type || ""] || 0;
              return rankB - rankA;
            })
            .slice(0, 6)
            .map((item: any) => {
              const meta = extractAddressMeta(item?.address_components);
              return {
                formatted_address: item?.formatted_address || "",
                geometry: {
                  location: item?.geometry?.location || null,
                  location_type: item?.geometry?.location_type || undefined
                },
                place_id: item?.place_id || "",
                suburb: meta.suburb || undefined,
                city: meta.city || undefined,
                postal_code: meta.postalCode || undefined,
                types: Array.isArray(item?.types) ? item.types.slice(0, 5) : []
              };
            })
        : [];

      const finalStatus = isForward && gStatus === "OK" && sanitizedResults.length === 0 ? "ZERO_RESULTS" : gStatus;
      res.status(200).json({
        status: finalStatus,
        ...(finalStatus === "ZERO_RESULTS"
          ? {
              errorCode: "ZERO_RESULTS",
              error: `No matching South African location found for "${address}".`
            }
          : {}),
        results: sanitizedResults
      });
      return;
    } catch {
      lastClassified = {
        httpCode: 502,
        errorCode: "UPSTREAM_ERROR",
        status: "UPSTREAM_ERROR",
        error: "Geocoding request failed."
      };
    }
  }

  res.status(lastClassified.httpCode).json({
    status: lastClassified.status,
    errorCode: lastClassified.errorCode,
    error: lastClassified.error,
    results: []
  });
}

export async function handleRoutesMatrix(
  req: MapsServerRequest,
  res: MapsServerResponse
): Promise<void> {
  if (applyCorsAndSecurityHeaders(req, res, "POST, OPTIONS")) return;

  if (String(req.method || "").toUpperCase() !== "POST") {
    res.status(405).json({
      status: "METHOD_NOT_ALLOWED",
      errorCode: "METHOD_NOT_ALLOWED",
      error: "Method not allowed. Use POST.",
      results: []
    });
    return;
  }

  if (!routesRateLimiter(req, res)) return;

  const apiKeys = getCandidateRoutesApiKeys();
  if (apiKeys.length === 0) {
    res.status(503).json({
      status: "UNCONFIGURED",
      errorCode: "UNCONFIGURED",
      error: "Google Routes API key is not configured on the server.",
      results: []
    });
    return;
  }

  const body = await parseJsonBody(req);
  const originLat = Number(body.origin?.lat);
  const originLng = Number(body.origin?.lng);
  if (!isValidCoord(originLat, originLng)) {
    res.status(400).json({
      status: "INVALID_REQUEST",
      errorCode: "INVALID_REQUEST",
      error: "Valid customer origin latitude and longitude are required.",
      results: []
    });
    return;
  }

  const rawDestinations = Array.isArray(body.destinations) ? body.destinations : [];
  if (rawDestinations.length === 0 || rawDestinations.length > 200) {
    res.status(400).json({
      status: "INVALID_REQUEST",
      errorCode: "INVALID_REQUEST",
      error: "Provide between 1 and 200 destination entries.",
      results: []
    });
    return;
  }

  const now = Date.now();
  const resultsById = new Map<string, any>();
  const uncachedDestinations: Array<{ id: string; lat: number; lng: number; cacheKey: string }> = [];

  for (let i = 0; i < rawDestinations.length; i++) {
    const raw = rawDestinations[i];
    const id = typeof raw?.id === "string" && raw.id.trim() ? raw.id.trim().slice(0, 128) : `dest-${i}`;
    const dLat = Number(raw?.lat);
    const dLng = Number(raw?.lng);
    if (!isValidCoord(dLat, dLng)) {
      resultsById.set(id, {
        id,
        available: false,
        condition: "MISSING_COORDINATES",
        error: "Driving distance unavailable (missing provider coordinates)."
      });
      continue;
    }

    const cacheKey = `${originLat.toFixed(5)},${originLng.toFixed(5)}->${dLat.toFixed(5)},${dLng.toFixed(5)}`;
    const cached = routeMatrixCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      resultsById.set(id, {
        id,
        available: cached.available,
        distanceMeters: cached.distanceMeters,
        duration: cached.duration,
        distanceKm: cached.distanceKm,
        durationSeconds: cached.durationSeconds,
        durationMinutes: cached.durationMinutes,
        condition: cached.condition,
        ...(cached.error ? { error: cached.error } : {}),
        cached: true
      });
      continue;
    }

    uncachedDestinations.push({ id, lat: dLat, lng: dLng, cacheKey });
  }

  if (uncachedDestinations.length > 0) {
    const BATCH_SIZE = 100;
    let lastClassified: ClassifiedGoogleError = {
      httpCode: 502,
      errorCode: "UPSTREAM_ERROR",
      status: "UPSTREAM_ERROR",
      error: "Failed to calculate driving routes via Google Routes API."
    };
    let firstAuthError: ClassifiedGoogleError | null = null;
    let batchSuccess = true;

    for (let start = 0; start < uncachedDestinations.length; start += BATCH_SIZE) {
      const batch = uncachedDestinations.slice(start, start + BATCH_SIZE);
      const matrixRequestBody = {
        origins: [
          {
            waypoint: {
              location: {
                latLng: {
                  latitude: originLat,
                  longitude: originLng
                }
              }
            }
          }
        ],
        destinations: batch.map((dest) => ({
          waypoint: {
            location: {
              latLng: {
                latitude: dest.lat,
                longitude: dest.lng
              }
            }
          }
        })),
        travelMode: "DRIVE",
        routingPreference: "TRAFFIC_AWARE",
        units: "METRIC"
      };

      let batchElements: any[] | null = null;

      for (const { slot, key: apiKey } of apiKeys) {
        try {
          const upstream = await fetchWithTimeout("https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Goog-Api-Key": apiKey,
              "X-Goog-FieldMask": "originIndex,destinationIndex,duration,distanceMeters,status,condition",
              "X-Goog-Maps-Solution-ID": "gmp_mcp_codeassist_v1_aistudio"
            },
            body: JSON.stringify(matrixRequestBody)
          });

          const payload: any = await upstream.json().catch(() => null);

          if (!upstream.ok || !Array.isArray(payload)) {
            const errObj = Array.isArray(payload) ? payload[0]?.error : payload?.error;
            const rawStatus = String(errObj?.status || upstream.status || "");
            const rawMessage = String(errObj?.message || "");
            console.warn(`[Routes Matrix] ${slot} failed (${upstream.status} ${rawStatus}): ${rawMessage}`);
            lastClassified = classifyGoogleApiError(upstream.status, rawStatus, rawMessage);
            if (!firstAuthError) {
              firstAuthError = lastClassified;
            }
            if (lastClassified.errorCode === "INVALID_API_KEY" || lastClassified.errorCode === "PERMISSION_DENIED") {
              continue;
            }
            batchSuccess = false;
            break;
          }

          batchElements = payload;
          break;
        } catch {
          lastClassified = {
            httpCode: 502,
            errorCode: "UPSTREAM_ERROR",
            status: "UPSTREAM_ERROR",
            error: "Network error contacting Google Routes API."
          };
        }
      }

      if (!batchElements) {
        const finalErr = firstAuthError || lastClassified;
        res.status(finalErr.httpCode).json({
          status: finalErr.status,
          errorCode: finalErr.errorCode,
          error: finalErr.error,
          results: []
        });
        return;
      }

      const resolvedIndices = new Set<number>();
      for (const el of batchElements) {
        const destIdx = typeof el?.destinationIndex === "number" ? el.destinationIndex : -1;
        const dest = destIdx >= 0 && destIdx < batch.length ? batch[destIdx] : null;
        if (!dest) continue;
        resolvedIndices.add(destIdx);

        const condition = String(el?.condition || "ROUTE_NOT_FOUND");
        const statusCode = typeof el?.status?.code === "number" ? el.status.code : 0;
        const parsedDurationSec = parseGoogleDurationSeconds(el?.duration);
        const hasDistance = typeof el?.distanceMeters === "number" && Number.isFinite(el.distanceMeters);
        const routeExists =
          condition === "ROUTE_EXISTS" &&
          statusCode === 0 &&
          (hasDistance || parsedDurationSec !== undefined);

        let entry: CachedRouteMatrixEntry;
        if (routeExists) {
          const distanceMeters = hasDistance ? Math.max(0, Math.round(el.distanceMeters)) : 0;
          const durationSeconds = parsedDurationSec ?? 0;
          const durationStr = typeof el?.duration === "string" ? el.duration : `${durationSeconds}s`;
          const distanceKm = Number((distanceMeters / 1000).toFixed(2));
          const durationMinutes = durationSeconds <= 0 ? 1 : Math.max(1, Math.round(durationSeconds / 60));
          entry = {
            available: true,
            distanceMeters,
            duration: durationStr,
            distanceKm,
            durationSeconds,
            durationMinutes,
            condition: "ROUTE_EXISTS",
            expiresAt: now + ROUTE_MATRIX_CACHE_TTL_MS
          };
        } else {
          entry = {
            available: false,
            condition: condition || "ROUTE_NOT_FOUND",
            error: "Driving distance unavailable",
            expiresAt: now + ROUTE_MATRIX_CACHE_TTL_MS
          };
        }

        if (routeMatrixCache.size >= ROUTE_MATRIX_CACHE_MAX) {
          const oldestKey = routeMatrixCache.keys().next().value;
          if (oldestKey) routeMatrixCache.delete(oldestKey);
        }
        routeMatrixCache.set(dest.cacheKey, entry);

        resultsById.set(dest.id, {
          id: dest.id,
          available: entry.available,
          distanceMeters: entry.distanceMeters,
          duration: entry.duration,
          distanceKm: entry.distanceKm,
          durationSeconds: entry.durationSeconds,
          durationMinutes: entry.durationMinutes,
          condition: entry.condition,
          ...(entry.error ? { error: entry.error } : {})
        });
      }

      for (let idx = 0; idx < batch.length; idx++) {
        if (!resolvedIndices.has(idx)) {
          const dest = batch[idx];
          resultsById.set(dest.id, {
            id: dest.id,
            available: false,
            condition: "ROUTE_NOT_FOUND",
            error: "Driving distance unavailable"
          });
        }
      }
    }

    if (!batchSuccess) {
      const finalErr = firstAuthError || lastClassified;
      res.status(finalErr.httpCode).json({
        status: finalErr.status,
        errorCode: finalErr.errorCode,
        error: finalErr.error,
        results: []
      });
      return;
    }
  }

  const orderedResults = rawDestinations.map((raw: any, i: number) => {
    const id = typeof raw?.id === "string" && raw.id.trim() ? raw.id.trim().slice(0, 128) : `dest-${i}`;
    return (
      resultsById.get(id) || {
        id,
        available: false,
        condition: "ROUTE_NOT_FOUND",
        error: "Driving distance unavailable"
      }
    );
  });

  res.status(200).json({
    status: "OK",
    units: "METRIC",
    results: orderedResults
  });
}

export type ServerResponseFallback = ServerResponse;
