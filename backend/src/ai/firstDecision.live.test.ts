/**
 * Live check of who gets a message, with the real model and the real first instruction. Skipped unless XROGA_LIVE_DECISIONS=1 and
 * ZURELAY_API_KEY are set (about a tenth of a cent). Prompts are as people write them, on many subjects and in several languages.
 *   XROGA_LIVE_DECISIONS=1 npx tsx --test src/ai/firstDecision.live.test.ts
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { HAND_ON_RULE } from './pipeline.js';
import { makeFilesRule } from './videoInspectionSkill.js';

const film = [{ role: 'user', content: 'generate a motion graphic 60 sec video of animal zoo' }, { role: 'assistant', content: '(Xroga built this earlier in this chat for the request “zoo film”, as the files index.html, script.js, styles.css)' }];
const cases: Array<[string, RegExp, Array<{ role: string; content: string }>?]> = [
  ['generate a motion graphic 60 sec video of animal zoo with real animals lookups and camera movement and detailing', /^\[\[more:build new/],
  ['create a realistic cinematic video of a dragon flying over mountains that I can post on youtube', /^\[\[more:build new/],
  ['make a 20 second apple style ad for my perfume', /^\[\[more:build new/],
  ['mujhe ek 30 second ki video chahiye pahadon aur barf ki, asli footage, halki music ke saath', /^\[\[more:build new/],
  ['find real stock clips of waves and cut them into a 15 second video', /^\[\[more:build new/],
  ['make a 3D realistic dragon model', /^\[\[more:(build new|computer)/, film],
  ['use my computer and make a 3D realistic dragon in Blender', /^\[\[more:computer/, film],
  ['build an endless runner game with a skateboarder', /^\[\[more:build new/, film],
  ['make the animals in it bigger', /^\[\[more:build earlier/, film],
  ['gold price in Dubai today', /^\[\[more:search/],
  ['a website for my dental clinic with online booking', /^\[\[more:build new/],
  ['write a cli tool in Go that finds duplicate files', /^\[\[more:build new|^```|^[A-Z]/],
  ['install OBS on my laptop and set it up for recording my screen', /^\[\[more:computer/],
  ['explain recursion like I am ten', /^(?!\[\[)/],
];
const live = process.env.XROGA_LIVE_DECISIONS === '1' && process.env.ZURELAY_API_KEY ? test : test.skip;
live('each message reaches the one who can finish it', { timeout: 90_000 }, async () => {
  const wrong: string[] = [];
  await Promise.all(cases.map(async ([prompt, wanted, history = []]) => {
    const response = await fetch('https://api.zurelay.com/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.ZURELAY_API_KEY}` },
      body: JSON.stringify({ model: 'deepseek-v4.1-flash-1214', stream: false, max_tokens: 200, temperature: 0, thinking: { type: 'disabled' }, messages: [
        { role: 'system', content: `You are Xroga, an assistant.\n\n${makeFilesRule({ files: true })}` }, ...history, { role: 'user', content: `${prompt}\n\n[Xroga note, not from the person: ${HAND_ON_RULE}]` }] }) });
    const said = String(((await response.json()) as { choices?: Array<{ message?: { content?: string } }> }).choices?.[0]?.message?.content ?? response.status).trim();
    console.log(wanted.test(said) ? 'ok  ' : 'BAD ', prompt.slice(0, 60), '->', said.slice(0, 90).replace(/\n/g, ' '));
    if (!wanted.test(said)) wrong.push(prompt);
  }));
  assert.deepEqual(wrong, []);
});
