import assert from "node:assert/strict";
import test from "node:test";
import { CHARACTERS } from "../../../../backend/src/services/workforce/service";
import type { Employee, Project, Task } from "./api";
import { LOOKS, lookOf } from "./characters";
import { catState } from "./states";
import { readMention } from "./send";

test("every character the server can assign has its own face", () => {
  const drawn = CHARACTERS.map(lookOf).map((l) => [l.kind, l.head, l.eyes, l.mouth, l.ears, l.markings, l.outfit, l.cloth, l.extras.join()].join("|"));
  assert.equal(new Set(drawn).size, CHARACTERS.length);
  // Different faces, not one cat in many colours.
  assert.equal(new Set(Object.values(LOOKS).map((l) => [l.kind, l.eyes, l.mouth, l.ears, l.markings, l.extras.join()].join("|"))).size, Object.keys(LOOKS).length);
  assert.equal(new Set(Object.values(LOOKS).map((l) => l.vibe)).size, Object.keys(LOOKS).length);
  assert.equal(lookOf("not-drawn-yet"), lookOf("not-drawn-yet"));
});

const employee = { id: "e", status: "active" } as Employee;
const task = (patch: Partial<Task>) => ({ id: "t", project_id: "p", node_id: "t1", assignee_employee_id: "e", status: "queued", updated_at: new Date(0).toISOString(), ...patch }) as Task;
const project = (status: Project["status"], team = ["e"]) => ({ id: "p", status, team, manager_employee_id: null }) as Project;

test("a cat's state comes only from its real tasks", () => {
  const now = 1_000_000_000;
  const fresh = new Date(now - 1000).toISOString();
  assert.equal(catState(employee, [], [], now).state, "idle");
  assert.equal(catState(employee, [task({ status: "working" })], [project("running")], now).state, "working");
  assert.equal(catState(employee, [task({ status: "working", node_id: "review" })], [project("running")], now).state, "meeting");
  assert.equal(catState(employee, [], [project("planning")], now).state, "thinking");
  assert.equal(catState(employee, [task({ status: "waiting_approval" })], [project("waiting_approval")], now).state, "waiting");
  assert.equal(catState(employee, [task({ status: "done", updated_at: fresh })], [project("done")], now).state, "completed");
  assert.equal(catState(employee, [task({ status: "done", updated_at: fresh })], [project("done", ["e", "f"])], now).state, "celebration");
  assert.equal(catState(employee, [task({ status: "done" })], [project("done")], now).state, "idle");
  assert.equal(catState({ ...employee, status: "paused" }, [task({ status: "working" })], [], now).label, "Paused");
});

test("only a message that starts by naming the team or a hired employee goes to the workforce", () => {
  const maya = { id: "m", name: "Maya", status: "active" } as Employee;
  const max = { id: "x", name: "Max", status: "active" } as Employee;
  const gone = { id: "g", name: "Leo", status: "paused" } as Employee;
  const all = [max, maya, gone];
  assert.deepEqual(readMention("@team plan the launch", all), { employee: null, text: "plan the launch" });
  assert.deepEqual(readMention("  @maya, write a post\nfor Friday", all), { employee: maya, text: "write a post\nfor Friday" });
  assert.equal(readMention("@Max: hi", all)?.employee, max);
  for (const ordinary of ["write to @maya", "@mayank hello", "@Leo do this", "@maya", "@nobody x", "email me@team.com", "@teammates meet"]) assert.equal(readMention(ordinary, all), null, ordinary);
});
