import {
  Activity, AppWindow, Archive, BookOpen, Brain, Calendar, Camera, Circle, CircleAlert, CircleCheck, ClipboardList, Code, Cog, Copy, Cpu, Database, Download,
  ExternalLink, FileCode, FilePen, FileSearch, FileText, FlaskConical, FolderDown, FolderInput, FolderOpen, FolderPlus, GitBranch, GitCompareArrows, Globe,
  Hand, HardDrive, Hourglass, Image, Keyboard, Mail, MessageSquare, Monitor, MousePointerClick, Music, Network, Package, PackageOpen, Plug, Power,
  Puzzle, Rocket, ScanText, Search, Send, ShieldAlert, ShieldCheck, SlidersHorizontal, SquareTerminal, TextQuote, Trash2, TriangleAlert, Upload, Video, Workflow, Wrench,
  type LucideIcon,
} from 'lucide-react';
import type { XrogaActivityKind } from '@/lib/terminal/activityPresentation';
import type { StepIconKey } from '@/lib/terminal/stepIcons';

/** Exhaustive on purpose: a key the workers may name always has a picture. */
const BY_KEY: Record<StepIconKey, LucideIcon> = {
  'folder-open': FolderOpen, 'folder-plus': FolderPlus, 'folder-down': FolderDown, 'file-text': FileText, 'file-code': FileCode, 'file-search': FileSearch,
  'file-pen': FilePen, image: Image, video: Video, music: Music, copy: Copy, move: FolderInput, trash: Trash2, archive: Archive, unarchive: PackageOpen,
  terminal: SquareTerminal, 'app-window': AppWindow, pointer: MousePointerClick, keyboard: Keyboard, clipboard: ClipboardList, monitor: Monitor,
  camera: Camera, 'scan-text': ScanText, cpu: Cpu, activity: Activity, sliders: SlidersHorizontal, shield: ShieldCheck, 'shield-alert': ShieldAlert,
  download: Download, upload: Upload, globe: Globe, puzzle: Puzzle, package: Package, network: Network, 'hard-drive': HardDrive, power: Power,
  wrench: Wrench, 'git-branch': GitBranch, code: Code, cog: Cog, search: Search, database: Database, plug: Plug, rocket: Rocket, mail: Mail, calendar: Calendar,
};

/** Every kind of step the Workspace reports has its own picture, so Builder and chat steps read as clearly as computer steps. */
const BY_KIND: Record<XrogaActivityKind, LucideIcon> = {
  respond: MessageSquare, understand: Brain, search: Search, 'open-source': ExternalLink, 'read-source': BookOpen, compare: GitCompareArrows,
  summarize: TextQuote, 'read-file': FileSearch, 'write-file': FilePen, code: Code, command: SquareTerminal, test: FlaskConical, browser: Globe,
  database: Database, 'connected-app-read': Plug, 'connected-app-write': Send, automation: Workflow, upload: Upload, download: Download, deploy: Rocket,
  verify: ShieldCheck, approval: Hand, connection: Plug, waiting: Hourglass, complete: CircleCheck, warning: TriangleAlert, error: CircleAlert,
};

/** The worker's own named picture first, then the step's kind. A step that is neither is shown with a plain dot, not a wrong picture. */
export function stepIcon(step: { icon?: StepIconKey; kind?: XrogaActivityKind }, fallback: LucideIcon = Circle): LucideIcon {
  if (step.icon && BY_KEY[step.icon]) return BY_KEY[step.icon];
  if (step.kind && BY_KIND[step.kind]) return BY_KIND[step.kind];
  return fallback;
}

