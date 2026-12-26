import assert from 'node:assert/strict';
import test from 'node:test';
import { isWebsiteBuildPrompt } from './chatMemory.ts';

const notBuilds = [
  'what is a landing page', 'tips to make my website faster', 'how long does it take to create an app',
  'I am thinking about making an app someday', 'summarize this article about app design', 'explain how React builds a website',
  'how to make my website faster', 'what should I name my app', 'compare Next.js and Remix for a website', 'why is my site slow',
  'write me a poem about an app', 'fix my sleep schedule', 'what does a website developer cost',
];
const builds = [
  'build me a website for my bakery', 'create a dashboard app for sales', 'make a website', 'Build a landing page for my gym',
  'how do I build a website for my bakery?', 'create me a portfolio site', 'design an online store for handmade candles',
  'what would a bakery site look like? build it for me',
];

test('questions and musings about websites do not start a build', () => {
  for (const p of notBuilds) assert.equal(isWebsiteBuildPrompt(p), false, p);
});
test('real build requests still start a build', () => {
  for (const p of builds) assert.equal(isWebsiteBuildPrompt(p), true, p);
});
