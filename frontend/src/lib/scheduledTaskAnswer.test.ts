import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerScheduledTask, isScheduleCommand, SCHEDULE_COMMAND_HINT } from './scheduledTaskAnswer';

test('/schedule sends only what follows it, and links to the page when something changed', async () => {
  const sent: string[] = [];
  const server = (changed: string | null) => async <T>(_path: string, init?: RequestInit) => {
    sent.push(JSON.parse(String(init!.body)).message);
    return { reply: 'Done.', changed } as T;
  };
  assert.equal(isScheduleCommand('/schedule report on Friday'), true);
  assert.equal(isScheduleCommand('/scheduled report'), false);
  assert.equal((await answerScheduledTask('/schedule report on Friday', [], server('created'))).response, 'Done.\n\n[Open Schedules →](/schedules)');
  assert.equal((await answerScheduledTask('what is scheduled?', [], server(null))).response, 'Done.');
  assert.deepEqual(sent, ['report on Friday', 'what is scheduled?']);
  assert.equal((await answerScheduledTask('/schedule', [], server('created'))).response, SCHEDULE_COMMAND_HINT);
  assert.equal(sent.length, 2);
});
