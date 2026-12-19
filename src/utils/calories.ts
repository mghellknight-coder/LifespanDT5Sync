import {UserProfile} from '../types/workout';

export interface HeartRateSample {
  time: string;
  beatsPerMinute: number;
}

export function calculateKeytelKcalPerMin(
  heartRateBpm: number,
  weightKg: number,
  age: number,
): number {
  const kcalPerMin =
    (-55.0969 + 0.6309 * heartRateBpm + 0.1988 * weightKg + 0.2017 * age) /
    4.184;
  return Math.max(0, kcalPerMin);
}

export function calculateAcsmWalkingKcalPerMin(
  speedKmh: number,
  weightKg: number,
  gradeDecimal = 0,
): number {
  if (speedKmh <= 0) {
    return 0;
  }
  const speedMetersPerMin = (speedKmh * 1000) / 60;
  const vo2MlKgMin = 0.1 * speedMetersPerMin + 1.8 * speedMetersPerMin * gradeDecimal + 3.5;
  return (vo2MlKgMin * weightKg) / 200;
}

export function calculateSessionCalories(
  profile: UserProfile,
  durationSec: number,
  avgSpeedKmh: number,
  hrSamples: HeartRateSample[],
): {
  calories: number;
  method: 'keytel_hr' | 'acsm_speed';
  avgHeartRateBpm?: number;
} {
  const durationMin = Math.max(0, durationSec / 60);

  if (hrSamples.length > 0 && durationMin > 0) {
    const sumHr = hrSamples.reduce((acc, s) => acc + s.beatsPerMinute, 0);
    const avgHr = sumHr / hrSamples.length;
    const kcalPerMin = calculateKeytelKcalPerMin(avgHr, profile.weightKg, profile.age);
    return {
      calories: Math.round(kcalPerMin * durationMin),
      method: 'keytel_hr',
      avgHeartRateBpm: Math.round(avgHr),
    };
  }

  const kcalPerMin = calculateAcsmWalkingKcalPerMin(avgSpeedKmh, profile.weightKg, 0);
  return {
    calories: Math.round(kcalPerMin * durationMin),
    method: 'acsm_speed',
  };
}