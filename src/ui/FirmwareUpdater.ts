import type { DeviceInfo } from '../device/types';
import type { DeviceSession } from '../device/DeviceSession';
import { flashEsp32S3 } from '../firmware/espFlash';
import { saveUf2 } from '../firmware/uf2Save';
import { SerialTransport } from '../serial/SerialTransport';
import { errMsg } from '../util/errors';
import { download, h } from './dom';
import { toast } from './toast';

const RELEASE = 'v1.0.0';
const RELEASE_PAGE = `https://github.com/vicharak-in/shrike/releases/tag/${RELEASE}`;
const RAW_ROOT = `https://raw.githubusercontent.com/vicharak-in/shrike/${RELEASE}/`;

const ESPTOOL = `python -m esptool --chip esp32s3 erase_flash
python -m esptool --chip esp32s3 -b 460800 --before default_reset --after hard_reset write_flash --flash_mode dio --flash_size 4MB --flash_freq 80m 0x0 shrike_fi_micropy.bin`;

interface FirmwareBuild {
  name: string;
  chip: string;
  file: string;
  note: string;
}

const BUILDS: FirmwareBuild[] = [
  { name: 'Shrike-Lite', chip: 'RP2040', file: 'shrike-lite_v_1.uf2', note: 'Standard Shrike-Lite RP2040 build' },
  { name: 'Shrike', chip: 'RP2350', file: 'shrike_rp2350.uf2', note: 'Shrike RP2350 build' },
  { name: 'Shrike-Fi', chip: 'ESP32-S3', file: 'shrike_fi_micropy.bin', note: 'Shrike-Fi MicroPython image' },
];

function chipFor(info: DeviceInfo | null): string {
  const value = `${info?.machine ?? ''} ${info?.platform ?? ''}`.toLowerCase();
  if (value.includes('rp2350')) return 'RP2350';
  if (value.includes('esp32') || value.includes('shrike-fi')) return 'ESP32-S3';
  if (value.includes('rp2040') || value.includes('shrike-lite')) return 'RP2040';
  return 'unknown';
}

function matchingBuilds(info: DeviceInfo | null): FirmwareBuild[] {
  const chip = chipFor(info);
  return chip === 'unknown' ? BUILDS : BUILDS.filter((build) => build.chip === chip);
}

/** In-app firmware build discovery and safe download/upload workflow. */
export class FirmwareUpdater {
  private installing = false;

  constructor(private session: DeviceSession) {}

  async check(info: DeviceInfo | null): Promise<void> {
    const build = matchingBuilds(info)[0];
    if (!build) return;
    try {
      const response = await fetch(RAW_ROOT + build.file, { method: 'HEAD', cache: 'no-store' });
      if (response.ok) toast(`Firmware build available for ${build.chip}: ${build.file}`, 'info');
    } catch (e) {
      console.warn('Firmware update check failed', e);
    }
  }

  open(info: DeviceInfo | null): void {
    const dialog = h('dialog', { class: 'modal firmware-modal' });
    const chip = chipFor(info);
    const status = h('p', { class: 'hint', text: 'Choose a matching build to download or place on the board.' });
    const cards = matchingBuilds(info).map((build) => {
      const recommended = chip !== 'unknown' && build.chip === chip;
      const esp = build.chip === 'ESP32-S3';
      const place = esp ? null : h('button', { text: '1. Restart into BOOTSEL', disabled: !this.session.connected, onclick: () => void this.bootsel(status) });
      const uf2 = esp ? null : h('button', { class: 'primary', text: '2. Save UF2 to board drive', onclick: () => void this.installUf2(build, status) });
      const install = esp ? h('button', { class: 'primary', text: 'Install on board', disabled: !SerialTransport.supported, onclick: () => void this.install(build, dialog, status) }) : null;
      return h('div', { class: 'firmware-build' },
        h('div', { class: 'firmware-build-head' }, h('b', { text: `${build.name} · ${build.chip}` }), recommended ? h('span', { class: 'badge ok', text: 'Detected' }) : null),
        h('p', { class: 'hint', text: `${build.file} · ${build.note}` }),
        h('div', { class: 'row' },
          h('button', { text: 'Download', onclick: () => void this.download(build, status) }),
          place, uf2, install),
        esp ? h('p', { class: 'hint', text: '“Install on board” erases the board, including its files, so save copies first. If it cannot connect, hold BOOT, tap RESET, release BOOT and try again. You can also use esptool:' }) : null,
        esp ? h('pre', { class: 'cmd', text: ESPTOOL }) : null);
    });
    dialog.append(
      h('h3', { text: `Firmware updates · ${RELEASE}` }),
      h('p', { class: 'hint', text: `Detected chip: ${chip === 'unknown' ? 'Unknown — showing all builds' : chip}` }),
      status,
      ...cards,
      h('p', { class: 'firmware-warning', text: 'The IDE does not install firmware itself. For RP2040 and RP2350, use steps 1 and 2. If the board has no MicroPython, hold BOOTSEL while plugging it in, then use step 2. For Shrike-Fi, use “Install on board”.' }),
      h('a', { class: 'firmware-source', href: RELEASE_PAGE, target: '_blank', rel: 'noopener noreferrer', text: 'View v1.0.0 release details' }),
      h('div', { class: 'row end' }, h('button', { text: 'Close', onclick: () => { if (this.installing) return; dialog.close(); dialog.remove(); } })),
    );
    dialog.addEventListener('cancel', (e) => { if (this.installing) { e.preventDefault(); return; } dialog.close(); dialog.remove(); });
    document.body.append(dialog);
    dialog.showModal();
  }

  private async install(build: FirmwareBuild, dialog: HTMLDialogElement, status: HTMLElement): Promise<void> {
    if (this.installing || !confirm('This erases everything on the Shrike-Fi, including your files. Continue?')) return;
    const buttons = [...dialog.querySelectorAll('button')];
    const wasDisabled = buttons.map((b) => b.disabled);
    try {
      this.installing = true;
      buttons.forEach((b) => (b.disabled = true));
      // Ask for a port while the click still counts as a user gesture.
      const port = this.session.port ?? (await SerialTransport.requestPort());
      await this.session.disconnect();
      status.textContent = `Downloading ${build.file}…`;
      const image = await this.fetchBuild(build);
      await flashEsp32S3(port, image, (text) => (status.textContent = text));
      status.textContent = 'Firmware installed. Press RESET on the board, then Connect.';
      toast('Shrike-Fi firmware installed', 'ok');
    } catch (e) {
      status.textContent = errMsg(e);
      toast(errMsg(e), 'error');
    } finally {
      this.installing = false;
      buttons.forEach((b, i) => (b.disabled = wasDisabled[i]));
    }
  }

  private async fetchBuild(build: FirmwareBuild): Promise<Uint8Array> {
    const response = await fetch(RAW_ROOT + build.file, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Could not download ${build.file} (HTTP ${response.status})`);
    return new Uint8Array(await response.arrayBuffer());
  }

  private async download(build: FirmwareBuild, status: HTMLElement): Promise<void> {
    try {
      status.textContent = `Downloading ${build.file}…`;
      download(build.file, await this.fetchBuild(build));
      status.textContent = `${build.file} downloaded.`;
    } catch (e) {
      status.textContent = errMsg(e);
      toast(errMsg(e), 'error');
    }
  }

  private async bootsel(status: HTMLElement): Promise<void> {
    try {
      // The board drops off USB as it restarts, so this command is expected to fail.
      await this.session.execOnce('Restarting into BOOTSEL', 'import machine\nmachine.bootloader()', { idleTimeoutMs: 3000 }).catch(() => undefined);
      await this.session.disconnect();
      status.textContent = 'Restart requested. When the RPI-RP2 or RP2350 drive appears, click step 2.';
    } catch (e) {
      status.textContent = errMsg(e);
    }
  }

  private async installUf2(build: FirmwareBuild, status: HTMLElement): Promise<void> {
    try {
      status.textContent = 'Choose the RPI-RP2 or RP2350 drive and save.';
      const saved = await saveUf2(build.file, () => this.fetchBuild(build));
      status.textContent = saved
        ? 'File written. If you saved it to the board drive, the drive disappears and the board restarts. Then press Connect.'
        : 'Cancelled.';
    } catch (e) {
      status.textContent = `${errMsg(e)} If the board drive has disappeared, try Connect: the board may already have restarted.`;
    }
  }
}
