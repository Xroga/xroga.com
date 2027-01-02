/** Test and local-preview stand-ins: no provider, database, app or team service is reached. */
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { WorkforceError } from './service.js';
import type { AppGateway, Invitation, Model, PeopleDirectory, Person, Team } from './types.js';

export function memoryTeams(names: Record<string, string> = {}, accounts: Record<string, { username: string; name: string; email: string }> = {}, file?: string): PeopleDirectory & { join(path: string, userId: string, name: string): void } {
  const pending = new Map<string, Invitation & { userId: string; teamId: string }>();
  const teams = new Map<string, { name: string; members: Person[] }>();
  const links = new Map<string, { teamId: string; role: 'member' | 'viewer' }>();
  // The local preview keeps its teams in a file, so a restart does not forget who was invited.
  if (file && existsSync(file)) {
    const saved = JSON.parse(readFileSync(file, 'utf8')) as Record<'teams' | 'links' | 'pending', [string, never][]>;
    for (const [map, rows] of [[teams, saved.teams], [links, saved.links], [pending, saved.pending]] as const) for (const [key, value] of rows) (map as Map<string, never>).set(key, value);
  }
  const save = () => {
    if (!file) return;
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify({ teams: [...teams], links: [...links], pending: [...pending] }));
  };
  return {
    async teams(context) {
      return [...teams].flatMap(([id, team]): Team[] => team.members.filter((one) => one.userId === context.userId).map((one) => ({ id, name: team.name, role: one.role })));
    },
    async roster(context, teamId) {
      const team = teams.get(teamId);
      if (!team?.members.some((one) => one.userId === context.userId)) throw new Error('Not a member.');
      return team.members.map((one) => ({ ...one }));
    },
    async createTeam(context, name) {
      const id = randomUUID();
      teams.set(id, { name, members: [{ userId: context.userId, name: names[context.userId] ?? 'Owner', role: 'owner' }] });
      save();
      return { id, name, role: 'owner' };
    },
    async inviteLink(_context, teamId, role) {
      const path = `/join/${randomUUID().replaceAll('-', '')}`;
      links.set(path, { teamId, role });
      save();
      return { path, expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString() };
    },
    async search(context, teamId, query) {
      const wanted = query.trim().toLowerCase();
      const members = teams.get(teamId)?.members ?? [];
      return Object.entries(accounts).filter(([id, a]) => id !== context.userId && (wanted.includes('@') ? a.email === wanted : a.username.startsWith(wanted)))
        .slice(0, 5).map(([id, a]) => ({ id, username: a.username, displayName: a.name, alreadyMember: members.some((one) => one.userId === id) }));
    },
    async inviteUser(context, teamId, userId, role) {
      const team = teams.get(teamId)!;
      if (!accounts[userId] || team.members.some((one) => one.userId === userId) || [...pending.values()].some((one) => one.userId === userId && one.teamId === teamId)) {
        throw new WorkforceError(409, 'That person is already a member or already invited.');
      }
      const id = randomUUID();
      pending.set(id, { id, userId, teamId, teamName: team.name, role, invitedBy: names[context.userId] ?? 'A teammate' });
      save();
    },
    async invitations(context) {
      return [...pending.values()].filter((one) => one.userId === context.userId).map(({ userId: _u, teamId: _t, ...shown }) => shown);
    },
    async respond(context, invitationId, accept) {
      const invitation = pending.get(invitationId);
      if (!invitation || invitation.userId !== context.userId) throw new WorkforceError(404, 'That invitation was not found.');
      pending.delete(invitationId);
      if (accept) teams.get(invitation.teamId)!.members.push({ userId: context.userId, name: accounts[context.userId]!.name, role: invitation.role });
      save();
    },
    join(path, userId, name) {
      const link = links.get(path);
      if (!link) throw new WorkforceError(410, 'This invitation is no longer valid.');
      links.delete(path);
      teams.get(link.teamId)!.members.push({ userId, name, role: link.role });
      save();
    },
  };
}

/**
 * A scripted model for tests and for the local preview without a provider key. It plans one task per teammate and writes
 * text that says plainly it is simulated, so nothing it produces can be mistaken for real work.
 */
export const simulatedModel: Model = async (_context, system, user, json) => {
  if (system.includes('You lead this project')) {
    const team = [...user.matchAll(/^([0-9a-f-]{36}) \| AI \| ([^,]+), ([^|]+?) \|/gm)].slice(0, 6);
    return JSON.stringify({ tasks: team.map((one, index) => ({ id: `a${index}`, title: `${one[3]}: first pass`, instructions: `Do your part as ${one[3]}.`, assignee: one[1], dependsOn: index ? ['a0'] : [] })) });
  }
  if (json) return JSON.stringify({ approved: true, summary: 'Simulated review: nothing to change.', revisions: [] });
  const who = /^You are ([^,]+), the ([^.]+?) at /.exec(system);
  const asked = /Your assignment: (.*)/.exec(user)?.[1] ?? user.split('\n').at(-1) ?? '';
  return `[SIMULATED — no AI model is connected] ${who?.[1] ?? 'The employee'} (${who?.[2] ?? 'AI'}) would now do: ${asked.slice(0, 300)}`;
};

/**
 * A stand-in app for the local preview, so approvals can be tried: reads a fixed sample and records "sent" items in memory.
 * Nothing leaves the computer and every message says so. The released product uses the account's real connected apps.
 */
export function sandboxApps(outbox: string[] = []): AppGateway {
  const done = (app: string, summary: string) => { outbox.push(summary); return { done: true, note: `Done in the preview sandbox only (nothing left this computer): ${summary}` }; };
  return {
    async read(_context, _request, apps) { return { ok: true, app: apps[0]!, text: 'Preview sample data: 3 new leads — Acme (warm), Globex (cold), Initech (warm).' }; },
    async propose(_context, request, apps) {
      const summary = request.split('\n')[0]!.slice(0, 200);
      return { ok: true, proposal: { app: apps[0]!, toolSlug: `${apps[0]!.toUpperCase()}_PREVIEW`, arguments: { text: request.slice(0, 1500) }, summary, request } };
    },
    async runIfAllowed() { return { done: false, note: 'The preview always asks first.' }; },
    async runApproved(_context, proposal) { return done(proposal.app, proposal.summary); },
  };
}

/** No connected accounts: every app request is answered truthfully. */
export const noApps: AppGateway = {
  async read() { return { ok: false, reason: 'No app is connected in the local preview.' }; },
  async propose() { return { ok: false, reason: 'No app is connected in the local preview.' }; },
  async runIfAllowed() { return { done: false, note: 'No app is connected.' }; },
  async runApproved() { return { done: false, note: 'Not done: no app is connected in the local preview.' }; },
};
