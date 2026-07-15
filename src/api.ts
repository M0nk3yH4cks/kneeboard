/* ════════════════════════════════════════
   API layer for MSFS Kneeboard
   ════════════════════════════════════════ */

import type {
  SimBriefOFP,
  VatsimData,
  VatsimController,
  VatsimATIS,
  WeatherInfo,
  MetarData,
  TafData,
} from './types';

/* ────────────────────────────────
   CORS Proxy helper
   aviationweather.gov blocks CORS, so we use
   multiple fallback proxy approaches
   ──────────────────────────────── */

const CORS_PROXIES = [
  (url: string) => `https://api.allorigins.io/raw?url=${encodeURIComponent(url)}`,
  (url: string) => `https://corsproxy.io/?${encodeURIComponent(url)}`,
];

async function fetchWithCorsProxy(url: string): Promise<Response> {
  // First try direct fetch (works if API supports CORS or same-origin)
  try {
    const direct = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (direct.ok) return direct;
  } catch {
    // CORS blocked or network error, try proxies
  }

  for (const proxyFn of CORS_PROXIES) {
    try {
      const proxied = await fetch(proxyFn(url), { signal: AbortSignal.timeout(8000) });
      if (proxied.ok) return proxied;
    } catch {
      continue;
    }
  }

  throw new Error(`Failed to fetch: ${url}`);
}

/* ────────────────────────────────
   SimBrief OFP
   ──────────────────────────────── */

export async function fetchSimBrief(usernameOrId: string): Promise<SimBriefOFP> {
  const isNumeric = /^\d+$/.test(usernameOrId.trim());
  const param = isNumeric ? 'userid' : 'username';
  const url = `https://www.simbrief.com/api/xml.fetcher.php?${param}=${encodeURIComponent(usernameOrId.trim())}&json=1`;

  const res = await fetchWithCorsProxy(url);
  if (!res.ok) {
    throw new Error(`SimBrief returned ${res.status}. Check your username or Pilot ID.`);
  }

  const data = await res.json();

  if (data.fetch?.status === 'Error' || data.error) {
    throw new Error(data.fetch?.message || data.error || 'SimBrief error');
  }

  // Normalize navlog fix array
  if (data.navlog?.fix && !Array.isArray(data.navlog.fix)) {
    data.navlog.fix = [data.navlog.fix];
  }

  console.log('SimBrief weights:', data.weights);

  return data as SimBriefOFP;
}

/* ────────────────────────────────
   VATSIM Data v3
   ──────────────────────────────── */

export async function fetchVatsimData(): Promise<VatsimData> {
  const url = 'https://data.vatsim.net/v3/vatsim-data.json';
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`VATSIM data fetch failed: ${res.status}`);
  return res.json();
}

/**
 * Find controllers & ATIS relevant to the given airports.
 * Matches by prefix (e.g., KJFK matches KJFK_TWR, KJFK_APP, etc.)
 * Also matches FIR/CTR controllers by common prefixes (e.g., NY_CTR for KJFK).
 */
export function getRelevantControllers(
  data: VatsimData,
  airports: string[],
): VatsimController[] {
  if (!airports.length) return [];

  const prefixes = airports.map(a => a.toUpperCase());

  // Build a set of airport 2-3 letter codes for matching center controllers
  // e.g., KJFK -> JFK, EGLL -> EG, LFPG -> LF
  const shortPrefixes = new Set<string>();
  for (const icao of prefixes) {
    // For US airports (K + 3 letters), use the 3-letter code
    if (icao.startsWith('K') && icao.length === 4) {
      shortPrefixes.add(icao.slice(1));
    }
    // For others, use the first 2 letters (country code)
    shortPrefixes.add(icao.slice(0, 2));
  }

  const matchesAirport = (callsign: string): boolean => {
    const cs = callsign.toUpperCase();
    // Direct prefix match (e.g., KJFK_TWR, EGLL_APP)
    for (const p of prefixes) {
      if (cs.startsWith(p)) return true;
    }
    // Center/approach match using short prefixes
    // e.g., NY_CTR, LON_CTR, etc. - match if it contains the short prefix
    if (cs.includes('_CTR') || cs.includes('_FSS')) {
      for (const sp of shortPrefixes) {
        if (cs.includes(sp)) return true;
      }
    }
    return false;
  };

  const controllers = (data.controllers || []).filter(c => matchesAirport(c.callsign));
  const atisEntries = (data.atis || []).filter(a => matchesAirport(a.callsign));

  // Convert ATIS entries to controller format for display
  const atisAsControllers: VatsimController[] = atisEntries.map((a: VatsimATIS) => ({
    cid: a.cid,
    name: a.name,
    callsign: a.callsign,
    frequency: a.frequency,
    facility: a.facility,
    rating: a.rating,
    server: a.server,
    visual_range: a.visual_range,
    text_atis: a.text_atis,
    last_updated: a.last_updated,
    logon_time: a.logon_time,
  }));

  const combined = [...controllers, ...atisAsControllers];

  // Sort: ATIS first, then by facility type descending (CTR > APP > TWR > GND > DEL)
  combined.sort((a, b) => {
    const aIsAtis = a.callsign.includes('ATIS');
    const bIsAtis = b.callsign.includes('ATIS');
    if (aIsAtis && !bIsAtis) return -1;
    if (!aIsAtis && bIsAtis) return 1;
    return b.facility - a.facility;
  });

  return combined;
}

/* ────────────────────────────────
   Weather (aviationweather.gov)
   ──────────────────────────────── */

export async function fetchWeather(icao: string): Promise<WeatherInfo> {
  const result: WeatherInfo = { rawMetar: '', rawTaf: '' };

  // Fetch METAR
  try {
    const metarUrl = `https://aviationweather.gov/api/data/metar?ids=${icao}&format=json`;
    const metarRes = await fetchWithCorsProxy(metarUrl);
    const text = await metarRes.text();

    if (text && text.trim()) {
      try {
        const metarJson = JSON.parse(text);
        if (Array.isArray(metarJson) && metarJson.length > 0) {
          const m: MetarData = metarJson[0];
          result.rawMetar = m.rawOb || '';
          result.metar = m;
        }
      } catch {
        // If response is raw text instead of JSON
        result.rawMetar = text.trim();
      }
    }
  } catch {
    // METAR fetch failed - will use SimBrief fallback if available
  }

  // Fetch TAF
  try {
    const tafUrl = `https://aviationweather.gov/api/data/taf?ids=${icao}&format=json`;
    const tafRes = await fetchWithCorsProxy(tafUrl);
    const text = await tafRes.text();

    if (text && text.trim()) {
      try {
        const tafJson = JSON.parse(text);
        if (Array.isArray(tafJson) && tafJson.length > 0) {
          const t: TafData = tafJson[0];
          result.rawTaf = t.rawTAF || '';
          result.taf = t;
        }
      } catch {
        result.rawTaf = text.trim();
      }
    }
  } catch {
    // TAF fetch failed
  }

  return result;
}

/* ────────────────────────────────
   VATSIM METAR (fallback)
   ──────────────────────────────── */

export async function fetchVatsimMetar(icao: string): Promise<string> {
  try {
    const url = `https://metar.vatsim.net/metar.php?id=${icao}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (res.ok) {
      const text = await res.text();
      return text.trim();
    }
  } catch {
    // ignore
  }
  return '';
}
