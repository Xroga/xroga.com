'use client';

import { Bell, Cctv, Download, Mail, Volume2, VolumeX } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CameraEvent } from '@/lib/video/cameraWatch';
import type { MadeCard } from '@/lib/video/made';
import { clockName } from '@/lib/video/recordScreen';

interface Row { key: string; at: Date; what: string; still?: string; clip?: string; ending?: string }
/** So many events keep their picture and clip; older ones stay in the list as words. */
const PICTURED = 40;
const saveAs = (text: string, name: string, type: string) => { const url = URL.createObjectURL(new Blob([text], { type })), link = document.createElement('a'); link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 10_000); };
function chime(room: AudioContext) {
  for (const [i, pitch] of [880, 1175, 880].entries()) { const tone = room.createOscillator(), loud = room.createGain(), at = room.currentTime + i * 0.22; tone.frequency.value = pitch; loud.gain.setValueAtTime(0.25, at); loud.gain.exponentialRampToValueAtTime(0.001, at + 0.2); tone.connect(loud).connect(room.destination); tone.start(at); tone.stop(at + 0.21); }
}

/** A camera watched live on this page. It starts only when the person presses the button, and nothing it sees leaves the device. */
export function CameraWatch({ card }: { card: MadeCard & { camera: NonNullable<MadeCard['camera']> } }) {
  const plan = card.camera, view = useRef<HTMLVideoElement>(null), end = useRef<() => void>(), sound = useRef<AudioContext>(), loud = useRef(plan.sound);
  const [on, setOn] = useState(false), [state, setState] = useState(''), [rows, setRows] = useState<Row[]>([]), [noisy, setNoisy] = useState(plan.sound), [told, setTold] = useState(false), kept = useRef<Row[]>([]);
  loud.current = noisy;
  useEffect(() => { setTold(typeof Notification !== 'undefined' && Notification.permission === 'granted'); }, []);
  useEffect(() => () => { end.current?.(); void sound.current?.close(); for (const row of kept.current) for (const url of [row.still, row.clip]) if (url) URL.revokeObjectURL(url); }, []);
  const change = useCallback((next: (rows: Row[]) => Row[]) => { kept.current = next(kept.current); setRows(kept.current); }, []);
  const start = async (source: 'camera' | 'screen') => {
    setOn(true); setState('Waiting for permission…');
    sound.current ??= new AudioContext(); void sound.current.resume();
    const keyOf = (event: CameraEvent) => `${event.at.getTime()} ${event.what}`;
    try {
      const { watchCamera } = await import('@/lib/video/cameraWatch');
      end.current = await watchCamera({ ...plan, source }, view.current!, {
        onState: setState,
        onEnd: why => { setOn(false); setState(why ?? 'Stopped.'); end.current = undefined; },
        onEvent: event => {
          change(rows => [{ key: keyOf(event), at: event.at, what: event.what, still: URL.createObjectURL(event.still) }, ...rows].slice(0, 2000).map((row, i) => { if (i < PICTURED || !row.still) return row; URL.revokeObjectURL(row.still); if (row.clip) URL.revokeObjectURL(row.clip); return { key: row.key, at: row.at, what: row.what }; }));
          if (loud.current && sound.current) chime(sound.current);
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') try { new Notification(card.name, { body: `${event.what}, ${event.at.toLocaleTimeString()}` }); } catch { /* Some phones allow notices only to installed apps; the sound and the list remain. */ }
        },
        onClip: event => change(rows => rows.map(row => row.key === keyOf(event) && row.still && event.clip ? { ...row, clip: URL.createObjectURL(event.clip), ending: event.clip.type.includes('mp4') ? 'mp4' : 'webm' } : row)),
      });
    } catch (error) {
      setOn(false);
      const refused = error instanceof DOMException && error.name === 'NotAllowedError';
      setState(refused ? 'The camera or window was not allowed, so nothing is watched.' : error instanceof DOMException && error.name === 'NotFoundError' ? 'No camera was found on this device.' : error instanceof Error ? error.message : 'The camera could not be opened.');
    }
  };
  const looksFor = [plan.want.join(', '), plan.areas?.length ? `in ${plan.areas.map(one => one.name).join(', ')}` : '', plan.lines?.length ? `crossing ${plan.lines.map(one => one.name).join(', ')}` : ''].filter(Boolean).join(' '), first = plan.source, other = first === 'camera' ? 'screen' as const : 'camera' as const, label = { camera: 'Watch with this camera', screen: 'Watch a window or tab' };
  const canShare = typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getDisplayMedia === 'function';
  const table = () => ['time,what', ...[...rows].reverse().map(row => `${clockName(row.at, true).replace(/^(\d+-\d+-\d+)-(\d+)-(\d+)-(\d+)$/, '$1 $2:$3:$4')},"${row.what.replace(/"/g, '""')}"`)].join('\r\n');
  return <li className="xv-camera">
    <figure hidden={!on}>
      <video ref={view} muted playsInline aria-label={`Live picture of ${card.name}`} />
      <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
        {plan.areas?.map(({ name, region: [x, y, w, h] }) => <rect key={name} x={x} y={y} width={w} height={h} />)}
        {plan.lines?.map(({ name, line: [x1, y1, x2, y2] }) => <line key={name} x1={x1} y1={y1} x2={x2} y2={y2} />)}
      </svg>
    </figure>
    <div>
      <Cctv size={18} aria-hidden="true" />
      <span><strong dir="auto">{card.name}</strong><small>Looks for: {looksFor}</small></span>
    </div>
    <p role="status">{state || 'Works while this page is open and the device is awake. The pictures stay on this device.'}</p>
    <div className="xv-camera-buttons">
      {on ? <button type="button" onClick={() => end.current?.()}>Stop</button> : [first, other].filter(source => source === 'camera' || canShare).map(source => <button key={source} type="button" onClick={() => void start(source)}>{label[source]}</button>)}
      <button type="button" aria-pressed={noisy} onClick={() => setNoisy(!noisy)}>{noisy ? <Volume2 size={15} aria-hidden="true" /> : <VolumeX size={15} aria-hidden="true" />} Sound {noisy ? 'on' : 'off'}</button>
      {!told && typeof Notification !== 'undefined' && Notification.permission !== 'denied' ? <button type="button" onClick={() => void Notification.requestPermission().then(answer => setTold(answer === 'granted'))}><Bell size={15} aria-hidden="true" /> Notify me</button> : null}
      {rows.length ? <button type="button" onClick={() => saveAs(table(), `${card.name}.csv`, 'text/csv')}><Download size={15} aria-hidden="true" /> List</button> : null}
    </div>
    {rows.length ? <ol aria-label="What was seen">{rows.slice(0, 200).map(row => <li key={row.key}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {row.still ? <img src={row.still} alt={row.what} /> : null}
      <span><strong>{row.what}</strong><small>{row.at.toLocaleString()}</small></span>
      {row.still ? <a href={row.still} download={`${card.name} ${clockName(row.at, true)}.jpg`}>Picture</a> : null}
      {row.clip ? <a href={row.clip} download={`${card.name} ${clockName(row.at, true)}.${row.ending}`}>Clip</a> : null}
      <a href={`mailto:?subject=${encodeURIComponent(`${card.name}: ${row.what}`)}&body=${encodeURIComponent(`${row.what}, seen ${row.at.toLocaleString()}.`)}`} aria-label={`Write an email about ${row.what}`}><Mail size={15} aria-hidden="true" /></a>
    </li>)}</ol> : null}
  </li>;
}
