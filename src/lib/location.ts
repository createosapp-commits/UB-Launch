export interface PlaceSuggestion {
  placeId: string;
  mainText: string;
  secondaryText: string;
  fullText: string;
  types?: string[];
  distanceMeters?: number;
  resolvedLat?: number;
  resolvedLng?: number;
  suburb?: string;
  city?: string;
  postalCode?: string;
  source?: "places_rest" | "places_sdk" | "geocoding";
}

export interface ResolvedLocation {
  name: string;
  formattedAddress: string;
  lat: number;
  lng: number;
  placeId?: string;
  suburb?: string;
  city?: string;
  postalCode?: string;
  locationType?: string;
  updatedAt?: string;
}

export interface SuggestablePlace {
  name: string;
  address: string;
  lat: number;
  lng: number;
  placeId?: string;
  suburb?: string;
  city?: string;
  postalCode?: string;
  locationType?: string;
}

export interface GeocodeResultItem {
  formatted_address: string;
  geometry: {
    location: { lat: number; lng: number } | null;
    location_type?: string;
  };
  place_id: string;
  suburb?: string;
  city?: string;
  postal_code?: string;
  types?: string[];
}

export const DEFAULT_CENTER = { lat: -29.6095, lng: 30.3915 };

export const SUGGESTABLE_PLACES: SuggestablePlace[] = [
  { name: "Scottsville House", address: "32 Epworth School Rd, Scottsville, Pietermaritzburg", lat: -29.6152, lng: 30.4024, suburb: "Scottsville", city: "Pietermaritzburg", postalCode: "3201" },
  { name: "Musgrave, Durban", address: "Musgrave, Berea, 4001, South Africa", lat: -29.8470083, lng: 31.0019708, suburb: "Musgrave", city: "Durban", postalCode: "4001" },
  { name: "Gateway Theatre of Shopping", address: "1 Palm Blvd, Umhlanga Ridge, Umhlanga, 4319", lat: -29.7263, lng: 31.0669, suburb: "Umhlanga Ridge", city: "Umhlanga", postalCode: "4319" },
  { name: "Pietermaritzburg CBD", address: "Pietermaritzburg Central, Pietermaritzburg, 3201", lat: -29.6006, lng: 30.3794, suburb: "Pietermaritzburg Central", city: "Pietermaritzburg", postalCode: "3201" },
  { name: "Sandton City", address: "83 Rivonia Rd, Sandhurst, Sandton, 2196", lat: -26.1076, lng: 28.0567, suburb: "Sandhurst", city: "Johannesburg", postalCode: "2196" },
  { name: "Cape Town CBD", address: "Cape Town City Centre, Cape Town, 8000", lat: -33.9249, lng: 18.4241, suburb: "Cape Town City Centre", city: "Cape Town", postalCode: "8000" }
];

export function isValidCoordinate(lat: unknown, lng: unknown): boolean {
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

/**
 * Generates a UUID v4 session token to pair Google Places Autocomplete (New)
 * keystrokes with a subsequent Place Details (New) selection.
 */
export function createPlacesSessionToken(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `ud-sess-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

/**
 * Great-circle distance in kilometers via Haversine formula.
 */
export function getDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  if (!isValidCoordinate(lat1, lng1) || !isValidCoordinate(lat2, lng2)) {
    return 0;
  }
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Automatically calculates arrival ETA in minutes from geographic distance.
 * Accounts for realistic urban road routing (1.3x straight-line distance) at ~35 km/h
 * average city travel speed plus 4 minutes dispatch readiness buffer.
 */
export function calculateEtaMinutes(distanceKm: number): number {
  if (!Number.isFinite(distanceKm) || distanceKm < 0) return 8;
  const estimatedRoadKm = distanceKm * 1.3;
  const travelMinutes = (estimatedRoadKm / 35) * 60;
  return Math.max(4, Math.round(travelMinutes + 4));
}

export function formatEtaFromMinutes(etaMinutes: number): string {
  const safeMins = Math.max(1, Math.round(etaMinutes));
  if (safeMins < 60) {
    return `${safeMins} min ETA`;
  }
  const hours = Math.floor(safeMins / 60);
  const mins = safeMins % 60;
  return mins > 0 ? `${hours}h ${mins}m ETA` : `${hours}h ETA`;
}

export interface RouteDistanceResult {
  id: string;
  available: boolean;
  distanceMeters?: number;
  duration?: string;
  distanceKm?: number;
  durationSeconds?: number;
  durationMinutes?: number;
  etaLabel?: string;
  condition?: string;
  error?: string;
  cached?: boolean;
}

const CLIENT_ROUTE_CACHE_TTL_MS = 5 * 60 * 1000;
const CLIENT_ROUTE_CACHE_MAX = 1500;
const clientRouteCache = new Map<string, { result: RouteDistanceResult; expiresAt: number }>();

const buildRouteCacheKey = (oLat: number, oLng: number, dLat: number, dLng: number) =>
  `${oLat.toFixed(5)},${oLng.toFixed(5)}->${dLat.toFixed(5)},${dLng.toFixed(5)}`;

/**
 * Calculates actual road driving distances (km) and durations (minutes) between a customer origin
 * and one or more provider destinations via the secure backend Google Routes API (computeRouteMatrix) proxy.
 * Never returns straight-line Haversine approximations as driving distances.
 */
export async function computeRouteMatrix(
  origin: { lat: number; lng: number },
  destinations: Array<{ id: string; lat: number; lng: number }>
): Promise<{
  status: string;
  results: RouteDistanceResult[];
  error?: string;
  errorCode?: string;
}> {
  if (!isValidCoordinate(origin?.lat, origin?.lng)) {
    return {
      status: "INVALID_REQUEST",
      errorCode: "MISSING_ORIGIN_COORDINATES",
      error: "Customer coordinates are required to calculate driving distances.",
      results: destinations.map((d) => ({
        id: d.id,
        available: false,
        condition: "MISSING_COORDINATES",
        error: "Driving distance unavailable"
      }))
    };
  }

  if (!Array.isArray(destinations) || destinations.length === 0) {
    return { status: "OK", results: [] };
  }

  const now = Date.now();
  const resolvedById = new Map<string, RouteDistanceResult>();
  const uncached: Array<{ id: string; lat: number; lng: number; cacheKey: string }> = [];

  for (const dest of destinations) {
    if (!isValidCoordinate(dest?.lat, dest?.lng)) {
      resolvedById.set(dest.id, {
        id: dest.id,
        available: false,
        condition: "MISSING_COORDINATES",
        error: "Driving distance unavailable"
      });
      continue;
    }

    const cacheKey = buildRouteCacheKey(origin.lat, origin.lng, dest.lat, dest.lng);
    const cached = clientRouteCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      resolvedById.set(dest.id, {
        ...cached.result,
        id: dest.id,
        cached: true
      });
      continue;
    }

    uncached.push({ id: dest.id, lat: dest.lat, lng: dest.lng, cacheKey });
  }

  if (uncached.length > 0) {
    try {
      const res = await fetch("/api/routes/matrix", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          origin: { lat: origin.lat, lng: origin.lng },
          destinations: uncached.map((u) => ({ id: u.id, lat: u.lat, lng: u.lng }))
        })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg = data?.error || "Driving distance service unavailable.";
        const errCode = data?.errorCode || "UPSTREAM_ERROR";
        for (const u of uncached) {
          resolvedById.set(u.id, {
            id: u.id,
            available: false,
            condition: errCode,
            error: "Driving distance unavailable"
          });
        }
        return {
          status: data?.status || "UPSTREAM_ERROR",
          errorCode: errCode,
          error: errMsg,
          results: destinations.map(
            (d) =>
              resolvedById.get(d.id) || {
                id: d.id,
                available: false,
                condition: errCode,
                error: "Driving distance unavailable"
              }
          )
        };
      }

      const apiResults: any[] = Array.isArray(data?.results) ? data.results : [];
      const cacheKeyById = new Map(uncached.map((u) => [u.id, u.cacheKey]));

      for (const item of apiResults) {
        if (!item || typeof item.id !== "string") continue;
        const available = Boolean(item.available && typeof item.distanceMeters === "number");
        const distanceMeters = available ? Number(item.distanceMeters) : undefined;
        const distanceKm =
          available && typeof item.distanceKm === "number"
            ? item.distanceKm
            : available && distanceMeters !== undefined
            ? Number((distanceMeters / 1000).toFixed(2))
            : undefined;
        const durationSeconds =
          available && typeof item.durationSeconds === "number" ? item.durationSeconds : undefined;
        const durationMinutes =
          available && typeof item.durationMinutes === "number"
            ? item.durationMinutes
            : available && durationSeconds !== undefined
            ? Math.max(1, Math.round(durationSeconds / 60))
            : undefined;

        const normalized: RouteDistanceResult = {
          id: item.id,
          available,
          distanceMeters,
          duration: typeof item.duration === "string" ? item.duration : undefined,
          distanceKm,
          durationSeconds,
          durationMinutes,
          etaLabel: durationMinutes !== undefined ? formatEtaFromMinutes(durationMinutes) : undefined,
          condition: String(item.condition || (available ? "ROUTE_EXISTS" : "ROUTE_NOT_FOUND")),
          error: available ? undefined : item.error || "Driving distance unavailable"
        };

        resolvedById.set(item.id, normalized);

        const ck = cacheKeyById.get(item.id);
        if (ck && (normalized.condition === "ROUTE_EXISTS" || normalized.condition === "ROUTE_NOT_FOUND")) {
          if (clientRouteCache.size >= CLIENT_ROUTE_CACHE_MAX) {
            const oldestKey = clientRouteCache.keys().next().value;
            if (oldestKey) clientRouteCache.delete(oldestKey);
          }
          clientRouteCache.set(ck, {
            result: normalized,
            expiresAt: Date.now() + CLIENT_ROUTE_CACHE_TTL_MS
          });
        }
      }
    } catch {
      for (const u of uncached) {
        resolvedById.set(u.id, {
          id: u.id,
          available: false,
          condition: "NETWORK_ERROR",
          error: "Driving distance unavailable"
        });
      }
      return {
        status: "NETWORK_ERROR",
        errorCode: "NETWORK_ERROR",
        error: "Network error contacting driving distance service.",
        results: destinations.map(
          (d) =>
            resolvedById.get(d.id) || {
              id: d.id,
              available: false,
              condition: "NETWORK_ERROR",
              error: "Driving distance unavailable"
            }
        )
      };
    }
  }

  return {
    status: "OK",
    results: destinations.map(
      (d) =>
        resolvedById.get(d.id) || {
          id: d.id,
          available: false,
          condition: "ROUTE_NOT_FOUND",
          error: "Driving distance unavailable"
        }
    )
  };
}

const extractJsAddressMeta = (components: any[] | undefined) => {
  if (!Array.isArray(components)) {
    return { suburb: undefined, city: undefined, postalCode: undefined };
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
    suburb: suburbComp ? readText(suburbComp) || undefined : undefined,
    city: cityComp ? readText(cityComp) || undefined : undefined,
    postalCode: postalComp ? readText(postalComp) || undefined : undefined
  };
};

async function autocompletePlacesViaJsSdk(
  input: string,
  options?: { bias?: { lat: number; lng: number } }
): Promise<PlaceSuggestion[] | null> {
  if (typeof window === "undefined") return null;
  const gMaps = (window as any)?.google?.maps;
  if (!gMaps || typeof gMaps.importLibrary !== "function") return null;
  try {
    const placesLib = await gMaps.importLibrary("places");
    const AutocompleteSuggestion = placesLib?.AutocompleteSuggestion;
    if (!AutocompleteSuggestion?.fetchAutocompleteSuggestions) return null;

    const req: Record<string, any> = {
      input,
      includedRegionCodes: ["za"],
      regionCode: "za",
      languageCode: "en"
    };
    if (options?.bias && isValidCoordinate(options.bias.lat, options.bias.lng)) {
      req.locationBias = {
        center: { lat: options.bias.lat, lng: options.bias.lng },
        radius: 50000
      };
      req.origin = { lat: options.bias.lat, lng: options.bias.lng };
    }
    const res = await AutocompleteSuggestion.fetchAutocompleteSuggestions(req);
    const raw = Array.isArray(res?.suggestions) ? res.suggestions : [];
    const mapped: PlaceSuggestion[] = raw
      .map((s: any) => s?.placePrediction)
      .filter((p: any) => p && typeof p.placeId === "string" && p.placeId)
      .map((p: any) => {
        const fullText = String(p?.text?.text || "").trim();
        const mainText = String(p?.mainText?.text || fullText.split(",")[0] || fullText).trim();
        const secondaryText = String(
          p?.secondaryText?.text || fullText.split(",").slice(1).join(",").trim()
        ).trim();
        return {
          placeId: p.placeId,
          mainText,
          secondaryText,
          fullText: fullText || (secondaryText ? `${mainText}, ${secondaryText}` : mainText),
          types: Array.isArray(p?.types) ? p.types.slice(0, 6) : [],
          distanceMeters:
            typeof p?.distanceMeters === "number" && p.distanceMeters > 0 ? p.distanceMeters : undefined,
          source: "places_sdk" as const
        };
      });
    return mapped;
  } catch {
    return null;
  }
}

async function getPlaceDetailsViaJsSdk(placeId: string): Promise<ResolvedLocation | null> {
  if (typeof window === "undefined") return null;
  const gMaps = (window as any)?.google?.maps;
  if (!gMaps || typeof gMaps.importLibrary !== "function") return null;
  try {
    const placesLib = await gMaps.importLibrary("places");
    const PlaceCtor = placesLib?.Place;
    if (!PlaceCtor) return null;
    const place = new PlaceCtor({ id: placeId, requestedLanguage: "en", requestedRegion: "za" });
    await place.fetchFields({
      fields: ["id", "displayName", "formattedAddress", "location", "addressComponents", "types"]
    });
    const loc = place.location;
    const lat = typeof loc?.lat === "function" ? loc.lat() : Number(loc?.lat);
    const lng = typeof loc?.lng === "function" ? loc.lng() : Number(loc?.lng);
    if (!isValidCoordinate(lat, lng)) return null;
    const formattedAddress = String(place.formattedAddress || "").trim();
    const displayName = String(place.displayName || formattedAddress.split(",")[0] || formattedAddress).trim();
    const meta = extractJsAddressMeta(place.addressComponents);
    return {
      placeId: String(place.id || placeId),
      name: displayName,
      formattedAddress: formattedAddress || displayName,
      lat,
      lng,
      suburb: meta.suburb,
      city: meta.city,
      postalCode: meta.postalCode,
      updatedAt: new Date().toISOString()
    };
  } catch {
    return null;
  }
}

/**
 * Queries server-side Google Places Autocomplete (New) proxy constrained to South Africa (ZA),
 * falling back to Maps JS SDK Places New and Google Geocoding API if REST Places is restricted.
 */
export async function autocompletePlaces(
  input: string,
  options?: { bias?: { lat: number; lng: number }; sessionToken?: string }
): Promise<{
  suggestions: PlaceSuggestion[];
  status: string;
  error?: string;
  errorCode?: string;
}> {
  const trimmed = input.trim();
  if (trimmed.length < 2) {
    return { suggestions: [], status: "OK" };
  }

  try {
    const payload: Record<string, any> = {
      input: trimmed
    };
    if (options?.sessionToken) {
      payload.sessionToken = options.sessionToken;
    }
    if (options?.bias && isValidCoordinate(options.bias.lat, options.bias.lng)) {
      payload.biasLat = options.bias.lat;
      payload.biasLng = options.bias.lng;
    }

    const res = await fetch("/api/places/autocomplete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (data?.errorCode === "PERMISSION_DENIED" || data?.errorCode === "UNCONFIGURED") {
        const sdkSuggestions = await autocompletePlacesViaJsSdk(trimmed, options);
        if (sdkSuggestions && sdkSuggestions.length > 0) {
          return {
            suggestions: sdkSuggestions,
            status: "OK"
          };
        }
        const geoFallback = await geocodeAddress(trimmed, options?.bias);
        if (geoFallback.status === "OK" && geoFallback.suggestions.length > 0) {
          return {
            status: "OK",
            suggestions: geoFallback.suggestions.map((g, idx) => ({
              placeId: g.placeId || `geo-${idx}-${g.lat.toFixed(5)}-${g.lng.toFixed(5)}`,
              mainText: g.name,
              secondaryText: g.address.split(",").slice(1).join(",").trim(),
              fullText: g.address,
              resolvedLat: g.lat,
              resolvedLng: g.lng,
              suburb: g.suburb,
              city: g.city,
              postalCode: g.postalCode,
              source: "geocoding" as const
            }))
          };
        }
        if (geoFallback.status === "ZERO_RESULTS") {
          return { suggestions: [], status: "ZERO_RESULTS" };
        }
        if (geoFallback.error) {
          return {
            suggestions: [],
            status: geoFallback.status,
            errorCode: geoFallback.errorCode,
            error: geoFallback.error
          };
        }
      }

      return {
        suggestions: [],
        status: data?.status || "UPSTREAM_ERROR",
        errorCode: data?.errorCode || "UPSTREAM_ERROR",
        error: data?.error || "Unable to fetch location suggestions from Google Places."
      };
    }

    const suggestions: PlaceSuggestion[] = Array.isArray(data?.suggestions)
      ? data.suggestions
          .filter((s: any) => s && typeof s.placeId === "string" && s.placeId)
          .map((s: any) => ({ ...s, source: s.source || ("places_rest" as const) }))
      : [];

    return {
      suggestions,
      status: data?.status || (suggestions.length > 0 ? "OK" : "ZERO_RESULTS")
    };
  } catch {
    return {
      suggestions: [],
      status: "NETWORK_ERROR",
      errorCode: "NETWORK_ERROR",
      error: "Network connection error while searching for locations."
    };
  }
}

/**
 * Resolves exact coordinates, formatted address, placeId, suburb, city, and postal code
 * for a selected prediction via Place Details (New), with JS SDK and Geocoding fallback.
 */
export async function getPlaceDetails(
  placeId: string,
  sessionToken?: string,
  fallbackSuggestion?: PlaceSuggestion
): Promise<{
  place: ResolvedLocation | null;
  status: string;
  error?: string;
  errorCode?: string;
}> {
  if (
    fallbackSuggestion?.source === "geocoding" &&
    isValidCoordinate(fallbackSuggestion.resolvedLat, fallbackSuggestion.resolvedLng)
  ) {
    return {
      status: "OK",
      place: {
        placeId: fallbackSuggestion.placeId,
        name: fallbackSuggestion.mainText || fallbackSuggestion.fullText,
        formattedAddress: fallbackSuggestion.fullText,
        lat: fallbackSuggestion.resolvedLat!,
        lng: fallbackSuggestion.resolvedLng!,
        suburb: fallbackSuggestion.suburb,
        city: fallbackSuggestion.city,
        postalCode: fallbackSuggestion.postalCode,
        updatedAt: new Date().toISOString()
      }
    };
  }

  const trimmed = placeId.trim();
  if (!trimmed) {
    return {
      place: null,
      status: "INVALID_REQUEST",
      errorCode: "INVALID_REQUEST",
      error: "Invalid place selection."
    };
  }

  try {
    const params = new URLSearchParams({ placeId: trimmed });
    if (sessionToken) {
      params.set("sessionToken", sessionToken);
    }

    const res = await fetch(`/api/places/details?${params.toString()}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (data?.errorCode === "PERMISSION_DENIED" || data?.errorCode === "UNCONFIGURED") {
        const sdkPlace = await getPlaceDetailsViaJsSdk(trimmed);
        if (sdkPlace) {
          return { status: "OK", place: sdkPlace };
        }
        if (fallbackSuggestion?.fullText) {
          const geoRes = await geocodeAddress(fallbackSuggestion.fullText);
          if (geoRes.best && isValidCoordinate(geoRes.best.lat, geoRes.best.lng)) {
            return { status: "OK", place: geoRes.best };
          }
        }
      }
      return {
        place: null,
        status: data?.status || "UPSTREAM_ERROR",
        errorCode: data?.errorCode || "UPSTREAM_ERROR",
        error: data?.error || "Unable to load coordinates for the selected place."
      };
    }

    const p = data?.place;
    if (!p || !isValidCoordinate(p.lat, p.lng)) {
      return {
        place: null,
        status: "ZERO_RESULTS",
        errorCode: "MISSING_COORDINATES",
        error: "Selected place did not return valid coordinates."
      };
    }

    return {
      status: "OK",
      place: {
        placeId: String(p.placeId || trimmed),
        name: String(p.name || p.formattedAddress || trimmed),
        formattedAddress: String(p.formattedAddress || p.name || trimmed),
        lat: p.lat,
        lng: p.lng,
        suburb: p.suburb || undefined,
        city: p.city || undefined,
        postalCode: p.postalCode || undefined,
        updatedAt: new Date().toISOString()
      }
    };
  } catch {
    return {
      place: null,
      status: "NETWORK_ERROR",
      errorCode: "NETWORK_ERROR",
      error: "Network error while retrieving place coordinates."
    };
  }
}

/**
 * Converts a typed South African address or landmark into accurate latitude/longitude coordinates
 * via the server-side Google Geocoding API proxy. Never returns fabricated fallback coordinates.
 */
export async function geocodeAddress(
  address: string,
  bias?: { lat: number; lng: number }
): Promise<{
  best: ResolvedLocation | null;
  suggestions: SuggestablePlace[];
  status: string;
  error?: string;
  errorCode?: string;
}> {
  const trimmed = address.trim();
  if (trimmed.length < 2) {
    return { best: null, suggestions: [], status: "INVALID_REQUEST" };
  }

  try {
    const params = new URLSearchParams({ address: trimmed });
    if (bias && isValidCoordinate(bias.lat, bias.lng)) {
      params.set("biasLat", bias.lat.toFixed(6));
      params.set("biasLng", bias.lng.toFixed(6));
    }
    const res = await fetch(`/api/geocode?${params.toString()}`);
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      return {
        best: null,
        suggestions: [],
        status: data?.status || "UPSTREAM_ERROR",
        errorCode: data?.errorCode || "UPSTREAM_ERROR",
        error: data?.error || "Unable to verify this address right now."
      };
    }

    if (data?.status === "OK" && Array.isArray(data.results) && data.results.length > 0) {
      const suggestions: SuggestablePlace[] = (data.results as GeocodeResultItem[])
        .filter((r) => r?.geometry?.location && isValidCoordinate(r.geometry.location.lat, r.geometry.location.lng))
        .map((r) => {
          const formatted = String(r.formatted_address || trimmed);
          const parts = formatted.split(",");
          return {
            name: (parts[0] || formatted).trim(),
            address: formatted,
            lat: r.geometry.location!.lat,
            lng: r.geometry.location!.lng,
            placeId: r.place_id || undefined,
            suburb: r.suburb || undefined,
            city: r.city || undefined,
            postalCode: r.postal_code || undefined,
            locationType: r.geometry.location_type
          };
        });

      const first = suggestions[0];
      return {
        status: first ? "OK" : "ZERO_RESULTS",
        best: first
          ? {
              name: first.name,
              lat: first.lat,
              lng: first.lng,
              formattedAddress: first.address,
              placeId: first.placeId,
              suburb: first.suburb,
              city: first.city,
              postalCode: first.postalCode,
              locationType: first.locationType,
              updatedAt: new Date().toISOString()
            }
          : null,
        suggestions,
        ...(first ? {} : { errorCode: "ZERO_RESULTS", error: "No matching South African address found." })
      };
    }

    return {
      best: null,
      suggestions: [],
      status: data?.status || "ZERO_RESULTS",
      errorCode: data?.errorCode || "ZERO_RESULTS",
      error: data?.error || `No location results found for "${trimmed}". Try adding a suburb or city.`
    };
  } catch {
    return {
      best: null,
      suggestions: [],
      status: "NETWORK_ERROR",
      errorCode: "NETWORK_ERROR",
      error: "Network error contacting location lookup service."
    };
  }
}

export async function reverseGeocodeCoords(
  lat: number,
  lng: number
): Promise<{
  lat: number;
  lng: number;
  formattedAddress: string;
  shortName: string;
  placeId?: string;
  suburb?: string;
  city?: string;
  postalCode?: string;
  status: string;
  error?: string;
  errorCode?: string;
} | null> {
  if (!isValidCoordinate(lat, lng)) return null;
  try {
    const res = await fetch(
      `/api/geocode?lat=${encodeURIComponent(lat.toFixed(6))}&lng=${encodeURIComponent(lng.toFixed(6))}`
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        lat,
        lng,
        formattedAddress: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        shortName: "Pinned Location",
        status: data?.status || "UPSTREAM_ERROR",
        errorCode: data?.errorCode || "UPSTREAM_ERROR",
        error: data?.error || "Unable to resolve street address for the dropped pin."
      };
    }
    if (data?.status === "OK" && Array.isArray(data.results) && data.results.length > 0) {
      const first = data.results[0] as GeocodeResultItem;
      const formattedAddress = String(first?.formatted_address || `${lat.toFixed(5)}, ${lng.toFixed(5)}`);
      const shortName = first?.suburb || formattedAddress.split(",")[0]?.trim() || "Pinned Location";
      return {
        lat,
        lng,
        formattedAddress,
        shortName,
        placeId: first?.place_id || undefined,
        suburb: first?.suburb || undefined,
        city: first?.city || undefined,
        postalCode: first?.postal_code || undefined,
        status: "OK"
      };
    }
    return {
      lat,
      lng,
      formattedAddress: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
      shortName: "Pinned Location",
      status: data?.status || "ZERO_RESULTS",
      errorCode: "ZERO_RESULTS",
      error: "No street address found at the pinned coordinates."
    };
  } catch {
    return {
      lat,
      lng,
      formattedAddress: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
      shortName: "Pinned Location",
      status: "NETWORK_ERROR",
      errorCode: "NETWORK_ERROR",
      error: "Network error resolving pinned coordinates."
    };
  }
}

export function detectSuburbFromAddress(
  address: string,
  meta?: { suburb?: string; city?: string }
): string | null {
  if (meta?.suburb && meta.suburb.trim()) {
    return meta.suburb.trim();
  }
  if (meta?.city && meta.city.trim()) {
    return meta.city.trim();
  }
  const clean = address.trim();
  if (!clean) return null;
  const parts = clean
    .split(",")
    .map((p) => p.trim())
    .filter((p) => p && !/^south africa$/i.test(p) && !/^\d{4}$/.test(p));
  if (parts.length >= 2) {
    return parts[1].replace(/\s+\d{4}$/, "").trim() || parts[0];
  }
  return parts[0] || null;
}

export interface BrowserLocationResult {
  lat: number;
  lng: number;
  accuracyMeters: number | null;
  highAccuracy: boolean;
}

export type BrowserLocationErrorCode =
  | "INSECURE_CONTEXT"
  | "UNSUPPORTED"
  | "PERMISSION_DENIED"
  | "POSITION_UNAVAILABLE"
  | "TIMEOUT"
  | "INVALID_COORDS";

export class BrowserLocationError extends Error {
  code: BrowserLocationErrorCode;

  constructor(code: BrowserLocationErrorCode, message: string) {
    super(message);
    this.name = "BrowserLocationError";
    this.code = code;
  }
}

export async function getGeolocationPermissionState(): Promise<PermissionState | "unsupported"> {
  if (
    typeof navigator === "undefined" ||
    !navigator.permissions ||
    typeof navigator.permissions.query !== "function"
  ) {
    return "unsupported";
  }
  try {
    const status = await navigator.permissions.query({ name: "geolocation" });
    return status.state;
  } catch {
    return "unsupported";
  }
}

export function detectCurrentBrowserLocation(options?: {
  onStatusChange?: (status: "locating" | "retrying") => void;
}): Promise<BrowserLocationResult> {
  return new Promise((resolve, reject) => {
    if (typeof window !== "undefined" && window.isSecureContext === false) {
      reject(
        new BrowserLocationError(
          "INSECURE_CONTEXT",
          "Location detection requires a secure HTTPS connection."
        )
      );
      return;
    }

    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(
        new BrowserLocationError(
          "UNSUPPORTED",
          "GPS location detection is not supported in this browser."
        )
      );
      return;
    }

    // Always use maximumAge: 0 so only fresh coordinates are used (never stale cache or IP lookup).
    const attempts: Array<{ posOptions: PositionOptions; highAccuracy: boolean }> = [
      {
        posOptions: { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
        highAccuracy: true
      },
      {
        posOptions: { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
        highAccuracy: true
      },
      {
        posOptions: { enableHighAccuracy: false, timeout: 10000, maximumAge: 0 },
        highAccuracy: false
      }
    ];

    const mapFinalError = async (err: GeolocationPositionError): Promise<BrowserLocationError> => {
      const rawMessage = String(err?.message || "").toLowerCase();
      if (err.code === 1) {
        if (
          rawMessage.includes("permissions policy") ||
          rawMessage.includes("feature policy") ||
          rawMessage.includes("origin does not have permission")
        ) {
          return new BrowserLocationError(
            "PERMISSION_DENIED",
            "Location access is blocked by this browser context's permissions policy."
          );
        }
        const permState = await getGeolocationPermissionState();
        return new BrowserLocationError(
          "PERMISSION_DENIED",
          permState === "denied"
            ? "Location access was denied. Enable Location for UrbanDash in your browser settings, or enter your address above."
            : "Location access was declined. You can enter your address manually above or allow location in browser settings."
        );
      }

      if (err.code === 3) {
        return new BrowserLocationError(
          "TIMEOUT",
          "Could not get a GPS fix in time. Please ensure Location Services are enabled on your device, or enter your address above."
        );
      }

      return new BrowserLocationError(
        "POSITION_UNAVAILABLE",
        "Location services appear to be disabled on your device. Enable Location Services (GPS) in device settings, or enter your address above."
      );
    };

    const runAttempt = (attemptIndex: number) => {
      const current = attempts[attemptIndex];
      if (attemptIndex === 0) {
        options?.onStatusChange?.("locating");
      } else {
        options?.onStatusChange?.("retrying");
      }

      // Invoke navigator.geolocation.getCurrentPosition directly inside this call stack
      // on attempt 0 so iPhone Safari and Android Chrome display the permission prompt cleanly.
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = Number(pos.coords.latitude.toFixed(6));
          const lng = Number(pos.coords.longitude.toFixed(6));
          if (!isValidCoordinate(lat, lng)) {
            reject(
              new BrowserLocationError(
                "INVALID_COORDS",
                "Received invalid GPS coordinates from your device. Please try again."
              )
            );
            return;
          }
          const accuracyMeters =
            typeof pos.coords.accuracy === "number" && Number.isFinite(pos.coords.accuracy)
              ? Math.round(pos.coords.accuracy)
              : null;
          resolve({
            lat,
            lng,
            accuracyMeters,
            highAccuracy: current.highAccuracy
          });
        },
        (err) => {
          // Do not retry if the user explicitly denied permission.
          if (err.code === 1) {
            void mapFinalError(err).then(reject);
            return;
          }
          if (attemptIndex + 1 < attempts.length) {
            runAttempt(attemptIndex + 1);
            return;
          }
          void mapFinalError(err).then(reject);
        },
        current.posOptions
      );
    };

    runAttempt(0);
  });
}

