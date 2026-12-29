'use client';

import { Box, Camera as CameraIcon, Clapperboard, Download, Eye, EyeOff, Maximize2, Minus, Pause, Play, Plus, RotateCcw, Ungroup } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { ShownModel } from '@/lib/model3d/seen';
import { planIn, shapeFor } from '@/lib/model3d/shapes';
import { lengthOf, to3mfFile, toGlbFile, toObjFile, toStlFile, toUsdzFile } from '@/lib/model3d/shapeFiles';
import { filmFile, filmOf, momentOf, pictureOf } from '@/lib/model3d/film';
import { FRONT, openView, type Camera, type ModelView } from '@/lib/model3d/view';
import styles from './modelCard.module.css';

type Size = 'hd' | '4k' | '8k';
const PICTURES: Record<Size, { width: number; height: number }> = { hd: { width: 2400, height: 1800 }, '4k': { width: 3840, height: 2880 }, '8k': { width: 7680, height: 5760 } };
const FILMS: Record<Size, [number, number]> = { hd: [1920, 1080], '4k': [3840, 2160], '8k': [3840, 2160] };
/** iPhones and iPads stand a model in the room themselves when a link offers it this way. */
const standsInRoom = () => typeof document !== 'undefined' && Boolean(document.createElement('a').relList?.supports?.('ar'));
function standInRoom(file: Uint8Array) {
  const link = document.createElement('a'), url = URL.createObjectURL(new Blob([file as BlobPart], { type: 'model/vnd.usdz+zip' }));
  // It is taken for such a link only with a picture inside.
  link.rel = 'ar'; link.href = url; link.download = 'model.usdz'; link.appendChild(document.createElement('img')); link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
const long = (mm: number) => (mm >= 1000 ? `${+(mm / 1000).toFixed(2)} m` : mm >= 100 ? `${+(mm / 10).toFixed(1)} cm` : `${+mm.toFixed(1)} mm`);
const safe = (name: string) => name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').trim().slice(0, 60) || 'model';

function save(blob: Blob, name: string) {
  const link = document.createElement('a'), url = URL.createObjectURL(blob);
  link.href = url; link.download = name; document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** A model written in an answer: seen from every side, taken apart, moving, and saved for print, other programs or as a film. */
export default function ModelCard({ code }: { code: string }) {
  const plan = useMemo(() => planIn(code), [code]);
  const [model, setModel] = useState<ShownModel>();
  const [problem, setProblem] = useState('');
  useEffect(() => {
    let current = true;
    setProblem('');
    if (!plan) {
      // A plan still being written is not a fault. One that stops growing without an end is.
      const wait = setTimeout(() => { if (current) setProblem('The description of this model is not complete. Ask for it again.'); }, 20_000);
      return () => { current = false; clearTimeout(wait); };
    }
    setModel(undefined);
    shapeFor(code).then((made) => { if (current) setModel(made); }, (error: Error) => { if (current) setProblem(`This model could not be made: ${error.message}`); });
    return () => { current = false; };
  }, [code, plan]);
  if (problem) return <div className={styles.card} role="alert"><p className={styles.waiting}>{problem}</p></div>;
  if (!model || !plan) return <div className={styles.card}><p className={styles.waiting} role="status"><Box size={18} aria-hidden="true" /> {plan ? 'Making the 3D model' : 'Writing the 3D model'}</p></div>;
  return <Model key={code} code={code} model={model} plan={plan} />;
}

function Model({ code, model, plan }: { code: string; model: ShownModel; plan: Record<string, unknown> }) {
  const frame = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), view = useRef<ModelView>(), camera = useRef<Camera>({ ...FRONT }), clock = useRef(0);
  const hasFilm = Boolean(plan.film), film = useMemo(() => filmOf(plan, lengthOf(model)), [model, plan]), lasts = hasFilm ? film.seconds : lengthOf(model);
  const [playing, setPlaying] = useState(false), [apart, setApart] = useState(false), [hidden, setHidden] = useState<ReadonlySet<string>>(new Set()), [marked, setMarked] = useState<string>();
  const [size, setSize] = useState<Size>('hd'), [busy, setBusy] = useState(''), [note, setNote] = useState(''), [blocked, setBlocked] = useState(false), work = useRef<AbortController>();
  // While the film plays the camera is the film's; at rest it is the person's.
  const scene = useRef({ playing, apart, hidden, marked }); scene.current = { playing, apart, hidden, marked };
  const shift = useRef(0), pending = useRef(0);
  const paint = useCallback(() => {
    pending.current = 0;
    const s = scene.current, moment = s.playing && hasFilm ? momentOf(film, clock.current % film.seconds) : undefined;
    view.current?.draw(moment?.camera ?? camera.current, { time: clock.current, apart: moment?.apart ?? shift.current, hidden: s.hidden, marked: s.marked });
  }, [film, hasFilm]);
  const ask = useCallback(() => { if (!pending.current) pending.current = requestAnimationFrame(paint); }, [paint]);

  useEffect(() => {
    const surface = canvas.current, box = frame.current;
    if (!surface || !box) return;
    let opened = false;
    const fit = () => { const { width, height } = box.getBoundingClientRect(), sharp = Math.min(2, window.devicePixelRatio || 1); if (!width || !view.current) return; view.current.size(width * sharp, height * sharp); paint(); };
    const open = () => { if (opened) return; opened = true; view.current = openView(surface, model, ask); if (!view.current) setBlocked(true); else fit(); };
    // Models away from what is looked at hold no graphics memory: a long chat full of them stays light on a phone.
    const shut = (keep: boolean) => { opened = false; view.current?.free(keep); view.current = undefined; };
    const near = new IntersectionObserver((entries) => { if (entries.at(-1)?.isIntersecting) open(); else shut(true); }, { rootMargin: '400px' });
    near.observe(box);
    const grow = new ResizeObserver(fit); grow.observe(box);
    const back = (event: Event) => { event.preventDefault(); }, again = () => { opened = false; open(); };
    surface.addEventListener('webglcontextlost', back); surface.addEventListener('webglcontextrestored', again);
    return () => { near.disconnect(); grow.disconnect(); cancelAnimationFrame(pending.current); pending.current = 0; surface.removeEventListener('webglcontextlost', back); surface.removeEventListener('webglcontextrestored', again); shut(surface.isConnected); };
  }, [model, ask, paint]);
  useEffect(() => () => work.current?.abort(), []);
  useEffect(() => { ask(); }, [ask, hidden, marked]);
  useEffect(() => {
    if (!playing) return;
    let id = 0, before = performance.now();
    const step = (now: number) => { clock.current += Math.min(0.1, (now - before) / 1000); before = now; paint(); id = requestAnimationFrame(step); };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [playing, paint]);
  useEffect(() => {
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches, from = shift.current, to = apart ? 1 : 0, start = performance.now(); let id = 0;
    if (from === to) return;
    const step = (now: number) => { const t = still ? 1 : Math.min(1, (now - start) / 450); shift.current = from + (to - from) * t * (2 - t); paint(); if (t < 1) id = requestAnimationFrame(step); };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [apart, paint]);

  const fingers = useRef(new Map<number, { x: number; y: number }>()), moved = useRef(0);
  const zoom = useCallback((by: number) => { camera.current = { ...camera.current, zoom: Math.min(12, Math.max(0.3, camera.current.zoom * by)) }; ask(); }, [ask]);
  const down = (event: PointerEvent<HTMLCanvasElement>) => { event.currentTarget.setPointerCapture(event.pointerId); fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY }); moved.current = 0; if (playing && hasFilm) { camera.current = momentOf(film, clock.current % film.seconds).camera; setPlaying(false); } };
  const drag = (event: PointerEvent<HTMLCanvasElement>) => {
    const was = fingers.current.get(event.pointerId); if (!was) return;
    const dx = event.clientX - was.x, dy = event.clientY - was.y, c = camera.current, { height } = event.currentTarget.getBoundingClientRect(); moved.current += Math.abs(dx) + Math.abs(dy);
    const slide = () => { const t = (c.turn * Math.PI) / 180, k = 0.55 / height / c.zoom; camera.current = { ...c, aim: [c.aim[0] - Math.cos(t) * dx * k, c.aim[1] - Math.sin(t) * dx * k, c.aim[2] + dy * k] }; };
    if (fingers.current.size === 2) {
      const other = [...fingers.current].find(([id]) => id !== event.pointerId)![1], before = Math.hypot(was.x - other.x, was.y - other.y) || 1; slide(); fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY }); zoom(Math.hypot(event.clientX - other.x, event.clientY - other.y) / before); return;
    }
    if (event.shiftKey || event.buttons === 2 || event.buttons === 4) slide(); else camera.current = { ...c, turn: c.turn - dx * 0.45, height: Math.min(89, Math.max(-20, c.height + dy * 0.35)) };
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY }); ask();
  };
  const up = (event: PointerEvent<HTMLCanvasElement>) => {
    fingers.current.delete(event.pointerId);
    if (moved.current > 5 || event.type === 'pointercancel') return;
    const box = event.currentTarget.getBoundingClientRect(), part = view.current?.partAt((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height, camera.current, { time: clock.current, apart: shift.current, hidden });
    setMarked((now) => (now === part ? undefined : part));
  };
  // The page keeps its own scrolling; with Ctrl, or two fingers on a pad, the wheel comes closer.
  useEffect(() => { const surface = canvas.current; if (!surface) return; const wheel = (event: WheelEvent) => { if (!event.ctrlKey && !event.metaKey) return; event.preventDefault(); zoom(Math.exp(-event.deltaY * 0.004)); }; surface.addEventListener('wheel', wheel, { passive: false }); return () => surface.removeEventListener('wheel', wheel); }, [zoom]);
  const key = (event: KeyboardEvent<HTMLCanvasElement>) => {
    const c = camera.current, way = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, 6], ArrowDown: [0, -6] }[event.key];
    if (way) camera.current = { ...c, turn: c.turn + way[0]!, height: Math.min(89, Math.max(-20, c.height + way[1]!)) }; else if (event.key === '+' || event.key === '=') return zoom(1.15); else if (event.key === '-') return zoom(1 / 1.15); else if (event.key === ' ' && lasts) setPlaying((now) => !now); else return;
    event.preventDefault(); ask();
  };

  const name = safe(typeof plan.name === 'string' ? plan.name : model.name);
  const run = async (what: string, job: (signal: AbortSignal) => Promise<[Blob, string]>) => {
    const own = work.current = new AbortController(); setNote(''); setBusy(what);
    try { const [blob, file] = await job(own.signal); if (!own.signal.aborted) save(blob, file); } catch (error) { if (!own.signal.aborted) setNote(error instanceof Error ? `${error.message}.`.replace('..', '.') : 'That file could not be made.'); }
    if (work.current === own) { work.current = undefined; setBusy(''); }
  };
  const written = (make: (from: ShownModel) => Uint8Array, end: string, type: string) => () => void run(`Writing the ${end.toUpperCase()} file`, async () => [new Blob([make({ ...model, parts: model.parts.filter((part) => !hidden.has(part.id)) }) as BlobPart], { type }), `${name}.${end}`]);
  const filmed = (width: number, height: number) => () => void run('Drawing the film', async (signal) => { const blob = await filmFile(model, film, { plan: code, width, height, hidden, signal, onShare: (share) => setBusy(`Drawing the film, ${Math.round(share * 100)}%`) }); return [blob, `${name}.${blob.type.includes('mp4') ? 'mp4' : 'webm'}`]; });
  const textured = model.parts.some((part) => part.picture), solid = model.volume > 0;
  const files: Array<[label: string, hint: string, act: () => void]> = [
    ...(textured ? [] : [['GLB', 'Blender, games, websites, AR', written(toGlbFile, 'glb', 'model/gltf-binary')], ['USDZ', 'iPhone, iPad and Apple programs, AR', written(toUsdzFile, 'usdz', 'model/vnd.usdz+zip')]] as Array<[string, string, () => void]>),
    ['STL', '3D printing', written(toStlFile, 'stl', 'model/stl')], ['3MF', '3D printing with colours', written(to3mfFile, '3mf', 'model/3mf')], ['OBJ', 'Most 3D programs', written(toObjFile, 'obj', 'model/obj')],
  ];
  return <figure className={styles.card} aria-label={`3D model: ${name}`}>
    <div className={styles.stage} ref={frame}>
      {blocked ? <p className={styles.waiting}>This browser does not show 3D graphics. The files below still work.</p>
        : <canvas ref={canvas} tabIndex={0} role="img" aria-label={`${name}, a 3D model. Drag or use the arrow keys to turn it, plus and minus to zoom.`} onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={up} onKeyDown={key} onContextMenu={(event) => event.preventDefault()} />}
      <div className={styles.tools}>
        {lasts ? <button type="button" onClick={() => setPlaying((now) => !now)} aria-label={playing ? 'Pause' : 'Play'} title={playing ? 'Pause' : hasFilm ? 'Play the film' : 'Play the movement'}>{playing ? <Pause /> : <Play />}</button> : null}
        {model.parts.length > 1 ? <button type="button" aria-pressed={apart} onClick={() => setApart((now) => !now)} aria-label="Take apart" title="Take apart"><Ungroup /></button> : null}
        <button type="button" onClick={() => zoom(1.25)} aria-label="Closer" title="Closer"><Plus /></button>
        <button type="button" onClick={() => zoom(0.8)} aria-label="Farther" title="Farther"><Minus /></button>
        <button type="button" onClick={() => { camera.current = { ...FRONT }; clock.current = 0; setPlaying(false); setMarked(undefined); setHidden(new Set()); ask(); }} aria-label="Start view" title="Start view"><RotateCcw /></button>
        <button type="button" onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void frame.current?.requestFullscreen?.().catch(() => undefined); }} aria-label="Full screen" title="Full screen"><Maximize2 /></button>
      </div>
      {marked ? <p className={styles.mark} dir="auto">{marked}{(() => { const part = model.parts.find((one) => one.id === marked); return part ? ` · ${part.hi.map((v, k) => long(v - part.lo[k]!)).join(' × ')}` : ''; })()}</p> : null}
    </div>
    <figcaption>
      <strong dir="auto">{name}</strong>
      <span>{model.size.map(long).join(' × ')}{solid ? ` · ${model.volume >= 100 ? Math.round(model.volume) : +model.volume.toFixed(1)} cm³` : ''} · {model.parts.length} {model.parts.length === 1 ? 'part' : 'parts'}</span>
    </figcaption>
    <div className={styles.files}>
      {!textured && standsInRoom() ? <button type="button" disabled={Boolean(busy)} onClick={() => { setNote(''); try { standInRoom(toUsdzFile({ ...model, parts: model.parts.filter((part) => !hidden.has(part.id)) })); } catch { setNote('This model could not be shown in your room.'); } }} title="See it in its real size through the camera"><Box aria-hidden="true" /> In your room</button> : null}
      {files.map(([label, hint, act]) => <button key={label} type="button" disabled={Boolean(busy)} onClick={act} title={hint}><Download aria-hidden="true" /> {label}</button>)}
      <button type="button" disabled={Boolean(busy)} onClick={() => void run('Drawing the picture', async () => [await pictureOf(model, camera.current, { ...PICTURES[size], background: film.background, time: clock.current, apart: shift.current, hidden }), `${name}.png`])} title={`This view, ${PICTURES[size].width} × ${PICTURES[size].height}`}><CameraIcon aria-hidden="true" /> Picture</button>
      <button type="button" disabled={Boolean(busy)} onClick={filmed(FILMS[size][0], FILMS[size][1])} title={`${hasFilm ? 'The film' : 'A turn around the model'}, ${Math.round(film.seconds)} seconds, ${FILMS[size].join(' × ')}`}><Clapperboard aria-hidden="true" /> Video</button>
      <button type="button" disabled={Boolean(busy)} onClick={filmed(FILMS[size][1], FILMS[size][0])} title={`The same, upright for phones, ${FILMS[size][1]} × ${FILMS[size][0]}`}><Clapperboard aria-hidden="true" /> Upright video</button>
      <select aria-label="Size of pictures and videos" value={size} disabled={Boolean(busy)} onChange={(event) => setSize(event.target.value as Size)}><option value="hd">Full HD</option><option value="4k">4K</option><option value="8k">8K picture, 4K video</option></select>
    </div>
    <p className={styles.status} role="status">{busy ? <>{busy} <button type="button" onClick={() => { work.current?.abort(); setBusy(''); }}>Stop</button></> : note}</p>
    {model.parts.length > 1 ? <details><summary>Parts</summary><ul className={styles.parts}>{model.parts.map((part) => <li key={part.id}>
      <button type="button" aria-pressed={!hidden.has(part.id)} aria-label={`${hidden.has(part.id) ? 'Show' : 'Hide'} ${part.id}`} onClick={() => setHidden((now) => { const next = new Set(now); if (!next.delete(part.id)) next.add(part.id); return next; })}>{hidden.has(part.id) ? <EyeOff /> : <Eye />}</button>
      <button type="button" className={styles.name} aria-pressed={marked === part.id} onClick={() => setMarked((now) => (now === part.id ? undefined : part.id))} dir="auto"><i style={{ background: part.color }} aria-hidden="true" />{part.id}</button>
    </li>)}</ul></details> : null}
    {model.notes.length ? <details open><summary>Not as asked</summary><ul className={styles.notes}>{model.notes.map((one) => <li key={one} dir="auto">{one}</li>)}</ul></details> : null}
  </figure>;
}
