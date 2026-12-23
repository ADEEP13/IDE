import { describe, expect, it } from 'vitest';
import { evaluateCompat } from './FpgaTools';

const base = { impl: 'micropython', version: '1.28.0', hasShrike: true, hasFlash: true, hasReset: true, shrikeAttrs: [], importError: '' };

describe('evaluateCompat', () => {
  it('accepts Shrike-Fi on ESP32-S3', () => {
    expect(evaluateCompat({ ...base, platform: 'esp32', machine: 'Generic ESP32S3 module with ESP32S3' }).level).toBe('ok');
  });
});
