/** What a cat is doing, read only from real task records. Nothing here is random or staged. */
import type { Employee, Project, Task } from "./api";

export type CatState = "idle" | "working" | "thinking" | "talking" | "meeting" | "waiting" | "completed" | "celebration";
export const STATES: CatState[] = ["idle", "working", "thinking", "talking", "meeting", "waiting", "completed", "celebration"];

export const STATE_LABEL: Record<CatState, string> = {
  idle: "Available", working: "Working", thinking: "Planning", talking: "Replying", meeting: "In review",
  waiting: "Waiting", completed: "Just finished", celebration: "Celebrating a delivery",
};

const FRESH = 10 * 60_000;

export function catState(employee: Employee, tasks: readonly Task[], projects: readonly Project[], now = Date.now()): { state: CatState; label: string; task?: Task } {
  if (employee.status !== "active") return { state: "idle", label: employee.status === "paused" ? "Paused" : "Retired" };
  const mine = tasks.filter((task) => task.assignee_employee_id === employee.id);
  const pick = (status: Task["status"]) => mine.find((task) => task.status === status);
  const as = (state: CatState, task?: Task, label = STATE_LABEL[state]) => ({ state, label, ...(task ? { task } : {}) });
  const working = pick("working");
  if (working) return working.node_id === "review" ? as("meeting", working) : as("working", working);
  if (projects.some((p) => p.status === "planning" && p.team[0] && (p.manager_employee_id ?? p.team[0]) === employee.id)) return as("thinking");
  const approval = pick("waiting_approval");
  if (approval) return as("waiting", approval, "Waiting for approval");
  const open = new Set(projects.filter((p) => ["running", "waiting_approval", "waiting_person"].includes(p.status)).map((p) => p.id));
  const queued = mine.find((task) => (task.status === "queued" || task.status === "blocked") && open.has(task.project_id));
  if (queued) return as("waiting", queued, "Waiting for teammates");
  const done = mine.filter((task) => task.status === "done" && now - Date.parse(task.updated_at) < FRESH).at(-1);
  if (done) return projects.some((p) => p.id === done.project_id && p.status === "done" && p.team.length > 1) ? as("celebration", done) : as("completed", done);
  if (mine.filter((task) => task.status === "failed" && now - Date.parse(task.updated_at) < FRESH).length) return as("idle", pick("failed"), "Last task failed");
  return as("idle");
}
