/** Keeps the screen on until the returned function is called. Does nothing where unsupported. */
export function keepScreenAwake(): () => void {
  let lock: WakeLockSentinel | undefined;
  let released = false;
  const acquire = () => {
    if (document.visibilityState !== 'visible') return;
    navigator.wakeLock?.request('screen').then(
      (sentinel) => {
        if (released) void sentinel.release();
        else lock = sentinel;
      },
      // Refused, for example on low battery.
      () => {},
    );
  };
  // The browser drops the lock when the page is hidden.
  document.addEventListener('visibilitychange', acquire);
  acquire();
  return () => {
    released = true;
    document.removeEventListener('visibilitychange', acquire);
    void lock?.release();
  };
}
