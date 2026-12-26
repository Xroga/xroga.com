import assert from 'node:assert/strict';
import test from 'node:test';
import { layoutAgents, type AgentTask } from './agentLayout.ts';

const t = (id: string, extra: Partial<AgentTask> = {}): AgentTask => ({ id, title: id, dependsOn: [], state: 'pending', attempts: 0, ...extra });

test('the graph draws exactly the stored tasks and relations', () => {
  const tasks = [t('root'), t('a', { parentId: 'root' }), t('b', { parentId: 'root' }), t('join', { parentId: 'root', dependsOn: ['a', 'b'] })];
  const { nodes, edges, levels } = layoutAgents(tasks);
  assert.equal(nodes.length, 4);
  assert.deepEqual(edges.map(e => `${e.from}>${e.to}`).sort(), ['a>join', 'b>join', 'root>a', 'root>b', 'root>join']);
  assert.equal(levels, 3);
  assert.equal(nodes.find(n => n.task.id === 'join')!.level, 2);
});

test('an unknown dependency draws no line and a cycle cannot hang the layout', () => {
  const { edges } = layoutAgents([t('x', { dependsOn: ['ghost'] })]);
  assert.equal(edges.length, 0);
  const cyc = layoutAgents([t('p', { dependsOn: ['q'] }), t('q', { dependsOn: ['p'] })]);
  assert.equal(cyc.nodes.length, 2);
});
