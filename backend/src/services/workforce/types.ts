import type { TaskGraphSnapshot } from '../../ai/taskGraph.js';
import type { TenantContext } from '../../security/tenantContext.js';

export type HumanRole = 'owner' | 'admin' | 'member' | 'viewer';
/** read: look only. draft: may prepare app actions, a person approves each. act: everyday actions run; consequential ones still ask. */
export type Level = 'read' | 'draft' | 'act';
export type EmployeeStatus = 'active' | 'paused' | 'retired';

export interface Company { id: string; owner_id: string; team_id: string | null; name: string; business: string; timezone: string; created_at: string }
export interface PersonDetails { id: string; company_id: string; user_id: string; job_title: string; department: string; manager_user_id: string | null; manager_employee_id: string | null }
export interface Employee {
  id: string; company_id: string; template_id: string | null; name: string; title: string; department: string; character_id: string;
  instructions: string; responsibilities: string[]; skills: string[]; apps: string[]; level: Level; status: EmployeeStatus;
  monthly_task_limit: number; manager_employee_id: string | null; manager_user_id: string | null; is_lead: boolean; created_at: string;
}
export type ProjectStatus = 'planning' | 'running' | 'waiting_approval' | 'waiting_person' | 'done' | 'failed' | 'cancelled';
export interface Project {
  id: string; company_id: string; objective: string; status: ProjectStatus; created_by: string; manager_employee_id: string | null;
  team: string[]; apps_allowed: boolean; graph: TaskGraphSnapshot | null; deliverable: string | null; note: string | null;
  duty_id: string | null; revision: number; claimed_until: string; created_at: string;
}
export type TaskStatus = 'queued' | 'working' | 'waiting_approval' | 'waiting_person' | 'blocked' | 'done' | 'failed' | 'cancelled';
export interface Proposal { request: string; app: string; toolSlug: string; arguments: Record<string, unknown>; summary: string }
export interface Task {
  id: string; company_id: string; project_id: string; node_id: string; title: string; instructions: string;
  assignee_employee_id: string | null; assignee_user_id: string | null; depends_on: string[]; status: TaskStatus;
  read_request: string | null; action_request: string | null; proposal: Proposal | null; result: string | null; note: string | null;
  resolution: { type: 'submitted' | 'approved' | 'rejected'; text: string; by: string } | null;
  feedback: string | null; created_at: string; updated_at: string;
}
export interface Note { id: string; company_id: string; employee_id: string; kind: 'knowledge' | 'memory' | 'chat_person' | 'chat_employee'; text: string; created_by: string; created_at: string }
export interface Duty {
  id: string; company_id: string; employee_id: string; title: string; instructions: string; condition: string | null; repeat: unknown; timezone: string;
  enabled: boolean; next_run_at: string | null; last_run_at: string | null; created_by: string; created_at: string;
}
export interface Event { id: string; company_id: string; project_id: string | null; task_id: string | null; employee_id: string | null; actor_user_id: string | null; kind: string; detail: string; created_at: string }

export interface Person { userId: string; name: string; role: HumanRole }
export interface Team { id: string; name: string; role: HumanRole }

/** Human members are Xroga Team members: one invitation system, not a second one. */
export interface PeopleDirectory {
  teams(context: TenantContext): Promise<Team[]>;
  /** Throws when the caller is not a member. */
  roster(context: TenantContext, teamId: string): Promise<Person[]>;
  createTeam(context: TenantContext, name: string): Promise<Team>;
  /** A link the inviter shares. No email is sent. */
  inviteLink(context: TenantContext, teamId: string, role: 'member' | 'viewer'): Promise<{ path: string; expiresAt: string }>;
  /** Existing Xroga accounts by username start or exact email. Never returns an email. */
  search(context: TenantContext, teamId: string, query: string): Promise<Account[]>;
  /** The account finds the invitation in Xroga and accepts or declines it. */
  inviteUser(context: TenantContext, teamId: string, userId: string, role: 'member' | 'viewer'): Promise<void>;
  invitations(context: TenantContext): Promise<Invitation[]>;
  respond(context: TenantContext, invitationId: string, accept: boolean): Promise<void>;
}

export interface Account { id: string; username: string | null; displayName: string | null; alreadyMember: boolean }
export interface Invitation { id: string; teamName: string; role: HumanRole; invitedBy: string }

/** Every model call for a company is reserved and settled against its owner's account. */
export type Model = (context: TenantContext, system: string, user: string, json: boolean, signal?: AbortSignal) => Promise<string>;

export interface AppGateway {
  read(context: TenantContext, request: string, allowedApps: readonly string[]): Promise<{ ok: true; app: string; text: string } | { ok: false; reason: string }>;
  propose(context: TenantContext, request: string, allowedApps: readonly string[]): Promise<{ ok: true; proposal: Proposal } | { ok: false; reason: string }>;
  /** Runs only if the owner's own app settings let this exact action run unasked. */
  runIfAllowed(context: TenantContext, proposal: Proposal): Promise<{ done: boolean; note: string }>;
  /** Runs an action a person approved. Money is still refused. */
  runApproved(context: TenantContext, proposal: Proposal): Promise<{ done: boolean; note: string }>;
}
