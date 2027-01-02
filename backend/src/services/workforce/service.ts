/**
 * Everything a person can do with their company's workforce, and who may do it. The actor is always the verified session
 * user; a company, employee, project or task named in a request is only ever looked up inside a company that user belongs to.
 * Nothing a model writes reaches these functions, so an AI employee cannot change its own permissions, limit or status.
 *
 * owner and admin: hire, change employees, connect work to apps, approve. member: give work and do their own. viewer: look.
 */
import { buildTaskGraph } from '../../ai/taskGraph.js';
import type { TenantContext } from '../../security/tenantContext.js';
import { nextRun, parseSchedule } from './schedule.js';
import { DEPARTMENTS, PACKS, TEMPLATES, templateById, type Template } from './catalog.js';
import { advance, FREE_AT, insertTask, logEvent, ownerContext, parseJson, persona, resetForRetry, stopRunning, tasksRunThisMonth, type EnginePorts } from './engine.js';
import type { Company, Duty, Employee, Event, HumanRole, Level, Note, Person, PersonDetails, Project, Task } from './types.js';

export class WorkforceError extends Error {
  constructor(readonly status: number, message: string) { super(message); this.name = 'WorkforceError'; }
}
const fail = (status: number, message: string): never => { throw new WorkforceError(status, message); };
const RANK: Record<HumanRole, number> = { viewer: 0, member: 1, admin: 2, owner: 3 };

/** Every cat in the collection. One company never has two employees wearing the same one until all are taken. */
export const CHARACTERS: readonly string[] = [...new Set(TEMPLATES.map((one) => one.character))];
const freeCharacter = (preferred: string | undefined, taken: ReadonlySet<string>) =>
  preferred && !taken.has(preferred) ? preferred : CHARACTERS.find((one) => !taken.has(one)) ?? preferred ?? CHARACTERS[0]!;

export interface EmployeePatch {
  name?: string; title?: string; department?: string; instructions?: string; responsibilities?: string[]; apps?: string[];
  level?: Level; status?: Employee['status']; monthlyTaskLimit?: number; managerEmployeeId?: string | null; managerUserId?: string | null;
}

const dutyWork = (duty: Duty) => duty.condition ? `${duty.instructions}\n\nReport only if this holds: ${duty.condition}. If it does not, say in one line that it does not.` : duty.instructions;

export class Workforce {
  /** Work started by a request keeps going after it is answered. Tests wait for it here. */
  readonly background = new Set<Promise<void>>();

  constructor(readonly ports: EnginePorts) {}

  private get store() { return this.ports.store; }
  private now() { return this.ports.now?.() ?? Date.now(); }

  kick(projectId: string): void {
    const work = advance(this.ports, projectId).catch((error) => console.warn('[workforce] advance failed', error instanceof Error ? error.name : 'unknown'));
    this.background.add(work);
    void work.finally(() => this.background.delete(work));
  }
  async settle(): Promise<void> { while (this.background.size) await Promise.all(this.background); }

  /** Companies the actor owns, and companies of the Xroga teams they belong to. */
  async companies(context: TenantContext): Promise<Array<Company & { role: HumanRole }>> {
    const owned = await this.store.select<Company>('workforce_companies', { eq: { owner_id: context.userId } });
    const teams = await this.ports.people.teams(context);
    const shared = teams.length ? await this.store.select<Company>('workforce_companies', { in: { team_id: teams.map((team) => team.id) } }) : [];
    const all = new Map<string, Company & { role: HumanRole }>();
    // Joining a team never makes someone the owner of the company's AI employees and connected apps.
    for (const one of shared) { const role = teams.find((team) => team.id === one.team_id)!.role; all.set(one.id, { ...one, role: role === 'owner' ? 'admin' : role }); }
    for (const one of owned) all.set(one.id, { ...one, role: 'owner' });
    return [...all.values()].sort((a, b) => a.created_at.localeCompare(b.created_at));
  }

  private async access(context: TenantContext, companyId: string, at: HumanRole = 'viewer') {
    const company = (await this.companies(context)).find((one) => one.id === companyId) ?? fail(404, 'That company was not found.');
    if (RANK[company.role] < RANK[at]) fail(403, 'You do not have permission to do that.');
    return company;
  }

  private async one<T>(table: Parameters<EnginePorts['store']['select']>[0], companyId: string, id: string, what: string): Promise<T> {
    const [row] = await this.store.select<T>(table, { eq: { id, company_id: companyId }, limit: 1 });
    return row ?? fail(404, `That ${what} was not found.`);
  }

  private async roster(company: Company, context: TenantContext): Promise<Person[]> {
    if (!company.team_id) return [{ userId: company.owner_id, name: 'Owner', role: 'owner' }];
    const people = await this.ports.people.roster(context, company.team_id);
    return people.map((one) => ({ ...one, role: one.userId === company.owner_id ? 'owner' : one.role === 'owner' ? 'admin' : one.role }));
  }

  async overview(context: TenantContext, companyId?: string) {
    const companies = await this.companies(context);
    const company = companies.find((one) => one.id === companyId) ?? companies[0] ?? null;
    const invitations = await this.ports.people.invitations(context);
    if (!company) return { me: context.userId, companies, company: null, invitations, teams: (await this.ports.people.teams(context)).filter((team) => RANK[team.role] >= RANK.admin) };
    const eq = { company_id: company.id };
    const [people, details, employees, projects, duties, events] = await Promise.all([
      this.roster(company, context),
      this.store.select<PersonDetails>('workforce_people', { eq }),
      this.store.select<Employee>('workforce_employees', { eq, order: { column: 'created_at' } }),
      this.store.select<Project>('workforce_projects', { eq, order: { column: 'created_at', descending: true }, limit: 50 }),
      this.store.select<Duty>('workforce_duties', { eq, order: { column: 'created_at' } }),
      this.store.select<Event>('workforce_events', { eq, order: { column: 'created_at', descending: true }, limit: 200 }),
    ]);
    const tasks = projects.length ? await this.store.select<Task>('workforce_tasks', { eq, in: { project_id: projects.map((one) => one.id) }, order: { column: 'created_at' } }) : [];
    const used = Object.fromEntries(await Promise.all(employees.map(async (one) => [one.id, await tasksRunThisMonth(this.store, company.id, one.id, this.now())] as const)));
    return {
      me: context.userId, companies, company, invitations, teams: [],
      people: people.map((person) => ({ ...person, ...(details.find((one) => one.user_id === person.userId) ?? {}) })),
      employees, used,
      projects: projects.map(({ graph: _graph, claimed_until: _claim, revision: _revision, ...project }) => project),
      tasks, duties, events: events.filter((one) => one.kind !== 'task_run' || one.employee_id),
    };
  }

  async createCompany(context: TenantContext, input: { name: string; business: string; timezone: string; teamId?: string | null }): Promise<Company> {
    if ((await this.store.select('workforce_companies', { eq: { owner_id: context.userId } })).length >= 5) fail(429, 'You can have up to five companies.');
    if (input.teamId) {
      const team = (await this.ports.people.teams(context)).find((one) => one.id === input.teamId);
      if (!team || team.role !== 'owner') fail(403, 'Only your own team can be attached to your company.');
    }
    const company = await this.store.insert<Company>('workforce_companies', { owner_id: context.userId, team_id: input.teamId ?? null, name: input.name, business: input.business, timezone: validZone(input.timezone) });
    await logEvent(this.store, company.id, 'company_created', `${company.name} was set up.`, { actor_user_id: context.userId });
    return company;
  }

  /** The company's Xroga team, made the first time the owner invites someone. */
  private async teamOf(context: TenantContext, companyId: string) {
    const company = await this.access(context, companyId, 'owner');
    if (company.team_id) return { company, teamId: company.team_id };
    const team = await this.ports.people.createTeam(context, company.name.slice(0, 60));
    await this.store.update('workforce_companies', { eq: { id: company.id } }, { team_id: team.id });
    return { company, teamId: team.id };
  }

  async searchAccounts(context: TenantContext, companyId: string, query: string) {
    const { teamId } = await this.teamOf(context, companyId);
    return this.ports.people.search(context, teamId, query);
  }

  async inviteAccount(context: TenantContext, companyId: string, userId: string, role: 'member' | 'viewer') {
    const { company, teamId } = await this.teamOf(context, companyId);
    await this.ports.people.inviteUser(context, teamId, userId, role);
    await logEvent(this.store, company.id, 'invited', `An Xroga account was invited as a ${role}.`, { actor_user_id: context.userId });
  }

  /** The invited account answers. The team service refuses anyone else's invitation. */
  respondInvitation(context: TenantContext, invitationId: string, accept: boolean) {
    return this.ports.people.respond(context, invitationId, accept);
  }

  async invite(context: TenantContext, companyId: string, role: 'member' | 'viewer') {
    const { company, teamId } = await this.teamOf(context, companyId);
    const link = await this.ports.people.inviteLink(context, teamId, role);
    await logEvent(this.store, company.id, 'invited', `An invitation link for a ${role} was created.`, { actor_user_id: context.userId });
    return link;
  }

  /** Suggests roles for a business and goal from their words. It is only a suggestion: hiring is the person's click. */
  recommend(text: string): { pack: string | null; templates: string[] } {
    const words = text.toLowerCase();
    const has = (pattern: RegExp) => pattern.test(words);
    const industry = has(/e-?commerce|online (store|shop)|shopify|sell(ing)? (clothes|clothing|products)/) ? 'online-store'
      : has(/agency/) ? 'agency' : has(/saas|software|app\b|startup/) ? 'software' : has(/consult/) ? 'consultancy' : has(/restaurant|hotel|cafe|caf\u00e9/) ? 'restaurant' : has(/clinic|dentist|doctor|medical/) ? 'clinic' : has(/real estate|property|rental/) ? 'real-estate'
        : has(/school|academy|teach|student/) ? 'school' : has(/legal|contract|law firm/) ? 'law-office' : has(/nonprofit|non-profit|charity|ngo\b/) ? 'nonprofit'
        : has(/youtube|creator|influencer/) ? 'creator' : has(/shipping|logistics|warehouse|supplier/) ? 'logistics' : has(/salon|local|shop/) ? 'local-business' : null;
    const picked = new Set(industry ? PACKS.find((one) => one.id === industry)!.templates : []);
    const add = (pattern: RegExp, ...ids: string[]) => { if (has(pattern)) ids.forEach((id) => picked.add(id)); };
    add(/market|campaign|launch|brand|seo|traffic/, 'marketing-director', 'seo', 'writer', 'market');
    add(/social|instagram|linkedin|post/, 'social');
    add(/sales|leads?|outreach|crm/, 'sales', 'crm');
    add(/support|customer|ticket|enquir/, 'support');
    add(/code|develop|build|website|bug|test/, 'code', 'qa');
    add(/financ|invoice|budget|account/, 'finance', 'invoice');
    add(/hir(e|ing)|recruit|onboard|hr\b/, 'recruiter', 'onboarding');
    add(/report|analytics|metrics|data/, 'analyst', 'data');
    add(/design|creative|logo/, 'designer');
    add(/research|competitor/, 'market', 'researcher');
    // The wider catalogue is matched on the words of each role's title and department.
    if (picked.size < 6) {
      const said = new Set(words.split(/[^a-z]+/).filter((word) => word.length > 3));
      const score = (one: Template) => `${one.title} ${one.department} ${one.responsibilities.join(' ')}`.toLowerCase().split(/[^a-z]+/).filter((word) => said.has(word)).length;
      for (const one of TEMPLATES.map((template) => ({ template, points: score(template) })).filter((one) => one.points).sort((a, b) => b.points - a.points).slice(0, 6 - picked.size)) picked.add(one.template.id);
    }
    if (!picked.size) ['ceo-assistant', 'researcher', 'writer'].forEach((id) => picked.add(id));
    return { pack: industry, templates: [...picked] };
  }

  async hire(context: TenantContext, companyId: string, templateIds: string[]): Promise<Employee[]> {
    await this.access(context, companyId, 'admin');
    const wanted = [...new Set(templateIds)].map((id) => templateById(id) ?? fail(400, 'That role is not in the marketplace.'));
    const existing = await this.store.select<Employee>('workforce_employees', { eq: { company_id: companyId } });
    if (existing.filter((one) => one.status !== 'retired').length + wanted.length > 60) fail(429, 'A company can have up to 60 AI employees.');
    const taken = new Set(existing.filter((one) => one.status !== 'retired').map((one) => one.character_id));
    const hired: Employee[] = [];
    // Leads first, so specialists hired with them can report to them.
    for (const template of [...wanted].sort((a, b) => Number(Boolean(b.lead)) - Number(Boolean(a.lead)))) {
      // Hiring a whole team again fills the gaps instead of doubling the people already there.
      if (wanted.length > 1 && existing.some((one) => one.template_id === template.id && one.status !== 'retired')) continue;
      const leads = [...existing, ...hired].filter((one) => one.is_lead && one.status !== 'retired');
      const manager = leads.find((one) => one.department === template.department) ?? (template.lead ? undefined : leads.find((one) => one.department === 'Management'));
      const character = freeCharacter(template.character, taken);
      taken.add(character);
      const employee = await this.store.insert<Employee>('workforce_employees', {
        company_id: companyId, ...fromTemplate(template), character_id: character,
        manager_employee_id: manager?.id ?? null, manager_user_id: manager ? null : context.userId,
      });
      hired.push(employee);
      await logEvent(this.store, companyId, 'hired', `${employee.name} joined as ${employee.title}.`, { employee_id: employee.id, actor_user_id: context.userId });
    }
    return hired;
  }

  /** A short answer before anyone is hired or given work. It starts nothing; the suggested roles come from the catalogue. */
  async ask(context: TenantContext, question: string): Promise<{ answer: string; templates: string[] }> {
    const answer = (await this.ports.model(context,
      'You are Xroga, helping someone decide how AI employees can do their work. Answer in at most 120 words, plainly and directly. You have not done any work yet and must not claim you did.',
      question, false)).trim();
    return { answer, templates: this.recommend(question).templates.slice(0, 4) };
  }

  /** Turns a person's own idea into a job description they can edit before creating the employee. */
  async draftEmployee(context: TenantContext, idea: string): Promise<{ name: string; title: string; department: string; instructions: string; apps: string[] }> {
    const raw = parseJson(await this.ports.model(context,
      `Design one AI employee from the idea. Reply with JSON only: {"name":"a short friendly name","title":"job title","department":"one of: ${DEPARTMENTS.join(', ')}","instructions":"how to do the job, what to deliver, and what never to do","apps":["composio toolkit slugs it would need"]}`,
      idea, true)) ?? {};
    const text = (value: unknown, size: number, fallback: string) => typeof value === 'string' && value.trim() ? value.trim().slice(0, size) : fallback;
    const closest = templateById(this.recommend(idea).templates[0]!)!;
    return {
      name: text(raw.name, 40, 'Spark'), title: text(raw.title, 120, idea.split(/[.\n]/)[0]!.slice(0, 60)),
      department: DEPARTMENTS.find((one) => one === raw.department) ?? closest.department,
      instructions: text(raw.instructions, 8000, `${idea}\n\nAsk for anything missing, show your work, and never change anything outside without approval.`),
      apps: (Array.isArray(raw.apps) ? raw.apps : closest.apps).map((app) => String(app).toLowerCase().replace(/[^a-z0-9_-]/g, '')).filter(Boolean).slice(0, 10),
    };
  }

  async createCustom(context: TenantContext, companyId: string, input: { name: string; title: string; department: string; instructions: string; apps?: string[]; characterId?: string; knowledge?: string }): Promise<Employee> {
    await this.access(context, companyId, 'admin');
    const existing = await this.store.select<Employee>('workforce_employees', { eq: { company_id: companyId } });
    if (existing.filter((one) => one.status !== 'retired').length >= 60) fail(429, 'A company can have up to 60 AI employees.');
    const employee = await this.store.insert<Employee>('workforce_employees', {
      company_id: companyId, template_id: null, name: input.name, title: input.title, department: input.department, instructions: input.instructions,
      // The look the person picked is kept even if another employee wears it: it was their choice.
      character_id: input.characterId && CHARACTERS.includes(input.characterId) ? input.characterId : freeCharacter(undefined, new Set(existing.map((one) => one.character_id))),
      responsibilities: [], skills: [], apps: (input.apps ?? []).map((app) => app.toLowerCase().replace(/[^a-z0-9_-]/g, '')).filter(Boolean), level: 'draft', status: 'active', monthly_task_limit: 200, manager_employee_id: null, manager_user_id: context.userId, is_lead: false,
    });
    if (input.knowledge) await this.store.insert('workforce_notes', { company_id: companyId, employee_id: employee.id, kind: 'knowledge', text: input.knowledge, created_by: context.userId });
    await logEvent(this.store, companyId, 'hired', `${employee.name} joined as ${employee.title}.`, { employee_id: employee.id, actor_user_id: context.userId });
    return employee;
  }

  async clone(context: TenantContext, companyId: string, employeeId: string): Promise<Employee> {
    await this.access(context, companyId, 'admin');
    const source = await this.one<Employee>('workforce_employees', companyId, employeeId, 'employee');
    const existing = await this.store.select<Employee>('workforce_employees', { eq: { company_id: companyId } });
    const { id: _id, created_at: _created, seq: _seq, ...copy } = source as Employee & { seq?: number };
    const made = await this.store.insert<Employee>('workforce_employees', { ...copy, name: `${source.name} II`.slice(0, 40), status: 'active', character_id: freeCharacter(undefined, new Set(existing.map((one) => one.character_id))) });
    await logEvent(this.store, companyId, 'hired', `${made.name} joined as a copy of ${source.name}.`, { employee_id: made.id, actor_user_id: context.userId });
    return made;
  }

  async updateEmployee(context: TenantContext, companyId: string, employeeId: string, patch: EmployeePatch): Promise<Employee> {
    const company = await this.access(context, companyId, 'admin');
    const employee = await this.one<Employee>('workforce_employees', companyId, employeeId, 'employee');
    if (patch.managerEmployeeId) {
      const all = await this.store.select<Employee>('workforce_employees', { eq: { company_id: companyId } });
      // A reporting line must end at a person, never come back round.
      for (let at = all.find((one) => one.id === patch.managerEmployeeId) ?? fail(404, 'That manager was not found.'), steps = 0; at; steps++) {
        if (at.id === employeeId || steps > 60) fail(400, 'Reporting lines cannot form a circle.');
        at = all.find((one) => one.id === at!.manager_employee_id)!;
      }
    }
    if (patch.managerUserId && !(await this.roster(company, context)).some((one) => one.userId === patch.managerUserId)) fail(404, 'That manager was not found.');
    const manager = patch.managerEmployeeId !== undefined || patch.managerUserId !== undefined
      ? { manager_employee_id: patch.managerEmployeeId ?? null, manager_user_id: patch.managerEmployeeId ? null : patch.managerUserId ?? null } : {};
    const changes = Object.fromEntries(Object.entries({
      name: patch.name, title: patch.title, department: patch.department, instructions: patch.instructions, responsibilities: patch.responsibilities,
      apps: patch.apps?.map((app) => app.toLowerCase().replace(/[^a-z0-9_-]/g, '')).filter(Boolean), level: patch.level, status: patch.status,
      monthly_task_limit: patch.monthlyTaskLimit, ...manager,
    }).filter(([, value]) => value !== undefined));
    const [updated] = await this.store.update<Employee>('workforce_employees', { eq: { id: employee.id, company_id: companyId } }, changes);
    const what = patch.status && patch.status !== employee.status ? `${employee.name} is now ${patch.status}.` : `${employee.name}'s settings were changed.`;
    await logEvent(this.store, companyId, 'employee_changed', what, { employee_id: employee.id, actor_user_id: context.userId });
    return updated!;
  }

  async setPerson(context: TenantContext, companyId: string, userId: string, input: { jobTitle: string; department: string; managerUserId: string | null; managerEmployeeId: string | null }) {
    const company = await this.access(context, companyId, 'admin');
    const people = await this.roster(company, context);
    if (!people.some((one) => one.userId === userId)) fail(404, 'That person is not in this company.');
    if (input.managerUserId && (input.managerUserId === userId || !people.some((one) => one.userId === input.managerUserId))) fail(400, 'Choose another manager.');
    if (input.managerEmployeeId) await this.one('workforce_employees', companyId, input.managerEmployeeId, 'manager');
    const row = { job_title: input.jobTitle, department: input.department, manager_user_id: input.managerEmployeeId ? null : input.managerUserId, manager_employee_id: input.managerEmployeeId };
    const changed = await this.store.update('workforce_people', { eq: { company_id: companyId, user_id: userId } }, row);
    if (!changed.length) await this.store.insert('workforce_people', { company_id: companyId, user_id: userId, ...row });
  }

  private async newProject(company: Company & { role: HumanRole }, actor: string, objective: string, team: string[], extra: Partial<Project> = {}): Promise<Project> {
    const open = await this.store.select<Project>('workforce_projects', { eq: { company_id: company.id }, in: { status: ['planning', 'running'] } });
    if (open.length >= 10) fail(429, 'Ten projects are already running. Wait for one to finish.');
    return this.store.insert<Project>('workforce_projects', {
      company_id: company.id, objective, status: 'planning', created_by: actor, manager_employee_id: null, team,
      apps_allowed: RANK[company.role] >= RANK.admin, graph: null, deliverable: null, note: null, duty_id: null, revision: 0, claimed_until: FREE_AT, ...extra,
    });
  }

  async startProject(context: TenantContext, companyId: string, input: { objective: string; employeeIds?: string[] }): Promise<Project> {
    const company = await this.access(context, companyId, 'member');
    const active = (await this.store.select<Employee>('workforce_employees', { eq: { company_id: companyId } })).filter((one) => one.status === 'active');
    const chosen = input.employeeIds?.length ? active.filter((one) => input.employeeIds!.includes(one.id)) : active;
    if (!chosen.length) fail(409, 'Hire at least one AI employee first.');
    const project = await this.newProject(company, context.userId, input.objective, chosen.map((one) => one.id));
    await logEvent(this.store, companyId, 'project_started', input.objective, { project_id: project.id, actor_user_id: context.userId });
    this.kick(project.id);
    return project;
  }

  /** One assignment to one AI employee or person: the same engine with a single step. */
  private async single(company: Company & { role: HumanRole }, actor: string, input: { title: string; instructions: string; employeeId?: string; userId?: string; read?: string; action?: string }, extra: Partial<Project> = {}): Promise<Project> {
    const project = await this.newProject(company, actor, input.title, input.employeeId ? [input.employeeId] : [], { status: 'running', ...extra });
    await insertTask(this.store, project, {
      node_id: 't1', title: input.title, instructions: input.instructions, assignee_employee_id: input.employeeId ?? null, assignee_user_id: input.userId ?? null,
      read_request: input.read || null, action_request: input.action || null,
    });
    const graph = buildTaskGraph(project.id, [{ id: 't1', title: input.title }]);
    await this.store.update('workforce_projects', { eq: { id: project.id } }, { graph });
    await logEvent(this.store, company.id, 'assigned', input.title, { project_id: project.id, employee_id: input.employeeId ?? null, actor_user_id: actor });
    return project;
  }

  async assign(context: TenantContext, companyId: string, input: { title: string; instructions: string; employeeId?: string; userId?: string; read?: string; action?: string }): Promise<Project> {
    const company = await this.access(context, companyId, 'member');
    if (Boolean(input.employeeId) === Boolean(input.userId)) fail(400, 'Choose one AI employee or one person.');
    if (input.employeeId) {
      const employee = await this.one<Employee>('workforce_employees', companyId, input.employeeId, 'employee');
      if (employee.status !== 'active') fail(409, `${employee.name} is ${employee.status}.`);
    } else if (!(await this.roster(company, context)).some((one) => one.userId === input.userId && one.role !== 'viewer')) fail(404, 'That person cannot be given work here.');
    const project = await this.single(company, context.userId, input);
    this.kick(project.id);
    return project;
  }

  async submitTask(context: TenantContext, companyId: string, taskId: string, result: string): Promise<void> {
    const company = await this.access(context, companyId, 'member');
    const task = await this.one<Task>('workforce_tasks', companyId, taskId, 'task');
    if (!task.assignee_user_id) fail(409, 'Only a task given to a person can be handed in.');
    if (task.assignee_user_id !== context.userId && RANK[company.role] < RANK.admin) fail(403, 'This task belongs to someone else.');
    if (task.status !== 'waiting_person') fail(409, 'This task is not waiting to be handed in.');
    await this.store.update('workforce_tasks', { eq: { id: task.id } }, { result, status: 'done', resolution: { type: 'submitted', text: result, by: context.userId } });
    await logEvent(this.store, companyId, 'handed_in', task.title, { project_id: task.project_id, task_id: task.id, actor_user_id: context.userId });
    this.kick(task.project_id);
  }

  /** A person's yes or no to one exact prepared action. The claim on the task makes a second click do nothing. */
  async decide(context: TenantContext, companyId: string, taskId: string, approve: boolean): Promise<{ note: string }> {
    const company = await this.access(context, companyId, 'admin');
    const task = await this.one<Task>('workforce_tasks', companyId, taskId, 'task');
    if (task.status !== 'waiting_approval' || !task.proposal) fail(409, 'This is not waiting for approval.');
    const [claimed] = await this.store.update<Task>('workforce_tasks', { eq: { id: task.id, status: 'waiting_approval' } }, { status: approve ? 'working' : 'failed' });
    if (!claimed) fail(409, 'This was already decided.');
    let note = 'Rejected. Nothing was done.';
    let done = false;
    if (approve) {
      const ran = await this.ports.apps.runApproved(ownerContext(company), task.proposal!).catch(() => ({ done: false, note: 'It is not certain that this was done, so it was not tried again.' }));
      note = ran.note; done = ran.done;
    }
    await this.store.update('workforce_tasks', { eq: { id: task.id } }, {
      status: done ? 'done' : 'failed', note, result: `${task.result ?? ''}\n\n${note}`.trim(),
      resolution: { type: done ? 'approved' : 'rejected', text: note, by: context.userId },
    });
    await logEvent(this.store, companyId, approve ? (done ? 'approved' : 'action_failed') : 'rejected', note, { project_id: task.project_id, task_id: task.id, employee_id: task.assignee_employee_id, actor_user_id: context.userId });
    this.kick(task.project_id);
    return { note };
  }

  async cancel(context: TenantContext, companyId: string, projectId: string): Promise<void> {
    const company = await this.access(context, companyId, 'member');
    const project = await this.one<Project>('workforce_projects', companyId, projectId, 'project');
    if (project.created_by !== context.userId && RANK[company.role] < RANK.admin) fail(403, 'Only whoever started it, or an admin, can cancel it.');
    if (project.status === 'done') fail(409, 'It is already finished.');
    await this.store.update('workforce_projects', { eq: { id: projectId } }, { status: 'cancelled', note: 'Cancelled.' });
    stopRunning(projectId);
    for (const status of ['queued', 'working', 'waiting_approval', 'waiting_person', 'blocked'] as const) {
      await this.store.update('workforce_tasks', { eq: { project_id: projectId, status } }, { status: 'cancelled' });
    }
    await logEvent(this.store, companyId, 'project_cancelled', project.objective, { project_id: projectId, actor_user_id: context.userId });
  }

  async retry(context: TenantContext, companyId: string, projectId: string): Promise<void> {
    await this.access(context, companyId, 'admin');
    const project = await this.one<Project>('workforce_projects', companyId, projectId, 'project');
    if (project.status !== 'failed') fail(409, 'Only a failed project can be retried.');
    await resetForRetry(this.store, project);
    this.kick(projectId);
  }

  async employeeRecord(context: TenantContext, companyId: string, employeeId: string) {
    await this.access(context, companyId);
    await this.one<Employee>('workforce_employees', companyId, employeeId, 'employee');
    const notes = await this.store.select<Note>('workforce_notes', { eq: { company_id: companyId, employee_id: employeeId }, order: { column: 'created_at' }, limit: 300 });
    // A chat is between one person and the employee; others do not read it.
    return { notes: notes.filter((one) => !one.kind.startsWith('chat') || one.created_by === context.userId) };
  }

  async addNote(context: TenantContext, companyId: string, employeeId: string, kind: 'knowledge' | 'memory', text: string): Promise<Note> {
    await this.access(context, companyId, 'admin');
    await this.one<Employee>('workforce_employees', companyId, employeeId, 'employee');
    return this.store.insert<Note>('workforce_notes', { company_id: companyId, employee_id: employeeId, kind, text, created_by: context.userId });
  }

  async removeNote(context: TenantContext, companyId: string, noteId: string): Promise<void> {
    await this.access(context, companyId, 'admin');
    await this.one<Note>('workforce_notes', companyId, noteId, 'note');
    await this.store.remove('workforce_notes', { eq: { id: noteId, company_id: companyId } });
  }

  async chat(context: TenantContext, companyId: string, employeeId: string, message: string): Promise<{ reply: string }> {
    const company = await this.access(context, companyId, 'member');
    const employee = await this.one<Employee>('workforce_employees', companyId, employeeId, 'employee');
    if (employee.status !== 'active') fail(409, `${employee.name} is ${employee.status}.`);
    // A reply costs a model call like a task does, so it counts against the same monthly limit.
    if (await tasksRunThisMonth(this.store, companyId, employeeId, this.now()) >= employee.monthly_task_limit) {
      fail(429, `${employee.name} has used this month's ${employee.monthly_task_limit} tasks and replies.`);
    }
    await logEvent(this.store, companyId, 'task_run', `${employee.name} replied in chat.`, { employee_id: employeeId, actor_user_id: context.userId });
    const notes = await this.store.select<Note>('workforce_notes', { eq: { company_id: companyId, employee_id: employeeId }, order: { column: 'created_at' } });
    const mine = notes.filter((one) => one.kind.startsWith('chat') && one.created_by === context.userId).slice(-20);
    const tasks = await this.store.select<Task>('workforce_tasks', { eq: { company_id: companyId, assignee_employee_id: employeeId }, order: { column: 'created_at', descending: true }, limit: 5 });
    const reply = (await this.ports.model(ownerContext(company),
      `${persona(employee, company, notes.filter((one) => !one.kind.startsWith('chat')))}\n\nYou are chatting. Nothing is started or changed from chat: when they want work done, tell them to assign it as a task.\nYour recent assignments:\n${tasks.map((one) => `- ${one.title}: ${one.status}`).join('\n') || 'none'}`,
      [...mine.map((one) => `${one.kind === 'chat_person' ? 'Them' : 'You'}: ${one.text}`), `Them: ${message}`].join('\n'), false)).trim();
    await this.store.insert('workforce_notes', { company_id: companyId, employee_id: employeeId, kind: 'chat_person', text: message, created_by: context.userId });
    await this.store.insert('workforce_notes', { company_id: companyId, employee_id: employeeId, kind: 'chat_employee', text: reply, created_by: context.userId });
    return { reply };
  }

  /** One set of rules for a new schedule and a changed one. */
  private timing(repeatInput: unknown, zone: string): { repeat: ReturnType<typeof parseSchedule>; timezone: string; next: string } {
    const timezone = validZone(zone);
    // Refused rather than quietly run at another hour.
    if (timezone !== zone) fail(400, 'That time zone is not known.');
    let repeat;
    try { repeat = parseSchedule(repeatInput); } catch (error) { return fail(400, (error as Error).message); }
    const next = nextRun(repeat, timezone, this.now()) ?? fail(400, 'That time has already passed.');
    return { repeat, timezone, next: new Date(next).toISOString() };
  }

  async createDuty(context: TenantContext, companyId: string, input: { employeeId: string; title: string; instructions: string; condition?: string; repeat: unknown; timezone?: string }): Promise<Duty> {
    const company = await this.access(context, companyId, 'admin');
    await this.one<Employee>('workforce_employees', companyId, input.employeeId, 'employee');
    if ((await this.store.select('workforce_duties', { eq: { company_id: companyId } })).length >= 100) fail(429, 'A company can have up to 100 schedules.');
    const { repeat, timezone, next } = this.timing(input.repeat, input.timezone || validZone(company.timezone));
    return this.store.insert<Duty>('workforce_duties', {
      company_id: companyId, employee_id: input.employeeId, title: input.title, instructions: input.instructions, condition: input.condition || null,
      repeat, timezone, enabled: true, next_run_at: next, last_run_at: null, created_by: context.userId,
    });
  }

  /** Pause, resume or change anything about a schedule. */
  async updateDuty(context: TenantContext, companyId: string, dutyId: string, change: { enabled?: boolean; employeeId?: string; title?: string; instructions?: string; condition?: string | null; repeat?: unknown; timezone?: string }): Promise<void> {
    await this.access(context, companyId, 'admin');
    const duty = await this.one<Duty>('workforce_duties', companyId, dutyId, 'schedule');
    if (change.employeeId) await this.one<Employee>('workforce_employees', companyId, change.employeeId, 'employee');
    const enabled = change.enabled ?? duty.enabled;
    const retimed = change.repeat !== undefined || change.timezone !== undefined || (enabled && !duty.enabled);
    const timing = retimed ? this.timing(change.repeat ?? duty.repeat, change.timezone ?? duty.timezone) : null;
    await this.store.update('workforce_duties', { eq: { id: dutyId, company_id: companyId } }, {
      enabled,
      ...(change.employeeId ? { employee_id: change.employeeId } : {}),
      ...(change.title ? { title: change.title } : {}),
      ...(change.instructions ? { instructions: change.instructions } : {}),
      ...(change.condition !== undefined ? { condition: change.condition || null } : {}),
      ...(timing ? { repeat: timing.repeat, timezone: timing.timezone, next_run_at: timing.next } : {}),
    });
  }

  /** Does the scheduled work now, without moving its next time. */
  async runDuty(context: TenantContext, companyId: string, dutyId: string): Promise<{ id: string }> {
    const company = await this.access(context, companyId, 'admin');
    const duty = await this.one<Duty>('workforce_duties', companyId, dutyId, 'schedule');
    const employee = await this.one<Employee>('workforce_employees', companyId, duty.employee_id, 'employee');
    if (employee.status !== 'active') fail(409, 'That employee is not active.');
    const project = await this.single(company, context.userId, { title: duty.title, employeeId: employee.id, instructions: dutyWork(duty) }, { duty_id: duty.id });
    this.kick(project.id);
    return { id: project.id };
  }

  async removeDuty(context: TenantContext, companyId: string, dutyId: string): Promise<void> {
    await this.access(context, companyId, 'admin');
    await this.one<Duty>('workforce_duties', companyId, dutyId, 'schedule');
    await this.store.remove('workforce_duties', { eq: { id: dutyId, company_id: companyId } });
  }

  /**
   * Part of the one scheduler tick. Runs due schedules (each claimed by moving its time first, so two ticks never run one
   * twice; after downtime it runs once, not once per missed time) and takes up projects a restart left behind.
   */
  async tick(): Promise<void> {
    const now = this.now(), at = new Date(now).toISOString();
    const due = await this.store.select<Duty>('workforce_duties', { eq: { enabled: true }, lte: { next_run_at: at }, order: { column: 'next_run_at' }, limit: 50 });
    for (const duty of due) {
      const next = nextRun(parseSchedule(duty.repeat), duty.timezone, now);
      const [won] = await this.store.update<Duty>('workforce_duties', { eq: { id: duty.id, next_run_at: duty.next_run_at } },
        { next_run_at: next === null ? null : new Date(next).toISOString(), enabled: next !== null, last_run_at: at });
      if (!won) continue;
      const [company] = await this.store.select<Company>('workforce_companies', { eq: { id: duty.company_id }, limit: 1 });
      const [employee] = await this.store.select<Employee>('workforce_employees', { eq: { id: duty.employee_id, company_id: duty.company_id }, limit: 1 });
      if (!company || !employee || employee.status !== 'active') {
        await logEvent(this.store, duty.company_id, 'schedule_skipped', `"${duty.title}" did not run: the employee is not active.`, { employee_id: duty.employee_id });
        continue;
      }
      try {
        const project = await this.single({ ...company, role: 'owner' }, duty.created_by, {
          title: duty.title, employeeId: employee.id, instructions: dutyWork(duty),
        }, { duty_id: duty.id });
        this.kick(project.id);
      } catch (error) {
        await logEvent(this.store, duty.company_id, 'schedule_skipped', `"${duty.title}" did not run: ${error instanceof Error ? error.message : 'unknown'}`, { employee_id: duty.employee_id });
      }
    }
    const stale = await this.store.select<Project>('workforce_projects', { in: { status: ['planning', 'running'] }, lte: { claimed_until: at }, limit: 20 });
    for (const project of stale) this.kick(project.id);
    // The tick's request is what keeps the instance awake, so the work is waited for.
    await this.settle();
  }
}

function fromTemplate(template: Template) {
  return {
    template_id: template.id, name: template.name, title: template.title, department: template.department,
    instructions: `${template.summary} ${template.personality} Deliver: ${template.output}. State limitations, and never change anything outside without approval.`,
    responsibilities: template.responsibilities, skills: template.skills, apps: template.apps, level: 'draft' as Level, status: 'active' as const,
    monthly_task_limit: 200, is_lead: Boolean(template.lead),
  };
}

function validZone(zone: string): string {
  try { new Intl.DateTimeFormat('en-US', { timeZone: zone }); return zone; } catch { return 'UTC'; }
}
