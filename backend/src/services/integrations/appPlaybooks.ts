/**
 * How a job in a connected app is done well: which read comes first, what that read leads to, and what the answer has to
 * say. The model picks a guide by name from those whose app is connected and relevant, or picks none; no word in the
 * request ever selects one. The guides add knowledge only: they grant nothing and refuse nothing. The knowledge was
 * learned from GitHub's MCP server (MIT) and Supabase's; the words are Xroga's own.
 */
export interface AppPlaybook {
  name: string;
  apps: readonly string[];
  /** When it fits, with the read that comes first. */
  use: string;
  /** What each read leads to. */
  reads: string;
  /** What the answer says. */
  answer: string;
  /** What to know when something is then changed. */
  acting?: string;
}

const CODE = ['github', 'gitlab', 'bitbucket'] as const;
const TRACKERS = [...CODE, 'jira', 'linear', 'asana', 'clickup', 'trello'] as const;

export const APP_PLAYBOOKS: readonly AppPlaybook[] = [
  { name: 'failed-check', apps: CODE,
    use: 'Why a build, test run, check or deployment failed. First: the runs of the branch or change in question, newest first.',
    reads: 'The failed run gives its jobs; the first job that failed gives its log. In the log the first error matters, later ones usually follow from it. Then the last run that passed: the commits between the two are the suspects. If the same job passed on another try with the same commit, it is unstable, not broken.',
    answer: 'Say what failed (job and step), the exact first error line, the likely cause and what would fix it. Tell a fault in the code apart from an unstable test, a missing secret, a full quota or an outage. If no log could be read, say so; do not guess a cause.' },
  { name: 'review-change', apps: CODE,
    use: 'Judging a pull or merge request. First: the request itself, with its description and state.',
    reads: 'Then its changed files with their differences, the state of its checks, and the reviews and threads already there. Where a change depends on code outside the difference, read that file at the same commit.',
    answer: 'Put what would break first, each point with its file and line and the case in which it goes wrong. Keep faults apart from taste. Do not repeat what a reviewer already said, and say which files were not read.',
    acting: 'A review is posted on the commit that was read. Comments are drafted on their lines and sent as one review; approving or asking for changes is the person’s decision.' },
  { name: 'open-change', apps: CODE,
    use: 'Opening, describing or landing a pull or merge request. First: the commits on the branch compared with its target.',
    reads: 'The repository’s own template for such requests; for landing, the checks, the reviews and whether the branch is behind its target.',
    answer: 'State the title, the target branch and what is still missing before it can land.',
    acting: 'The title says what changes; the text says why, what to look at first and what the difference does not show. Fill the repository’s template in, never replace it. Use the merge method the repository already uses.' },
  { name: 'review-replies', apps: CODE,
    use: 'Working through review comments left on a change. First: its review threads, with which are resolved.',
    reads: 'The file and line of each open thread as it is now, since a later commit may already have answered it.',
    answer: 'For each open thread: what is asked, whether it is right, and the change or the reply it needs. Name the ones already dealt with.',
    acting: 'Reply in the thread itself. A thread is resolved after its change is there, not before.' },
  { name: 'report-issue', apps: TRACKERS,
    use: 'Writing one bug report, task or feature request. First: a search for the same thing, by symptom and by error text, open and closed.',
    reads: 'The project’s types, labels or required fields, so that only ones that exist are used.',
    answer: 'If it is already reported, show that one instead.',
    acting: 'One problem in each. A bug report has what was done, what happened, what was expected, the exact error and the version. The title names the symptom. Only labels, types and people that exist in this project are used.' },
  { name: 'sort-backlog', apps: TRACKERS,
    use: 'Sorting a list of open issues or tasks. First: the open ones, longest untouched first.',
    reads: 'The labels and types the project has; the text and comments of any item whose title does not settle it; a search for possible duplicates.',
    answer: 'Group them: ready to work on, waiting for one named answer, duplicate of which, done already by what, not worth doing and why. Age alone is no reason to close. Say how many were looked at and how many there are.',
    acting: 'Setting labels often replaces the whole set, so the ones to keep are sent too. An item is closed with its reason and what would open it again; a duplicate names the one that stays.' },
  { name: 'board-status', apps: TRACKERS,
    use: 'Reading or updating a project board, sprint or roadmap. First: the board’s fields with their allowed values.',
    reads: 'The items with those field values, every page of them.',
    answer: 'Count items after all pages are read. Say what moved, what is stuck and what has no owner.',
    acting: 'Field values are taken from the board’s own list. Items that change to one same value are changed together.' },
  { name: 'plan-release', apps: CODE,
    use: 'Preparing a release or its notes. First: the newest release or tag.',
    reads: 'The changes merged since that tag, their labels and texts, the open items meant for this release, and the checks on the branch it is cut from.',
    answer: 'Group what changed by what it means for a user: breaking, new, fixed, security. Each line links its change. Say which version number follows from that and what is still open.',
    acting: 'Prepare it as a draft with the tag and the commit named. Publishing is the person’s decision.' },
  { name: 'understand-code', apps: CODE,
    use: 'Where something is done in a repository, or why and when it became so. First: the file tree, or a code search inside that repository when a distinctive name is known.',
    reads: 'The files the search leads to, read around the match to tell the definition from its callers. For why and when: the history of that file, then the one commit, then the change request it came with.',
    answer: 'Name the files, functions and commits that were read. If the tree or a result was cut short, say so.' },
  { name: 'answer-discussion', apps: CODE,
    use: 'Answering a question in a repository’s discussions, or finding those without an answer. First: the discussion with all its comments.',
    reads: 'The documentation and the code the question is about, and earlier discussions or issues that settled the same thing.',
    answer: 'Answer the question asked, from what the code does now, with links to the lines or pages that show it. Say which version it holds for, and what is not known.',
    acting: 'Reply under the comment that asks. A bug found on the way becomes its own issue, linked from the reply. Only the asker or a maintainer marks the answer.' },
  { name: 'project-health', apps: CODE,
    use: 'How well a repository is looked after, or whether to depend on it. First: its recent commits, with who made them.',
    reads: 'Releases and the time between them, the oldest open change requests and issues, runs on the main branch, how many people maintain it, its licence and whether it is archived.',
    answer: 'Give a number for each point. A quiet finished library is not a dead one. A new project has too little history to judge. What could not be read is “not checked”, never “fine”.' },
  { name: 'security-alerts', apps: CODE,
    use: 'Security alerts and vulnerable packages. First: open leaked-secret alerts, since those do harm while they wait.',
    reads: 'Code scanning alerts and dependency alerts; for the serious ones the alert itself, the code it points at, and whether the project uses the affected part at all.',
    answer: 'Order by whether it can be reached and used, not by count. Name the version that fixes each one. A leaked key is revoked first, then replaced, then removed. A source that refused is “not checked”, which is different from no alerts. Never show the secret.',
    acting: 'Marking an alert as solved does not revoke a key and does not fix the code.' },
  { name: 'notifications', apps: [...CODE, 'gmail', 'outlook', 'slack', 'microsoft_teams', 'discord'],
    use: 'Clearing or summing up an inbox, mentions or notifications. First: the unread ones, with who they are from and why they came.',
    reads: 'The full thread of those that seem to need an answer; one that seems unanswered often has its answer further down.',
    answer: 'Those someone is waiting on come first: who, what they need and by when. Then what is good to know. Say how many were left out as noise.',
    acting: 'Reply in the same thread. Marking everything as read hides what nobody has looked at.' },
  { name: 'people-and-access', apps: CODE,
    use: 'Who is in a team or can change a repository. First: the signed-in account.',
    reads: 'Its organisations and teams, the members of the team asked about, or the repository’s collaborators, every page.',
    answer: 'Give account names, not only display names. A list that was refused is not an empty list.' },
  { name: 'file-change', apps: CODE,
    use: 'Changing files or settings of a repository from the chat. First: the present file, whole, on the branch it will change.',
    reads: 'A search for what refers to a file that is renamed or removed.',
    answer: 'Name the branch, the files and the commit.',
    acting: 'The whole new text of a file is sent, made from the whole present one, with the version that was read. Several files that belong together go in one commit, on a branch of their own.' },
  { name: 'database-check', apps: ['supabase'],
    use: 'Whether a database is safe and quick, or why it is slow or refuses. First: the project’s security and performance advice.',
    reads: 'The tables and their access rules that the advice names; the recent logs of the service that fails.',
    answer: 'A table anyone can read or change comes first. Group the same advice for many tables into one point, with the statement that repairs it.',
    acting: 'A change to the structure is made as a named migration. A rule is added before a table is opened.' },
];

const appOf = (toolkit: string): string => toolkit.trim().toLowerCase();
const forApps = (toolkits: Iterable<string>): AppPlaybook[] => {
  const apps = new Set([...toolkits].map(appOf));
  return APP_PLAYBOOKS.filter((guide) => guide.apps.some((app) => apps.has(app)));
};

/** The guides to choose from for these apps, short. */
export const playbooksFor = (toolkits: Iterable<string>): Array<{ name: string; use: string }> => forApps(toolkits).map(({ name, use }) => ({ name, use }));
export const playbookNamed = (name: unknown): AppPlaybook | undefined => APP_PLAYBOOKS.find((guide) => guide.name === name);
/** What to know when changing something in these apps. */
export const actingNotes = (toolkits: Iterable<string>): string[] => forApps(toolkits).flatMap((guide) => (guide.acting ? [`${guide.name}: ${guide.acting}`] : []));
