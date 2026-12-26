/**
 * What a game needs, worked out from the request: a roadmap every game is planned against, plus the guides for its
 * genre and the parts it leans on. Only a request for a game gets any of this.
 */
import { GAME_GUIDES } from './gameGuides.js';
import { MOTION_RULES } from './motionGuides.js';

const GAME = /\b(?:game|games|gameplay|shooter|fps|rpg|platformer|roguelike|racer|racing game|tower[ -]defen[cs]e|open[ -]world|sandbox game|playable|arcade|roblox|minecraft|chess|sudoku|tetris)\b|گیم|गेम/i;

/* [guide, words in a request that call for it] */
const GENRES: [string, RegExp][] = [
  ['card-game', /\b(card|deck[ -]?build|solitaire|poker|tcg|uno|rummy)/i],
  ['fps-shooter', /\b(fps|shooter|shooting|first[ -]person|gun|sniper|call of duty|counter[ -]?strike|zombie)/i],
  ['platformer', /\b(platformer|jump(ing)? game|side[ -]scroll|mario|metroidvania|endless runner)/i],
  ['puzzle', /\b(puzzle|match[ -]?3|sokoban|sudoku|tetris|maze|chess|riddle|word game)/i],
  ['roguelike', /\b(rogue|dungeon crawl|permadeath|hades)/i],
  ['rpg', /\b(rpg|role[ -]playing|quest|story[ -]?line|open[ -]world|adventure|boss fight|gta|souls)/i],
  ['survival-crafting', /\b(surviv|craft|minecraft|sandbox|base build|farming)/i],
  ['tower-defense', /\b(tower[ -]defen[cs]e|strategy|rts|waves of)/i],
  ['visual-novel', /\b(visual novel|dating sim|interactive story|choices matter)/i],
];
const PARTS: [string, RegExp][] = [
  ['game-ai', /\b(enem|npc|bot|opponent|boss|police|traffic|computer player|zombie|monster)/i],
  ['ai-behavior-trees-utility-ai', /\b(behaviou?r tree|utility ai|smart (npc|enem))/i],
  ['camera-systems', /\b(camera|third[ -]person|first[ -]person|top[ -]down|chase|open[ -]world|racing)/i],
  ['physics-tuning', /\b(physics|racing|car|vehicle|bike|ball|flight|flying|ragdoll|collision)/i],
  ['level-design', /\b(level|stage|map|world|track|dungeon|city)/i],
  ['procedural-gen', /\b(procedural|random|infinite|endless|open[ -]world|terrain|seed)/i],
  ['dialogue-systems', /\b(dialog|story|conversation|talk|narrat|character)/i],
  ['save-systems', /\b(save|progress|inventory|campaign|unlock)/i],
  ['shader-programming', /\b(shader|water|fire|glow|realistic|graphics|effects|vfx)/i],
  ['input-systems', /\b(controller|gamepad|joystick|touch|mobile|phone)/i],
  ['performance-optimization', /\b(open[ -]world|thousands|huge|massive|performance|lag|smooth)/i],
  ['audio-design', /\b(sound|music|audio|voice)/i],
];

export const wantsGame = (request: string): boolean => GAME.test(request);

export const GAME_ROADMAP = `## game roadmap
This is a game. Work out from the request what kind it is and what its best examples do, then build that, not a toy stand-in: a real world or board with detail everywhere the player looks (never a flat plane with plain boxes), characters and objects with shape and movement of their own, a clear goal with rising difficulty and something to win or lose, controls for keyboard, mouse and touch, a camera that helps, feedback on every action (animation, particles, shake, sound), music or ambience, a heads-up display, start, pause, win and lose screens with restart, and settings or progress that are saved when the game is long. Split it into focused modules. Plan the steps in the order that gives something playable early and then deepens it, and leave no step as a placeholder.`;

const MOTION = /\b(?:video|film|movie|trailer|teaser|promo|advert|commercial|motion graphics?|animat(?:ed?|ion)|explainer|launch page|landing page|3d (?:web)?site|scroll(?:ing)? (?:story|effect|animation))\b|ویڈیو|वीडियो/i;
/** Direction rules for films and moving pages; '' for games, which have their own, and for everything still. */
export function motionGuidance(request: string): string {
  const asked = request.slice(0, 4_000);
  if (wantsGame(asked) || !MOTION.test(asked)) return '';
  return `## motion direction\nWritten for product films; a website follows the same eye. Do it with what you write here. The person's brief wins over any rule below, and rules that need a tool you do not have are skipped.\n\n${MOTION_RULES}`;
}

/** The roadmap and at most one genre guide and three part guides; '' when the request is not for a game. */
export function gameGuidance(request: string): string {
  const asked = request.slice(0, 4_000);
  if (!wantsGame(asked)) return '';
  const chosen = (list: [string, RegExp][], most: number) => list.filter(([, words]) => words.test(asked)).slice(0, most).map(([name]) => name);
  const parts = chosen(PARTS, 2);
  const names = [...chosen(GENRES, 1), 'game-feel', ...parts];
  return `${GAME_ROADMAP}\n\nThe guides below are design knowledge; where one says to run tests or report numbers that you cannot, build it correctly and move on.\n\n${names.map((name) => `## guide: ${name}\n${GAME_GUIDES[name]}`).join('\n\n')}`;
}
