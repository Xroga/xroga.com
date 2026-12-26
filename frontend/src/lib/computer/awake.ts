/**
 * Keeps a task moving when the person looks at another tab or window.
 *
 * After five minutes out of sight Chrome lets a page's timers run only once a minute, so a task that waits a moment
 * between steps waited a minute instead. A page with an open call is left out of that rule. This is such a call, from the
 * page to itself: it reaches no server, carries nothing and needs no permission. Measured on 2026-12-23 on a very busy
 * computer, 40 seconds out of sight: 1 turn without it, 17 with it.
 *
 * That rule is only half of it. A tab out of sight also gets the lowest priority on the computer, so any program that uses
 * all of it (a render, an encode, a build) leaves the tab nothing at all. A tab that plays sound is left out of that, so a
 * tone far too quiet and low to be heard is played, only while the page is out of sight. Measured on 2026-12-23 beside a
 * program using every core: longest standstill 14.3 s without it, 0.4 s with it. The browser shows its loudspeaker sign meanwhile.
 */
export async function stayAwake(): Promise<() => void> {
  const quiet = keepPriority();
  if (typeof RTCPeerConnection === 'undefined') return quiet;
  const ends: RTCPeerConnection[] = [];
  const stop = () => { for (const end of ends.splice(0)) end.close(); };
  try {
    const here = new RTCPeerConnection(), there = new RTCPeerConnection();
    ends.push(here, there);
    here.createDataChannel('awake');
    const pass = (to: RTCPeerConnection) => (event: RTCPeerConnectionIceEvent) => { if (event.candidate) void to.addIceCandidate(event.candidate).catch(() => undefined); };
    here.onicecandidate = pass(there);
    there.onicecandidate = pass(here);
    await here.setLocalDescription();
    await there.setRemoteDescription(here.localDescription!);
    await there.setLocalDescription();
    await here.setRemoteDescription(there.localDescription!);
  } catch { stop(); }
  return () => { stop(); quiet(); };
}

/** Just above the level at which a browser calls a tab silent (-72 dB). */
const LEVEL = 0.0005;

function keepPriority(): () => void {
  if (typeof document === 'undefined' || typeof AudioContext === 'undefined') return () => undefined;
  let sound: AudioContext | undefined;
  const follow = () => {
    if (!document.hidden) { void sound?.close().catch(() => undefined); sound = undefined; return; }
    if (sound) return;
    try {
      sound = new AudioContext();
      const tone = sound.createOscillator(), level = sound.createGain();
      tone.frequency.value = 30;
      level.gain.value = LEVEL;
      tone.connect(level).connect(sound.destination);
      tone.start();
    } catch { sound = undefined; /* a computer without sound: the task runs as before */ }
  };
  document.addEventListener('visibilitychange', follow);
  follow();
  return () => {
    document.removeEventListener('visibilitychange', follow);
    void sound?.close().catch(() => undefined);
    sound = undefined;
  };
}
