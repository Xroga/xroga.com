/** Giving work: one message to the whole team or to one employee. Used by /employees, the Workspace panel and "@name" in the Workspace composer. */
import { WORKFORCE_ON, workforce, type Employee, type Overview } from "./api";

export interface Mention { employee: Employee | null; text: string }

/**
 * "@team …" or "@<employee name> …" at the very start of a message. Anything else is not for the workforce and returns
 * null, so an ordinary message is never taken away from the Workspace chat.
 */
export function readMention(message: string, employees: readonly Employee[]): Mention | null {
  const body = message.trimStart();
  if (!body.startsWith("@")) return null;
  const active = [...employees].filter((e) => e.status === "active").sort((a, b) => b.name.length - a.name.length);
  for (const target of [{ name: "team", employee: null }, ...active.map((employee) => ({ name: employee.name, employee }))]) {
    const head = body.slice(1, 1 + target.name.length);
    const after = body.charAt(1 + target.name.length);
    if (head.toLowerCase() !== target.name.toLowerCase() || (after && !/[\s,:]/.test(after))) continue;
    const text = body.slice(1 + target.name.length).replace(/^[\s,:]+/, "").trim();
    return text ? { employee: target.employee, text } : null;
  }
  return null;
}

export const titleOf = (text: string) => { const line = text.split("\n")[0]!.trim(); return line.length > 80 ? `${line.slice(0, 79)}…` : line; };

export async function giveWork(companyId: string, employeeId: string | null, text: string, previewUser = "owner"): Promise<{ id: string }> {
  if (employeeId) return workforce(`/c/${companyId}/tasks`, "POST", { title: titleOf(text), instructions: text, employeeId }, previewUser);
  return workforce(`/c/${companyId}/projects`, "POST", { objective: text }, previewUser);
}

/** Fired when work is asked for from the Workspace composer, so the conversation can show it and its answer. */
export const ASKED = "xroga:workforce-asked";
export interface Asked { projectId: string; employeeId: string | null; text: string; previewUser: string }

/**
 * Called by the Workspace composer for a message starting with "@". True means the workforce took it. False means the
 * message is ordinary chat.
 */
export async function sendMention(message: string, previewUser = "owner"): Promise<boolean> {
  if (!WORKFORCE_ON || !message.trimStart().startsWith("@")) return false;
  let data: Overview;
  try { data = await workforce<Overview>("/", "GET", undefined, previewUser); } catch { return false; }
  if (!data.company) return false;
  const mention = readMention(message, data.employees);
  if (!mention) return false;
  const project = await giveWork(data.company.id, mention.employee?.id ?? null, mention.text, previewUser);
  const detail: Asked = { projectId: project.id, employeeId: mention.employee?.id ?? null, text: message.trim(), previewUser };
  window.dispatchEvent(new CustomEvent(ASKED, { detail }));
  return true;
}
