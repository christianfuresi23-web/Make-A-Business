// Pure helpers for the self-updater of the portable .exe (unit tested; no Electron here).

/** Is version a newer than b? ("0.7.0" vs "0.6.2"; a leading "v" is ignored) */
function isNewer(a, b) {
  const pa = String(a || '').replace(/^v/, '').split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b || '').replace(/^v/, '').split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
}

/** From the GitHub "latest release" answer: the version and the .exe to download. */
function pickRelease(rel, current) {
  const latest = String(rel?.tag_name || '').replace(/^v/, '');
  const asset = (rel?.assets || []).find((a) => /\.exe$/i.test(a.name || ''));
  const available = !!asset && isNewer(latest, current) && /^https:\/\/github\.com\//.test(asset.browser_download_url || '');
  return { latest, available, url: asset?.browser_download_url || null, name: asset?.name || null, size: asset?.size || 0 };
}

/**
 * Windows batch run after the game closes. It waits until the old .exe is free (the game has really
 * quit), then: a new file name -> remove the old .exe; the same name -> move the new file over it.
 * Then it starts the new version. Gives up waiting after about a minute.
 */
function updateScript(oldExe, newFile, finalExe) {
  const q = (p) => String(p).replace(/%/g, '%%');
  const renamed = newFile === finalExe;
  return [
    '@echo off',
    'setlocal EnableDelayedExpansion',
    'set /a n=0',
    ':wait',
    'timeout /t 1 /nobreak >nul',
    renamed ? `del /f /q "${q(oldExe)}" >nul 2>&1` : `move /y "${q(newFile)}" "${q(finalExe)}" >nul 2>&1`,
    renamed ? `if exist "${q(oldExe)}" (` : `if exist "${q(newFile)}" (`,
    '  set /a n+=1',
    '  if !n! lss 60 goto wait',
    ')',
    `start "" "${q(finalExe)}"`,
    '(goto) 2>nul & del "%~f0"',
    '',
  ].join('\r\n');
}

module.exports = { isNewer, pickRelease, updateScript };
