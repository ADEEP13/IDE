type SaveWindow = Window & {
  showSaveFilePicker?: (options: { suggestedName: string }) => Promise<FileSystemFileHandle>;
};

/**
 * Writes a UF2 to a location the user picks (the BOOTSEL drive). The picker opens before
 * the download, while the click still counts as a user gesture. Returns false if cancelled.
 */
export async function saveUf2(name: string, load: () => Promise<Uint8Array>): Promise<boolean> {
  const picker = (window as SaveWindow).showSaveFilePicker;
  if (!picker) throw new Error('This browser cannot write to the drive. Use Download and copy the file yourself.');
  let handle: FileSystemFileHandle;
  try {
    handle = await picker.call(window, { suggestedName: name });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return false;
    throw e;
  }
  const data = await load();
  const out = await handle.createWritable();
  await out.write(data as Uint8Array<ArrayBuffer>);
  await out.close();
  return true;
}
