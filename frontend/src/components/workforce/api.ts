import { API_URL, getAccessToken } from "@/lib/api";

export type Level = "read" | "draft" | "act";
export interface Template { id: string; name: string; title: string; department: string; summary: string; personality: string; responsibilities: string[]; skills: string[]; apps: string[]; inputs: string; output: string; character: string; lead?: boolean; jobs: { title: string; ask: string; daily?: string }[] }
export interface Pack { id: string; name: string; kind: "department" | "industry"; summary: string; templates: string[] }
export interface Marketplace { departments: string[]; templates: Template[]; packs: Pack[] }
export interface Company { id: string; name: string; business: string; timezone: string; owner_id: string; role: "owner" | "admin" | "member" | "viewer" }
export interface Person { userId: string; name: string; role: Company["role"]; job_title?: string; department?: string; manager_user_id?: string | null; manager_employee_id?: string | null }
export interface Employee { id: string; template_id: string | null; name: string; title: string; department: string; character_id: string; instructions: string; responsibilities: string[]; skills: string[]; apps: string[]; level: Level; status: "active" | "paused" | "retired"; monthly_task_limit: number; manager_employee_id: string | null; manager_user_id: string | null; is_lead: boolean }
export interface Project { id: string; objective: string; status: "planning" | "running" | "waiting_approval" | "waiting_person" | "done" | "failed" | "cancelled"; team: string[]; manager_employee_id: string | null; deliverable: string | null; note: string | null; created_at: string; created_by: string }
export interface Task { id: string; project_id: string; node_id: string; title: string; instructions: string; assignee_employee_id: string | null; assignee_user_id: string | null; depends_on: string[]; status: "queued" | "working" | "waiting_approval" | "waiting_person" | "blocked" | "done" | "failed" | "cancelled"; result: string | null; note: string | null; proposal: { app: string; summary: string; arguments: Record<string, unknown> } | null; feedback: string | null; created_at: string; updated_at: string }
export type Repeat =
  | { kind: "every"; minutes: number; until?: string }
  | { kind: "daily"; times?: string[]; time?: string; days?: number[]; until?: string }
  | { kind: "monthly"; time: string; day?: number; week?: number; weekday?: number; months?: number[]; until?: string }
  | { kind: "once"; at: string };
export interface Duty { id: string; employee_id: string; title: string; instructions: string; condition: string | null; repeat: Repeat; timezone: string; enabled: boolean; next_run_at: string | null; last_run_at: string | null }
export interface Activity { id: string; kind: string; detail: string; employee_id: string | null; project_id: string | null; created_at: string }
export interface Overview {
  me: string; companies: Company[]; company: Company | null; teams: { id: string; name: string }[]; invitations: Invitation[];
  people: Person[]; employees: Employee[]; used: Record<string, number>; projects: Project[]; tasks: Task[]; duties: Duty[]; events: Activity[];
}
export interface Account { id: string; username: string | null; displayName: string | null; alreadyMember: boolean }
export interface Invitation { id: string; teamName: string; role: Company["role"]; invitedBy: string }
export interface Note { id: string; kind: "knowledge" | "memory" | "chat_person" | "chat_employee"; text: string; created_at: string }

/** Set only by the local preview script. A production build can never reach it. */
export const PREVIEW_URL = process.env.NODE_ENV !== "production" ? process.env.NEXT_PUBLIC_WORKFORCE_PREVIEW_URL ?? "" : "";

/** Off until the release has its database tables and API. While off, nothing on the site changes. */
export const WORKFORCE_ON = Boolean(PREVIEW_URL) || process.env.NEXT_PUBLIC_WORKFORCE_ENABLED === "true";

export async function workforce<T>(path: string, method: "GET" | "POST" | "PATCH" | "DELETE" = "GET", body?: unknown, previewUser = "owner"): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (PREVIEW_URL) headers["x-preview-user"] = previewUser;
  else {
    const token = await getAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  const response = await fetch(`${PREVIEW_URL || API_URL}/api/workforce${path}`, { method, headers, cache: "no-store", ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || "Your workforce could not be reached. Try again.");
  return data;
}
