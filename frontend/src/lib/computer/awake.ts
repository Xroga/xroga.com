/**
 * Keeps a task moving when the person looks at another tab or window.
 *
 * After five minutes out of sight Chrome lets a page's timers run only once a minute, so a task that waits a moment
 * between steps waited a minute instead. A page with an open call is left out of that rule. This is such a call, from the
 * page to itself: it reaches no server, carries nothing and needs no permission. Measured on 2026-12-23 on a very busy
 * computer, 40 seconds out of sight: 1 turn without it, 17 with it. It cannot help where the computer itself has no time left.
 */
export async function stayAwake(): Promise<() => void> {
  if (typeof RTCPeerConnection === 'undefined') return () => undefined;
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
  return stop;
}
