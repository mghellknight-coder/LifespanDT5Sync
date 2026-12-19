import React, {useState} from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {requestHealthConnectPermissions} from '../services/healthConnect';
import {saveUserProfile} from '../services/storage';
import {UserProfile} from '../types/workout';

interface Props {
  profile: UserProfile;
  onProfileSaved: (updated: UserProfile) => void;
}

export function SettingsScreen({profile, onProfileSaved}: Props) {
  const [age, setAge] = useState(String(profile.age));
  const [weightKg, setWeightKg] = useState(String(profile.weightKg));
  const [heightCm, setHeightCm] = useState(String(profile.heightCm));
  const [units, setUnits] = useState<'metric' | 'imperial'>(profile.units);

  const handleSave = async () => {
    const updated: UserProfile = {
      ...profile,
      age: Number(age) || profile.age,
      weightKg: Number(weightKg) || profile.weightKg,
      heightCm: Number(heightCm) || profile.heightCm,
      units,
    };
    await saveUserProfile(updated);
    onProfileSaved(updated);
    Alert.alert('Saved', 'Profile updated.');
  };

  const handleTestHealthConnect = async () => {
    try {
      const ok = await requestHealthConnectPermissions();
      Alert.alert(
        'Health Connect',
        ok ? 'Permissions granted.' : 'No permissions granted.',
      );
    } catch (err) {
      Alert.alert(
        'Health Connect Error',
        err instanceof Error ? err.message : String(err),
      );
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.heading}>Profile & Units</Text>

      <Text style={styles.label}>Age</Text>
      <TextInput
        style={styles.input}
        value={age}
        onChangeText={setAge}
        keyboardType="numeric"
        placeholderTextColor="#6B7280"
      />

      <Text style={styles.label}>Weight (kg)</Text>
      <TextInput
        style={styles.input}
        value={weightKg}
        onChangeText={setWeightKg}
        keyboardType="decimal-pad"
        placeholderTextColor="#6B7280"
      />

      <Text style={styles.label}>Height (cm)</Text>
      <TextInput
        style={styles.input}
        value={heightCm}
        onChangeText={setHeightCm}
        keyboardType="numeric"
        placeholderTextColor="#6B7280"
      />

      <Text style={styles.label}>Display Units</Text>
      <View style={styles.toggleRow}>
        <Pressable
          style={[styles.toggleBtn, units === 'metric' && styles.toggleActive]}
          onPress={() => setUnits('metric')}>
          <Text style={styles.toggleText}>Metric (km/h, km)</Text>
        </Pressable>
        <Pressable
          style={[styles.toggleBtn, units === 'imperial' && styles.toggleActive]}
          onPress={() => setUnits('imperial')}>
          <Text style={styles.toggleText}>Imperial (mph, mi)</Text>
        </Pressable>
      </View>

      <Pressable style={styles.saveBtn} onPress={handleSave}>
        <Text style={styles.saveBtnText}>Save Profile</Text>
      </Pressable>

      <View style={styles.divider} />

      <Text style={styles.heading}>Google Health Connect</Text>
      <Pressable style={styles.hcBtn} onPress={handleTestHealthConnect}>
        <Text style={styles.hcBtnText}>Request / Verify Permissions</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#000000'},
  content: {padding: 16},
  heading: {color: '#FFFFFF', fontSize: 18, fontWeight: '700', marginBottom: 12},
  label: {color: '#9CA3AF', fontSize: 13, marginBottom: 4, marginTop: 10},
  input: {
    backgroundColor: '#0B0F17',
    color: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#374151',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
  },
  toggleRow: {flexDirection: 'row', gap: 10, marginTop: 6},
  toggleBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#374151',
    alignItems: 'center',
  },
  toggleActive: {borderColor: '#10B981', backgroundColor: '#064E3B'},
  toggleText: {color: '#FFFFFF', fontWeight: '600'},
  saveBtn: {
    backgroundColor: '#10B981',
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 20,
  },
  saveBtnText: {color: '#000000', fontWeight: '800', fontSize: 15},
  divider: {height: 1, backgroundColor: '#1F2937', marginVertical: 24},
  hcBtn: {
    backgroundColor: '#1D4ED8',
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
  },
  hcBtnText: {color: '#FFFFFF', fontWeight: '700', fontSize: 15},
});