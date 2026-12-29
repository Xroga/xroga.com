/**
 * Writes MP3 (MPEG-1 Layer III), since browsers write no MP3 themselves. Written for Xroga from the published standard,
 * ISO/IEC 11172-3; the numbers below are the standard's own code tables and window, whose patents have run out. Sound goes
 * in as blocks of two channels at 48 kHz and comes out as frames of a steady rate.
 */

/** The standard's code tables, row by row: every word is a leading 1 and then the code itself, in base 36. */
const CODES: Record<number, string> = {
  1: '3 9 5 8',
  2: '3 a 1t b 9 x z y 1s',
  3: '7 6 1t 9 5 x z y 1s',
  5: '3 a 1y 3p b 9 1w 3o 1z 1x 3r 75 3q 1t 3l 74',
  6: 'f b 11 3l e 6 j y l k 10 1t 1v z 1u 3k',
  7: '3 a 22 7n 7k ei b j 1z 3u 3p 77 23 10 3x 7l 7c ec 3w 3v 7m en ej ea 3r 3q 7d em eb sh 7a 78 ed sj si sg',
  8: '7 c 1y 7m 7g ed d 5 i 7k 7d 77 1z j 1x 7i 7b eb 7n 7l 7j el ei sk 7h 3p 7c ej sl sh ek 78 ec e9 1kx 1kw',
  9: 'f d 15 26 7j ef e c l 11 1y 7b n m 14 20 3s 79 27 12 21 3u 3p 75 3v 1z 3t 3q 78 e9 7i 3o 7a 76 ee e8',
  10: '3 a 22 7r f7 f2 ek sx b j 20 3w 7m et 7g 7b 23 21 3z 7p f4 tk er ee 3y 3x 7q f6 tq t3 eq sn 7o 7n f5 tr t7 t2 sp sj f3 eu tl t6 1lh 1lg sl 1kz 7i 7h ei sr sw sm 1l1 1kx eh 7c ef so sk 1l0 1ky 1kw',
  11: '7 c 16 48 82 f5 7p en d b k 22 80 7l 3v 7e 17 13 25 42 7y f3 7o 79 49 23 43 fv 7v sy 7g ed 83 81 7z fu f2 sw ef sl 7w 7u f4 sz sx 1lb so 1la 7i 3w 3t 7h em sp sk sh 7f 3o 7a ee sm sj si sg',
  12: 'p e 1c 4h 89 fb fa ey f d m 15 47 40 7u 7f 1d n 17 26 45 7y 3u 7b 29 16 27 24 42 7w 7i 79 4g 25 46 43 7m 7k 7d ed 88 41 7z 7x 7l el 78 ea 7v 3w 3v 7j 7e ef ec sh ez 7g 7c ek ee eb e9 sg',
  13: '3 l 26 45 82 fn fi uf fe tw 1ms 1mc 37n 370 6cr 6c3 b k 24 43 7z 7u fg f5 f3 ew tc t4 1lr 36r 36e 366 27 25 47 84 fv fl ul u9 f1 tk ta 1m0 1ln 36p 6cq 6c0 46 44 85 fx fs un uh u8 tn 1n0 1mg 1lx 1lm 36n 6c9 6by 83 40 fw ft v5 uj 1o2 1nf ty 1mx 1mf 36x 374 6d1 6c7 cns fu 7v fm v4 uk ue 1nh 1n8 1n1 1mi 37z 1lp 6dm 6cx co9 cnl fj fh um ui 1o3 1ni 1ne 1n3 1mt 383 37r 376 6d7 6cm co4 cnj ug f6 u0 1nj 1ng 1n9 38b 38a 386 37t 6dp 6dd 6cz coc 1eln 1elm ff 7o f2 to tz 1n2 1mw 387 37y 37h 372 6d2 6cl cny pas pao tx ex tl th 1m4 1mj 1me 6dt 37m 6do 6d5 com co5 cnm 1elj paj tf td tb 1mh 1m2 382 37s 6ds 373 6d6 con 6c5 cnq pay 1eli 2t5i 1md t5 t3 1ly 37q 37g 377 36s 6d3 6ca 6ci cnr paz pam pah 1ekn 1lu 1ls 1lo 36v 375 6dn 36m 6d0 cog co8 pbo pb0 paq 1ekx 1ekp 1ekl 371 1lh 36q 6dc 6d4 6cy coh cod cnz cnn cng pan 1ekq paf 1ekm 1ekj 6cw 36f 36c 6cn 6ck 6cj pbp cnp cnk 2t5j pal pai pae 2t4x 1ekk 1eki 368 367 6c1 cnv cnt cno pb1 cnf pap pak 1ekw 1eko b8jl 5m9t b8jk 1ekh',
  15: 'f s 1e 51 4v 98 ho h8 gp vv vg 1o7 1nv 1n5 396 6db t d 1c 2j 4u 4k 8t 8j 8a g6 fo ur u9 tl 1mj 1lw 1f 1d 1b 2g 4p 4i 8r 8g 88 g0 fm um u6 1n4 1mg 1lt 2l 2k 2h 4r 4n 8v 8n gt gc fv v1 ug ty 1mz 1ma 1lp 50 2e 4q 4o 8z 8p gv gf g8 ft ux ud tt 1mq 1m6 1ln 99 4l 4j 8y 8q 8k gr ga fy fk un u7 1ne 1mm 1m0 36u hp 4g 8s 8o 8i gs ge g1 fr uv uf tv 1mx 1mb 37q 36m h9 8l 8h gu go gb g2 vu uz uh u0 tm 1mo 1m4 1lh 36h gq 8b 89 gd g9 fz fs v0 ul ua tr 1mr 1m8 379 36s 36c g7 82 g3 fw fu fl uw uk ub 1nu 1mv 1me 1ly 36v 36f 367 vh fp fn fj uy uq u2 u1 ts 1mw 1mh 1m1 1lj 36j 6da 361 uu fe fc f9 ue u8 tw tn 1mu 1mf 1m2 1ll 36l 36a 363 6bv 1o6 uc f2 tz tu tq 1my 1mp 1m9 1lz 1lk 1lc 36e 365 6by 6br 1nf to tj ti te 1mn 1mc 1m5 1lr 378 36k 36b 366 360 6bt 6bn 397 1mk 1mi 1md 1m7 1m3 1ls 1li 36t 36g 369 364 6bz 6bu 35u 6bl 37r 1lx 1lu 1lq 1lo 1lg 1ld 36i 36d 368 362 35y 6bs 6bq 6bm 6bk',
  16: '3 l 26 8c ga fz vi v1 1po 1p1 1oq 3ci 3c1 3b7 6m0 ep b k 24 44 83 fy fp fj ur uj uc 1o7 3bd 1nv 3bj 7d 27 25 47 86 g3 fu vb uy 1pd ug 1of 1o5 1ny 3bl 3bi eo 8d 45 87 g5 g0 vm v7 uv 1pa 1os 3cs 3bo 3bb 6mb 6lp t6 gb 84 g4 g1 vn v9 1pv 1pg 1p7 3d4 3cm 3c2 6mj 6m6 6lm eh g2 7y fv fs va 1q1 1pp 3d5 1ou 3ct 3c8 6mo 6mc 6m2 czh sw vj fq fo v8 1q0 1pu 1pc 1ol 3cx 3ck 3c4 3bt 6m9 6lq d6z sq v6 fk uz uw 1ph 1p9 1p0 3d1 3co 6mv 6ml 6lw 6m4 pyx pys so ut us up 1pb 1p8 1ov 3d0 3cp 6nf 6mp 6mg 6m7 d7b d6x d6s sn 1p6 uk uh 1ot 1oj 3cw 3cl 6ne 6mu 6mi 6m8 d7j 6lj d6u 6lc 1l7 1or 1oh ub 1od 3cn 3c9 3c5 3bv 6mh d7r d7l d74 pyt pyq czb sk 3cj 1o8 1o6 1o3 3c3 3bz 6mk d7u d7q d7k d75 d6w d6q 6hr cz8 1l2 3be 3c0 3by 3bu 3bs 6md 6ma 6m5 6lo pyw czf d6r czc cz9 1fwg 1l0 d7v 3bn 3bm 3bk 6lu 6m3 d7i d77 d6y 1fwn pyr pyl pyk 2vsz py9 1ky 6m1 6lt 1nq 3az d7a d76 6li d6v d6t pya 1fwm pyf 2vsy pye cz6 1kw ek 7e 7b ej ei sx sr sp 1l9 1l8 1l6 1l3 1l1 1kz 1kx 77',
  24: 'v t 32 5s b6 li l4 14i 14a 23h 231 22x 225 1z9 3yg go u s 1h 2u 5j aq ai k8 k1 jq 11j 121 11b 10p 107 8a 33 1i 2x 5m 5g ao ag kd jz jm ja 11w 117 10n 1zx 42 5t 2v 5n 5i au al ac kc jw ji j6 11h 113 10l zz 40 b7 5k 5h av an ae a8 k2 js jg 128 11f 10y 10d 1zw 3y lj 5e ap am af aa k6 ju jk j8 11x 119 10t 109 zq 3w l5 aj ah ad a9 k7 jy jn jd 123 11m 110 10j 100 1zc 3u 14j ab a7 a5 k3 jv jo jf 129 11o 115 10q 10b 1zn 1vh 7l 14b k4 k0 jx jt jl je j5 ix 11c 10v 10e zw 1z6 1vd 7k 11r jr jp jj jh j9 j2 11p 11d 10x 10h 103 1zd 1vf 1v7 7f 23g jc jb j7 j3 120 11n 116 10w 10i 105 1zm 1vj 1v9 1v2 7e 230 122 iz iw is 11a 111 10r 10f 104 zr 1z5 1vb 1v4 1uy 7a 22w 11e 118 114 10z 10u 10k 10c zx zp 1z4 1vc 1v6 1v0 1uv 78 224 10s 10o 10m 10g 10a 101 zu 1z7 1vg 1va 1v5 1v1 1ux 1ut 76 3yh 108 106 102 zv zs zn 1vi 1ve 1v8 1v3 1uz 1uw 1uu 1us 74 8b 44 43 41 3z 3x 3v 3t 3r 3q 3o 7b 79 77 75 j',
};
/** First half of the standard's window, in 65536ths. */
const WINDOW = '0 -1 -1 -1 -1 -1 -1 -2 -2 -2 -2 -3 -3 -4 -4 -5 -5 -6 -7 -7 -8 -9 -a -b -d -e -g -h -j -l -o -q -t -v -z -12 -15 -19 -1d -1h -1m -1r -1w -21 -27 -2d -2j -2p -2w -33 -39 -3h -3o -3v -43 -4a -4h -4p -4w -53 -5a -5g -5m -5s 5x 62 66 69 6b 6c 6c 6b 68 65 5z 5s 5k 59 4x 4j 42 3j 2y 2b 1l t -2 -10 -20 -33 -49 -5h -6s -86 -9n -b5 -cr -ef -g5 -hx -jr -ln -nk -pj -rj -tk -vl -xm -zn -11o -13o -15m -17j -19e -1b6 -1cv -1eh -1fy -1hb -1ii -1jl -1kg -1l5 -1ln -1lx -1lz -1ls -1lb 1kl 1jk 1i8 1gl 1em 1cb 19o 16n 13a zk vf qy m2 gt b6 55 -19 -80 -f5 -mm -uf -12k -1b0 -1jq -1sq -21z -2bg -2l3 -2ux -34v -3ex -3p0 -3z5 -499 -4jb -4t9 -531 -5cn -5lz -5v1 -63q -6c1 -6jv -6r7 -6xy -743 -79k -7e9 -7i7 -7la -7ng -7on -7ou -7nz -7lz -7iu -7eg -78t -71v -6tk -6jw -68s -5w8 -5i6 52m 4lj 42w 3ip 2ww 29j 1kl u2 1y -rq -1my -2jo -3hx -4hm -5iq -6l8 -7p3 -8u7 -a0k -b84 -cgr -dqf -f12 -gcl -hox -j1y -kfm -ltt -n8g -onf -q2n -ri0 -sxd -uco -vrs -x6m -yl1 -zyx -11c6 -12op -140d -15b2 -16kq -17t6 -190d -1a66 -1bah -1cd8 -1deb -1edm -1fb2 -1g6l -1h04 -1hrj -1igu -1j3w -1jop -1k77 -1knb -1l10 -1lc9 -1ll2 -1lrc -1lv4 1lwe';
interface Table { side: number; bits: Uint8Array; code: Uint32Array }
let tables: Map<number, Table> | undefined;
function codeTables(): Map<number, Table> {
  if (tables) return tables;
  tables = new Map();
  for (const [id, text] of Object.entries(CODES)) {
    const words = text.split(' ').map(word => parseInt(word, 36)), bits = Uint8Array.from(words, word => 31 - Math.clz32(word));
    tables.set(Number(id), { side: Math.sqrt(words.length), bits, code: Uint32Array.from(words, (word, i) => word - 2 ** bits[i]!) });
  }
  return tables;
}
const QUAD_BITS = [1, 4, 4, 5, 4, 6, 5, 6, 4, 5, 5, 6, 5, 6, 6, 6], QUAD_CODES = [1, 5, 4, 5, 6, 5, 4, 4, 7, 3, 6, 0, 7, 2, 3, 1];
/** Extra bits for values of 15 and more, for the tables 16 to 31. */
const LONG = [1, 2, 3, 4, 6, 8, 10, 13, 4, 5, 6, 7, 8, 9, 11, 13];
const SMALL: readonly number[][] = [[], [1], [2, 3], [5, 6], [7, 8, 9], [7, 8, 9], [10, 11, 12], [10, 11, 12]];
const BANDS = [0, 4, 8, 12, 16, 20, 24, 30, 36, 42, 50, 60, 72, 88, 106, 128, 156, 190, 230, 276, 330, 384, 576];
const LENGTHS: readonly [number, number][] = [[0, 0], [0, 1], [0, 2], [0, 3], [3, 0], [1, 1], [1, 2], [1, 3], [2, 1], [2, 2], [2, 3], [3, 1], [3, 2], [3, 3], [4, 2], [4, 3]];
export const MP3_RATES = [32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
/** What the ear does not hear in silence, per band, as energy: least around 3 kHz. */
const SILENT = Float64Array.from({ length: 22 }, (_unused, b) => {
  const khz = Math.max(0.05, (BANDS[b]! + BANDS[b + 1]!) / 2 * 24 / 576), decibels = 3.64 * khz ** -0.8 - 6.5 * Math.exp(-0.6 * (khz - 3.3) ** 2) + 0.001 * khz ** 4;
  return 10 ** ((Math.min(60, decibels) - 100) / 10) * (BANDS[b + 1]! - BANDS[b]!);
});

class Bits {
  readonly bytes: number[] = [];
  private held = 0; private count = 0;
  put(value: number, size: number) { let left = size; while (left) { const take = Math.min(left, 8 - this.count); left -= take; this.held = this.held << take | (value >>> left & (1 << take) - 1); this.count += take; if (this.count === 8) { this.bytes.push(this.held); this.held = 0; this.count = 0; } } }
  get size() { return this.bytes.length * 8 + this.count; }
}

/** One channel's way from samples to 576 frequencies for each half frame. */
class Bank {
  private static window?: Float64Array; private static cosines?: Float64Array; private static turns?: Float64Array; private static slope?: Float64Array;
  private readonly past = new Float64Array(512); private readonly before = new Float64Array(576);
  constructor() {
    if (Bank.window) return;
    const half = WINDOW.split(' ').map(word => parseInt(word, 36)), whole = new Float64Array(512);
    for (let i = 0; i <= 256; i += 1) { whole[i] = half[i]! / 65536 / 32; if (i) whole[512 - i] = (i & 63 ? -1 : 1) * half[i]! / 65536 / 32; }
    Bank.window = whole;
    Bank.cosines = Float64Array.from({ length: 32 * 64 }, (_unused, i) => Math.cos((2 * (i >> 6) + 1) * ((i & 63) - 16) * Math.PI / 64));
    Bank.turns = Float64Array.from({ length: 18 * 36 }, (_unused, i) => { const k = Math.floor(i / 36), n = i % 36; return Math.sin(Math.PI / 36 * (n + 0.5)) * Math.cos(Math.PI / 72 * (2 * n + 19) * (2 * k + 1)) / 9; });
    Bank.slope = Float64Array.from([-0.6, -0.535, -0.33, -0.185, -0.095, -0.041, -0.0142, -0.0037]);
  }
  next(samples: Float32Array, from: number): Float64Array {
    const { past, before } = this, window = Bank.window!, cosines = Bank.cosines!, turns = Bank.turns!, now = new Float64Array(576), y = new Float64Array(64), out = new Float64Array(576);
    for (let slot = 0; slot < 18; slot += 1) {
      past.copyWithin(32, 0, 480);
      for (let i = 0; i < 32; i += 1) past[31 - i] = samples[from + slot * 32 + i] ?? 0;
      for (let i = 0; i < 64; i += 1) { let sum = 0; for (let j = i; j < 512; j += 64) sum += window[j]! * past[j]!; y[i] = sum; }
      for (let band = 0; band < 32; band += 1) { let sum = 0; for (let k = 0; k < 64; k += 1) sum += cosines[band * 64 + k]! * y[k]!; now[band * 18 + slot] = band & 1 && slot & 1 ? -sum : sum; }
    }
    for (let band = 0; band < 32; band += 1) for (let k = 0; k < 18; k += 1) {
      let sum = 0;
      for (let n = 0; n < 18; n += 1) sum += turns[k * 36 + n]! * before[band * 18 + n]! + turns[k * 36 + 18 + n]! * now[band * 18 + n]!;
      out[band * 18 + k] = sum;
    }
    before.set(now);
    // What leaks from one band into its neighbour is taken back.
    for (let edge = 18; edge < 576; edge += 18) for (let i = 0; i < 8; i += 1) {
      const c = Bank.slope![i]!, cs = 1 / Math.sqrt(1 + c * c), ca = c * cs, low = out[edge - 1 - i]!, high = out[edge + i]!;
      out[edge - 1 - i] = low * cs + high * ca; out[edge + i] = high * cs - low * ca;
    }
    return out;
  }
}

interface Coded { values: Int32Array; gain: number; factors: Uint8Array; sizes: number; big: number; ones: number; chosen: number[]; split: [number, number]; quad: 0 | 1; bits: number }

/** The cheapest table for a run of pairs, and what it costs. */
function cheapest(values: Int32Array, from: number, to: number): [number, number] {
  let most = 0;
  for (let i = from; i < to; i += 1) if (values[i]! > most) most = values[i]!;
  if (!most) return [0, 0];
  const list = most < 8 ? SMALL[most]! : most < 16 ? [13, 15] : [16 + LONG.findIndex((size, i) => i < 8 && 2 ** size > most - 15), 24 + LONG.slice(8).findIndex(size => 2 ** size > most - 15)], known = codeTables();
  let best: [number, number] = [0, Infinity];
  for (const id of list) {
    const table = known.get(id < 16 ? id : id < 24 ? 16 : 24)!, extra = id < 16 ? 0 : LONG[id - 16]!;
    let bits = 0;
    for (let i = from; i < to; i += 2) { const x = values[i]!, y = values[i + 1]!, a = x > 15 ? 15 : x, b = y > 15 ? 15 : y; bits += table.bits[a * table.side + b]! + (x ? 1 : 0) + (y ? 1 : 0); if (extra) bits += (a === 15 ? extra : 0) + (b === 15 ? extra : 0); }
    if (bits < best[1]) best = [id, bits];
  }
  return best;
}
function counted(values: Int32Array, gain: number, factors: Uint8Array): Coded {
  let end = 576;
  while (end > 0 && !values[end - 1]! && !values[end - 2]!) end -= 2;
  let ones = 0, big = end;
  while (big >= 4 && values[big - 1]! < 2 && values[big - 2]! < 2 && values[big - 3]! < 2 && values[big - 4]! < 2) { big -= 4; ones += 1; }
  let a = 0, b = 0;
  for (let i = big; i < big + ones * 4; i += 4) { const v = values[i]! * 8 + values[i + 1]! * 4 + values[i + 2]! * 2 + values[i + 3]!; a += QUAD_BITS[v]!; b += 4; for (let k = 0; k < 4; k += 1) if (values[i + k]) { a += 1; b += 1; } }
  // Three stretches, each with the table that suits it.
  let first = 0; while (first < 15 && BANDS[first + 1]! < big * 0.3) first += 1;
  let second = 0; while (second < 7 && first + second + 2 < 22 && BANDS[first + second + 2]! < big * 0.7) second += 1;
  const one = Math.min(big, BANDS[first + 1]!), two = Math.min(big, BANDS[Math.min(22, first + second + 2)]!), found = [cheapest(values, 0, one), cheapest(values, one, two), cheapest(values, two, big)];
  return { values, gain, factors, sizes: 0, big, ones, chosen: found.map(item => item[0]), split: [first, second], quad: b < a ? 1 : 0, bits: Math.min(a, b) + found.reduce((sum, item) => sum + item[1], 0) };
}

/** Whole numbers to the power of 4/3, as the player will read them back. */
const POWERS = Float64Array.from({ length: 8207 }, (_unused, i) => i ** (4 / 3));
/** As fine as the room allows: noise is put where the music covers it. */
function coded(lines: Float64Array, room: number, wanted: Float64Array): Coded {
  const strength = new Float64Array(576);
  let top = 0;
  for (let i = 0; i < 576; i += 1) { const size = Math.abs(lines[i]!); strength[i] = Math.sqrt(size * Math.sqrt(size)); if (size > top) top = size; }
  const factors = new Uint8Array(22), none = counted(new Int32Array(576), 210, new Uint8Array(22));
  if (top < 1e-7) return none;
  let best: Coded | undefined, least = Infinity, near = 0;
  for (let round = 0; round < 6; round += 1) {
    const low = Math.max(...factors.subarray(0, 11)), high = Math.max(...factors.subarray(11, 21)), sizes = LENGTHS.findIndex(([x, y]) => 2 ** x > low && 2 ** y > high);
    if (sizes < 0) break;
    const head = LENGTHS[sizes]![0] * 11 + LENGTHS[sizes]![1] * 10;
    const each = Float64Array.from(factors, factor => 2 ** (0.375 * factor));
    let most = 0;
    for (let b = 0; b < 22; b += 1) for (let i = BANDS[b]!; i < BANDS[b + 1]!; i += 1) if (strength[i]! * each[b]! > most) most = strength[i]! * each[b]!;
    const at = (gain: number): Coded | undefined => {
      const step = 2 ** (-0.1875 * (gain - 210));
      if (most * step > 8191) return;
      const values = new Int32Array(576);
      for (let b = 0; b < 22; b += 1) { const by = step * each[b]!; for (let i = BANDS[b]!, end = BANDS[b + 1]!; i < end; i += 1) values[i] = strength[i]! * by + 0.4054; }
      const one = counted(values, gain, factors);
      one.sizes = sizes; one.bits += head;
      return one.bits <= room && one.bits < 4096 ? one : undefined;
    };
    // Coarser than this, everything is nought; finer, a number no longer fits.
    let fine = Math.max(0, Math.ceil(210 + Math.log2(most / 8191) / 0.1875)), rough = 255, made: Coded | undefined;
    if (near) {
      // Little changes between two rounds, so the search goes on where the last one ended.
      made = at(near);
      if (made) for (let one = at(made.gain - 1); one; one = at(one.gain - 1)) made = one; else for (let gain = near + 1; gain < 256 && !made; gain += 1) made = at(gain);
    } else while (fine < rough) { const middle = (fine + rough) >> 1, one = at(middle); if (one) { made = one; rough = middle; } else fine = middle + 1; }
    made ??= at(255);
    near = made?.gain ?? 0;
    if (!made) break;
    const over: number[] = [];
    let worst = 0;
    for (let b = 0; b < 22; b += 1) {
      const by = 2 ** (0.25 * (made.gain - 210) - 0.5 * factors[b]!);
      let noise = 0;
      for (let i = BANDS[b]!; i < BANDS[b + 1]!; i += 1) noise += (Math.abs(lines[i]!) - POWERS[made.values[i]!]! * by) ** 2;
      const share = noise / wanted[b]!;
      if (share > 1) { worst += Math.log(share); if (b < 21) over.push(b); }
    }
    if (worst < least) { least = worst; best = { ...made, factors: factors.slice() }; }
    if (!over.length || over.length === 21) break;
    for (const b of over) factors[b]! += 1;
    if (factors.some((value, b) => value > (b < 11 ? 15 : 7))) break;
  }
  return best ?? none;
}

export interface Mp3 { push(block: readonly Float32Array[]): Uint8Array<ArrayBuffer>; end(): Uint8Array<ArrayBuffer> }
export function mp3Writer(kilobits: number): Mp3 {
  const rate = MP3_RATES.find(one => one >= kilobits) ?? 320, index = MP3_RATES.indexOf(rate) + 1, size = rate * 3, banks = [new Bank(), new Bank()];
  let kept = [new Float32Array(0), new Float32Array(0)];
  const frame = (left: Float32Array, right: Float32Array, from: number): number[] => {
    const halves = [0, 1].map(half => [left, right].map((samples, c) => banks[c]!.next(samples, from + half * 576)));
    // Two sides that say much the same are written as what they share and how they differ.
    let shared = 1e-12, apart = 1e-12;
    for (const [l, r] of halves) for (let i = 0; i < 576; i += 1) { shared += (l![i]! + r![i]!) ** 2; apart += (l![i]! - r![i]!) ** 2; }
    const joint = Math.min(shared, apart) < 0.35 * Math.max(shared, apart);
    if (joint) for (const [l, r] of halves) for (let i = 0; i < 576; i += 1) { const a = l![i]!, b = r![i]!; l![i] = (a + b) * Math.SQRT1_2; r![i] = (a - b) * Math.SQRT1_2; }
    const wanted = halves.map(half => half.map(lines => {
      const energy = Float64Array.from({ length: 22 }, (_unused, b) => { let sum = 0; for (let i = BANDS[b]!; i < BANDS[b + 1]!; i += 1) sum += lines[i]! ** 2; return sum; });
      return energy.map((value, b) => Math.max(SILENT[b]!, value * 10 ** -(b < 6 ? 2.1 : b < 14 ? 1.75 : 1.25), (energy[b - 1] ?? 0) * 10 ** -2.6, (energy[b + 1] ?? 0) * 10 ** -3.4));
    }));
    // The half and side with more to say gets more of the frame.
    const need = halves.flatMap((half, h) => half.map((lines, c) => { let bits = 60; for (let b = 0; b < 22; b += 1) { let sum = 0; for (let i = BANDS[b]!; i < BANDS[b + 1]!; i += 1) sum += lines[i]! ** 2; bits += (BANDS[b + 1]! - BANDS[b]!) * Math.max(0, 0.5 * Math.log2(sum / wanted[h]![c]![b]! + 1e-9)); } return bits; }));
    const out = new Bits(), body = new Bits(), parts: Coded[][] = [[], []];
    let left_ = (size - 36) * 8, rest = need.reduce((sum, value) => sum + value, 0);
    for (let half = 0; half < 2; half += 1) for (let c = 0; c < 2; c += 1) { const own = need[half * 2 + c]!, one = coded(halves[half]![c]!, Math.floor(left_ * own / rest), wanted[half]![c]!); parts[half]!.push(one); left_ -= one.bits; rest -= own; }
    out.put(0xfffb, 16); out.put(index, 4); out.put(1, 2); out.put(0, 2); out.put(joint ? 1 : 0, 2); out.put(joint ? 2 : 0, 2); out.put(4, 4);
    out.put(0, 9); out.put(0, 3); out.put(0, 8);
    parts.forEach((half, h) => half.forEach((one, c) => {
      out.put(one.bits, 12); out.put(one.big >> 1, 9); out.put(one.gain, 8); out.put(one.sizes, 4); out.put(0, 1); one.chosen.forEach(id => out.put(id, 5)); out.put(one.split[0], 4); out.put(one.split[1], 3); out.put(0, 2); out.put(one.quad, 1);
      const [low, high] = LENGTHS[one.sizes]!, lines = halves[h]![c]!, known = codeTables(), begins = body.size;
      for (let b = 0; b < 21; b += 1) body.put(one.factors[b]!, b < 11 ? low : high);
      const first = BANDS[one.split[0] + 1]!, second = BANDS[Math.min(22, one.split[0] + one.split[1] + 2)]!;
      for (let i = 0; i < one.big; i += 2) {
        const id = one.chosen[i < first ? 0 : i < second ? 1 : 2]!;
        if (!id) continue;
        const table = known.get(id < 16 ? id : id < 24 ? 16 : 24)!, extra = id < 16 ? 0 : LONG[id - 16]!, x = one.values[i]!, y = one.values[i + 1]!, at = Math.min(15, x) * table.side + Math.min(15, y);
        body.put(table.code[at]!, table.bits[at]!);
        if (extra && x > 14) body.put(x - 15, extra);
        if (x) body.put(lines[i]! < 0 ? 1 : 0, 1);
        if (extra && y > 14) body.put(y - 15, extra);
        if (y) body.put(lines[i + 1]! < 0 ? 1 : 0, 1);
      }
      for (let i = one.big; i < one.big + one.ones * 4; i += 4) {
        const v = one.values[i]! * 8 + one.values[i + 1]! * 4 + one.values[i + 2]! * 2 + one.values[i + 3]!;
        if (one.quad) body.put(15 - v, 4); else body.put(QUAD_CODES[v]!, QUAD_BITS[v]!);
        for (let k = 0; k < 4; k += 1) if (one.values[i + k]) body.put(lines[i + k]! < 0 ? 1 : 0, 1);
      }
      if (body.size - begins !== one.bits) throw new Error('The MP3 could not be written.');
    }));
    if (body.size % 8) body.put(0, 8 - body.size % 8);
    const bytes = [...out.bytes, ...body.bytes];
    while (bytes.length < size) bytes.push(0);
    return bytes;
  };
  const push = (block: readonly Float32Array[]) => {
    kept = kept.map((old, c) => { const joined = new Float32Array(old.length + block[c]!.length); joined.set(old); joined.set(block[c]!, old.length); return joined; });
    const count = Math.floor(kept[0]!.length / 1152), out = new Uint8Array(count * size);
    for (let i = 0; i < count; i += 1) out.set(frame(kept[0]!, kept[1]!, i * 1152), i * size);
    kept = kept.map(samples => samples.slice(count * 1152));
    return out;
  };
  // A player hears each moment a little over one frame late, so the end is pushed out with silence.
  return { push, end: () => push([0, 1].map(() => new Float32Array(2304 + (1152 - kept[0]!.length % 1152) % 1152))) };
}

/** Title, artist and cover at the start of the file (ID3 version 2.3). */
export function mp3Tags(tags: { title?: string; artist?: string; album?: string; comment?: string }, cover?: { type: string; bytes: Uint8Array }): Uint8Array<ArrayBuffer> {
  const frames: number[] = [], add = (id: string, body: number[]) => { frames.push(...[...id].map(sign => sign.charCodeAt(0)), body.length >>> 24, body.length >>> 16 & 255, body.length >>> 8 & 255, body.length & 255, 0, 0); for (const byte of body) frames.push(byte); };
  const wide = (text: string) => [0xff, 0xfe, ...[...text].join('').split('').flatMap(sign => [sign.charCodeAt(0) & 255, sign.charCodeAt(0) >> 8])];
  if (tags.title) add('TIT2', [1, ...wide(tags.title)]);
  if (tags.artist) add('TPE1', [1, ...wide(tags.artist)]);
  if (tags.album) add('TALB', [1, ...wide(tags.album)]);
  if (tags.comment) add('COMM', [1, 101, 110, 103, 0xff, 0xfe, 0, 0, ...wide(tags.comment)]);
  if (cover) add('APIC', [0, ...[...cover.type].map(sign => sign.charCodeAt(0)), 0, 3, 0, ...cover.bytes]);
  if (!frames.length) return new Uint8Array(0);
  return Uint8Array.from([0x49, 0x44, 0x33, 3, 0, 0, frames.length >>> 21 & 127, frames.length >>> 14 & 127, frames.length >>> 7 & 127, frames.length & 127, ...frames]);
}
