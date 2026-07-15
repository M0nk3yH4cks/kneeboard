import { useState, useEffect, useCallback, useRef } from 'react';
import { fetchSimBrief, fetchVatsimData, fetchWeather, getRelevantControllers, fetchVatsimMetar } from './api';
import type { SimBriefOFP, VatsimController, WeatherInfo, SimBriefAirport } from './types';
import { FACILITY_TYPES, FLIGHT_CAT_CLASS } from './types';
import { cn } from './utils/cn';

/* ════════════════════════════════════════
   Utility helpers
   ════════════════════════════════════════ */

function safeInt(v: string | undefined): number {
  if (!v) return 0;
  const n = parseInt(v, 10);
  return isNaN(n) ? 0 : n;
}

function fmtSec(s: string | undefined): string {
  if (!s) return '--:--';
  const n = parseInt(s, 10);
  if (isNaN(n)) return '--:--';
  return `${Math.floor(n / 3600)}h ${String(Math.floor((n % 3600) / 60)).padStart(2, '0')}m`;
}

function fmtEpoch(e: string | undefined): string {
  if (!e) return '--:--Z';
  const n = parseInt(e, 10);
  if (isNaN(n) || n === 0) return '--:--Z';
  const d = new Date(n * 1000);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}Z`;
}

function fmtNum(v: string | undefined): string {
  if (!v) return '-';
  const n = parseInt(v, 10);
  if (isNaN(n)) return v;
  return n.toLocaleString();
}

function utcNow(): string {
  const d = new Date();
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}Z`;
}

/* ════════════════════════════════════════
   Reusable tiny components
   ════════════════════════════════════════ */

const borderColors: Record<string, string> = {
  amber: 'border-l-amber-500',
  green: 'border-l-emerald-500',
  blue: 'border-l-sky-500',
  red: 'border-l-rose-500',
  purple: 'border-l-violet-500',
  cyan: 'border-l-cyan-500',
};

function Card({
  title,
  accent = 'amber',
  children,
  className = '',
}: {
  title: string;
  accent?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('kb-card border-l-4', borderColors[accent] ?? borderColors.amber, className)}>
      <div className="kb-card-header">{title}</div>
      {children}
    </div>
  );
}

function Row({ l, v, mono = true }: { l: string; v: string; mono?: boolean }) {
  return (
    <div className="flex justify-between items-baseline py-[2px] gap-2">
      <span className="text-[10px] uppercase tracking-wider text-slate-500 shrink-0">{l}</span>
      <span className={`${mono ? 'font-mono' : ''} text-sm text-slate-200 text-right`}>{v}</span>
    </div>
  );
}

function Badge({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn('text-[10px] font-mono px-1.5 py-0.5 rounded', className)}>
      {children}
    </span>
  );
}

function ChartLinks({ icao }: { icao: string }) {
  return (
    <span className="inline-flex items-center gap-1 ml-1">
      <a href={`https://chartfox.org/${icao}`} target="_blank" rel="noopener noreferrer" className="text-[9px] text-sky-500 hover:text-sky-400 underline">CF↗</a>
      <a href={`https://charts.navigraph.com/${icao}`} target="_blank" rel="noopener noreferrer" className="text-[9px] text-violet-500 hover:text-violet-400 underline">NAV↗</a>
    </span>
  );
}

/* ════════════════════════════════════════
   Panel: Flight Header
   ════════════════════════════════════════ */

function FlightHeader({ ofp }: { ofp: SimBriefOFP }) {
  const cs =
    ofp.atc?.callsign ||
    `${ofp.general?.icao_airline ?? ''}${ofp.general?.flight_number ?? ''}`;
  const fl = ofp.general?.initial_altitude
    ? `FL${Math.round(parseInt(ofp.general.initial_altitude) / 100)}`
    : '-';
  const mach = ofp.general?.cruise_mach ? `M${ofp.general.cruise_mach}` : '-';
  const ete = fmtSec(ofp.times?.est_time_enroute || ofp.times?.sched_time_enroute);
  const etd = fmtEpoch(ofp.times?.sched_off);
  const eta = fmtEpoch(ofp.times?.sched_on);
  const dist = ofp.general?.gc_distance ? `${fmtNum(ofp.general.gc_distance)} nm` : '-';

  return (
    <Card title="✈  FLIGHT INFO" accent="amber">
      {/* Callsign hero */}
      <div className="flex items-center gap-3 mb-2 flex-wrap">
        <span className="text-2xl font-bold text-amber-400 font-mono tracking-wide">{cs}</span>
        <span className="text-slate-400 text-sm">
          {ofp.origin?.icao_code || '-'} → {ofp.destination?.icao_code || '-'}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-0">
        <Row l="ACFT / REG" v={`${ofp.aircraft?.icaocode || '-'} ${ofp.aircraft?.reg || ''}`} />
        <Row l="FL / CI" v={`${fl} / CI${ofp.general?.costindex || '-'}`} />
        <Row l="MACH / TAS" v={`${mach} / ${ofp.general?.cruise_tas || '-'} kts`} />
        <Row l="ETD / ETA" v={`${etd}  /  ${eta}`} />
        <Row l="ETE" v={ete} />
        <Row l="DISTANCE" v={dist} />
      </div>

      {ofp.general?.stepclimb_string && (
        <div className="mt-1 pt-1 border-t border-slate-700/40">
          <Row l="STEP CLIMBS" v={ofp.general.stepclimb_string} />
        </div>
      )}

      {/* Airport quick info */}
      <div className="mt-2 pt-2 border-t border-slate-700/40 grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div>
          <span className="text-[9px] uppercase tracking-widest text-slate-600">DEPARTURE</span>
          <p className="text-xs text-slate-300">
            <span className="font-mono font-bold text-emerald-400">{ofp.origin?.icao_code}</span>
            <ChartLinks icao={ofp.origin?.icao_code || ''} />{' '}
            {ofp.origin?.name}
          </p>
          {ofp.origin?.plan_rwy && (
            <p className="text-[10px] text-slate-500">
              RWY {ofp.origin.plan_rwy}
              {ofp.origin?.elevation && ` • ELEV ${ofp.origin.elevation} ft`}
              {ofp.origin?.trans_alt && ` • TA ${ofp.origin.trans_alt}`}
            </p>
          )}
        </div>
        <div>
          <span className="text-[9px] uppercase tracking-widest text-slate-600">ARRIVAL</span>
          <p className="text-xs text-slate-300">
            <span className="font-mono font-bold text-rose-400">{ofp.destination?.icao_code}</span>
            <ChartLinks icao={ofp.destination?.icao_code || ''} />{' '}
            {ofp.destination?.name}
          </p>
          {ofp.destination?.plan_rwy && (
            <p className="text-[10px] text-slate-500">
              RWY {ofp.destination.plan_rwy}
              {ofp.destination?.elevation && ` • ELEV ${ofp.destination.elevation} ft`}
              {ofp.destination?.trans_level && ` • TL ${ofp.destination.trans_level}`}
            </p>
          )}
        </div>
      </div>

      {ofp.aircraft?.name && (
        <p className="text-[10px] text-slate-600 mt-1">
          {ofp.aircraft.name}
          {ofp.aircraft.selcal ? `  •  SELCAL ${ofp.aircraft.selcal}` : ''}
          {ofp.general?.is_etops === '1' ? '  •  ETOPS' : ''}
        </p>
      )}
    </Card>
  );
}

/* ════════════════════════════════════════
   Panel: Route
   ════════════════════════════════════════ */

function RoutePanel({ ofp }: { ofp: SimBriefOFP }) {
  const route = ofp.general?.route || ofp.atc?.route || '';

  // Extract SID / STAR from navlog
  const fixes = ofp.navlog?.fix || [];
  let sid = '',
    star = '';
  for (const f of fixes) {
      if (f.is_sid_star === '1' && f.via_airway) {
        if (f.stage === 'CLB' && !sid) sid = f.via_airway;
        if (f.stage === 'DSC' || f.stage === 'DES') star = f.via_airway;
      }
  }

  const windComp = ofp.general?.avg_wind_comp
    ? `${parseInt(ofp.general.avg_wind_comp) > 0 ? '+' : ''}${ofp.general.avg_wind_comp} kts avg`
    : '';

  return (
    <Card title="🗺  ROUTE" accent="blue">
      <div className="flex flex-wrap gap-1.5 mb-2 text-[11px]">
        {ofp.origin?.plan_rwy && (
          <Badge className="bg-emerald-900/40 text-emerald-400">
            {ofp.origin.icao_code} RWY {ofp.origin.plan_rwy}
          </Badge>
        )}
        {sid && (
          <Badge className="bg-sky-900/40 text-sky-400">SID {sid}</Badge>
        )}
        {star && (
          <Badge className="bg-violet-900/40 text-violet-400">STAR {star}</Badge>
        )}
        {ofp.destination?.plan_rwy && (
          <Badge className="bg-rose-900/40 text-rose-400">
            {ofp.destination.icao_code} RWY {ofp.destination.plan_rwy}
          </Badge>
        )}
      </div>
      <div className="bg-slate-800/50 rounded-lg p-2.5 font-mono text-xs text-slate-300 leading-relaxed break-words">
        {route || 'No route data available'}
      </div>
      {windComp && (
        <p className="text-[10px] text-slate-500 mt-1.5">
          🌬 AVG WIND COMPONENT: {windComp}
        </p>
      )}
      {ofp.general?.air_distance && (
        <p className="text-[10px] text-slate-600 mt-0.5">
          Air distance: {fmtNum(ofp.general.air_distance)} nm
          {ofp.general?.gc_distance && ` • GC: ${fmtNum(ofp.general.gc_distance)} nm`}
        </p>
      )}
    </Card>
  );
}

/* ════════════════════════════════════════
   Panel: Fuel
   ════════════════════════════════════════ */

function FuelPanel({ ofp }: { ofp: SimBriefOFP }) {
  const f = ofp.fuel;
  if (!f) return null;
  const u = (f.units || 'kgs').toUpperCase();

  const rows: [string, string | undefined, boolean?][] = [
    ['RAMP', f.plan_ramp, true],
    ['TAXI', f.taxi],
    ['TAKEOFF', f.plan_takeoff, true],
    ['ENROUTE BURN', f.enroute_burn],
    ['CONTINGENCY', f.contingency],
    ['ALTERNATE', f.alternate_burn],
    ['RESERVE', f.reserve],
    ['EXTRA', f.extra],
    ['LANDING', f.plan_landing, true],
  ];

  return (
    <Card title={`⛽  FUEL (${u})`} accent="green">
      {rows
        .filter(([, v]) => v && v !== '0')
        .map(([label, val, highlight]) => (
          <div
            key={label}
            className={`flex justify-between items-baseline py-[2px] gap-2 ${
              highlight ? 'font-semibold' : ''
            }`}
          >
            <span className="text-[10px] uppercase tracking-wider text-slate-500 shrink-0">
              {label}
            </span>
            <span
              className={`font-mono text-sm ${
                highlight ? 'text-emerald-400' : 'text-slate-200'
              }`}
            >
              {fmtNum(val)}
            </span>
          </div>
        ))}
      <div className="border-t border-slate-700/40 mt-1 pt-1">
        <Row l="AVG FLOW" v={`${fmtNum(f.avg_fuel_flow)} /hr`} />
        <Row l="MAX TANKS" v={fmtNum(f.max_tanks)} />
      </div>
    </Card>
  );
}

/* ════════════════════════════════════════
   Panel: Weights
   ════════════════════════════════════════ */

function WeightsPanel({ ofp }: { ofp: SimBriefOFP }) {
  const w = ofp.weights;
  if (!w) return null;

  // Calculate missing weights if possible
  const calcZfw = w.zfw || (w.oew && w.payload ? (safeInt(w.oew) + safeInt(w.payload)).toString() : undefined);
  const calcTow = w.tow || (calcZfw && ofp.fuel?.plan_takeoff ? (safeInt(calcZfw) + safeInt(ofp.fuel.plan_takeoff)).toString() : undefined);
  const calcLdw = w.ldw || (calcTow && ofp.fuel?.enroute_burn ? (safeInt(calcTow) - safeInt(ofp.fuel.enroute_burn)).toString() : undefined);

  const pctBar = (val: string | undefined, max: string | undefined) => {
    if (!val || !max) return null;
    const v = safeInt(val);
    const m = safeInt(max);
    if (m === 0) return null;
    const pct = Math.min((v / m) * 100, 100);
    const color = pct > 95 ? 'bg-red-500' : pct > 85 ? 'bg-amber-500' : 'bg-emerald-500';
    return (
      <div className="w-full h-1 bg-slate-800 rounded-full mt-0.5 overflow-hidden">
        <div className={`h-full ${color} rounded-full transition-all`} style={{ width: `${pct}%` }} />
      </div>
    );
  };

  return (
    <Card title="⚖  WEIGHTS" accent="green">
      <Row l="PAX / CARGO" v={`${w.pax_count || '-'} pax / ${fmtNum(w.cargo)}`} />
      <Row l="PAYLOAD" v={fmtNum(w.payload)} />
      <div>
        <Row l="ZFW" v={`${fmtNum(calcZfw)} / ${fmtNum(w.zfw_max)}`} />
        {pctBar(calcZfw, w.zfw_max)}
      </div>
      {w.zfw_cg && <Row l="ZFW CG" v={w.zfw_cg} />}
      <div>
        <Row l="TOW" v={`${fmtNum(calcTow)} / ${fmtNum(w.tow_max)}`} />
        {pctBar(calcTow, w.tow_max)}
      </div>
      {w.tow_cg && <Row l="TOW CG" v={w.tow_cg} />}
      <div>
        <Row l="LDW" v={`${fmtNum(calcLdw)} / ${fmtNum(w.ldw_max)}`} />
        {pctBar(calcLdw, w.ldw_max)}
      </div>
      {w.ldw_cg && <Row l="LDW CG" v={w.ldw_cg} />}
    </Card>
  );
}

/* ════════════════════════════════════════
   Panel: Weather
   ════════════════════════════════════════ */

interface AptWx {
  icao: string;
  label: string;
  rwy?: string;
}

function WeatherPanel({
  airports,
  wxMap,
  ofp,
  loading = false,
}: {
  airports: AptWx[];
  wxMap: Record<string, WeatherInfo>;
  ofp?: SimBriefOFP;
  loading?: boolean;
}) {
  const sbApt = (icao: string): SimBriefAirport | undefined => {
    if (!ofp) return undefined;
    if (icao === ofp.origin?.icao_code) return ofp.origin;
    if (icao === ofp.destination?.icao_code) return ofp.destination;
    if (icao === ofp.alternate?.icao_code) return ofp.alternate;
    return undefined;
  };

  return (
    <Card title="🌤  WEATHER" accent="blue">
      <div className="space-y-3">
        {airports.map((a) => {
          const wx = wxMap[a.icao];
          const sb = sbApt(a.icao);
          const rawM = wx?.rawMetar || sb?.metar || '';
          const rawT = wx?.rawTaf || sb?.taf || '';
          const cat = wx?.metar?.fltCat || '';

          return (
            <div
              key={a.icao}
              className="border-b border-slate-700/30 pb-2 last:border-0 last:pb-0"
            >
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <span className="font-mono font-bold text-sm text-slate-100">{a.icao}</span>
                <ChartLinks icao={a.icao} />
                <span className="text-[10px] text-slate-500 uppercase">{a.label}</span>
                {a.rwy && (
                  <Badge className="bg-slate-800 text-slate-400">RWY {a.rwy}</Badge>
                )}
                {cat && (
                  <Badge className={cn('font-bold', FLIGHT_CAT_CLASS[cat])}>{cat}</Badge>
                )}
              </div>

              {rawM ? (
                <div className="bg-slate-800/50 rounded-lg p-2 font-mono text-[11px] text-slate-300 break-words leading-relaxed">
                  {rawM}
                </div>
              ) : loading ? (
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span className="spinner" /> Loading METAR…
                </div>
              ) : (
                <p className="text-xs text-slate-600 italic">No METAR available</p>
              )}

              {/* Decoded highlights */}
              {wx?.metar && (
                <div className="flex flex-wrap gap-2 mt-1 text-[10px]">
                  {wx.metar.temp !== undefined && (
                    <span className="text-slate-500">
                      🌡 {wx.metar.temp}°C / Dew {wx.metar.dewp ?? '-'}°C
                    </span>
                  )}
                  {wx.metar.wspd !== undefined && (
                    <span className="text-slate-500">
                      💨 {wx.metar.wdir ?? 'VRB'}° @ {wx.metar.wspd}kt
                      {wx.metar.wgst ? ` G${wx.metar.wgst}kt` : ''}
                    </span>
                  )}
                  {wx.metar.visib !== undefined && (
                    <span className="text-slate-500">👁 {wx.metar.visib}SM</span>
                  )}
                  {wx.metar.altim !== undefined && (
                    <span className="text-slate-500">
                      📊 {wx.metar.altim.toFixed(2)} inHg
                    </span>
                  )}
                </div>
              )}

              {rawT && (
                <details className="mt-1.5">
                  <summary className="text-[10px] text-slate-500 cursor-pointer hover:text-slate-400 select-none">
                    TAF ▸
                  </summary>
                  <div className="bg-slate-800/40 rounded-lg p-2 font-mono text-[10px] text-slate-400 break-words leading-relaxed mt-0.5">
                    {rawT}
                  </div>
                </details>
              )}
            </div>
          );
        })}
        {airports.length === 0 && (
          <p className="text-xs text-slate-600">No airports configured</p>
        )}
      </div>
    </Card>
  );
}

/* ════════════════════════════════════════
   Panel: VATSIM ATC
   ════════════════════════════════════════ */

function ATCPanel({
  controllers,
  loading,
}: {
  controllers: VatsimController[];
  loading: boolean;
}) {
  // Group by airport prefix
  const grouped = controllers.reduce<Record<string, VatsimController[]>>((acc, c) => {
    const prefix = c.callsign.split('_')[0] || 'OTHER';
    if (!acc[prefix]) acc[prefix] = [];
    acc[prefix].push(c);
    return acc;
  }, {});

  return (
    <Card title="📡  VATSIM ATC" accent="purple">
      {loading ? (
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <span className="spinner" /> Loading VATSIM data…
        </div>
      ) : controllers.length === 0 ? (
        <div className="text-center py-3">
          <p className="text-xs text-slate-500 italic">No relevant ATC online</p>
          <p className="text-[10px] text-slate-600 mt-1">
            Airports may have UNICOM (122.800)
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {Object.entries(grouped).map(([prefix, ctrls]) => (
            <div key={prefix}>
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                {prefix}
              </p>
              <div className="space-y-1.5">
                {ctrls.map((c) => (
                  <div key={`${c.callsign}-${c.cid}`} className="flex items-start gap-2">
                    <span className="bg-slate-800 text-[10px] px-1.5 py-0.5 rounded text-slate-400 font-mono min-w-[32px] text-center shrink-0">
                      {FACILITY_TYPES[c.facility] || '???'}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs text-emerald-400 font-semibold">
                          {c.callsign}
                        </span>
                        <span className="font-mono text-xs text-amber-400">{c.frequency}</span>
                      </div>
                      {c.text_atis && c.text_atis.length > 0 && (
                        <details className="mt-0.5">
                          <summary className="text-[10px] text-slate-500 cursor-pointer hover:text-slate-400 select-none">
                            ATIS ▸
                          </summary>
                          <p className="text-[10px] text-slate-400 font-mono mt-0.5 leading-relaxed bg-slate-800/40 rounded p-1.5">
                            {c.text_atis.join(' ')}
                          </p>
                        </details>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="mt-2 pt-1.5 border-t border-slate-700/30 flex items-center gap-2">
        <span className="live-dot" />
        <p className="text-[9px] text-slate-600">Live VATSIM data • Auto-refreshes every 3 min</p>
      </div>
    </Card>
  );
}

/* ════════════════════════════════════════
   Panel: Alternates
   ════════════════════════════════════════ */

function AlternatePanel({
  ofp,
  wxMap,
}: {
  ofp: SimBriefOFP;
  wxMap: Record<string, WeatherInfo>;
}) {
  const alt = ofp.alternate;
  if (!alt?.icao_code) return null;
  const wx = wxMap[alt.icao_code];
  const rawM = wx?.rawMetar || alt.metar || '';
  const cat = wx?.metar?.fltCat || '';

  return (
    <Card title="🔄  ALTERNATE" accent="red">
      <div className="flex items-center gap-2 flex-wrap mb-1">
        <span className="font-mono font-bold text-sm text-slate-100">{alt.icao_code}</span>
        <ChartLinks icao={alt.icao_code} />
        <span className="text-xs text-slate-400">{alt.name}</span>
        {alt.plan_rwy && (
          <Badge className="bg-slate-800 text-slate-500">RWY {alt.plan_rwy}</Badge>
        )}
        {cat && (
          <Badge className={cn('font-bold', FLIGHT_CAT_CLASS[cat])}>{cat}</Badge>
        )}
      </div>
      {rawM && (
        <div className="bg-slate-800/50 rounded-lg p-2 font-mono text-[10px] text-slate-400 break-words leading-relaxed">
          {rawM}
        </div>
      )}
      <div className="mt-1.5 grid grid-cols-2 gap-x-4">
        <Row l="ALT FUEL BURN" v={`${fmtNum(ofp.fuel?.alternate_burn)} ${ofp.fuel?.units || 'kgs'}`} />
        {alt.elevation && <Row l="ELEVATION" v={`${alt.elevation} ft`} />}
      </div>
    </Card>
  );
}

/* ════════════════════════════════════════
   Panel: NOTAMs
   ════════════════════════════════════════ */

function NOTAMPanel({ airports }: { airports: string[] }) {
  const [notes, setNotes] = useState('');

  return (
    <Card title="⚠  NOTAMs" accent="red">
      <p className="text-xs text-slate-400 mb-2">
        Check NOTAMs for your route airports:
      </p>
      <div className="flex flex-wrap gap-2 mb-2">
        {airports.map((icao) => (
          <a
            key={icao}
            href={`https://notams.aim.faa.gov/notamSearch/nsapp.html#/`}
            target="_blank"
            rel="noopener noreferrer"
            className="bg-slate-800 hover:bg-slate-700 px-2.5 py-1 rounded-lg text-xs font-mono text-sky-400 hover:text-sky-300 transition-colors border border-slate-700/50"
          >
            {icao} ↗
          </a>
        ))}
        <a
          href="https://www.notams.faa.gov/dinsQueryWeb/"
          target="_blank"
          rel="noopener noreferrer"
          className="bg-slate-800 hover:bg-slate-700 px-2.5 py-1 rounded-lg text-xs text-amber-400 hover:text-amber-300 transition-colors border border-slate-700/50"
        >
          FAA DINS ↗
        </a>
        <a
          href="https://www.icao.int/safety/iStars/Pages/API-Data-Service.aspx"
          target="_blank"
          rel="noopener noreferrer"
          className="bg-slate-800 hover:bg-slate-700 px-2.5 py-1 rounded-lg text-xs text-amber-400 hover:text-amber-300 transition-colors border border-slate-700/50"
        >
          ICAO iSTARS ↗
        </a>
      </div>
      <textarea
        className="kb-input text-xs font-mono h-20 resize-y"
        placeholder="Paste key NOTAMs here for your briefing…&#10;&#10;e.g., KJFK - RWY 13R/31L CLSD TIL FURTHER NOTICE"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
      />
      <p className="text-[9px] text-slate-600 mt-1">
        Tip: Check Eurocontrol EAD for European NOTAMs
      </p>
    </Card>
  );
}

/* ════════════════════════════════════════
   Panel: Dispatcher Remarks
   ════════════════════════════════════════ */

function RemarksPanel({ ofp }: { ofp: SimBriefOFP }) {
  const r = ofp.general?.dx_rmk;
  if (!r) return null;
  return (
    <Card title="📋  REMARKS" accent="amber">
      <div className="bg-slate-800/50 rounded-lg p-2.5 font-mono text-[11px] text-slate-300 break-words leading-relaxed whitespace-pre-wrap">
        {r}
      </div>
    </Card>
  );
}

/* ════════════════════════════════════════
   Panel: Navlog Summary (top waypoints)
   ════════════════════════════════════════ */

function NavlogPanel({ ofp }: { ofp: SimBriefOFP }) {
  const fixes = ofp.navlog?.fix || [];
  if (fixes.length === 0) return null;

  // Show key waypoints: SID exit, TOC, TOD, STAR entry, plus some enroute
  const keyFixes = fixes.filter((f) => {
    if (f.is_sid_star === '1') return true;
    if (f.ident === 'TOC' || f.ident === 'TOD') return true;
    if (f.type === 'apt') return true;
    return false;
  });

  // If no key fixes, take every 5th fix
  const displayFixes =
    keyFixes.length > 2
      ? keyFixes.slice(0, 12)
      : fixes.filter((_, i) => i % Math.max(1, Math.floor(fixes.length / 8)) === 0).slice(0, 12);

  return (
    <Card title="📍  KEY WAYPOINTS" accent="cyan">
      <div className="overflow-x-auto">
        <table className="w-full text-[10px] font-mono">
          <thead>
            <tr className="text-slate-500 text-left">
              <th className="pb-1 pr-2">FIX</th>
              <th className="pb-1 pr-2">VIA</th>
              <th className="pb-1 pr-2 text-right">FL</th>
              <th className="pb-1 pr-2 text-right">WIND</th>
              <th className="pb-1 text-right">FUEL REM</th>
            </tr>
          </thead>
          <tbody>
            {displayFixes.map((f, i) => (
              <tr
                key={`${f.ident}-${i}`}
                className="border-t border-slate-800/40 text-slate-300"
              >
                <td className="py-0.5 pr-2 text-amber-400 font-semibold">
                  {f.ident || '-'}
                </td>
                <td className="py-0.5 pr-2 text-slate-500">{f.via_airway || 'DCT'}</td>
                <td className="py-0.5 pr-2 text-right">
                  {f.altitude ? Math.round(parseInt(f.altitude) / 100) : '-'}
                </td>
                <td className="py-0.5 pr-2 text-right text-slate-500">
                  {f.wind_dir && f.wind_spd ? `${f.wind_dir}/${f.wind_spd}` : '-'}
                </td>
                <td className="py-0.5 text-right text-emerald-400">
                  {f.fuel_plan_onboard ? fmtNum(f.fuel_plan_onboard) : '-'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[9px] text-slate-600 mt-1">
        Showing {displayFixes.length} of {fixes.length} waypoints
      </p>
    </Card>
  );
}

/* ════════════════════════════════════════
   Panel: ATC Flight Plan Text
   ════════════════════════════════════════ */

function ATCFlightPlanPanel({ ofp }: { ofp: SimBriefOFP }) {
  const fpl = ofp.atc?.flightplan_text;
  if (!fpl) return null;

  const [copied, setCopied] = useState(false);

  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(fpl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback
    }
  };

  return (
    <Card title="📝  ATC FLIGHT PLAN" accent="amber">
      <div className="relative">
        <div className="bg-slate-800/50 rounded-lg p-2.5 font-mono text-[10px] text-slate-300 break-words leading-relaxed whitespace-pre-wrap max-h-40 overflow-y-auto">
          {fpl}
        </div>
        <button
          onClick={copyToClipboard}
          className="absolute top-1 right-1 kb-btn-sec text-[10px] px-2 py-0.5"
        >
          {copied ? '✓ Copied' : '📋 Copy'}
        </button>
      </div>
    </Card>
  );
}

/* ════════════════════════════════════════════════════
   ═══════════  MAIN APP  ═══════════════════════════
   ════════════════════════════════════════════════════ */

export default function App() {
  // ---- state ----
  const [username, setUsername] = useState(() => localStorage.getItem('sb_user') || '');
  const [manualDep, setManualDep] = useState('');
  const [manualArr, setManualArr] = useState('');
  const [manualAlt, setManualAlt] = useState('');

  const [ofp, setOfp] = useState<SimBriefOFP | null>(null);
  const [wxMap, setWxMap] = useState<Record<string, WeatherInfo>>({});
  const [controllers, setControllers] = useState<VatsimController[]>([]);

  const [loading, setLoading] = useState(false);
  const [vLoading, setVLoading] = useState(false);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [lastRefresh, setLastRefresh] = useState('');
  const [activeTab, setActiveTab] = useState<'brief' | 'wx' | 'atc'>('brief');

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const refreshRef = useRef<() => Promise<void>>(async () => {});

  // ---- helpers ----
  const airportList = useCallback((): string[] => {
    if (ofp) {
      const a: string[] = [];
      if (ofp.origin?.icao_code) a.push(ofp.origin.icao_code);
      if (ofp.destination?.icao_code) a.push(ofp.destination.icao_code);
      if (ofp.alternate?.icao_code) a.push(ofp.alternate.icao_code);
      return a;
    }
    const a: string[] = [];
    if (manualDep.trim()) a.push(manualDep.trim().toUpperCase());
    if (manualArr.trim()) a.push(manualArr.trim().toUpperCase());
    if (manualAlt.trim()) a.push(manualAlt.trim().toUpperCase());
    return a;
  }, [ofp, manualDep, manualArr, manualAlt]);

  const fetchLive = useCallback(async (apts: string[]) => {
    setVLoading(true);

    // weather - try aviationweather.gov first, fallback to VATSIM METAR
    const wxResults = await Promise.allSettled(
      apts.map(async (icao) => {
        let wx = await fetchWeather(icao);
        // If no METAR from aviationweather.gov, try VATSIM METAR
        if (!wx.rawMetar) {
          const vMet = await fetchVatsimMetar(icao);
          if (vMet) {
            wx = { ...wx, rawMetar: vMet };
          }
        }
        return { icao, wx };
      }),
    );
    const map: Record<string, WeatherInfo> = {};
    for (const r of wxResults) {
      if (r.status === 'fulfilled') map[r.value.icao] = r.value.wx;
    }
    setWxMap(map);

    // vatsim
    try {
      const vd = await fetchVatsimData();
      setControllers(getRelevantControllers(vd, apts));
    } catch {
      /* vatsim offline */
    }

    setVLoading(false);
    setLastRefresh(utcNow());
  }, []);

  // ---- actions ----
  const loadSimBrief = useCallback(async () => {
    if (!username.trim()) return;
    setLoading(true);
    setError('');
    try {
      localStorage.setItem('sb_user', username.trim());
      const data = await fetchSimBrief(username.trim());
      setOfp(data);
      const apts: string[] = [];
      if (data.origin?.icao_code) apts.push(data.origin.icao_code);
      if (data.destination?.icao_code) apts.push(data.destination.icao_code);
      if (data.alternate?.icao_code) apts.push(data.alternate.icao_code);
      await fetchLive(apts);
      setReady(true);
    } catch (e: any) {
      setError(e.message || 'Failed to load SimBrief data');
    }
    setLoading(false);
  }, [username, fetchLive]);

  const loadManual = useCallback(async () => {
    const apts: string[] = [];
    if (manualDep.trim()) apts.push(manualDep.trim().toUpperCase());
    if (manualArr.trim()) apts.push(manualArr.trim().toUpperCase());
    if (manualAlt.trim()) apts.push(manualAlt.trim().toUpperCase());
    if (!apts.length) return;
    setLoading(true);
    setError('');
    setOfp(null);
    try {
      await fetchLive(apts);
      setReady(true);
    } catch (e: any) {
      setError(e.message || 'Failed to load data');
    }
    setLoading(false);
  }, [manualDep, manualArr, manualAlt, fetchLive]);

  const refresh = useCallback(async () => {
    const a = airportList();
    if (a.length) await fetchLive(a);
  }, [airportList, fetchLive]);

  refreshRef.current = refresh;

  // auto-refresh
  useEffect(() => {
    if (ready) {
      timerRef.current = setInterval(() => {
        refreshRef.current?.();
      }, 180_000);
      return () => {
        if (timerRef.current) clearInterval(timerRef.current);
      };
    }
  }, [ready]);

  const goBack = () => {
    setReady(false);
    setOfp(null);
    setWxMap({});
    setControllers([]);
    setLastRefresh('');
    if (timerRef.current) clearInterval(timerRef.current);
  };

  /* ═══════════════════════════════════════
     SETUP SCREEN
     ═══════════════════════════════════════ */

  if (!ready) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="w-full max-w-md space-y-6">
          {/* logo */}
          <div className="text-center space-y-2">
            <div className="text-6xl select-none drop-shadow-lg">✈️</div>
            <h1 className="text-3xl font-bold text-slate-100 tracking-tight">
              MSFS Kneeboard
            </h1>
            <p className="text-sm text-slate-500">
              Flight Operations Briefing&ensp;•&ensp;MSFS 2020
            </p>
            <div className="flex items-center justify-center gap-4 text-[10px] text-slate-600 pt-1">
              <span className="flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 inline-block" />
                SimBrief
              </span>
              <span className="flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-violet-500 inline-block" />
                VATSIM
              </span>
              <span className="flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-sky-500 inline-block" />
                Weather
              </span>
            </div>
          </div>

          {/* simbrief */}
          <div className="kb-card border-l-4 border-l-amber-500">
            <div className="kb-card-header">SimBrief Flight Plan</div>
            <div className="space-y-3">
              <div>
                <label className="text-[10px] uppercase tracking-wider text-slate-500 block mb-1">
                  SimBrief Username or Pilot ID
                </label>
                <input
                  className="kb-input"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter your SimBrief username…"
                  onKeyDown={(e) => e.key === 'Enter' && loadSimBrief()}
                />
              </div>
              <button
                className="kb-btn w-full"
                onClick={loadSimBrief}
                disabled={loading || !username.trim()}
              >
                {loading ? (
                  <span className="flex items-center justify-center gap-2">
                    <span className="spinner" /> Loading…
                  </span>
                ) : (
                  '🛫 Load Flight Plan'
                )}
              </button>
            </div>
          </div>

          {/* divider */}
          <div className="flex items-center gap-3">
            <div className="flex-1 h-px bg-slate-700/60" />
            <span className="text-[10px] uppercase text-slate-600 tracking-wider">
              or enter manually
            </span>
            <div className="flex-1 h-px bg-slate-700/60" />
          </div>

          {/* manual */}
          <div className="kb-card border-l-4 border-l-sky-500">
            <div className="kb-card-header">Manual Airport Entry</div>
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                {[
                  { label: 'Departure', val: manualDep, set: setManualDep, ph: 'EGLL' },
                  { label: 'Arrival', val: manualArr, set: setManualArr, ph: 'KJFK' },
                  { label: 'Alternate', val: manualAlt, set: setManualAlt, ph: 'KEWR' },
                ].map((f) => (
                  <div key={f.label}>
                    <label className="text-[10px] uppercase tracking-wider text-slate-500 block mb-1">
                      {f.label}
                    </label>
                    <input
                      className="kb-input text-center uppercase font-mono text-lg"
                      value={f.val}
                      onChange={(e) => f.set(e.target.value.toUpperCase())}
                      placeholder={f.ph}
                      maxLength={4}
                    />
                  </div>
                ))}
              </div>
              <button
                className="kb-btn w-full bg-sky-600 hover:bg-sky-500 active:bg-sky-700 focus:ring-sky-400/50"
                onClick={loadManual}
                disabled={loading || (!manualDep.trim() && !manualArr.trim())}
              >
                {loading ? (
                  <span className="flex items-center justify-center gap-2">
                    <span className="spinner" /> Loading…
                  </span>
                ) : (
                  '🌤 Load Weather & ATC'
                )}
              </button>
            </div>
          </div>

          {/* error */}
          {error && (
            <div className="bg-red-900/40 border border-red-700/50 rounded-lg p-3 text-sm text-red-300">
              ⚠ {error}
            </div>
          )}

          {/* footer */}
          <p className="text-center text-[10px] text-slate-700">
            Data: SimBrief • VATSIM • aviationweather.gov
            <br />
            For simulation use only — not for real-world navigation
          </p>
        </div>
      </div>
    );
  }

  /* ═══════════════════════════════════════
     BRIEFING SCREEN
     ═══════════════════════════════════════ */

  const apts = airportList();

  const aptWxList: AptWx[] = ofp
    ? ([
        ofp.origin && {
          icao: ofp.origin.icao_code,
          label: 'DEPARTURE',
          rwy: ofp.origin.plan_rwy,
        },
        ofp.destination && {
          icao: ofp.destination.icao_code,
          label: 'ARRIVAL',
          rwy: ofp.destination.plan_rwy,
        },
        ofp.alternate && {
          icao: ofp.alternate.icao_code,
          label: 'ALTERNATE',
          rwy: ofp.alternate.plan_rwy,
        },
      ].filter(Boolean) as AptWx[])
    : apts.map((icao, i) => ({
        icao,
        label: i === 0 ? 'DEPARTURE' : i === 1 ? 'ARRIVAL' : 'ALTERNATE',
      }));

  const cs = ofp
    ? ofp.atc?.callsign ||
      `${ofp.general?.icao_airline ?? ''}${ofp.general?.flight_number ?? ''}`
    : 'KNEEBOARD';

  return (
    <div className="min-h-screen">
      {/* ---- sticky header (hidden in print) ---- */}
      <header className="sticky top-0 z-50 bg-slate-950/95 backdrop-blur-md border-b border-slate-800 px-3 py-2 no-print">
        <div className="flex items-center justify-between max-w-7xl mx-auto">
          <div className="flex items-center gap-3">
            <button onClick={goBack} className="kb-btn-sec">
              ← Back
            </button>
            <div className="hidden sm:flex items-center gap-2">
              <span className="text-sm font-bold text-amber-400 font-mono">{cs}</span>
              {ofp && (
                <span className="text-xs text-slate-500">
                  {ofp.origin?.icao_code} → {ofp.destination?.icao_code}
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {lastRefresh && (
              <span className="text-[10px] text-slate-600 hidden sm:inline">
                <span className="live-dot mr-1" />
                {lastRefresh}
              </span>
            )}
            <button onClick={refresh} className="kb-btn-sec" title="Refresh weather & ATC">
              ↻
            </button>
            <button onClick={() => window.print()} className="kb-btn-sec" title="Print briefing">
              🖨
            </button>
          </div>
        </div>

        {/* Mobile tabs */}
        <div className="flex sm:hidden gap-1 mt-2 overflow-x-auto">
          {(
            [
              { key: 'brief' as const, label: '✈ Brief', show: !!ofp },
              { key: 'wx' as const, label: '🌤 Weather', show: true },
              { key: 'atc' as const, label: '📡 ATC', show: true },
            ]
          )
            .filter((t) => t.show)
            .map((t) => (
              <button
                key={t.key}
                onClick={() => setActiveTab(t.key)}
                className={cn(
                  'px-3 py-1.5 text-xs rounded-lg transition-all whitespace-nowrap',
                  activeTab === t.key
                    ? 'bg-amber-600 text-white font-semibold'
                    : 'bg-slate-800 text-slate-400 hover:bg-slate-700',
                )}
              >
                {t.label}
              </button>
            ))}
        </div>
      </header>

      {/* ---- print-only header ---- */}
      <div className="hidden print:!block text-center mb-2 pt-2">
        <h1 className="text-xl font-bold">
          {ofp
            ? `${cs} — ${ofp.origin?.icao_code || ''} → ${ofp.destination?.icao_code || ''}`
            : 'Flight Briefing'}
        </h1>
        <p className="text-[9px] text-gray-500">
          Generated {new Date().toUTCString()} • MSFS Kneeboard • For simulation use only
        </p>
      </div>

      {/* ---- content ---- */}
      <main className="max-w-7xl mx-auto p-3">
        {/* Desktop: two-column layout */}
        <div className="hidden sm:grid grid-cols-1 lg:grid-cols-2 gap-3">
          {/* LEFT */}
          <div className="space-y-3">
            {ofp && <FlightHeader ofp={ofp} />}
            {ofp && <RoutePanel ofp={ofp} />}
            {ofp && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <FuelPanel ofp={ofp} />
                <WeightsPanel ofp={ofp} />
              </div>
            )}
            {ofp && <NavlogPanel ofp={ofp} />}
            {ofp && <ATCFlightPlanPanel ofp={ofp} />}
            {ofp && <RemarksPanel ofp={ofp} />}
          </div>

          {/* RIGHT */}
          <div className="space-y-3">
            <WeatherPanel airports={aptWxList} wxMap={wxMap} ofp={ofp ?? undefined} loading={vLoading} />
            <ATCPanel controllers={controllers} loading={vLoading} />
            {ofp && <AlternatePanel ofp={ofp} wxMap={wxMap} />}
            <NOTAMPanel airports={apts} />
          </div>
        </div>

        {/* Mobile: tabbed layout */}
        <div className="sm:hidden space-y-3">
          {activeTab === 'brief' && ofp && (
            <>
              <FlightHeader ofp={ofp} />
              <RoutePanel ofp={ofp} />
              <div className="grid grid-cols-1 gap-3">
                <FuelPanel ofp={ofp} />
                <WeightsPanel ofp={ofp} />
              </div>
              <NavlogPanel ofp={ofp} />
              <ATCFlightPlanPanel ofp={ofp} />
              <RemarksPanel ofp={ofp} />
              {ofp && <AlternatePanel ofp={ofp} wxMap={wxMap} />}
            </>
          )}
          {activeTab === 'wx' && (
            <>
              <WeatherPanel airports={aptWxList} wxMap={wxMap} ofp={ofp ?? undefined} loading={vLoading} />
              <NOTAMPanel airports={apts} />
            </>
          )}
          {activeTab === 'atc' && (
            <ATCPanel controllers={controllers} loading={vLoading} />
          )}
          {/* If no OFP and on brief tab, redirect to wx */}
          {activeTab === 'brief' && !ofp && (
            <>
              <WeatherPanel airports={aptWxList} wxMap={wxMap} loading={vLoading} />
              <ATCPanel controllers={controllers} loading={vLoading} />
              <NOTAMPanel airports={apts} />
            </>
          )}
        </div>
      </main>

      {/* ---- footer ---- */}
      <footer className="text-center py-6 text-[10px] text-slate-700 no-print space-y-1">
        <p>MSFS Kneeboard • SimBrief • VATSIM • aviationweather.gov</p>
        <p>For simulation use only — not for real-world navigation</p>
      </footer>
    </div>
  );
}
