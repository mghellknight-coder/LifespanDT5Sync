export type UnitSystem = 'metric' | 'imperial';

export interface UserProfile {
  age: number;
  sex: 'male' | 'female';
  heightCm: number;
  weightKg: number;
  units: UnitSystem;
}

export const DEFAULT_PROFILE: UserProfile = {
  age: 47,
  sex: 'male',
  heightCm: 192,
  weightKg: 120,
  units: 'metric',
};

export interface TreadmillTelemetry {
  speedKmh: number;
  steps: number;
  distanceKm: number;
  calories?: number;
  treadmillTimeSec?: number;
  rawHex?: string;
}

export interface HexLogEntry {
  id: string;
  timestamp: string;
  direction: 'TX' | 'RX' | 'SYS';
  payload: string;
}

export interface CompletedWorkout {
  id: string;
  startTime: string;
  endTime: string;
  durationSec: number;
  steps: number;
  distanceKm: number;
  avgSpeedKmh: number;
  caloriesBurned: number;
  calorieMethod: 'keytel_hr' | 'acsm_speed';
  avgHeartRateBpm?: number;
  hrSampleCount: number;
  syncedToHealthConnect: boolean;
  syncError?: string;
}
