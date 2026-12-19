# LifeSpan DT5 Sync

Android app for a legacy LifeSpan TR1200-DT5 treadmill using Bluetooth Classic SPP, with Health Connect heart-rate import and workout export.

## Build

GitHub Actions creates a React Native 0.76.5 Android scaffold, overlays the app sources and builds a debug APK. Download the **LifeSpan-DT5-debug-apk** artifact from the Actions run.

## Hardware validation

The SPP protocol frames and field decoding are provisional. The first physical treadmill test must use the raw TX/RX log to verify firmware responses, speed units, distance and step counters. Do not treat telemetry as confirmed until validated on the user's DT5.

## Requirements

Android 8.0+ (API 26+), Bluetooth Classic SPP, and Google Health Connect for heart-rate read/workout write. Fitbit samples must already be synced into Health Connect.
