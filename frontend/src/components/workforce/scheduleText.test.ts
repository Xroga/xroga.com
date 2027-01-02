import assert from "node:assert/strict";
import test from "node:test";
import { blank, describeSchedule, EXAMPLES, toDraft, toRepeat } from "./scheduleText";

test("every example survives the round trip to the server's shape and back, and reads in words", () => {
  for (const example of EXAMPLES) {
    const repeat = toRepeat({ ...blank, ...example.draft });
    assert.deepEqual(toRepeat(toDraft(repeat)), repeat, example.label);
    assert.ok(describeSchedule(repeat).length > 8, example.label);
  }
});

test("schedules in plain words", () => {
  assert.equal(describeSchedule({ kind: "every", minutes: 120 }), "Every 2 hours");
  assert.equal(describeSchedule({ kind: "every", minutes: 60 }), "Every hour");
  assert.equal(describeSchedule({ kind: "daily", times: ["09:00"], days: [1, 2, 3, 4, 5] }), "Every weekday at 09:00");
  assert.equal(describeSchedule({ kind: "daily", time: "09:00" }), "Every day at 09:00");
  assert.equal(describeSchedule({ kind: "monthly", time: "10:00", week: -1, weekday: 5 }), "On the last Friday of every month at 10:00");
  assert.equal(describeSchedule({ kind: "monthly", time: "10:00", day: 1, months: [1, 7], until: "2028-01-01" }), "On day 1 of Jan and Jul at 10:00, until 2028-01-01");
});
