import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { isNewer, pickRelease, updateScript } = require('../electron/updater.cjs');

describe('self-updater', () => {
  it('compares versions', () => {
    expect(isNewer('0.7.0', '0.6.0')).toBe(true);
    expect(isNewer('v0.6.10', '0.6.9')).toBe(true);
    expect(isNewer('1.0.0', '0.9.9')).toBe(true);
    expect(isNewer('0.6.0', '0.6.0')).toBe(false);
    expect(isNewer('0.5.9', '0.6.0')).toBe(false);
  });

  it('finds the .exe of a newer release on GitHub only', () => {
    const rel = { tag_name: 'v0.7.0', assets: [{ name: 'notes.txt', browser_download_url: 'https://github.com/x/y/notes.txt' },
      { name: 'MakeABusiness-0.7.0-portable.exe', size: 9, browser_download_url: 'https://github.com/o/r/releases/download/v0.7.0/MakeABusiness-0.7.0-portable.exe' }] };
    const r = pickRelease(rel, '0.6.0');
    expect(r.available).toBe(true);
    expect(r.name).toBe('MakeABusiness-0.7.0-portable.exe');
    expect(pickRelease(rel, '0.7.0').available).toBe(false);
    expect(pickRelease({ tag_name: 'v9.0.0', assets: [{ name: 'a.exe', browser_download_url: 'https://evil.example/a.exe' }] }, '0.6.0').available).toBe(false);
  });

  it('the swap script removes the old .exe (new name) or moves the new one over it (same name), then starts it', () => {
    const a = updateScript('C:\\Games\\MakeABusiness-0.6.0-portable.exe', 'C:\\Games\\MakeABusiness-0.7.0-portable.exe', 'C:\\Games\\MakeABusiness-0.7.0-portable.exe');
    expect(a).toContain('del /f /q "C:\\Games\\MakeABusiness-0.6.0-portable.exe"');
    expect(a).toContain('start "" "C:\\Games\\MakeABusiness-0.7.0-portable.exe"');
    const b = updateScript('C:\\G\\Game.exe', 'C:\\G\\Game.exe.new', 'C:\\G\\Game.exe');
    expect(b).toContain('move /y "C:\\G\\Game.exe.new" "C:\\G\\Game.exe"');
    expect(updateScript('C:\\100%\\a.exe', 'C:\\100%\\b.exe', 'C:\\100%\\b.exe')).toContain('C:\\100%%\\b.exe');
  });
});
