export const LIFESPAN_SPP_UUID = '00001101-0000-1000-8000-00805f9b34fb';

// Command IDs and field meanings follow Brandon Arbini's original SPP
// implementation (brandonarbini/treadmill), not the later BLE variants.
export const LIFESPAN_COMMANDS = {
  UNKNOWN: [0xa1, 0x81, 0x00, 0x00, 0x00],
  SPEED: [0xa1, 0x82, 0x00, 0x00, 0x00],
  DISTANCE: [0xa1, 0x85, 0x00, 0x00, 0x00],
  CALORIES: [0xa1, 0x87, 0x00, 0x00, 0x00],
  STEPS: [0xa1, 0x88, 0x00, 0x00, 0x00],
  TIME: [0xa1, 0x89, 0x00, 0x00, 0x00],
} as const;

// Brandon's implementation reads one six-byte response after each command.
// Query every five seconds to avoid flooding the serial link and to keep it alive.
export const POLL_INTERVAL_MS = 5000;
export const COMMAND_SPACING_MS = 150;
export const RESPONSE_TIMEOUT_MS = 2500;

// Original SPP initialisation sequence.
export const LIFESPAN_INIT_SEQUENCE = [
  [0x02, 0x00, 0x00, 0x00, 0x00],
  [0xc2, 0x00, 0x00, 0x00, 0x00],
  [0xe9, 0xff, 0x00, 0x00, 0x00],
  [0xe4, 0x00, 0xf4, 0x00, 0x00],
] as const;
