/* ════════════════════════════════════════
   Type definitions for MSFS Kneeboard
   ════════════════════════════════════════ */

// ---- SimBrief OFP Types ----

export interface SimBriefAirport {
  icao_code: string;
  iata_code?: string;
  name?: string;
  plan_rwy?: string;
  metar?: string;
  taf?: string;
  elevation?: string;
  pos_lat?: string;
  pos_long?: string;
  trans_alt?: string;
  trans_level?: string;
}

export interface SimBriefGeneral {
  flight_number?: string;
  icao_airline?: string;
  initial_altitude?: string;
  stepclimb_string?: string;
  cruise_mach?: string;
  cruise_tas?: string;
  costindex?: string;
  route?: string;
  route_ifps?: string;
  gc_distance?: string;
  air_distance?: string;
  avg_wind_comp?: string;
  avg_wind_dir?: string;
  avg_wind_spd?: string;
  dx_rmk?: string;
  is_etops?: string;
  passengers?: string;
}

export interface SimBriefATC {
  callsign?: string;
  route?: string;
  flightplan_text?: string;
}

export interface SimBriefAircraft {
  icaocode?: string;
  iatacode?: string;
  name?: string;
  reg?: string;
  selcal?: string;
  fin?: string;
}

export interface SimBriefTimes {
  sched_off?: string;
  sched_on?: string;
  sched_out?: string;
  sched_in?: string;
  est_time_enroute?: string;
  sched_time_enroute?: string;
  est_out?: string;
  est_off?: string;
  est_on?: string;
  est_in?: string;
  orig_timezone?: string;
  dest_timezone?: string;
}

export interface SimBriefFuel {
  taxi?: string;
  enroute_burn?: string;
  contingency?: string;
  alternate_burn?: string;
  reserve?: string;
  extra?: string;
  min_takeoff?: string;
  plan_takeoff?: string;
  plan_ramp?: string;
  plan_landing?: string;
  avg_fuel_flow?: string;
  max_tanks?: string;
  units?: string;
}

export interface SimBriefWeights {
  oew?: string;
  pax_count?: string;
  pax_count_actual?: string;
  bag_count?: string;
  cargo?: string;
  payload?: string;
  zfw?: string;
  zfw_max?: string;
  zfw_cg?: string;
  tow?: string;
  tow_max?: string;
  tow_cg?: string;
  ldw?: string;
  ldw_max?: string;
  ldw_cg?: string;
  est_ldw?: string;
}

export interface SimBriefNavlogFix {
  ident?: string;
  name?: string;
  type?: string;
  frequency?: string;
  pos_lat?: string;
  pos_long?: string;
  via_airway?: string;
  is_sid_star?: string;
  stage?: string;
  altitude?: string;
  wind_dir?: string;
  wind_spd?: string;
  oat?: string;
  shear?: string;
  fuel_totalused?: string;
  fuel_flow?: string;
  fuel_plan_onboard?: string;
  time_total?: string;
  time_leg?: string;
  distance?: string;
  distance_total?: string;
  track_true?: string;
  track_mag?: string;
  mora?: string;
}

export interface SimBriefOFP {
  general?: SimBriefGeneral;
  origin?: SimBriefAirport;
  destination?: SimBriefAirport;
  alternate?: SimBriefAirport;
  atc?: SimBriefATC;
  aircraft?: SimBriefAircraft;
  times?: SimBriefTimes;
  fuel?: SimBriefFuel;
  weights?: SimBriefWeights;
  navlog?: {
    fix?: SimBriefNavlogFix[];
  };
  params?: {
    request_id?: string;
    time_generated?: string;
  };
  files?: {
    pdf?: { link?: string };
  };
}

// ---- VATSIM Types ----

export interface VatsimController {
  cid: number;
  name: string;
  callsign: string;
  frequency: string;
  facility: number;
  rating: number;
  server: string;
  visual_range: number;
  text_atis?: string[];
  last_updated: string;
  logon_time: string;
}

export interface VatsimPilot {
  cid: number;
  name: string;
  callsign: string;
  server: string;
  pilot_rating: number;
  latitude: number;
  longitude: number;
  altitude: number;
  groundspeed: number;
  transponder: string;
  heading: number;
  flight_plan?: {
    flight_rules: string;
    aircraft: string;
    aircraft_faa: string;
    aircraft_short: string;
    departure: string;
    arrival: string;
    alternate: string;
    cruise_tas: string;
    altitude: string;
    deptime: string;
    enroute_time: string;
    fuel_time: string;
    remarks: string;
    route: string;
  };
  logon_time: string;
  last_updated: string;
}

export interface VatsimATIS {
  cid: number;
  name: string;
  callsign: string;
  frequency: string;
  facility: number;
  rating: number;
  server: string;
  visual_range: number;
  atis_code?: string;
  text_atis?: string[];
  last_updated: string;
  logon_time: string;
}

export interface VatsimData {
  general: {
    version: number;
    reload: number;
    update: string;
    update_timestamp: string;
    connected_clients: number;
    unique_users: number;
  };
  pilots: VatsimPilot[];
  controllers: VatsimController[];
  atis: VatsimATIS[];
}

// ---- Weather Types ----

export interface MetarData {
  rawOb?: string;
  temp?: number;
  dewp?: number;
  wdir?: number | string;
  wspd?: number;
  wgst?: number;
  visib?: number | string;
  altim?: number;
  fltCat?: string;
  clouds?: Array<{
    cover?: string;
    base?: number;
  }>;
  name?: string;
  icaoId?: string;
  reportTime?: string;
  obsTime?: number;
}

export interface TafData {
  rawTAF?: string;
  icaoId?: string;
  bulletinTime?: string;
}

export interface WeatherInfo {
  rawMetar: string;
  rawTaf: string;
  metar?: MetarData;
  taf?: TafData;
}

// ---- Constants ----

export const FACILITY_TYPES: Record<number, string> = {
  0: 'OBS',
  1: 'FSS',
  2: 'DEL',
  3: 'GND',
  4: 'TWR',
  5: 'APP',
  6: 'CTR',
};

export const FLIGHT_CAT_CLASS: Record<string, string> = {
  VFR: 'bg-emerald-900/60 text-emerald-300',
  MVFR: 'bg-blue-900/60 text-blue-300',
  IFR: 'bg-red-900/60 text-red-300',
  LIFR: 'bg-fuchsia-900/60 text-fuchsia-300',
};
