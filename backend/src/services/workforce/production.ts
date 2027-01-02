/** The workforce joined to the real database, the account's model budget, its connected apps and Xroga Teams. */
import { ask } from '../../ai/subAgentService.js';
import { getTenantSupabaseAdmin } from '../../security/serviceRoleGuard.js';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { createTenantContext } from '../../security/tenantContext.js';
import { hashInviteToken, mapTeamError, newInviteToken } from '../../routes/teams.js';
import { readBusinessData } from '../integrations/businessRead.js';
import { executePreparedBusinessAction, isFinancialAction, prepareBusinessAction } from '../integrations/businessAction.js';
import { confirmBusinessAction, createBusinessActionConfirmation } from '../integrations/businessActionConfirmations.js';
import { prepareScheduledAction, runScheduledAction } from '../integrations/scheduledActions.js';
import { Workforce, WorkforceError } from './service.js';
import type { Query, Row, Table, WorkforceStore } from './store.js';
import type { AppGateway, HumanRole, Model, PeopleDirectory, Proposal } from './types.js';

/** Service role: every caller passes a company id it was already checked against (service.ts) or a claimed row. */
export class DatabaseStore implements WorkforceStore {
  constructor(private readonly client: () => ReturnType<typeof getSupabaseAdmin> = getSupabaseAdmin) {}

  private filtered<Q extends { eq(c: string, v: unknown): Q; is(c: string, v: null): Q; lte(c: string, v: string): Q; in(c: string, v: string[]): Q }>(builder: Q, query: Query): Q {
    for (const [column, value] of Object.entries(query.eq ?? {})) builder = value === null ? builder.is(column, null) : builder.eq(column, value);
    for (const [column, value] of Object.entries(query.lte ?? {})) builder = builder.lte(column, value);
    for (const [column, values] of Object.entries(query.in ?? {})) builder = builder.in(column, [...values]);
    return builder;
  }

  private static rows<T>(result: { data: unknown; error: { message: string } | null }): T[] {
    if (result.error) throw new Error('The workforce records could not be reached.');
    return (result.data ?? []) as T[];
  }

  async insert<T>(table: Table, row: Row): Promise<T> {
    const [saved] = DatabaseStore.rows<T>(await this.client().from(table).insert(row).select('*'));
    if (!saved) throw new Error('The record was not saved.');
    return saved;
  }

  async select<T>(table: Table, query: Query): Promise<T[]> {
    let builder = this.filtered(this.client().from(table).select('*') as never, query) as unknown as ReturnType<ReturnType<ReturnType<typeof getSupabaseAdmin>['from']>['select']>;
    if (query.order) builder = builder.order(query.order.column, { ascending: !query.order.descending });
    return DatabaseStore.rows<T>(await builder.limit(query.limit ?? 1000));
  }

  async update<T>(table: Table, query: Query, patch: Row): Promise<T[]> {
    if (!Object.keys(query.eq ?? {}).length) throw new Error('An update needs a filter.');
    const builder = this.filtered(this.client().from(table).update(patch) as never, query) as unknown as { select(columns: string): PromiseLike<{ data: unknown; error: { message: string } | null }> };
    return DatabaseStore.rows<T>(await builder.select('*'));
  }

  async remove(table: Table, query: Query): Promise<void> {
    if (!Object.keys(query.eq ?? {}).length) throw new Error('A delete needs a filter.');
    const { error } = await (this.filtered(this.client().from(table).delete() as never, query) as unknown as PromiseLike<{ error: unknown }>);
    if (error) throw new Error('The record could not be removed.');
  }
}

const model: Model = (context, system, user, json, signal) => ask({ context: createTenantContext({ userId: context.userId, via: 'persisted_owner' }), userId: context.userId }, system, user, json, signal);

const allowed = (toolkit: string, apps: readonly string[]) => apps.map((app) => app.toLowerCase()).includes(toolkit.toLowerCase());

export const connectedApps: AppGateway = {
  async read(context, request, apps) {
    const got = await readBusinessData({ userId: context.userId, tenantContext: context, useCase: `${request}\n(Use only one of these apps: ${apps.join(', ')}.)` });
    if (got.status === 'connection_required') return { ok: false, reason: `${got.candidate.name} is not connected yet.` };
    if (got.status !== 'success') return { ok: false, reason: 'The app could not be read without asking you.' };
    // What came from an app this employee may not use is thrown away, never shown to it.
    if (!allowed(got.toolkit, apps)) return { ok: false, reason: `This employee may not use ${got.toolkit}.` };
    return { ok: true, app: got.toolkit, text: got.evidenceText.slice(0, 40_000) };
  },
  async propose(context, request, apps) {
    const prepared = await prepareScheduledAction(context, request);
    if ('problem' in prepared) return { ok: false, reason: prepared.problem };
    const { action } = prepared;
    if (!allowed(action.app, apps)) return { ok: false, reason: `This employee may not use ${action.app}.` };
    return { ok: true, proposal: action };
  },
  runIfAllowed: (context, proposal) => runScheduledAction(context, proposal, {}),
  async runApproved(context, proposal: Proposal) {
    if (isFinancialAction('', proposal.toolSlug)) return { done: false, note: 'Not done: Xroga never pays or moves money for you.' };
    const prepared = await prepareBusinessAction({ userId: context.userId, tenantContext: context, useCase: proposal.request, fixedSelection: { toolSlug: proposal.toolSlug, arguments: proposal.arguments, summary: proposal.summary } });
    if (prepared.status !== 'ready') return { done: false, note: `Not done: ${proposal.app} could not be reached. Check that it is still connected.` };
    let ran = await executePreparedBusinessAction({ userId: context.userId, plan: prepared.plan, authorization: { explicitUserAuthorization: true } });
    if (ran.status === 'confirmation_required') {
      const standing = await createBusinessActionConfirmation(context.userId, ran.plan);
      ran = (await confirmBusinessAction(context, standing.id)).execution;
    }
    return ran.status === 'success' ? { done: true, note: `Done: ${proposal.summary}` } : { done: false, note: 'Not done: the app did not confirm it.' };
  },
};

const rpc = async (context: Parameters<PeopleDirectory['teams']>[0], name: string, args: Record<string, unknown> = {}) => {
  const { data, error } = await getTenantSupabaseAdmin(context).rpc(name, { p_actor: context.userId, ...args });
  // The same safe words the Teams page uses.
  if (error) { const mapped = mapTeamError(error); throw new WorkforceError(mapped.status, mapped.message); }
  return data as unknown;
};

export const xrogaTeams: PeopleDirectory = {
  async teams(context) {
    return ((await rpc(context, 'team_inbox')) as { teams: Array<{ id: string; name: string; role: HumanRole }> }).teams;
  },
  async roster(context, teamId) {
    const got = (await rpc(context, 'team_overview', { p_team: teamId })) as { members: Array<{ userId: string; role: HumanRole; displayName: string | null; username: string | null }> };
    return got.members.map((one) => ({ userId: one.userId, role: one.role, name: one.displayName || one.username || 'Team member' }));
  },
  async createTeam(context, name) {
    return (await rpc(context, 'team_create', { p_name: name.length >= 2 ? name : `${name} team` })) as { id: string; name: string; role: HumanRole };
  },
  async inviteLink(context, teamId, role) {
    const token = newInviteToken();
    const made = (await rpc(context, 'team_create_link', { p_team: teamId, p_role: role, p_hours: 168, p_max_uses: 1, p_token_hash: hashInviteToken(token) })) as { expiresAt: string };
    return { path: `/join/${token}`, expiresAt: made.expiresAt };
  },
  async search(context, teamId, query) {
    return (await rpc(context, 'team_search_users', { p_team: teamId, p_query: query })) as Array<{ id: string; username: string | null; displayName: string | null; alreadyMember: boolean }>;
  },
  async inviteUser(context, teamId, userId, role) {
    await rpc(context, 'team_invite_user', { p_team: teamId, p_target: userId, p_role: role });
  },
  async invitations(context) {
    return ((await rpc(context, 'team_inbox')) as { invitations: Array<{ id: string; teamName: string; role: HumanRole; invitedBy: string }> }).invitations;
  },
  async respond(context, invitationId, accept) {
    await rpc(context, 'team_respond_invitation', { p_invitation: invitationId, p_accept: accept });
  },
};

let shared: Workforce | undefined;
export const workforce = () => (shared ??= new Workforce({ store: new DatabaseStore(), model, apps: connectedApps, people: xrogaTeams }));
/** Off until the release has the workforce tables. While off, no route is served and the clock does nothing here. */
export const workforceOn = () => process.env.WORKFORCE_ENABLED === 'true';
export const processDueWorkforce = async () => (workforceOn() ? workforce().tick() : undefined);
