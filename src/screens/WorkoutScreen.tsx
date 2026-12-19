import React, {useEffect, useRef, useState} from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {BluetoothDevice} from 'react-native-bluetooth-classic';
import {
  fetchHeartRateSamples,
  writeSynchronizedWorkout,
} from '../services/healthConnect';
import {lifespanSpp} from '../services/lifespanSpp';
import {saveWorkout} from '../services/storage';
import {
  CompletedWorkout,
  HexLogEntry,
  UserProfile,
} from '../types/workout';
import {calculateSessionCalories} from '../utils/calories';

interface Props {
  profile: UserProfile;
  workouts: CompletedWorkout[];
  onWorkoutsUpdated: (list: CompletedWorkout[]) => void;
}

function formatDuration(totalSec: number): string {
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return [hrs, mins, secs].map(v => String(v).padStart(2, '0')).join(':');
}

export function WorkoutScreen({profile, workouts, onWorkoutsUpdated}: Props) {
  const [pairedDevices, setPairedDevices] = useState<BluetoothDevice[]>([]);
  const [connectedName, setConnectedName] = useState<string | null>(null);
  const [showDebug, setShowDebug] = useState(false);
  const [logs, setLogs] = useState<HexLogEntry[]>([]);

  const [isActive, setIsActive] = useState(false);
  const [startTimeIso, setStartTimeIso] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [speedKmh, setSpeedKmh] = useState(0);
  const [steps, setSteps] = useState(0);
  const [distanceKm, setDistanceKm] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);

  const speedSamplesRef = useRef<number[]>([]);

  useEffect(() => {
    lifespanSpp.setListeners(
      data => {
        if (typeof data.speedKmh === 'number') {
          setSpeedKmh(data.speedKmh);
          if (isActive && data.speedKmh > 0) {
            speedSamplesRef.current.push(data.speedKmh);
          }
        }
        if (typeof data.steps === 'number') {
          setSteps(data.steps);
        }
        if (typeof data.distanceKm === 'number') {
          setDistanceKm(data.distanceKm);
        }
      },
      entry => {
        setLogs(prev => [entry, ...prev].slice(0, 60));
      },
    );
  }, [isActive]);

  useEffect(() => {
    if (!isActive) {
      return;
    }
    const timer = setInterval(() => {
      setElapsedSec(prev => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isActive]);

  const handleLoadPaired = async () => {
    try {
      const devices = await lifespanSpp.getPairedDevices();
      setPairedDevices(devices);
    } catch (err) {
      Alert.alert('Bluetooth Error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleConnect = async (device: BluetoothDevice) => {
    try {
      const ok = await lifespanSpp.connect(device);
      if (ok) {
        setConnectedName(device.name || device.address);
      } else {
        Alert.alert('Connection Failed', 'Press the Bluetooth button on the DT5 console and retry.');
      }
    } catch (err) {
      Alert.alert('SPP Error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleDisconnect = async () => {
    await lifespanSpp.disconnect();
    setConnectedName(null);
  };

  const handleStart = () => {
    speedSamplesRef.current = [];
    setElapsedSec(0);
    setSteps(0);
    setDistanceKm(0);
    setStartTimeIso(new Date().toISOString());
    setIsActive(true);
  };

  const handleStopAndSync = async () => {
    if (!startTimeIso) {
      return;
    }
    setIsActive(false);
    setIsSyncing(true);
    const endTimeIso = new Date().toISOString();

    const avgSpeedKmh =
      speedSamplesRef.current.length > 0
        ? speedSamplesRef.current.reduce((a, b) => a + b, 0) /
          speedSamplesRef.current.length
        : speedKmh;

    let hrSamples: {time: string; beatsPerMinute: number}[] = [];
    try {
      hrSamples = await fetchHeartRateSamples(startTimeIso, endTimeIso);
    } catch {
      hrSamples = [];
    }

    const cal = calculateSessionCalories(profile, elapsedSec, avgSpeedKmh, hrSamples);
    const workout: CompletedWorkout = {
      id: `${Date.now()}`,
      startTime: startTimeIso,
      endTime: endTimeIso,
      durationSec: elapsedSec,
      steps,
      distanceKm,
      avgSpeedKmh: Number(avgSpeedKmh.toFixed(2)),
      caloriesBurned: cal.calories,
      calorieMethod: cal.method,
      avgHeartRateBpm: cal.avgHeartRateBpm,
      hrSampleCount: hrSamples.length,
      syncedToHealthConnect: false,
    };

    try {
      await writeSynchronizedWorkout(workout);
      workout.syncedToHealthConnect = true;
    } catch (err) {
      workout.syncError = err instanceof Error ? err.message : String(err);
    }

    const updated = await saveWorkout(workout);
    onWorkoutsUpdated(updated);
    setIsSyncing(false);
    setStartTimeIso(null);
  };

  const liveCal = calculateSessionCalories(profile, elapsedSec, speedKmh, []).calories;
  const distDisplay =
    profile.units === 'imperial'
      ? `${(distanceKm * 0.621371).toFixed(2)} mi`
      : `${distanceKm.toFixed(2)} km`;
  const speedDisplay =
    profile.units === 'imperial'
      ? `${(speedKmh * 0.621371).toFixed(1)} mph`
      : `${speedKmh.toFixed(1)} km/h`;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.statusRow}>
        <Text style={styles.statusText}>
          {connectedName ? `● Connected: ${connectedName}` : '○ DT5 Disconnected'}
        </Text>
        <Pressable
          style={styles.smallBtn}
          onPress={connectedName ? handleDisconnect : handleLoadPaired}>
          <Text style={styles.smallBtnText}>
            {connectedName ? 'Disconnect' : 'Find DT5'}
          </Text>
        </Pressable>
      </View>

      {!connectedName && pairedDevices.length > 0 && (
        <View style={styles.deviceList}>
          {pairedDevices.map(d => (
            <Pressable
              key={d.address}
              style={styles.deviceItem}
              onPress={() => handleConnect(d)}>
              <Text style={styles.deviceName}>{d.name || 'Unnamed Classic Device'}</Text>
              <Text style={styles.deviceAddr}>{d.address}</Text>
            </Pressable>
          ))}
        </View>
      )}

      <View style={styles.metricsGrid}>
        <View style={styles.metricCard}>
          <Text style={styles.metricLabel}>SPEED</Text>
          <Text style={styles.metricValue}>{speedDisplay}</Text>
        </View>
        <View style={styles.metricCard}>
          <Text style={styles.metricLabel}>STEPS</Text>
          <Text style={styles.metricValue}>{steps}</Text>
        </View>
        <View style={styles.metricCard}>
          <Text style={styles.metricLabel}>DISTANCE</Text>
          <Text style={styles.metricValue}>{distDisplay}</Text>
        </View>
        <View style={styles.metricCard}>
          <Text style={styles.metricLabel}>TIME</Text>
          <Text style={styles.metricValue}>{formatDuration(elapsedSec)}</Text>
        </View>
        <View style={[styles.metricCard, styles.fullWidthCard]}>
          <Text style={styles.metricLabel}>ESTIMATED CALORIES</Text>
          <Text style={styles.metricValue}>{liveCal} kcal</Text>
        </View>
      </View>

      <View style={styles.controlsRow}>
        {!isActive ? (
          <Pressable style={styles.primaryBtn} onPress={handleStart}>
            <Text style={styles.primaryBtnText}>Start Workout</Text>
          </Pressable>
        ) : (
          <Pressable
            style={styles.stopBtn}
            onPress={handleStopAndSync}
            disabled={isSyncing}>
            <Text style={styles.primaryBtnText}>
              {isSyncing ? 'Syncing...' : 'Stop & Sync to Health Connect'}
            </Text>
          </Pressable>
        )}
      </View>

      <Pressable style={styles.debugToggle} onPress={() => setShowDebug(prev => !prev)}>
        <Text style={styles.debugToggleText}>
          {showDebug ? '▼ Hide Raw Hex Console' : '▶ Show Raw Hex Console (TX/RX)'}
        </Text>
      </Pressable>

      {showDebug && (
        <View style={styles.consoleBox}>
          {logs.length === 0 ? (
            <Text style={styles.logText}>No frames yet.</Text>
          ) : (
            logs.map(entry => (
              <Text
                key={entry.id}
                style={[
                  styles.logText,
                  entry.direction === 'TX' && styles.txText,
                  entry.direction === 'RX' && styles.rxText,
                ]}>
                {entry.timestamp} [{entry.direction}] {entry.payload}
              </Text>
            ))
          )}
        </View>
      )}

      <Text style={styles.sectionTitle}>Workout History</Text>
      <FlatList
        data={workouts}
        scrollEnabled={false}
        keyExtractor={item => item.id}
        ListEmptyComponent={<Text style={styles.emptyText}>No saved workouts yet.</Text>}
        renderItem={({item}) => (
          <View style={styles.historyCard}>
            <View style={styles.historyRow}>
              <Text style={styles.historyDate}>
                {new Date(item.startTime).toLocaleString()}
              </Text>
              <Text
                style={
                  item.syncedToHealthConnect ? styles.syncedBadge : styles.pendingBadge
                }>
                {item.syncedToHealthConnect ? 'SYNCED' : 'LOCAL ONLY'}
              </Text>
            </View>
            <Text style={styles.historyDetail}>
              {formatDuration(item.durationSec)} • {item.steps} steps •{' '}
              {item.distanceKm.toFixed(2)} km • {item.caloriesBurned} kcal (
              {item.calorieMethod === 'keytel_hr'
                ? `HR ${item.avgHeartRateBpm} bpm`
                : 'ACSM'}
              )
            </Text>
          </View>
        )}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#000000'},
  content: {padding: 16, paddingBottom: 40},
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  statusText: {color: '#E5E7EB', fontSize: 15, fontWeight: '600'},
  smallBtn: {
    backgroundColor: '#1F2937',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  smallBtnText: {color: '#FFFFFF', fontWeight: '600'},
  deviceList: {marginBottom: 12, gap: 6},
  deviceItem: {
    backgroundColor: '#111827',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#374151',
  },
  deviceName: {color: '#FFFFFF', fontWeight: '600'},
  deviceAddr: {color: '#9CA3AF', fontSize: 12, marginTop: 2},
  metricsGrid: {flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginVertical: 8},
  metricCard: {
    width: '48%',
    backgroundColor: '#0B0F17',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  fullWidthCard: {width: '100%'},
  metricLabel: {color: '#9CA3AF', fontSize: 12, fontWeight: '700', letterSpacing: 1},
  metricValue: {color: '#FFFFFF', fontSize: 28, fontWeight: '800', marginTop: 6},
  controlsRow: {marginVertical: 14},
  primaryBtn: {
    backgroundColor: '#10B981',
    paddingVertical: 16,
    borderRadius: 10,
    alignItems: 'center',
  },
  stopBtn: {
    backgroundColor: '#EF4444',
    paddingVertical: 16,
    borderRadius: 10,
    alignItems: 'center',
  },
  primaryBtnText: {color: '#000000', fontSize: 16, fontWeight: '800'},
  debugToggle: {paddingVertical: 10},
  debugToggleText: {color: '#60A5FA', fontWeight: '600'},
  consoleBox: {
    backgroundColor: '#0A0A0A',
    borderWidth: 1,
    borderColor: '#1F2937',
    borderRadius: 8,
    padding: 10,
    maxHeight: 200,
    marginBottom: 14,
  },
  logText: {color: '#9CA3AF', fontFamily: 'monospace', fontSize: 11, marginBottom: 2},
  txText: {color: '#FBBF24'},
  rxText: {color: '#34D399'},
  sectionTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
    marginTop: 12,
    marginBottom: 8,
  },
  emptyText: {color: '#6B7280', fontStyle: 'italic'},
  historyCard: {
    backgroundColor: '#0B0F17',
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  historyRow: {flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4},
  historyDate: {color: '#F3F4F6', fontWeight: '600', fontSize: 13},
  syncedBadge: {color: '#10B981', fontWeight: '700', fontSize: 11},
  pendingBadge: {color: '#F59E0B', fontWeight: '700', fontSize: 11},
  historyDetail: {color: '#9CA3AF', fontSize: 12},
});