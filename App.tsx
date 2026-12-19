import React, {useEffect, useState} from 'react';
import {Pressable, SafeAreaView, StatusBar, StyleSheet, Text, View} from 'react-native';
import {SettingsScreen} from './src/screens/SettingsScreen';
import {WorkoutScreen} from './src/screens/WorkoutScreen';
import {loadUserProfile, loadWorkouts} from './src/services/storage';
import {CompletedWorkout, DEFAULT_PROFILE, UserProfile} from './src/types/workout';

export default function App() {
  const [tab, setTab] = useState<'workout' | 'settings'>('workout');
  const [profile, setProfile] = useState<UserProfile>(DEFAULT_PROFILE);
  const [workouts, setWorkouts] = useState<CompletedWorkout[]>([]);

  useEffect(() => {
    void (async () => {
      const [p, w] = await Promise.all([loadUserProfile(), loadWorkouts()]);
      setProfile(p);
      setWorkouts(w);
    })();
  }, []);

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor="#000000" />
      <View style={styles.header}>
        <Text style={styles.title}>TR1200-DT5 Sync</Text>
      </View>

      <View style={styles.body}>
        {tab === 'workout' ? (
          <WorkoutScreen
            profile={profile}
            workouts={workouts}
            onWorkoutsUpdated={setWorkouts}
          />
        ) : (
          <SettingsScreen profile={profile} onProfileSaved={setProfile} />
        )}
      </View>

      <View style={styles.tabBar}>
        <Pressable
          style={[styles.tabBtn, tab === 'workout' && styles.tabActive]}
          onPress={() => setTab('workout')}>
          <Text style={styles.tabText}>Workout</Text>
        </Pressable>
        <Pressable
          style={[styles.tabBtn, tab === 'settings' && styles.tabActive]}
          onPress={() => setTab('settings')}>
          <Text style={styles.tabText}>Settings</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: '#000000'},
  header: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1F2937',
  },
  title: {color: '#FFFFFF', fontSize: 18, fontWeight: '800'},
  body: {flex: 1},
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#1F2937',
    backgroundColor: '#050505',
  },
  tabBtn: {flex: 1, paddingVertical: 14, alignItems: 'center'},
  tabActive: {borderTopWidth: 2, borderTopColor: '#10B981'},
  tabText: {color: '#FFFFFF', fontWeight: '700'},
});