// iPads introduce themselves as Macs, but no Mac has a touch screen
export const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
/** opened from the home screen */
export const isInstalled = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || (navigator as { standalone?: boolean }).standalone === true;

performance.setResourceTimingBufferSize(1000);

/** keep a copy of everything the world needs, once it has loaded, so that the home screen app opens without a connection */
export async function keepOffline() {
  if (!isIOS || !('serviceWorker' in navigator)) return;
  await navigator.serviceWorker.register('sw.js');
  (await navigator.serviceWorker.ready).active?.postMessage(performance.getEntriesByType('resource').map((e) => e.name));
}
