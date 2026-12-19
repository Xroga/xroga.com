export interface AgentTask { id: string; title: string; parentId?: string; dependsOn: string[]; state: string; attempts: number; detail?: string }
export interface AgentRun { runId: string; status: string; waitUntil?: string; answer?: string; tasks: AgentTask[] }

export interface GraphNode { task: AgentTask; level: number; row: number }
export interface GraphEdge { from: string; to: string; kind: 'spawn' | 'depends' }

/** Nodes are exactly the run's tasks; edges are exactly its spawn and dependency relations. Nothing is added for show. */
export function layoutAgents(tasks: readonly AgentTask[]): { nodes: GraphNode[]; edges: GraphEdge[]; levels: number } {
  const ids = new Set(tasks.map(task => task.id));
  const edges: GraphEdge[] = [];
  for (const task of tasks) {
    if (task.parentId && ids.has(task.parentId) && !task.dependsOn.includes(task.parentId)) edges.push({ from: task.parentId, to: task.id, kind: 'spawn' });
    for (const dep of task.dependsOn) if (ids.has(dep)) edges.push({ from: dep, to: task.id, kind: 'depends' });
  }
  const level = new Map<string, number>();
  const into = new Map<string, string[]>();
  for (const edge of edges) into.set(edge.to, [...(into.get(edge.to) ?? []), edge.from]);
  const visit = (id: string, trail: Set<string>): number => {
    const known = level.get(id);
    if (known !== undefined) return known;
    if (trail.has(id)) return 0;
    trail.add(id);
    const value = Math.max(-1, ...(into.get(id) ?? []).map(from => visit(from, trail))) + 1;
    trail.delete(id);
    level.set(id, value);
    return value;
  };
  const rows = new Map<number, number>();
  const nodes = tasks.map(task => {
    const l = visit(task.id, new Set());
    const row = rows.get(l) ?? 0;
    rows.set(l, row + 1);
    return { task, level: l, row };
  });
  return { nodes, edges, levels: nodes.reduce((max, node) => Math.max(max, node.level + 1), 0) };
}

export const STATE_LABEL: Record<string, string> = {
  pending: 'Queued', running: 'Working', succeeded: 'Done', failed: 'Failed', blocked: 'Blocked by an earlier step', skipped: 'Cancelled',
};
export const RUN_LABEL: Record<string, string> = {
  running: 'Working', succeeded: 'Done', failed: 'Failed', incomplete: 'Stopped before finishing', cancelled: 'Cancelled',
  cancellation_requested: 'Cancelling — work already in progress is being stopped',
  waiting_for_provider: 'Waiting for the model provider — your task is saved and will resume automatically',
};
