import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { answerBlock } from './answerBlocks';
import { AnswerVideos } from '../components/native-openui/upstream/components/answer-videos';

const code = ['tags: Watch this first | Also worth watching',
  'https://www.youtube.com/watch?v=aaaaaaaaaaa | Tie a tie, beginner | | first',
  'https://www.youtube.com/watch?v=bbbbbbbbbbb | Half Windsor knot | | next'].join('\n');

test('videos carry a priority and the labels written in the answer language', () => {
  const block = answerBlock('videos', code);
  assert.equal(block?.kind, 'videos');
  const items = block?.kind === 'videos' ? block.items : [];
  assert.deepEqual(items.map(item => [item.priority, item.tag]), [['first', 'Watch this first'], ['next', 'Also worth watching']]);
  const html = renderToStaticMarkup(React.createElement(AnswerVideos, { items }));
  assert.match(html, /data-priority="first"[^>]*>[\s\S]*Watch this first/);
  assert.match(html, /data-priority="next"[\s\S]*Also worth watching/);
});

test('videos without priority lines still draw', () => {
  const block = answerBlock('videos', 'https://www.youtube.com/watch?v=aaaaaaaaaaa | Tie a tie |');
  const html = renderToStaticMarkup(React.createElement(AnswerVideos, { items: block?.kind === 'videos' ? block.items : [] }));
  assert.doesNotMatch(html, /xv-video-priority/);
});
