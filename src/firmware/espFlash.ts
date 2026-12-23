/** Installs a merged ESP32-S3 image over Web Serial using Espressif's esptool-js (loaded on demand). */
export async function flashEsp32S3(port: SerialPort, image: Uint8Array, onStatus: (text: string) => void): Promise<void> {
  if (image[0] !== 0xe9) throw new Error('The downloaded file is not an ESP32 firmware image.');
  const [{ ESPLoader, Transport }, { md5 }] = await Promise.all([import('esptool-js'), import('js-md5')]);
  const transport = new Transport(port, false);
  try {
    const loader = new ESPLoader({ transport, baudrate: 115200 });
    onStatus('Connecting to the bootloader…');
    await loader.main();
    if (loader.chip.CHIP_NAME !== 'ESP32-S3') throw new Error(`This is an ${loader.chip.CHIP_NAME}, but Shrike-Fi firmware needs an ESP32-S3.`);
    onStatus('Erasing flash…');
    await loader.writeFlash({
      fileArray: [{ data: image, address: 0 }],
      flashMode: 'dio',
      flashFreq: '80m',
      flashSize: '4MB',
      eraseAll: true,
      compress: true,
      // Makes esptool-js read the flash back and throw if it differs from what was sent.
      calculateMD5Hash: (data) => md5(data),
      reportProgress: (_, done, total) => onStatus(`Writing firmware… ${Math.round((done / total) * 100)}%`),
    });
    await loader.after('hard_reset');
  } finally {
    await transport.disconnect().catch(() => undefined);
  }
}
