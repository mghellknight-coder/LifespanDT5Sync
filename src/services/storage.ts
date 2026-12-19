import AsyncStorage from '@react-native-async-storage/async-storage';
import {CompletedWorkout, DEFAULT_PROFILE, UserProfile} from '../types/workout';

const PROFILE_KEY = '@lifespan_dt5:profile';
const WORKOUTS_KEY = '@lifespan_dt5:workouts';

export async function loadUserProfile(): Promise<UserProfile> {
  const raw = await AsyncStorage.getItem(PROFILE_KEY);
  if (!raw) {
    return DEFAULT_PROFILE;
  }
  try {
    return {...DEFAULT_PROFILE, ...JSON.parse(raw)};
  } catch {
    return DEFAULT_PROFILE;
  }
}

export async function saveUserProfile(profile: UserProfile): Promise<void> {
  await AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
}

export async function loadWorkouts(): Promise<CompletedWorkout[]> {
  const raw = await AsyncStorage.getItem(WORKOUTS_KEY);
  if (!raw) {
    return [];
  }
  try {
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export async function saveWorkout(workout: CompletedWorkout): Promise<CompletedWorkout[]> {
  const existing = await loadWorkouts();
  const idx = existing.findIndex(w => w.id === workout.id);
  const updated =
    idx >= 0
      ? existing.map(w => (w.id === workout.id ? workout : w))
      : [workout, ...existing];
  await AsyncStorage.setItem(WORKOUTS_KEY, JSON.stringify(updated));
  return updated;
}