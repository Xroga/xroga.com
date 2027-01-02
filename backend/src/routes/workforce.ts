/**
 * AI employees (/employees). The actor is always the verified session user; the body only says what they want done, and
 * services/workforce/service.ts decides whether they may.
 */
import { Router, type Response } from 'express';
import { z } from 'zod';
import type { AuthRequest } from '../middleware/auth.js';
import { requireTenantContext, type TenantContext } from '../security/tenantContext.js';
import { DEPARTMENTS, PACKS, TEMPLATES } from '../services/workforce/catalog.js';
import { WorkforceError, type Workforce } from '../services/workforce/service.js';

const id = z.string().uuid();
const name = z.string().trim().min(1).max(40);
const short = z.string().trim().min(1).max(120);
const long = z.string().trim().min(1).max(8000);
const role = z.enum(['member', 'viewer']);
const department = z.string().trim().min(1).max(60);
const person = z.string().min(1).max(80);

export function createWorkforceRouter(service: () => Workforce): Router {
  const router = Router();

  function route<S extends z.ZodTypeAny>(method: 'get' | 'post' | 'patch' | 'delete', path: string, schema: S,
    handler: (context: TenantContext, input: z.infer<S>, params: Record<string, string>) => Promise<unknown>) {
    router[method](path, async (req: AuthRequest, res: Response) => {
      res.setHeader('Cache-Control', 'private, no-store');
      let context: TenantContext;
      try { context = requireTenantContext(req.tenantContext); } catch { return void res.status(401).json({ error: 'Sign in required.' }); }
      const ids = Object.entries(req.params).every(([key, value]) => (key === 'user' ? person : id).safeParse(value).success);
      const parsed = schema.safeParse(method === 'get' ? req.query : req.body ?? {});
      if (!ids || !parsed.success) return void res.status(400).json({ error: 'Check the details and try again.' });
      try {
        res.json((await handler(context, parsed.data, req.params as Record<string, string>)) ?? { ok: true });
      } catch (error) {
        if (error instanceof WorkforceError) return void res.status(error.status).json({ error: error.message });
        if ((error as { code?: string })?.code === 'OUT_OF_TOKENS') return void res.status(402).json({ error: 'Your plan has run out of actions.' });
        console.warn('[workforce] request failed', error instanceof Error ? error.name : 'unknown');
        res.status(503).json({ error: 'Your workforce could not be reached just now. Try again.' });
      }
    });
  }

  router.get('/marketplace', (_req, res) => void res.json({ departments: DEPARTMENTS, templates: TEMPLATES, packs: PACKS }));
  route('get', '/', z.object({ company: id.optional() }), (c, q) => service().overview(c, q.company));
  route('post', '/recommend', z.object({ text: long }), async (_c, b) => service().recommend(b.text));
  route('post', '/ask', z.object({ text: z.string().trim().min(2).max(2000) }), (c, b) => service().ask(c, b.text));
  route('post', '/draft-employee', z.object({ idea: z.string().trim().min(5).max(2000) }), (c, b) => service().draftEmployee(c, b.idea));
  route('post', '/companies', z.object({ name: z.string().trim().min(2).max(60), business: z.string().trim().max(2000).default(''), timezone: z.string().max(64).default('UTC'), teamId: id.nullish() }),
    (c, b) => service().createCompany(c, b as Parameters<Workforce['createCompany']>[1]));
  route('get', '/c/:company/accounts', z.object({ q: z.string().trim().min(3).max(120) }), (c, q, p) => service().searchAccounts(c, p.company!, q.q));
  route('post', '/c/:company/accounts', z.object({ userId: z.string().uuid(), role: role.default('member') }), (c, b, p) => service().inviteAccount(c, p.company!, b.userId, b.role!));
  route('post', '/invitations/:invitation', z.object({ accept: z.boolean() }), (c, b, p) => service().respondInvitation(c, p.invitation!, b.accept));
  route('post', '/c/:company/invite', z.object({ role: role.default('member') }), (c, b, p) => service().invite(c, p.company!, b.role!));
  route('patch', '/c/:company/people/:user', z.object({ jobTitle: z.string().trim().max(80).default(''), department: z.string().trim().max(60).default(''), managerUserId: person.nullable().default(null), managerEmployeeId: id.nullable().default(null) }),
    (c, b, p) => service().setPerson(c, p.company!, p.user!, b as Parameters<Workforce['setPerson']>[3]));

  route('post', '/c/:company/hire', z.object({ templateIds: z.array(z.string().max(60)).min(1).max(40) }), (c, b, p) => service().hire(c, p.company!, b.templateIds));
  route('post', '/c/:company/employees', z.object({ name, title: short, department, instructions: long, apps: z.array(z.string().max(60)).max(30).optional(), characterId: z.string().max(60).optional(), knowledge: z.string().trim().max(8000).optional() }), (c, b, p) => service().createCustom(c, p.company!, b as Parameters<Workforce['createCustom']>[2]));
  route('post', '/c/:company/employees/:employee/clone', z.object({}), (c, _b, p) => service().clone(c, p.company!, p.employee!));
  route('patch', '/c/:company/employees/:employee', z.object({
    name: name.optional(), title: short.optional(), department: department.optional(), instructions: long.optional(), responsibilities: z.array(short).max(20).optional(),
    apps: z.array(z.string().max(60)).max(30).optional(), level: z.enum(['read', 'draft', 'act']).optional(), status: z.enum(['active', 'paused', 'retired']).optional(),
    monthlyTaskLimit: z.number().int().min(0).max(1000).optional(), managerEmployeeId: id.nullable().optional(), managerUserId: person.nullable().optional(),
  }).strict(), (c, b, p) => service().updateEmployee(c, p.company!, p.employee!, b));
  route('get', '/c/:company/employees/:employee', z.object({}), (c, _q, p) => service().employeeRecord(c, p.company!, p.employee!));
  route('post', '/c/:company/employees/:employee/notes', z.object({ kind: z.enum(['knowledge', 'memory']), text: long }), (c, b, p) => service().addNote(c, p.company!, p.employee!, b.kind, b.text));
  route('delete', '/c/:company/notes/:note', z.object({}), (c, _b, p) => service().removeNote(c, p.company!, p.note!));
  route('post', '/c/:company/employees/:employee/chat', z.object({ message: long }), (c, b, p) => service().chat(c, p.company!, p.employee!, b.message));

  route('post', '/c/:company/projects', z.object({ objective: long, employeeIds: z.array(id).max(60).optional() }), (c, b, p) => service().startProject(c, p.company!, b as { objective: string; employeeIds?: string[] }));
  route('post', '/c/:company/tasks', z.object({ title: short, instructions: long, employeeId: id.optional(), userId: person.optional(), read: z.string().trim().max(500).optional(), action: z.string().trim().max(1000).optional() }),
    (c, b, p) => service().assign(c, p.company!, b as Parameters<Workforce['assign']>[2]));
  route('post', '/c/:company/tasks/:task/submit', z.object({ result: long }), (c, b, p) => service().submitTask(c, p.company!, p.task!, b.result));
  route('post', '/c/:company/tasks/:task/decide', z.object({ approve: z.boolean() }), (c, b, p) => service().decide(c, p.company!, p.task!, b.approve));
  route('post', '/c/:company/projects/:project/cancel', z.object({}), (c, _b, p) => service().cancel(c, p.company!, p.project!));
  route('post', '/c/:company/projects/:project/retry', z.object({}), (c, _b, p) => service().retry(c, p.company!, p.project!));

  route('post', '/c/:company/duties', z.object({ employeeId: id, title: short, instructions: long, condition: z.string().trim().max(500).optional(), repeat: z.record(z.unknown()), timezone: z.string().max(64).optional() }),
    (c, b, p) => service().createDuty(c, p.company!, b as Parameters<Workforce['createDuty']>[2]));
  route('patch', '/c/:company/duties/:duty', z.object({ enabled: z.boolean().optional(), employeeId: id.optional(), title: short.optional(), instructions: long.optional(), condition: z.string().trim().max(500).nullable().optional(), repeat: z.record(z.unknown()).optional(), timezone: z.string().max(64).optional() }).strict(),
    (c, b, p) => service().updateDuty(c, p.company!, p.duty!, b));
  route('post', '/c/:company/duties/:duty/run', z.object({}), (c, _b, p) => service().runDuty(c, p.company!, p.duty!));
  route('delete', '/c/:company/duties/:duty', z.object({}), (c, _b, p) => service().removeDuty(c, p.company!, p.duty!));

  return router;
}
