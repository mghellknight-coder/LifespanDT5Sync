import {PermissionsAndroid, Platform} from 'react-native';
import RNBluetoothClassic, {
  BluetoothDevice,
  BluetoothDeviceReadEvent,
  BluetoothEventSubscription,
} from 'react-native-bluetooth-classic';
import {
  COMMAND_SPACING_MS,
  LIFESPAN_COMMANDS,
  LIFESPAN_INIT_SEQUENCE,
  LIFESPAN_SPP_UUID,
  POLL_INTERVAL_MS,
  RESPONSE_TIMEOUT_MS,
} from '../config/lifespanProtocol';
import {HexLogEntry, TreadmillTelemetry} from '../types/workout';

type QueryLabel = 'SPEED' | 'STEPS' | 'CALORIES' | 'DISTANCE' | 'TIME';
type TelemetryListener = (data: Partial<TreadmillTelemetry>) => void;
type LogListener = (entry: HexLogEntry) => void;

interface PendingResponse {
  label: string;
  resolve: (frame: number[]) => void;
  reject: (error: Error) => void;
  timeout: ReturnType<typeof setTimeout>;
}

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
  private pendingResponse: PendingResponse | null = null;
  private onTelemetry: TelemetryListener | null = null;
  private onLog: LogListener | null = null;

  public setListeners(onTelemetry: TelemetryListener, onLog: LogListener) {
    this.onTelemetry = onTelemetry;
    this.onLog = onLog;
  }

  private log(direction: 'TX' | 'RX' | 'SYS', payload: string) {
    this.onLog?.({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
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
    await this.disconnect();
    this.log('SYS', `Connecting to ${device.name || device.address} via Bluetooth Classic SPP...`);

    let connected: boolean;
    try {
      connected = await device.connect({
        CONNECTOR_TYPE: 'rfcomm',
        DELIMITER: '',
        READ_SIZE: 64,
        UUID: LIFESPAN_SPP_UUID,
      } as Record<string, unknown>);
    } catch (err) {
      this.log('SYS', `Connection error: ${err instanceof Error ? err.message : String(err)}`);
      throw err;
    }

    if (!connected) {
      this.log('SYS', 'Connection failed.');
      return false;
    }

    this.device = device;
    this.rxBuffer = [];
    this.readSubscription = device.onDataReceived((event: BluetoothDeviceReadEvent) => {
      this.handleIncomingData(event.data);
    });
    this.log('SYS', `Connected to ${device.name || device.address}. Starting original SPP initialisation...`);

    try {
      // The original SPP implementation performs four request/response
      // exchanges before it begins polling telemetry.
      for (let i = 0; i < LIFESPAN_INIT_SEQUENCE.length; i++) {
        await this.sendAndReceive(`INIT ${i + 1}/4`, LIFESPAN_INIT_SEQUENCE[i]);
        await sleep(COMMAND_SPACING_MS);
      }
      this.log('SYS', 'SPP initialisation sequence completed.');
    } catch (err) {
      this.log('SYS', `Initialisation warning: ${err instanceof Error ? err.message : String(err)}. Continuing with telemetry polling.`);
    }

    this.startPolling();
    return true;
  }

  public async disconnect(): Promise<void> {
    this.stopPolling();
    if (this.pendingResponse) {
      clearTimeout(this.pendingResponse.timeout);
      this.pendingResponse.reject(new Error('Disconnected while waiting for treadmill response.'));
      this.pendingResponse = null;
    }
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
    void this.runPollCycle();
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

  private async sendAndReceive(label: string, bytes: readonly number[]): Promise<number[]> {
    if (!this.device) {
      throw new Error('Not connected to the treadmill.');
    }
    if (this.pendingResponse) {
      throw new Error('A previous treadmill response is still pending.');
    }

    const responsePromise = new Promise<number[]>((resolve, reject) => {
      const timeout = setTimeout(() => {
        if (this.pendingResponse?.label === label) {
          this.pendingResponse = null;
        }
        reject(new Error(`Timed out waiting for response to ${label}.`));
      }, RESPONSE_TIMEOUT_MS);
      this.pendingResponse = {label, resolve, reject, timeout};
    });

    try {
      await this.device.write(String.fromCharCode(...bytes), 'latin1');
      this.log('TX', `[${label}] ${bytesToHex([...bytes])}`);
    } catch (err) {
      if (this.pendingResponse?.label === label) {
        clearTimeout(this.pendingResponse.timeout);
        this.pendingResponse = null;
      }
      throw err;
    }

    const frame = await responsePromise;
    this.log('SYS', `[${label}] decoded response ${bytesToHex(frame)}`);
    return frame;
  }

  private async query(label: QueryLabel, bytes: readonly number[]): Promise<void> {
    const frame = await this.sendAndReceive(label, bytes);
    this.decodeResponse(label, frame);
    await sleep(COMMAND_SPACING_MS);
  }

  private async runPollCycle(): Promise<void> {
    if (!this.device || this.isPollingBusy) {
      return;
    }
    this.isPollingBusy = true;
    try {
      // Match the original request/response sequence; never queue commands
      // before the previous six-byte reply has arrived.
      await this.query('SPEED', LIFESPAN_COMMANDS.SPEED);
      await this.query('STEPS', LIFESPAN_COMMANDS.STEPS);
      await this.query('CALORIES', LIFESPAN_COMMANDS.CALORIES);
      await this.query('DISTANCE', LIFESPAN_COMMANDS.DISTANCE);
      await this.query('TIME', LIFESPAN_COMMANDS.TIME);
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
    this.log('RX', `chunk (${incomingBytes.length} byte(s); pending=${this.pendingResponse?.label ?? 'none'}): ${bytesToHex(incomingBytes)}`);
    this.rxBuffer.push(...incomingBytes);

    // Brandon's SPP implementation reads six bytes per reply. On this DT5
    // the observed response prefix is FD FD (not the A1 command prefix).
    while (this.rxBuffer.length >= 6) {
      let headerIdx = -1;
      for (let i = 0; i < this.rxBuffer.length - 1; i++) {
        if (this.rxBuffer[i] === 0xfd && this.rxBuffer[i + 1] === 0xfd) {
          headerIdx = i;
          break;
        }
      }

      if (headerIdx === -1) {
        // Retain a trailing FD in case the two-byte prefix is split between reads.
        const keep = this.rxBuffer[this.rxBuffer.length - 1] === 0xfd ? [0xfd] : [];
        this.rxBuffer = keep;
        return;
      }
      if (headerIdx > 0) {
        this.log('SYS', `Discarded ${headerIdx} byte(s) before FD FD response header.`);
        this.rxBuffer = this.rxBuffer.slice(headerIdx);
      }
      if (this.rxBuffer.length < 6) {
        return;
      }

      const frame = this.rxBuffer.slice(0, 6);
      this.rxBuffer = this.rxBuffer.slice(6);
      const pending = this.pendingResponse;
      if (pending) {
        clearTimeout(pending.timeout);
        this.pendingResponse = null;
        pending.resolve(frame);
      } else {
        this.log('SYS', `Unsolicited six-byte response: ${bytesToHex(frame)}`);
      }
    }
  }

  private decodeResponse(label: QueryLabel, frame: number[]) {
    const whole = frame[2];
    const fraction = frame[3];
    const rawHex = bytesToHex(frame);

    switch (label) {
      case 'SPEED': {
        // Original project reports treadmill speed in MPH.
        const speedMph = whole + fraction / 100;
        const speedKmh = Number((speedMph * 1.60934).toFixed(2));
        this.onTelemetry?.({speedKmh, rawHex});
        break;
      }
      case 'STEPS': {
        const steps = (whole << 8) | fraction;
        this.onTelemetry?.({steps, rawHex});
        break;
      }
      case 'CALORIES': {
        const calories = (whole << 8) | fraction;
        this.onTelemetry?.({calories, rawHex});
        break;
      }
      case 'DISTANCE': {
        // Original project reports treadmill distance in miles.
        const distanceMiles = whole + fraction / 100;
        const distanceKm = Number((distanceMiles * 1.60934).toFixed(3));
        this.onTelemetry?.({distanceKm, rawHex});
        break;
      }
      case 'TIME': {
        const hours = whole;
        const minutes = fraction;
        const seconds = frame[4];
        const durationSec = hours * 3600 + minutes * 60 + seconds;
        this.onTelemetry?.({treadmillTimeSec: durationSec, rawHex});
        break;
      }
    }
  }
}

export const lifespanSpp = new LifespanSppService();
