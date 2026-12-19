import {
  initialize,
  insertRecords,
  readRecords,
  requestPermission,
  ExerciseType,
  RecordingMethod,
} from 'react-native-health-connect';
import {CompletedWorkout} from '../types/workout';
import {HeartRateSample} from '../utils/calories';

export async function initHealthConnect(): Promise<boolean> {
  return initialize();
}

export async function requestHealthConnectPermissions(): Promise<boolean> {
  await initialize();
  const granted = await requestPermission([
    {accessType: 'read', recordType: 'HeartRate'},
    {accessType: 'write', recordType: 'ExerciseSession'},
    {accessType: 'write', recordType: 'Steps'},
    {accessType: 'write', recordType: 'Distance'},
    {accessType: 'write', recordType: 'TotalCaloriesBurned'},
  ]);
  return granted.length > 0;
}

export async function fetchHeartRateSamples(
  startTimeIso: string,
  endTimeIso: string,
): Promise<HeartRateSample[]> {
  await initialize();
  const response = await readRecords('HeartRate', {
    timeRangeFilter: {
      operator: 'between',
      startTime: startTimeIso,
      endTime: endTimeIso,
    },
  });

  const flattened: HeartRateSample[] = [];
  for (const record of response.records) {
    for (const sample of record.samples) {
      flattened.push({
        time: sample.time,
        beatsPerMinute: sample.beatsPerMinute,
      });
    }
  }
  return flattened;
}

export async function writeSynchronizedWorkout(workout: CompletedWorkout): Promise<void> {
  await initialize();
  const metadata = {
    clientRecordId: `lifespan-dt5-${workout.id}`,
    recordingMethod: RecordingMethod.RECORDING_METHOD_ACTIVELY_RECORDED,
  };

  await insertRecords([
    {
      recordType: 'ExerciseSession',
      exerciseType: ExerciseType.WALKING,
      title: 'LifeSpan TR1200-DT5 Walk',
      startTime: workout.startTime,
      endTime: workout.endTime,
      metadata,
    },
    {
      recordType: 'Steps',
      count: Math.max(0, Math.round(workout.steps)),
      startTime: workout.startTime,
      endTime: workout.endTime,
      metadata,
    },
    {
      recordType: 'Distance',
      distance: {
        unit: 'kilometers',
        value: Math.max(0, workout.distanceKm),
      },
      startTime: workout.startTime,
      endTime: workout.endTime,
      metadata,
    },
    {
      recordType: 'TotalCaloriesBurned',
      energy: {
        unit: 'kilocalories',
        value: Math.max(0, workout.caloriesBurned),
      },
      startTime: workout.startTime,
      endTime: workout.endTime,
      metadata,
    },
  ]);
}