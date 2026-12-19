export const LIFESPAN_SPP_UUID = '00001101-0000-1000-8000-00805f9b34fb';

export const LIFESPAN_COMMANDS = {
  SPEED: [0xa1, 0x81, 0x00, 0x00, 0x00],
  STEPS: [0xa1, 0x85, 0x00, 0x00, 0x00],
  DISTANCE: [0xa1, 0x88, 0x00, 0x00, 0x00],
} as const;

export const POLL_INTERVAL_MS = 1000;
export const COMMAND_SPACING_MS = 150;