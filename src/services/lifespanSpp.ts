import {PermissionsAndroid, Platform} from 'react-native';
import RNBluetoothClassic, {
  BluetoothDevice,
  BluetoothDeviceReadEvent,
  BluetoothEventSubscription,
} from 'react-native-bluetooth-classic';
import {
  COMMAND_SPACING_MS,
  LIFESPAN_COMMANDS,
  LIFESPAN_SPP_UUID,
  POLL_INTERVAL_MS,
} from '../config/lifespanProtocol';
import {HexLogEntry, TreadmillTelemetry} from '../types/workout';

type TelemetryListener = (data: Partial<TreadmillTelemetry>) => void;
type LogListener = (entry: HexLogEntry) => void;

function bytesToHex(bytes: number[]): string {
  return bytes.map(b => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');
}

function stringToBytes(raw: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < raw.length; i++) {
    out.push(raw.charCodeAt(i) & 0xff);
  }
  return out;
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export class LifespanSppService {
  private device: BluetoothDevice | null = null;
  private readSubscription: BluetoothEventSubscription | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private isPollingBusy = false;
  private rxBuffer: number[] = [];
  private onTelemetry: TelemetryListener | null = null;
  private onLog: LogListener | null = null;
  private lastCommand: 'SPEED' | 'STEPS' | 'DISTANCE' | null = null;

  public setListeners(onTelemetry: TelemetryListener, onLog: LogListener) {
    this.onTelemetry = onTelemetry;
    this.onLog = onLog;
  }

  private log(direction: 'TX' | 'RX' | 'SYS', payload: string) {
    if (!this.onLog) {
      return;
    }
    this.onLog({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString().slice(11, 23),
      direction,
      payload,
    });
  }

  public async requestBluetoothPermissions(): Promise<boolean> {
    if (Platform.OS !== 'android') {
      return true;
    }
    if (Platform.Version >= 31) {
      const results = await PermissionsAndroid.requestMultiple([
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
      ]);
      return (
        results[PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT] ===
          PermissionsAndroid.RESULTS.GRANTED &&
        results[PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN] ===
          PermissionsAndroid.RESULTS.GRANTED
      );
    }
    const loc = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
    );
    return loc === PermissionsAndroid.RESULTS.GRANTED;
  }

  public async getPairedDevices(): Promise<BluetoothDevice[]> {
    const granted = await this.requestBluetoothPermissions();
    if (!granted) {
      throw new Error('Bluetooth permissions denied.');
    }
    return RNBluetoothClassic.getBondedDevices();
  }

  public async connect(device: BluetoothDevice): Promise<boolean> {
    this.disconnect();
    this.log('SYS', `Connecting to ${device.name || device.address} via SPP...`);

    const connected = await device.connect({
      CONNECTOR_TYPE: 'rfcomm',
      DELIMITER: '',
      READ_SIZE: 64,
      UUID: LIFESPAN_SPP_UUID,
    } as Record<string, unknown>);

    if (!connected) {
      this.log('SYS', 'Connection failed.');
      return false;
    }

    this.device = device;
    this.rxBuffer = [];
    this.readSubscription = device.onDataReceived((event: BluetoothDeviceReadEvent) => {
      this.handleIncomingData(event.data);
    });

    this.log('SYS', `Connected to ${device.name || device.address}.`);
    this.startPolling();
    return true;
  }

  public async disconnect(): Promise<void> {
    this.stopPolling();
    if (this.readSubscription) {
      this.readSubscription.remove();
      this.readSubscription = null;
    }
    if (this.device) {
      try {
        await this.device.disconnect();
      } catch {
      }
      this.device = null;
    }
    this.rxBuffer = [];
    this.log('SYS', 'Disconnected.');
  }

  public isConnected(): boolean {
    return this.device !== null;
  }

  private startPolling() {
    this.stopPolling();
    this.pollTimer = setInterval(() => {
      void this.runPollCycle();
    }, POLL_INTERVAL_MS);
  }

  private stopPolling() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private async sendCommand(
    label: 'SPEED' | 'STEPS' | 'DISTANCE',
    bytes: readonly number[],
  ): Promise<void> {
    if (!this.device) {
      return;
    }
    this.lastCommand = label;
    const rawStr = String.fromCharCode(...bytes);
    await this.device.write(rawStr, 'latin1');
    this.log('TX', `[${label}] ${bytesToHex([...bytes])}`);
  }

  private async runPollCycle(): Promise<void> {
    if (!this.device || this.isPollingBusy) {
      return;
    }
    this.isPollingBusy = true;
    try {
      await this.sendCommand('SPEED', LIFESPAN_COMMANDS.SPEED);
      await sleep(COMMAND_SPACING_MS);
      await this.sendCommand('STEPS', LIFESPAN_COMMANDS.STEPS);
      await sleep(COMMAND_SPACING_MS);
      await this.sendCommand('DISTANCE', LIFESPAN_COMMANDS.DISTANCE);
    } catch (err) {
      this.log('SYS', `Poll error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      this.isPollingBusy = false;
    }
  }

  private handleIncomingData(data: string) {
    const incomingBytes = stringToBytes(data);
    if (incomingBytes.length === 0) {
      return;
    }
    this.log('RX', bytesToHex(incomingBytes));
    this.rxBuffer.push(...incomingBytes);

    while (this.rxBuffer.length >= 5) {
      const headerIdx = this.rxBuffer.indexOf(0xa1);
      if (headerIdx === -1) {
        this.rxBuffer = [];
        return;
      }
      if (headerIdx > 0) {
        this.rxBuffer = this.rxBuffer.slice(headerIdx);
      }
      if (this.rxBuffer.length < 5) {
        return;
      }

      const frame = this.rxBuffer.slice(0, 5);
      this.rxBuffer = this.rxBuffer.slice(5);
      this.parseFrame(frame);
    }
  }

  private parseFrame(frame: number[]) {
    if (!this.onTelemetry) {
      return;
    }
    const cmdEcho = frame[1];
    const b2 = frame[2];
    const b3 = frame[3];
    const rawHex = bytesToHex(frame);

    if (cmdEcho === 0x81 || this.lastCommand === 'SPEED') {
      const mphOrKmhTenths = b2 + b3 / 100;
      const speedKmh = Number((mphOrKmhTenths * 1.60934).toFixed(2));
      this.onTelemetry({speedKmh, rawHex});
    } else if (cmdEcho === 0x85 || this.lastCommand === 'STEPS') {
      const steps = (b2 << 8) | b3;
      this.onTelemetry({steps, rawHex});
    } else if (cmdEcho === 0x88 || this.lastCommand === 'DISTANCE') {
      const distMiles = b2 + b3 / 100;
      const distanceKm = Number((distMiles * 1.60934).toFixed(3));
      this.onTelemetry({distanceKm, rawHex});
    }
  }
}

export const lifespanSpp = new LifespanSppService();