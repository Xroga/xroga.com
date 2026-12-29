import { parseExactJson, withExactNumbers } from './exactJson.js';
import { severalAtOnce } from './severalAtOnce.js';
import { argumentsChangeData } from './sqlChange.js';
import { xrogaCustomUserToken, xrogaCustomToolkitPrefix, canUserAccessComposioToolkit, canUserAccessComposioToolSlug, xrogaBrandedText } from './composioNamespace.js';
import { createHash,randomUUID } from 'node:crypto';
import { redactOperationsValue } from '../../operations/operationsEngine.js';
export { xrogaCustomToolkitPrefix, canUserAccessComposioToolkit, canUserAccessComposioToolSlug } from './composioNamespace.js';
import { canonicalAuthorityValue, preparedActionDigest } from '../../security/authority/digest.js';
import { AuthorityError,assertAuthorityPermit, consumeAuthorityPermit,authorityContextForPermit } from '../../security/authority/enforce.js';
import type { AuthorityDispatchBinding, AuthorityPermit } from '../../security/authority/types.js';
import { businessActionClass } from '../../security/authority/risk.js';
import { requireTenantContext,requireResourceOwner,type TenantContext } from '../../security/tenantContext.js';
import { enforceEgress,EgressDenied } from '../../security/egress/egressPolicy.js';
import { persistSecurityDecision } from '../../security/egress/securityDecision.js';
import {classifyOutboundData} from '../../security/egress/dataClassification.js';
import {publicHttpsUrl} from '../../security/egress/urlPolicy.js';
import {verifyCustomMcpPin,supabaseCustomMcpPinStore,customMcpDefinitionDigest,type CustomPinDenial,type CustomPinClass} from './customMcpPins.js';
import {prepareComposioControl,requireComposioControl,type ComposioControlAdmission,type ComposioControlPending} from './composioControl.js';
import {intendedApps} from './appIntent.js';
import {pauseFor,waitBeforeAskingAgain} from './askAgain.js';

const COMPOSIO_API_BASE = 'https://backend.composio.dev/api/v3.1';

const DEFAULT_TIMEOUT_MS = 15_000;
/** An app may need a while to make an export, run a query or send a large file. Cut at 30 s, work that was still going was told as failed. */
const EXECUTE_TIMEOUT_MS = 180_000;
const MAX_RESPONSE_SIZE = 8_000_000;
const MAX_SEARCH_RESULTS = 20;
// Composio's session toolkit endpoint rejects limit values above 50.
const MAX_TOOLKIT_PAGE_SIZE = 50;
const MAX_CATALOG_PAGE_SIZE = 250;
const MAX_TRIGGER_PAGE_SIZE = 50;
const COMPOSIO_CACHE_TTL_MS = 5 * 60 * 1_000;
const MAX_COMPOSIO_CACHE_ENTRIES = 60;

const READ_ONLY_TAG = 'readOnlyHint';
const DESTRUCTIVE_TAG = 'destructiveHint';
const actorCredentialEpochs=new WeakMap<object,string>();
function currentComposioCredential(context?:TenantContext):string{
  let key:string;try{key=getComposioApiKey();}catch(error){if(context&&actorCredentialEpochs.has(context))throw new AuthorityError('COMPOSIO_CREDENTIAL_CHANGED');throw error;}
  if(context){requireTenantContext(context);const digest=createHash('sha256').update(key).digest('hex'),prior=actorCredentialEpochs.get(context);if(prior&&prior!==digest)throw new AuthorityError('COMPOSIO_CREDENTIAL_CHANGED');actorCredentialEpochs.set(context,digest);}return key;
}

function requireComposioActor(userId:string,supplied?:TenantContext):TenantContext{
  const context=requireTenantContext(supplied);requireResourceOwner(context,userId);currentComposioCredential(context);return context;
}
export function composioControlSource(context:TenantContext):string{
  requireComposioActor(context.userId,context);return actorCredentialEpochs.get(context)!;
}

export type XrogaConnectMode = 'read' | 'action';

export type XrogaConnectToolRisk =
  | 'read'
  | 'write'
  | 'destructive'
  | 'unknown';

export class ComposioClientError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(
    message: string,
    options: {
      status?: number;
      code?: string;
    } = {},
  ) {
    super(message);
    this.name = 'ComposioClientError';
    this.status = options.status ?? 502;
    this.code = options.code ?? 'COMPOSIO_ERROR';
  }
}

interface ComposioTagsConfig {
  enabled?: string[];
  disabled?: string[];
  enable?: string[];
  disable?: string[];
}

interface ComposioWorkbenchConfig {
  enable?: boolean;
  proxy_execution_enabled?: boolean;
  enable_proxy_execution?: boolean;
}

interface ComposioSessionConfig {
  user_id?: string;
  multi_account?: {
    enable?: boolean;
    require_explicit_selection?: boolean;
  };
  tags?: string[] | ComposioTagsConfig;
  search?: {
    enable?: boolean;
  };
  execute?: {
    enable_multi_execute?: boolean;
  };
  workbench?: ComposioWorkbenchConfig;
  sandbox?: ComposioWorkbenchConfig;
}

export interface ComposioSession {
  session_id: string;
  config?: ComposioSessionConfig;
  warnings?: Array<{
    code?: string;
    message?: string;
  }>;
}

interface ComposioConfigHistoryResponse {
  items?: Array<{
    version?: number;
    created_at?: string;
    config?: ComposioSessionConfig;
    is_current?: boolean;
  }>;
}

interface ComposioToolSchema {
  toolkit?: string;
  tool_slug?: string;
  description?: string;
  input_schema?: Record<string, unknown>;
  output_schema?: Record<string, unknown>;
}

interface ComposioSearchResponse {
  success?: boolean;
  error?: string;
  results?: Array<{
    index?: number;
    use_case?: string;
    execution_guidance?: string;
    primary_tool_slugs?: string[];
    related_tool_slugs?: string[];
    difficulty?: string;
    recommended_plan_steps?: string[];
    known_pitfalls?: string[];
    toolkits?: string[];
    error?: string;
  }>;
  toolkit_connection_statuses?: Array<{
    toolkit?: string;
    description?: string;
    has_active_connection?: boolean;
    status_message?: string;
    account_selection?: string;
  }>;
  tool_schemas?: Record<string, ComposioToolSchema>;
}

interface ComposioLinkResponse {
  link_token?: string;
  redirect_url?: string;
  connected_account_id?: string;
}

interface ComposioCustomToolkitUpsertResponse {
  slug?: string;
}

interface ComposioCustomToolkitSyncResponse {
  slug?: string;
  version?: string;
  synced_count?: number;
}

interface ComposioCustomToolkitDeleteResponse {
  slug?: string;
  deleted?: boolean;
  revoke_job_ids?: string[];
  auth_configs_soft_deleted?: number;
  connected_accounts_soft_deleted?: number;
}

interface ComposioSessionToolkitResponse {
  items?: Array<{
    slug?: string;
    name?: string;
    enabled?: boolean;
    is_no_auth?: boolean;
    meta?: {
      description?: string;
      logo?: string;
      isNoAuth?: boolean;
    };
    connected_account?:
      | {
          id?: string;
          user_id?: string;
          status?: string;
        }
      | null;
  }>;
  next_cursor?: string;
  total_pages?: number;
  current_page?: number;
  total_items?: number;
}

interface ComposioConnectedAccountsResponse {
  items?: Array<{
    id?: string;
    user_id?: string;
    toolkit?: { slug?: string };
    status?: string;
    auth_config?: { id?: string };
  }>;
  next_cursor?: string | null;
}

interface ComposioCatalogCategory {
  id?: string;
  name?: string;
}

interface ComposioCatalogToolkitResponse {
  slug?: string;
  name?: string;
  type?: string;
  auth_schemes?: string[];
  // A single toolkit's detail lists its sign-in methods here instead of in auth_schemes.
  auth_config_details?: Array<{ mode?: unknown }>;
  composio_managed_auth_schemes?: string[];
  is_local_toolkit?: boolean;
  no_auth?: boolean;
  auth_guide_url?: string;
  deprecated?: unknown;
  is_deprecated?: boolean;
  meta?: {
    created_at?: string;
    updated_at?: string;
    description?: string;
    logo?: string;
    app_url?: string;
    categories?: ComposioCatalogCategory[];
    triggers_count?: number;
    tools_count?: number;
    version?: string;
  };
}

interface ComposioCatalogToolkitListResponse {
  items?: ComposioCatalogToolkitResponse[];
  next_cursor?: string | null;
  total_pages?: number;
  current_page?: number;
  total_items?: number;
}

interface ComposioCatalogCategoryListResponse {
  items?: ComposioCatalogCategory[];
  next_cursor?: string | null;
  total_pages?: number;
  current_page?: number;
  total_items?: number;
}

interface ComposioCatalogToolResponse {
  slug?: string;
  name?: string;
  description?: string;
  toolkit?: {
    slug?: string;
    name?: string;
    logo?: string;
  };
  tags?: string[];
  scopes?: string[];
  no_auth?: boolean;
  is_deprecated?: boolean;
  version?: string;
  important?: boolean;
}

interface ComposioCatalogToolListResponse {
  items?: ComposioCatalogToolResponse[];
  next_cursor?: string | null;
  total_pages?: number;
  current_page?: number;
  total_items?: number;
}

interface ComposioTriggerTypeResponse {
  slug?: string;
  name?: string;
  description?: string;
  instructions?: string;
  type?: string;
  version?: string;
  /** The settings the event needs, as a JSON schema. */
  config?: Record<string, unknown>;
  toolkit?: {
    slug?: string;
    name?: string;
    logo?: string;
  };
}

interface ComposioTriggerTypeListResponse {
  items?: ComposioTriggerTypeResponse[];
  next_cursor?: string | null;
  total_pages?: number;
  current_page?: number;
  total_items?: number;
}

interface ComposioToolDetailsResponse {
  slug?: string;
  name?: string;
  description?: string;
  human_description?: string;
  toolkit?: {
    slug?: string;
    name?: string;
  };
  input_parameters?: Record<string, unknown>;
  output_parameters?: Record<string, unknown>;
  scopes?: string[];
  scope_requirements?: unknown;
  tags?: string[];
  no_auth?: boolean;
  is_deprecated?: boolean;
  version?: string;
}

export interface ComposioExecuteResponse {
  needsConfirmation?:boolean;
  reviewUrl?:string;
  confirmation?:import('./businessActionConfirmations.js').SafeBusinessActionConfirmation;
  result_type?: string;
  data?: unknown;
  error?: string;
  log_id?: string;
  /** Files the app gave back, already read. */
  files?: import('./appFiles.js').ReceivedFile[];
  /** Internal hash of the complete provider data, computed before redaction. */
  resultDigest?: string;
}

export interface XrogaConnectTool {
  slug: string;
  toolkit: string;
  name?: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
  scopes?: string[];
  tags?: string[];
  version?: string;
  deprecated?: boolean;
  important?: boolean;
  risk: XrogaConnectToolRisk;
  requiresConfirmation: boolean;
}

export interface XrogaConnectToolDetails extends XrogaConnectTool {
  name?: string;
  humanDescription?: string;
  outputSchema?: Record<string, unknown>;
  scopes: string[];
  scopeRequirements?: unknown;
  tags: string[];
  noAuth: boolean;
  deprecated: boolean;
  version?: string;
}

export interface XrogaConnectToolkit {
  toolkit: string;
  name?: string;
  description?: string;
  logo?: string;
  connected: boolean;
  connectedAccountId?: string;
  statusMessage?: string;
  noAuth?: boolean;
}

/** The person did connect this app, and that connection stopped working: signing in again is what helps. */
export const connectionLapsed = (app: Pick<XrogaConnectToolkit, 'connected' | 'connectedAccountId' | 'statusMessage'>): boolean =>
  !app.connected && Boolean(app.connectedAccountId) && /^(EXPIRED|REVOKED|FAILED|INACTIVE)$/i.test(app.statusMessage ?? '');

/** What the person is told when an app cannot be used, and why. */
export const connectWords = (app: { name: string; reconnect?: boolean }, then: string): string =>
  app.reconnect ? `Your ${app.name} connection has stopped working. Connect it again ${then}.` : `${app.name} is not connected to Xroga yet. Connect it ${then}.`;

export interface XrogaConnectSkill {
  useCase?: string;
  primaryToolSlugs: string[];
  relatedToolSlugs: string[];
  difficulty?: string;
  recommendedPlanSteps: string[];
  knownPitfalls: string[];
}

export interface XrogaConnectSearchResult {
  sessionId: string;
  mode: XrogaConnectMode;
  tools: XrogaConnectTool[];
  toolkits: XrogaConnectToolkit[];
  /** The apps this person has connected, as the session itself listed them for this search. */
  connected?: XrogaConnectToolkit[];
  explicitlyRequestedToolkit?: string;
  guidance?: string;
  skill?: XrogaConnectSkill;
}

export interface XrogaConnectCatalogToolkit {
  slug: string;
  name: string;
  type?: string;
  authSchemes: string[];
  managedAuthSchemes: string[];
  noAuth: boolean;
  authGuideUrl?: string;
  description?: string;
  logo?: string;
  appUrl?: string;
  categories: Array<{ id: string; name: string }>;
  xrogaGroup?: CanonicalXrogaCatalogGroup;
  triggersCount: number;
  toolsCount: number;
  version?: string;
  deprecated: boolean;
}

export interface XrogaConnectCatalogPage {
  items: XrogaConnectCatalogToolkit[];
  nextCursor?: string;
  totalPages?: number;
  currentPage?: number;
  totalItems: number;
}

export type XrogaCatalogGroup =
  | 'productivity'
  | 'project-management'
  | 'communication'
  | 'sales-crm'
  | 'support'
  | 'business-operations'
  | 'commerce-payments'
  | 'marketing-growth'
  | 'social-media'
  | 'booking-scheduling'
  | 'travel-hospitality'
  | 'maps-location'
  | 'web-search-scraping'
  | 'weather-utilities'
  | 'logistics-shipping'
  | 'forms-surveys'
  | 'legal-contracts'
  | 'real-estate'
  | 'food-restaurants'
  | 'hotels-stays'
  | 'finance-accounting'
  | 'blockchain-crypto'
  | 'data-analytics'
  | 'databases'
  | 'developer-tools'
  | 'deployment-hosting'
  | 'cloud-infrastructure'
  | 'ai-automation'
  | 'content-files'
  | 'design-media'
  | 'hr-recruiting'
  | 'education-research'
  | 'scientific-research'
  | 'security'
  | 'healthcare-fitness'
  | 'entertainment'
  | 'other'
  // Backward-compatible aliases for already-deployed clients.
  | 'engineering'
  | 'commerce'
  | 'marketing'
  | 'finance'
  | 'infrastructure'
  | 'healthcare'
  | 'travel';

type CanonicalXrogaCatalogGroup = Exclude<
  XrogaCatalogGroup,
  | 'engineering'
  | 'commerce'
  | 'marketing'
  | 'finance'
  | 'infrastructure'
  | 'healthcare'
  | 'travel'
>;

const LEGACY_XROGA_GROUP_ALIASES: Partial<
  Record<XrogaCatalogGroup, CanonicalXrogaCatalogGroup>
> = {
  engineering: 'developer-tools',
  commerce: 'commerce-payments',
  marketing: 'marketing-growth',
  finance: 'finance-accounting',
  infrastructure: 'cloud-infrastructure',
  healthcare: 'healthcare-fitness',
  travel: 'travel-hospitality',
};

export function canonicalXrogaCatalogGroup(
  group: XrogaCatalogGroup,
): CanonicalXrogaCatalogGroup {
  return LEGACY_XROGA_GROUP_ALIASES[group] ?? (group as CanonicalXrogaCatalogGroup);
}

function toolkitCategoryText(
  toolkit: XrogaConnectCatalogToolkit,
): string {
  return toolkit.categories
    .flatMap((category) => [category.id, category.name])
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function toolkitFallbackText(
  toolkit: XrogaConnectCatalogToolkit,
): string {
  return [toolkit.name, toolkit.description]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

/**
 * Xroga's user-facing taxonomy is intentionally smaller and more task-oriented
 * than the provider taxonomy. Prefer the standardized provider categories first,
 * then use name/description fallbacks for long-tail apps.
 */
export function xrogaCatalogGroupFor(
  toolkit: XrogaConnectCatalogToolkit,
): CanonicalXrogaCatalogGroup {
  const categories = toolkitCategoryText(toolkit);
  const text = toolkitFallbackText(toolkit);
  const slug = toolkit.slug.toLowerCase().replace(/[^a-z0-9]/g, '');

  // Keep high-signal brands in the shelves users expect even when an upstream
  // provider applies a broad or surprising category label.
  if (slug.includes('whop')) return 'commerce-payments';
  if (slug.includes('canva')) return 'design-media';
  if (slug === 'flyio' || slug.startsWith('flyio')) return 'deployment-hosting';

  // Specific user intents come first. This keeps category labels aligned with
  // the apps users expect to find there instead of letting broad provider
  // categories (for example "productivity") swallow specialist apps.
  if (
    /\bmaps?\b|geocoding|geospatial|location intelligence|navigation|places/.test(categories) ||
    /\b(google maps|mapbox|geocod|geospatial|directions?|route planning|places api|location data)\b/.test(text)
  ) return 'maps-location';

  if (
    /weather|climate|forecast|time zones?|currency conversion|utilities/.test(categories) ||
    /\b(weather|forecast|climate|temperature|time zone|timezone|currency converter)\b/.test(text)
  ) return 'weather-utilities';

  // Scheduling is checked before broad travel categories because provider
  // taxonomies can be noisy. Cal/Calendly must never appear as travel apps.
  if (
    /scheduling\s*&\s*booking|scheduling and booking|appointment|reservation|calendar booking/.test(categories) ||
    /\b(calendly|cal\.com|appointment|booking page|scheduler|scheduling|meeting booking|availability management)\b/.test(text)
  ) return 'booking-scheduling';

  // Hotels/stays and travel/transport are intentionally split so location and
  // weather utilities never leak into the travel shelf.
  if (
    /hotel|hospitality|lodging|accommodation|vacation rental|short-term rental/.test(categories) ||
    /\b(hotel|hotels|lodging|accommodation|stay|stays|booking\.com|airbnb|agoda|hospitality)\b/.test(text)
  ) return 'hotels-stays';

  if (
    /travel|flight|airline|tourism|transport|rail|rental car/.test(categories) ||
    /\b(flight|flights|airline|airlines|tourism|trip\.com|skyscanner|expedia|travel|transport|rail|train|rental car)\b/.test(text)
  ) return 'travel-hospitality';

  if (
    /shipping|logistics|delivery|fleet|carrier|postal|warehouse|supply chain/.test(categories) ||
    /\b(shippo|shipstation|easypost|aftership|shipping|logistics|courier|delivery|fleet|freight|carrier|warehouse|supply chain)\b/.test(text)
  ) return 'logistics-shipping';

  if (
    /real estate|property management|property listings|mortgage/.test(categories) ||
    /\b(real estate|property listing|property management|realtor|zillow|mortgage|estate agency)\b/.test(text)
  ) return 'real-estate';

  if (
    /food|restaurants?|restaurant management|recipes?|dining/.test(categories) ||
    /\b(restaurant|food delivery|menu|recipe|dining|opentable|doordash|ubereats|yelp)\b/.test(text)
  ) return 'food-restaurants';

  if (
    /legal|contracts?|signatures?|e-signatures?|document signing/.test(categories) ||
    /\b(legal|contract management|contract lifecycle|e-signature|electronic signature|docusign|pandadoc|ironclad)\b/.test(text)
  ) return 'legal-contracts';

  if (
    /forms\s*&\s*surveys|forms and surveys|surveys?|questionnaires?|data collection/.test(categories) ||
    /\b(typeform|jotform|surveymonkey|google forms|tally|form builder|survey|questionnaire)\b/.test(text)
  ) return 'forms-surveys';

  if (
    /social media accounts|social media marketing|social media management|creator tools/.test(categories) ||
    /\b(instagram|linkedin|twitter|x\.com|facebook pages|tiktok|social media|social posting|social network)\b/.test(text)
  ) return 'social-media';

  if (
    /ai web scraping|web scraping|web search|search engine|browser automation|data extraction/.test(categories) ||
    /\b(firecrawl|exa|apify|browser tool|scrapingbee|bright data|web scrape|web scraping|web search|browser automation|search the web)\b/.test(text)
  ) return 'web-search-scraping';

  if (
    /\bdatabases?\b/.test(categories) ||
    /\b(postgres|postgresql|mysql|mongodb|mongo db|neon|planetscale|redis|supabase database|database platform|sql database|data store)\b/.test(text)
  ) return 'databases';

  if (
    /website\s*&\s*app building|website and app building|app builder|website builders|hosting/.test(categories) ||
    /\b(vercel|netlify|render|railway|heroku|fly\.io|deployment platform|deploy apps?|build and deploy|web hosting|app hosting|serverless hosting)\b/.test(text)
  ) return 'deployment-hosting';

  if (/security\s*&\s*identity|security and identity|risk management|compliance|audit management/.test(categories)) return 'security';
  if (/blockchain|crypto|cryptocurrency|web3|on-chain|onchain/.test(categories)) return 'blockchain-crypto';
  if (/developer tools|developer tools\s*&\s*devops|developer tools and devops|api testing/.test(categories)) return 'developer-tools';
  if (/it operations|server monitoring|internet of things|networking|cloud infrastructure/.test(categories)) return 'cloud-infrastructure';
  if (/online courses/.test(categories)) return 'education-research';

  if (
    /artificial intelligence|ai agents|ai assistants|ai chatbots|ai content generation|ai document extraction|ai meeting assistants|ai models|ai safety compliance detection|ai sales tools|model context protocol|creative automation/.test(categories)
  ) return 'ai-automation';

  if (/business intelligence|analytics|dashboards|product analytics|data analytics|reporting/.test(categories)) return 'data-analytics';
  if (/accounting|fundraising|proposal\s*&\s*invoice|proposal and invoice|taxes|banking|expense management/.test(categories)) return 'finance-accounting';
  if (/commerce|ecommerce|payment processing|reviews|retail/.test(categories)) return 'commerce-payments';

  if (/marketing|ads\s*&\s*conversion|ads and conversion|drip emails|email newsletters|event management|marketing automation|transactional email|url shortener|webinars|seo/.test(categories)) {
    return 'marketing-growth';
  }

  if (/customer support|\bsupport\b|customer appreciation|help desk|ticketing/.test(categories)) return 'support';
  if (/sales\s*&\s*crm|sales and crm|contact management|\bcrm\b|lead management/.test(categories)) return 'sales-crm';
  if (/business operations|business management|erp|office management|professional services|workflow management/.test(categories)) return 'business-operations';

  if (/images\s*&\s*design|images and design|video\s*&\s*audio|video and audio|visual content generation/.test(categories)) return 'design-media';
  if (/content\s*&\s*files|content and files|documents|file management\s*&\s*storage|file management and storage|notes|transcription/.test(categories)) {
    return 'content-files';
  }

  if (/human resources|hr talent\s*&\s*recruitment|hr talent and recruitment|recruiting|employee management/.test(categories)) return 'hr-recruiting';
  if (/scientific research|biology|chemistry|genomics|bioinformatics/.test(categories)) return 'scientific-research';
  if (/\beducation\b/.test(categories)) return 'education-research';

  if (/fitness|healthcare|health|medical|wellness|nutrition/.test(categories)) return 'healthcare-fitness';
  if (/gaming|lifestyle\s*&\s*entertainment|lifestyle and entertainment|news\s*&\s*lifestyle|news and lifestyle|music|sports/.test(categories)) {
    return 'entertainment';
  }

  if (/phone\s*&\s*sms|phone and sms|team chat|team collaboration|video conferencing|communication|call tracking|\bemail\b|fax|notifications|messaging/.test(categories)) {
    return 'communication';
  }

  if (/calendar/.test(categories)) return 'booking-scheduling';
  if (/project management|product management|task management|work management|kanban|roadmap/.test(categories)) {
    return 'project-management';
  }
  if (/productivity|bookmark managers|spreadsheets|time tracking software/.test(categories)) {
    return 'productivity';
  }

  // Long-tail fallbacks. These run only after official category signals.
  if (/\b(map|maps|geocoding|geospatial|location|navigation|directions)\b/.test(text)) return 'maps-location';
  if (/\b(weather|forecast|climate|temperature)\b/.test(text)) return 'weather-utilities';
  if (/\b(shipping|logistics|courier|delivery|fleet|freight|warehouse)\b/.test(text)) return 'logistics-shipping';
  if (/\b(real estate|property|realtor|mortgage)\b/.test(text)) return 'real-estate';
  if (/\b(restaurant|food|menu|recipe|dining)\b/.test(text)) return 'food-restaurants';
  if (/\b(legal|contract|signature|signing)\b/.test(text)) return 'legal-contracts';
  if (/\b(form builder|survey|questionnaire|data collection)\b/.test(text)) return 'forms-surveys';
  if (/\b(social media|instagram|linkedin|twitter|tiktok|facebook page)\b/.test(text)) return 'social-media';
  if (/\b(web scrape|web scraping|web search|browser automation|crawler|crawl the web)\b/.test(text)) return 'web-search-scraping';
  if (/\b(security|privacy|malware|threat|vulnerability|cyber|phishing|compliance|audit)\b/.test(text)) return 'security';
  if (/\b(blockchain|crypto|cryptocurrency|web3|on-chain|onchain|wallet|token data)\b/.test(text)) return 'blockchain-crypto';
  if (/\b(scientific|biology|chemistry|genomic|genome|protein|molecular|laboratory|preprint)\b/.test(text)) return 'scientific-research';
  if (/\b(education|academic|learning|university|course|scholar|literature|research paper)\b/.test(text)) return 'education-research';
  if (/\b(health|healthcare|fitness|medical|workout|nutrition|calorie|wellness|garmin|fitbit|patient)\b/.test(text)) return 'healthcare-fitness';
  if (/\b(music|podcast|gaming|game|movie|streaming|sports|astrology|horoscope|chess)\b/.test(text)) return 'entertainment';
  if (/\b(marketing|advertis|campaign|seo|newsletter|growth|conversion)\b/.test(text)) return 'marketing-growth';
  if (/\b(support|helpdesk|service desk|customer service)\b/.test(text)) return 'support';
  if (/\b(crm|lead|prospect|sales pipeline|deal)\b/.test(text)) return 'sales-crm';
  if (/\b(business operations|business management|erp|office management|professional services|operations platform)\b/.test(text)) return 'business-operations';
  if (/\b(payment|checkout|ecommerce|e-commerce|shopping|order|inventory|fulfillment)\b/.test(text)) return 'commerce-payments';
  if (/\b(accounting|banking|invoice|tax|expense|fintech|payroll)\b/.test(text)) return 'finance-accounting';
  if (/\b(analytics|dashboard|business intelligence|data warehouse|etl|reporting)\b/.test(text)) return 'data-analytics';
  if (/\b(deploy|hosting|deployment|serverless)\b/.test(text)) return 'deployment-hosting';
  if (/\b(cloud|infrastructure|cdn|dns|network|container|kubernetes|server monitoring)\b/.test(text)) return 'cloud-infrastructure';
  if (/\b(github|gitlab|developer|devops|source control|code review|api testing|observability)\b/.test(text)) return 'developer-tools';
  if (/\b(ai|agent|automation|workflow|llm|model context protocol|mcp)\b/.test(text)) return 'ai-automation';
  if (/\b(design|creative|image|video|audio|graphics|3d|cad|animation|photo)\b/.test(text)) return 'design-media';
  if (/\b(document|file|storage|note|transcription)\b/.test(text)) return 'content-files';
  if (/\b(email|messaging|chat|sms|phone|voice|meeting|conference)\b/.test(text)) return 'communication';
  if (/\b(project management|task management|project planning|kanban|roadmap|work management)\b/.test(text)) return 'project-management';
  if (/\b(calendar|task|spreadsheet|workspace|productivity)\b/.test(text)) return 'productivity';

  return 'other';
}

export interface XrogaConnectCatalogToolPage {
  items: XrogaConnectTool[];
  nextCursor?: string;
  totalPages?: number;
  currentPage?: number;
  totalItems: number;
}

export interface XrogaConnectTriggerType {
  slug: string;
  name: string;
  description?: string;
  instructions?: string;
  type?: string;
  version?: string;
  config?: Record<string, unknown>;
}

export interface XrogaConnectTriggerPage {
  items: XrogaConnectTriggerType[];
  nextCursor?: string;
  totalPages?: number;
  currentPage?: number;
  totalItems: number;
}

const catalogCache = new Map<
  string,
  {
    expiresAt: number;
    value: unknown;
  }
>();

/** How long after its five minutes a kept copy is still shown while a new one is read behind it. */
const COMPOSIO_STALE_MS = 60 * 60 * 1_000;
const catalogLoads = new Map<string, Promise<unknown>>();

/**
 * The app catalogue, kept for five minutes. After that the kept copy is still answered at once and replaced behind it, and people
 * who ask at the same moment share one load (the rule of Executor's app cache, MIT; written here). `fresh` always reads again.
 */
export async function cachedComposioValue<T>(
  key: string,
  load: () => Promise<T>,
  fresh=false,
): Promise<T> {
  if(fresh)return load();
  key=createHash('sha256').update(currentComposioCredential()).digest('hex')+':'+key;
  const now = Date.now();
  const cached = catalogCache.get(key);

  if (cached && cached.expiresAt > now) {
    return cached.value as T;
  }

  const refresh = async (): Promise<T> => {
    const value = await load(), at = Date.now();
    catalogCache.delete(key);
    catalogCache.set(key, {
      expiresAt: at + COMPOSIO_CACHE_TTL_MS,
      value,
    });

    for (const [cacheKey, item] of catalogCache) {
      if (item.expiresAt + COMPOSIO_STALE_MS <= at) catalogCache.delete(cacheKey);
    }

    while (catalogCache.size > MAX_COMPOSIO_CACHE_ENTRIES) {
      const oldest = catalogCache.keys().next().value as string | undefined;
      if (!oldest) break;
      catalogCache.delete(oldest);
    }
    return value;
  };
  const running = catalogLoads.get(key) as Promise<T> | undefined;
  const mine = running ?? refresh().finally(() => catalogLoads.delete(key));
  if (!running) catalogLoads.set(key, mine);

  if (cached && cached.expiresAt + COMPOSIO_STALE_MS > now) {
    // The copy stays in use when the new read fails; the next request tries again.
    mine.catch(() => undefined);
    return cached.value as T;
  }
  // Another person's load may have been stopped by them; that is no answer for this one.
  return running ? running.catch(() => load()) : mine;
}

export type XrogaCustomMcpAuthMode =
  | 'none'
  | 'api_key'
  | 'dcr_oauth';

export interface XrogaCustomMcpCreateInput {
  name: string;
  serverUrl: string;
  authMode: XrogaCustomMcpAuthMode;
  headerName?: string;
  headerPrefix?: string;
  discoveryUrl?: string;
}

export interface XrogaCustomMcpSyncResult {
  slug: string;
  version?: string;
  syncedCount?: number;
}

function cleanCustomMcpSlug(value: string): string {
  const clean = value
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 42);

  if (!clean) {
    throw new ComposioClientError('Custom MCP name must contain letters or numbers.', {
      status: 400,
      code: 'INVALID_CUSTOM_MCP_NAME',
    });
  }

  return clean;
}

function validateCustomMcpUrl(value: string, field: string): string {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new ComposioClientError(`${field} must be a valid URL.`, {
      status: 400,
      code: 'INVALID_CUSTOM_MCP_URL',
    });
  }

  try{publicHttpsUrl(value);}catch{
    throw new ComposioClientError(`${field} must use HTTPS.`, {
      status: 400,
      code: 'UNSAFE_CUSTOM_MCP_URL',
    });
  }

  return publicHttpsUrl(value).href;
}

function xrogaCustomToolkitRegistrationSlug(
  userId: string,
  name: string,
): string {
  return `XROGA_${xrogaCustomUserToken(userId).toUpperCase()}_${cleanCustomMcpSlug(name)}`;
}

export function filterComposioCatalogForUser(
  userId: string,
  items: XrogaConnectCatalogToolkit[],
): XrogaConnectCatalogToolkit[] {
  return items.filter((item) =>
    canUserAccessComposioToolkit(userId, item.slug),
  );
}

function clearComposioCatalogCache(): void {
  catalogCache.clear();
}

export async function listUserCustomMcpToolkits(
  userId: string,
  tenantContext?: TenantContext,
): Promise<XrogaConnectCatalogToolkit[]> {
  const actor=requireComposioActor(userId,tenantContext);
  const prefix = xrogaCustomToolkitPrefix(userId);
  const collected: XrogaConnectCatalogToolkit[] = [];
  let cursor: string | undefined;
  let pages = 0;

  do {
    const page = await listComposioCatalog({
      sortBy: 'alphabetically',
      limit: MAX_CATALOG_PAGE_SIZE,
      ...(cursor ? { cursor } : {}),
      fresh:true,
    },actor);

    for (const item of page.items) {
      if (
        item.slug.toLowerCase().startsWith(prefix) &&
        !collected.some((existing) => existing.slug === item.slug)
      ) {
        collected.push(item);
      }
    }

    cursor = page.nextCursor;
    pages += 1;
  } while (cursor && pages < 20);

  return collected;
}

export async function createUserCustomMcpToolkit(
  userId: string,
  input: XrogaCustomMcpCreateInput,
  tenantContext?: TenantContext,
  admission?:ComposioControlAdmission,
): Promise<ComposioControlPending|{
  slug: string;
  toolkit?: XrogaConnectCatalogToolkit;
  initialSync?: XrogaCustomMcpSyncResult;
}> {
  const actor=requireComposioActor(userId,tenantContext);
  input=structuredClone(input);
  if(!['none','api_key','dcr_oauth'].includes(input.authMode)||classifyOutboundData(input,'USER_PRIVATE').classification==='CREDENTIAL_SECRET')throw new EgressDenied('SECRET_EGRESS_DENIED');
  const name = input.name.trim().slice(0, 80);
  if (name.length < 2) {
    throw new ComposioClientError('Custom MCP name is too short.', {
      status: 400,
      code: 'INVALID_CUSTOM_MCP_NAME',
    });
  }

  const serverUrl = validateCustomMcpUrl(input.serverUrl, 'Server URL');
  const registrationSlug = xrogaCustomToolkitRegistrationSlug(userId, name);
  const expectedSlug = `CUSTOM_${registrationSlug}`.toLowerCase();

  const existing = await listUserCustomMcpToolkits(userId,actor);
  if (existing.some((item) => item.slug.toLowerCase() === expectedSlug)) {
    throw new ComposioClientError(
      'A Custom MCP with this name already exists. Remove it before changing its server or authentication mode.',
      {
        status: 409,
        code: 'CUSTOM_MCP_ALREADY_EXISTS',
      },
    );
  }

  let authScheme: Record<string, unknown>;

  if (input.authMode === 'api_key') {
    const headerName = (input.headerName || 'Authorization').trim();
    if (!/^[A-Za-z0-9-]{1,80}$/.test(headerName)) {
      throw new ComposioClientError('API-key header name is invalid.', {
        status: 400,
        code: 'INVALID_CUSTOM_MCP_HEADER',
      });
    }

    const prefix = (input.headerPrefix ?? 'Bearer ').slice(0, 80);
    authScheme = {
      mode: 'API_KEY',
      headers: {
        [headerName]: `${prefix}{{generic_api_key}}`,
      },
      api_key_field: {
        display_name: 'API key',
        description: `Credential sent through the ${headerName} header.`,
      },
    };
  } else if (input.authMode === 'dcr_oauth') {
    if (!input.discoveryUrl?.trim()) {
      throw new ComposioClientError(
        'OAuth discovery URL is required for DCR OAuth.',
        {
          status: 400,
          code: 'CUSTOM_MCP_DISCOVERY_REQUIRED',
        },
      );
    }

    authScheme = {
      mode: 'DCR_OAUTH',
      discovery_url: validateCustomMcpUrl(
        input.discoveryUrl,
        'OAuth discovery URL',
      ),
    };
  } else {
    authScheme = {
      mode: 'NO_AUTH',
    };
  }

  const parameters={resource:expectedSlug,connection:composioControlSource(actor),input};
  if(!admission)return prepareComposioControl(actor,'CREATE_CUSTOM_MCP',parameters,`Register the exact remote MCP ${name} at ${serverUrl}, using ${input.authMode}. Its tool metadata remains untrusted. Registration does not authorize tool execution.`);
  const {beforeDispatch}=requireComposioControl(admission,actor,'CREATE_CUSTOM_MCP',parameters);

  const response =
    await composioRequest<ComposioCustomToolkitUpsertResponse>(
      '/custom/toolkits/upsert',
      {
        method: 'POST',
        beforeDispatch,
        body: {
          slug: registrationSlug,
          toolkit_config: {
            name,
            app_url: serverUrl,
            auth_schemes: [authScheme],
          },
        },
      },actor
    );

  const slug = response.slug?.trim().toLowerCase();
  if (slug!==expectedSlug) {
    throw new ComposioClientError(
      'Custom MCP registration returned an invalid toolkit identifier.',
      {
        status: 502,
        code: 'CUSTOM_MCP_INVALID_RESPONSE',
      },
    );
  }

  if (input.authMode !== 'none') {
    const auth=await composioRequest<{toolkit?:{slug?:string};auth_config?:{id?:string;auth_scheme?:string;is_composio_managed?:boolean}}>('/auth_configs', {
      method: 'POST',
      beforeDispatch,
      body: {
        toolkit: {
          slug,
        },
        auth_config: {
          type: 'use_custom_auth',
          authScheme:
            input.authMode === 'api_key'
              ? 'API_KEY'
              : 'DCR_OAUTH',
          credentials: {},
          is_enabled_for_tool_router: true,
        },
      },
    },actor);
    if(auth.toolkit?.slug?.toLowerCase()!==slug||!/^ac_[A-Za-z0-9_-]{1,190}$/.test(auth.auth_config?.id??'')||auth.auth_config?.is_composio_managed!==false||auth.auth_config.auth_scheme!==(input.authMode==='api_key'?'API_KEY':'DCR_OAUTH'))throw new AuthorityError('COMPOSIO_CUSTOM_AUTH_CONFIG_NOT_VERIFIED');
  }

  clearComposioCatalogCache();

  // Composio starts initial synchronization on registration. A separate sync
  // remains an independently reviewed action, never an automatic denial retry.

  const toolkit=await getComposioCatalogToolkit(slug,actor);
  if(toolkit.slug!==expectedSlug||toolkit.appUrl!==serverUrl)throw new AuthorityError('COMPOSIO_CUSTOM_MCP_READBACK_REQUIRED');

  return {
    slug,
    toolkit,
  };
}

export async function syncUserCustomMcpToolkit(
  userId: string,
  input: {
    toolkit: string;
    connectedAccountId?: string;
  },
  tenantContext?: TenantContext,
  admission?:ComposioControlAdmission,
): Promise<ComposioControlPending|XrogaCustomMcpSyncResult> {
  const actor=requireComposioActor(userId,tenantContext);
  input=structuredClone(input);
  const toolkit = cleanToolkit(input.toolkit);

  if (!toolkit.startsWith(xrogaCustomToolkitPrefix(userId))) {
    throw new ComposioClientError('Custom MCP was not found.', {
      status: 404,
      code: 'CUSTOM_MCP_NOT_FOUND',
    });
  }

  const metadata=await getComposioCatalogToolkit(toolkit,actor);
  if(!metadata.appUrl)throw new AuthorityError('COMPOSIO_CUSTOM_MCP_SOURCE_UNAVAILABLE');
  publicHttpsUrl(metadata.appUrl);
  if(input.connectedAccountId||!metadata.noAuth){
    const session=await createReadOnlyComposioSession(userId,actor),accounts=await listConnectedComposioToolkits(userId,{sessionId:session.session_id,toolkits:[toolkit]},actor);
    if(!input.connectedAccountId||!accounts.some(item=>item.connected&&item.toolkit===toolkit&&item.connectedAccountId===input.connectedAccountId))throw new AuthorityError('COMPOSIO_CUSTOM_MCP_ACCOUNT_DENIED');
  }
  const parameters={resource:toolkit,connection:composioControlSource(actor),source:{appUrl:metadata.appUrl,authSchemes:metadata.authSchemes,noAuth:metadata.noAuth},input};
  if(!admission)return prepareComposioControl(actor,'SYNC_CUSTOM_MCP',parameters,`Re-fetch untrusted tool definitions from ${metadata.appUrl} for ${toolkit}, using only the displayed owned connection. This does not authorize tool execution.`);
  const approval=requireComposioControl(admission,actor,'SYNC_CUSTOM_MCP',parameters),beforeDispatch=async()=>{
    await approval.beforeDispatch();const current=await getComposioCatalogToolkit(toolkit,actor);
    if(preparedActionDigest({appUrl:current.appUrl,authSchemes:current.authSchemes,noAuth:current.noAuth})!==preparedActionDigest(parameters.source))throw new AuthorityError('COMPOSIO_CUSTOM_MCP_SOURCE_CHANGED');
    if(input.connectedAccountId){const session=await createReadOnlyComposioSession(userId,actor),accounts=await listConnectedComposioToolkits(userId,{sessionId:session.session_id,toolkits:[toolkit]},actor);if(!accounts.some(item=>item.connected&&item.connectedAccountId===input.connectedAccountId))throw new AuthorityError('COMPOSIO_CUSTOM_MCP_ACCOUNT_DENIED');}
    await approval.check();
  };

  const response =
    await composioRequest<ComposioCustomToolkitSyncResponse>(
      '/custom/toolkits/sync',
      {
        method: 'POST',
        beforeDispatch,
        body: {
          slug: toolkit,
          ...(input.connectedAccountId
            ? {
                connected_account_id:
                  input.connectedAccountId,
              }
            : {}),
        },
        timeoutMs: EXECUTE_TIMEOUT_MS,
      },actor
    );

  clearComposioCatalogCache();

  if(response.slug?.toLowerCase()!==toolkit||typeof response.version!=='string'||!response.version||response.version.length>100||!Number.isSafeInteger(response.synced_count)||Number(response.synced_count)<0)throw new AuthorityError('COMPOSIO_CUSTOM_MCP_SYNC_NOT_VERIFIED');

  return {
    slug: response.slug?.trim().toLowerCase() || toolkit,
    ...(response.version
      ? {
          version: response.version,
        }
      : {}),
    ...(typeof response.synced_count === 'number'
      ? {
          syncedCount: response.synced_count,
        }
      : {}),
  };
}

/** The slugs a pin request names: the reviewed list on execution, or a slug or a list of slugs when preparing; no duplicates. */
export function requestedPinSlugs(input: { toolSlug?: string; toolSlugs?: string[]; tools?: Array<{ toolSlug: string }>; skipped?: string[] }): string[] {
  // The reviewed list also names the tools left out, so executing recomputes exactly what was reviewed.
  const requested = input.tools?.length ? [...input.tools.map((tool) => tool.toolSlug), ...(input.skipped ?? [])] : input.toolSlugs?.length ? input.toolSlugs : input.toolSlug ? [input.toolSlug] : [];
  return [...new Set(requested)];
}

/**
 * Pins tools of the owner's own custom MCP server so the browser agent may be offered them behind the per-call approval
 * (RFC-CUSTOM-MCP-EXECUTION, flag XROGA_CUSTOM_MCP_EXECUTION). A tool can be pinned as a read or as a tool that changes data; its class
 * comes from its name, and destructive, financial and access-changing names are never pinned. One review can cover one tool or all of a
 * server's tools. Without an admission this only prepares the exact review; with one it re-reads each live definition, requires the digest
 * the owner reviewed, and only then writes the pins.
 */
export async function pinUserCustomMcpTool(
  userId: string,
  input: { toolkit: string; toolSlug?: string; toolSlugs?: string[]; tools?: Array<{ toolSlug: string }>; skipped?: string[]; definitionDigest?: string },
  tenantContext?: TenantContext,
  admission?: ComposioControlAdmission,
): Promise<ComposioControlPending | { toolkit: string; pinned: Array<{ toolSlug: string; riskClass: CustomPinClass }>; skipped: string[] }> {
  const actor = requireComposioActor(userId, tenantContext);
  input = structuredClone(input);
  const toolkit = cleanToolkit(input.toolkit);
  if (process.env.XROGA_CUSTOM_MCP_EXECUTION !== 'on') {
    throw new ComposioClientError('Running custom MCP tools is not enabled.', { status: 403, code: 'CUSTOM_MCP_EXECUTION_OFF' });
  }
  if (!toolkit.startsWith(xrogaCustomToolkitPrefix(userId))) {
    throw new ComposioClientError('Custom MCP was not found.', { status: 404, code: 'CUSTOM_MCP_NOT_FOUND' });
  }
  // On execution the input is the reviewed one (a list of tools); preparing it takes a slug or a list of slugs.
  const wanted = requestedPinSlugs(input).map(cleanToolSlug);
  if (!wanted.length || wanted.some((slug) => !slug.toLowerCase().startsWith(toolkit))) {
    throw new ComposioClientError('Custom MCP was not found.', { status: 404, code: 'CUSTOM_MCP_NOT_FOUND' });
  }
  const skipped: string[] = [];
  const reviewed: Array<{ toolSlug: string; riskClass: CustomPinClass; definitionDigest: string; name: string | null; description: string; argumentNames: string[] }> = [];
  let server: { appUrl: string; authSchemes: string[]; noAuth: boolean } | undefined;
  const definitions = new Map(await severalAtOnce(wanted.filter((slug) => customPinClassFor(slug)), async (slug) => [slug, await fetchCustomMcpDefinition(actor, toolkit, slug)] as const));
  for (const toolSlug of wanted) {
    const pinClass = customPinClassFor(toolSlug);
    if (!pinClass) {
      if (wanted.length === 1) {
        throw new ComposioClientError('A tool that deletes data, moves money or changes access cannot be pinned.', { status: 403, code: 'CUSTOM_MCP_RISK_NOT_ALLOWED' });
      }
      skipped.push(toolSlug);
      continue;
    }
    const live = definitions.get(toolSlug)!;
    publicHttpsUrl(live.server.appUrl);
    server = live.server;
    const properties = Object.keys(((live.tool.inputSchema as { properties?: Record<string, unknown> } | undefined)?.properties) ?? {}).slice(0, 40);
    reviewed.push({ toolSlug, riskClass: pinClass, definitionDigest: customMcpDefinitionDigest(live), name: live.tool.name ?? null,
      description: (live.tool.description ?? '').slice(0, 300), argumentNames: properties });
  }
  if (!reviewed.length || !server) {
    throw new ComposioClientError('None of these tools can be pinned.', { status: 403, code: 'CUSTOM_MCP_RISK_NOT_ALLOWED' });
  }
  const parameters = {
    resource: toolkit, connection: composioControlSource(actor),
    source: { appUrl: server.appUrl, authSchemes: server.authSchemes, noAuth: server.noAuth },
    input: { toolkit, tools: reviewed, skipped },
  };
  if (!admission) {
    const changes = reviewed.filter((tool) => tool.riskClass === 'write').length;
    return prepareComposioControl(actor, 'PIN_CUSTOM_MCP_TOOL', parameters,
      `Allow the browser agent to be offered ${reviewed.length} tool${reviewed.length === 1 ? '' : 's'} of ${server.appUrl} (${changes} that can CHANGE DATA or use your own credits, ${reviewed.length - changes} read-only), exactly as defined below.` +
      ` Every call still needs its own approval card showing the exact arguments. If the server changes a definition, that pin is revoked. Xroga adds no spending authority: any cost is on your own account with that server.` +
      (skipped.length ? ` ${skipped.length} tool${skipped.length === 1 ? '' : 's'} that delete data, move money or change access are not included.` : ''));
  }
  const approval = requireComposioControl(admission, actor, 'PIN_CUSTOM_MCP_TOOL', parameters);
  await approval.beforeDispatch();
  for (const tool of reviewed) {
    const current = await fetchCustomMcpDefinition(actor, toolkit, tool.toolSlug);
    if (customMcpDefinitionDigest(current) !== tool.definitionDigest) throw new AuthorityError('COMPOSIO_CUSTOM_MCP_DEFINITION_CHANGED');
  }
  await approval.check();
  const store = supabaseCustomMcpPinStore(actor);
  for (const tool of reviewed) {
    await store.upsert({
      userId, toolkit, toolSlug: tool.toolSlug, serverUrl: server.appUrl,
      authMode: server.noAuth ? 'none' : (server.authSchemes.join(',').slice(0, 80) || 'unknown'),
      definitionDigest: tool.definitionDigest, riskClass: tool.riskClass, maxCallsPerRun: 20,
    });
  }
  return { toolkit, pinned: reviewed.map((tool) => ({ toolSlug: tool.toolSlug, riskClass: tool.riskClass })), skipped };
}

export async function deleteUserCustomMcpToolkit(
  userId: string,
  toolkitSlug: string,
  tenantContext?: TenantContext,
  admission?:ComposioControlAdmission,
): Promise<ComposioControlPending|{
  slug: string;
  deleted: boolean;
}> {
  const actor=requireComposioActor(userId,tenantContext);
  const toolkit = cleanToolkit(toolkitSlug);

  if (!toolkit.startsWith(xrogaCustomToolkitPrefix(userId))) {
    throw new ComposioClientError('Custom MCP was not found.', {
      status: 404,
      code: 'CUSTOM_MCP_NOT_FOUND',
    });
  }

  const metadata=await getComposioCatalogToolkit(toolkit,actor),parameters={resource:toolkit,connection:composioControlSource(actor),source:{appUrl:metadata.appUrl??null,authSchemes:metadata.authSchemes,noAuth:metadata.noAuth},input:{toolkit}};
  if(!admission)return prepareComposioControl(actor,'DELETE_CUSTOM_MCP',parameters,`Delete only ${toolkit} and its associated custom authentication configurations and connected accounts. This revokes access to that registered MCP.`);
  const approval=requireComposioControl(admission,actor,'DELETE_CUSTOM_MCP',parameters),beforeDispatch=async()=>{
    await approval.beforeDispatch();const current=await getComposioCatalogToolkit(toolkit,actor);
    if(preparedActionDigest({appUrl:current.appUrl??null,authSchemes:current.authSchemes,noAuth:current.noAuth})!==preparedActionDigest(parameters.source))throw new AuthorityError('COMPOSIO_CUSTOM_MCP_SOURCE_CHANGED');await approval.check();
  };

  const response =
    await composioRequest<ComposioCustomToolkitDeleteResponse>(
      `/custom/toolkits/${encodeURIComponent(toolkit)}`,
      {
        method: 'DELETE',
        beforeDispatch,
      },actor
    );

  clearComposioCatalogCache();

  if(response.slug?.toLowerCase()!==toolkit||response.deleted!==true)throw new AuthorityError('COMPOSIO_CUSTOM_MCP_DELETE_NOT_VERIFIED');
  if(process.env.XROGA_CUSTOM_MCP_EXECUTION==='on')await supabaseCustomMcpPinStore(actor).revoke(userId,toolkit,undefined,'server deleted').catch(()=>undefined);

  return {
    slug: response.slug?.trim().toLowerCase() || toolkit,
    deleted: response.deleted === true,
  };
}

function getComposioApiKey(): string {
  const key = process.env.COMPOSIO_API_KEY?.trim();

  if (!key) {
    throw new ComposioClientError('Xroga Connect is not configured.', {
      status: 503,
      code: 'COMPOSIO_NOT_CONFIGURED',
    });
  }

  return key;
}

export function isComposioConfigured(): boolean {
  return Boolean(process.env.COMPOSIO_API_KEY?.trim());
}

function composioUserId(userId: string): string {
  const clean = userId.trim();

  if (!clean) {
    throw new ComposioClientError('Authenticated Xroga user is required.', {
      status: 401,
      code: 'XROGA_USER_REQUIRED',
    });
  }

  return `xroga:${clean}`;
}

function cleanSessionId(sessionId: string): string {
  if(classifyOutboundData({value:sessionId},'PUBLIC').classification==='CREDENTIAL_SECRET')throw new EgressDenied('SECRET_EGRESS_DENIED');
  const clean = sessionId.trim();

  if (!/^trs_[A-Za-z0-9_-]+$/.test(clean)) {
    throw new ComposioClientError('Invalid Xroga Connect session.', {
      status: 400,
      code: 'INVALID_COMPOSIO_SESSION',
    });
  }

  return clean;
}

function cleanToolkit(toolkit: string): string {
  if(classifyOutboundData({value:toolkit},'PUBLIC').classification==='CREDENTIAL_SECRET')throw new EgressDenied('SECRET_EGRESS_DENIED');
  const clean = toolkit.trim().toLowerCase();

  if (!/^[a-z0-9][a-z0-9_-]{1,79}$/.test(clean)) {
    throw new ComposioClientError('Invalid integration identifier.', {
      status: 400,
      code: 'INVALID_COMPOSIO_TOOLKIT',
    });
  }

  return clean;
}

function cleanToolSlug(toolSlug: string): string {
  if(classifyOutboundData({value:toolSlug},'PUBLIC').classification==='CREDENTIAL_SECRET')throw new EgressDenied('SECRET_EGRESS_DENIED');
  const clean = toolSlug.trim();

  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{2,199}$/.test(clean)) {
    throw new ComposioClientError('Invalid external tool.', {
      status: 400,
      code: 'INVALID_COMPOSIO_TOOL',
    });
  }

  if (clean.toUpperCase().startsWith('COMPOSIO_')) {
    throw new ComposioClientError(
      'Xroga internal integration tools are not exposed through Plugins.',
      {
        status: 403,
        code: 'COMPOSIO_META_TOOL_BLOCKED',
      },
    );
  }

  return clean;
}

function mapCatalogToolkit(
  item: ComposioCatalogToolkitResponse,
): XrogaConnectCatalogToolkit | null {
  const slug = item.slug?.trim().toLowerCase();

  if (!slug) return null;

  const name = item.name?.trim() || slug
    .split(/[_-]+/g)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');

  const toolkit: XrogaConnectCatalogToolkit = {
    slug,
    name,
    type: item.type,
    authSchemes: Array.isArray(item.auth_schemes)
      ? item.auth_schemes.filter((value): value is string => typeof value === 'string')
      : Array.isArray(item.auth_config_details)
        ? [...new Set(item.auth_config_details.map((detail) => detail?.mode).filter((mode): mode is string => typeof mode === 'string' && mode.length > 0))]
        : [],
    managedAuthSchemes: Array.isArray(item.composio_managed_auth_schemes)
      ? item.composio_managed_auth_schemes.filter((value): value is string => typeof value === 'string')
      : [],
    noAuth: item.no_auth === true,
    authGuideUrl: item.auth_guide_url,
    description: item.meta?.description,
    logo: item.meta?.logo,
    appUrl: item.meta?.app_url,
    categories: Array.isArray(item.meta?.categories)
      ? item.meta!.categories!
          .filter(
            (category): category is { id: string; name: string } =>
              typeof category.id === 'string' &&
              category.id.length > 0 &&
              typeof category.name === 'string' &&
              category.name.length > 0,
          )
          .map((category) => ({
            id: category.id,
            name: category.name,
          }))
      : [],
    triggersCount:
      typeof item.meta?.triggers_count === 'number'
        ? Math.max(0, item.meta.triggers_count)
        : 0,
    toolsCount:
      typeof item.meta?.tools_count === 'number'
        ? Math.max(0, item.meta.tools_count)
        : 0,
    version: item.meta?.version,
    // Composio also uses `deprecated` for a legacy metadata object containing
    // toolkitId/proxy details. Only actual boolean flags mean retired.
    deprecated: item.is_deprecated === true || item.deprecated === true,
  };

  return {
    ...toolkit,
    xrogaGroup: xrogaCatalogGroupFor(toolkit),
  };
}
function toolTokens(toolSlug: string): string[] {
  // Each word also counts in its base form, so "UPDATES", "DELETED" or "CREATING" read as UPDATE, DELETE, CREATE
  // (seen live: SLACK_UPDATES_A_SLACK_MESSAGE and SLACK_DELETES_A_MESSAGE_FROM_A_CHAT were "unknown").
  return toolSlug
    .toUpperCase()
    .split(/[^A-Z0-9]+/g)
    .filter(Boolean)
    .flatMap(verbForms);
}

/** A word with its plain verb forms: UPDATES -> UPDATE, DELETED -> DELETE, CREATING -> CREATE, ADDED -> ADD. */
export function verbForms(word: string): string[] {
  const forms = new Set([word]);
  if (word.length > 4 && word.endsWith('S') && !word.endsWith('SS')) { forms.add(word.slice(0, -1)); if (word.endsWith('ES')) forms.add(word.slice(0, -2)); }
  if (word.length > 4 && word.endsWith('ED')) { forms.add(word.slice(0, -1)); forms.add(word.slice(0, -2)); if (/([A-Z])\1ED$/.test(word)) forms.add(word.slice(0, -3)); }
  if (word.length > 5 && word.endsWith('ING')) { forms.add(word.slice(0, -3)); forms.add(word.slice(0, -3) + 'E'); }
  return [...forms];
}

const DESTRUCTIVE_TOKENS = new Set([
  // Moving to the trash, emptying and clearing remove content too (seen live: GOOGLEDRIVE_TRASH_FILE was "unknown").
  'TRASH',
  'EMPTY',
  'CLEAR',
  'WIPE',
  'ERASE',
  'DELETE',
  'DESTROY',
  'DROP',
  'PURGE',
  'REMOVE',
  'REVOKE',
  'REFUND',
  'TRANSFER',
  'CHARGE',
  'PAY',
  'PAYMENT',
  'PURCHASE',
  'BUY',
  'CANCEL',
  'TERMINATE',
  'VOID',
  'GRANT',
  'INVITE',
  'PERMISSION',
  'PERMISSIONS',
  'ACL',
  'SHARE',
  'SHARING',
  'OWNER',
  'OWNERSHIP',
  'ROLE',
]);

const WRITE_TOKENS = new Set([
  // Ordinary edits named by their HTTP or editor verb (seen live: GOOGLECALENDAR_PATCH_EVENT, GOOGLEDOCS_INSERT_TEXT_ACTION were "unknown").
  'PATCH',
  'PUT',
  'INSERT',
  'APPEND',
  'COPY',
  'DUPLICATE',
  'SAVE',
  'DRAFT',
  'RESTORE',
  'UNTRASH',
  'SEND',
  'CREATE',
  'UPDATE',
  'MODIFY',
  'EDIT',
  'WRITE',
  'POST',
  'PUBLISH',
  'UNPUBLISH',
  'UPLOAD',
  'MOVE',
  'RENAME',
  'INVITE',
  'GRANT',
  'ARCHIVE',
  'UNARCHIVE',
  'REPLY',
  'REACT',
  'ADD',
  'SET',
  'ENABLE',
  'DISABLE',
  'APPROVE',
  'REJECT',
  'ACCEPT',
  'DECLINE',
  'MARK',
  'SUBMIT',
  // Doing something again is still doing it (GITHUB_REREQUEST_CHECK_SUITE read as a "check", so as a read).
  'REREQUEST',
  'RERUN',
  'RETRY',
  'RESEND',
  'RESTART',
  'REOPEN',
  'REDELIVER',
  'REDEPLOY',
  'TRIGGER',
  'DISPATCH',
]);

const READ_TOKENS = new Set(['GET','LIST','SEARCH','FETCH','FIND','READ','RETRIEVE','LOOKUP','QUERY','DESCRIBE','INSPECT','VIEW','CHECK','DOWNLOAD','DISCOVER','BROWSE']);

export function classifyComposioToolRisk(
  toolSlug: string,
  tags: readonly string[] = [],
): XrogaConnectToolRisk {
  if (tags.includes(DESTRUCTIVE_TAG)) {
    return 'destructive';
  }

  const tokens = toolTokens(toolSlug);

  if (tokens.some((token) => DESTRUCTIVE_TOKENS.has(token))) {
    return 'destructive';
  }

  if (tokens.some((token) => WRITE_TOKENS.has(token))) {
    return 'write';
  }

  // Remote readOnlyHint is descriptive data. It cannot downgrade a write or
  // turn an opaque operation into a locally admitted read capability.
  // Word forms only ever raise risk: a read needs the slug's own word (CHECKS, LISTS and VIEWS are not CHECK, LIST and VIEW).
  const ownWords=toolSlug.toUpperCase().split(/[^A-Z0-9]+/g).filter(Boolean);
  if(ownWords.some(token=>READ_TOKENS.has(token)))return 'read';

  return 'unknown';
}

function looksMutatingToolSlug(toolSlug: string): boolean {
  const risk = classifyComposioToolRisk(toolSlug);
  return risk === 'write' || risk === 'destructive';
}

function validateCallbackUrl(value: string): string {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new ComposioClientError('Invalid integration callback URL.', {
      status: 500,
      code: 'INVALID_COMPOSIO_CALLBACK',
    });
  }

  const expected=new URL('/dashboard/integrations/connect/callback',(process.env.FRONTEND_URL?.trim()||'https://xroga.com').replace(/\/$/, '')+'/');
  const localHttp=process.env.NODE_ENV!=='production'&&expected.protocol==='http:'&&['localhost','127.0.0.1'].includes(expected.hostname);
  if((expected.protocol!=='https:'&&!localHttp)||url.href!==expected.href||url.username||url.password||url.search||url.hash){
    throw new ComposioClientError('Unsafe integration callback URL.',{status:400,code:'UNSAFE_COMPOSIO_CALLBACK'});
  }

  return url.toString();
}

/** One request; what only looks is asked again after the wait the service names, when it was too busy to answer. */
async function composioRequest<T>(path: string, options: Parameters<typeof composioRequestOnce>[1] & { onlyLooks?: boolean } = {}, tenantContext?: TenantContext): Promise<T> {
  const { onlyLooks, ...rest } = options;
  for (let tried = 1; ; tried += 1) {
    try {
      return await composioRequestOnce<T>(path, rest, tenantContext);
    } catch (error) {
      const busy = (error as { busy?: { status: number; headers: Headers } } | null)?.busy;
      const wait = busy && (onlyLooks || (rest.method ?? 'GET') === 'GET') ? waitBeforeAskingAgain(busy.status, busy.headers, tried) : undefined;
      if (wait === undefined) throw error;
      await pauseFor(wait, rest.signal);
    }
  }
}

async function composioRequestOnce<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    timeoutMs?: number;
    signal?: AbortSignal;
    beforeDispatch?:()=>Promise<void>;
  } = {},
  tenantContext?: TenantContext,
): Promise<T> {
  const method=options.method??'GET',context=tenantContext===undefined?undefined:requireTenantContext(tenantContext);
  if(typeof path!=='string'||!path.startsWith('/')||path.startsWith('//')||/[\\\x00-\x20\x7f#]/.test(path)||/%(?:2e|2f|5c)/i.test(path.split('?')[0]))throw new EgressDenied('UNSAFE_DESTINATION');
  const url=new URL(COMPOSIO_API_BASE+path),relative=url.pathname.slice('/api/v3.1'.length);
  // PATCH is accepted only to switch one connected account on or off (Reconnect retires the replaced account).
  if(url.origin!=='https://backend.composio.dev'||!url.pathname.startsWith('/api/v3.1/')||!(['GET','POST','DELETE'].includes(method)||method==='PATCH'&&/^\/connected_accounts\/ca_[A-Za-z0-9_-]+\/status$/.test(relative)))throw new EgressDenied('UNSAFE_DESTINATION');
  const publicMetadata=method==='GET'&&/^\/(?:toolkits(?:\/[A-Za-z0-9_-]+(?:\/tools)?)?|tools(?:\/[A-Za-z0-9_-]+)?|triggers_types(?:\/[A-Za-z0-9_-]+)?)$/.test(relative);
  if(!publicMetadata)requireTenantContext(context);
  const credential=currentComposioCredential(context),body=options.body===undefined?undefined:JSON.stringify(options.body),signal=options.signal,timeout=options.timeoutMs??DEFAULT_TIMEOUT_MS;
  if(!Number.isSafeInteger(timeout)||timeout<1||timeout>EXECUTE_TIMEOUT_MS||body!==undefined&&Buffer.byteLength(body)>128000)throw new EgressDenied('INVALID_EGRESS_INPUT');
  const check=()=>{signal?.throwIfAborted();if(context)requireTenantContext(context);if(currentComposioCredential(context)!==credential)throw new AuthorityError('COMPOSIO_CREDENTIAL_CHANGED');};
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    timeout,
  );

  try {
    if(options.beforeDispatch)await options.beforeDispatch();
    controller.signal.throwIfAborted();check();
    const response = await fetch(url.href, {
      method,
      redirect:'manual',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'x-api-key': credential,
      },
      body,
      signal: AbortSignal.any([controller.signal,...(signal?[signal]:[])]),
    });
    check();
    if(response.status===401||response.status===403){await response.body?.cancel().catch(()=>undefined);throw new AuthorityError('COMPOSIO_PROVIDER_AUTHORIZATION_DENIED');}

    if(response.redirected||response.status>=300&&response.status<400){
      await response.body?.cancel().catch(()=>undefined);
      throw new EgressDenied('UNSAFE_DESTINATION');
    }

    const declaredLength = Number(
      response.headers.get('content-length') ?? 0,
    );

    if (
      Number.isFinite(declaredLength) &&
      declaredLength > MAX_RESPONSE_SIZE
    ) {
      await response.body?.cancel().catch(()=>undefined);
      throw new ComposioClientError(
        'External integration response was too large.',
        {
          status: 502,
          code: 'COMPOSIO_RESPONSE_TOO_LARGE',
        },
      );
    }

    const chunks:Uint8Array[]=[];let size=0;const reader=response.body?.getReader();
    try{
      if(reader)for(;;){const next=await reader.read();if(next.done)break;size+=next.value.byteLength;
        if(size>MAX_RESPONSE_SIZE)throw new ComposioClientError('External integration response was too large.',{status:502,code:'COMPOSIO_RESPONSE_TOO_LARGE'});
        chunks.push(next.value);
      }
    }finally{await reader?.cancel().catch(()=>undefined);reader?.releaseLock();}
    const text=Buffer.concat(chunks).toString('utf8');
    check();

    let payload: unknown = {};

    if (text) {
      try {
        payload = parseExactJson(text);
      } catch {
        throw new ComposioClientError(
          'External integration returned invalid data.',
          {
            status: 502,
            code: 'COMPOSIO_INVALID_RESPONSE',
          },
        );
      }
    }

    if (!response.ok) {
      // Server-side diagnostics only: the HTTP status, the path with identifiers removed, and the provider's own short
      // error identifier. Never arguments, results, messages or any user data.
      try {
        const err = (payload as { error?: { slug?: unknown; code?: unknown } } | null)?.error;
        const slug = typeof err?.slug === 'string' && /^[A-Za-z0-9_.-]{1,60}$/.test(err.slug) ? err.slug : '-';
        const providerCode = typeof err?.code === 'number' || typeof err?.code === 'string' ? String(err.code).slice(0, 20) : '-';
        console.error('[composio] upstream error', response.status, path.split('?')[0].replace(/[A-Za-z0-9_-]{16,}/g, ':id'), slug, providerCode);
        // Off by default (production). Staging sets XROGA_COMPOSIO_ERROR_DETAIL=1 to see the provider's own explanation of a rejected call.
        if (process.env.XROGA_COMPOSIO_ERROR_DETAIL === '1') {
          const e = (payload as { error?: { message?: unknown; suggested_fix?: unknown } } | null)?.error;
          const clip = (v: unknown) => (typeof v === 'string' ? v.replace(/[\t\n\r ]+/g, ' ').slice(0, 300) : '-');
          console.error('[composio] upstream detail', clip(e?.message), '| fix:', clip(e?.suggested_fix));
        }
      } catch { /* diagnostics must never change the result */ }
      let message = 'Xroga Connect could not complete the external request.';

      if (response.status === 401 || response.status === 403) {
        message = 'Xroga Connect authorization failed.';
      } else if (response.status === 400 || response.status === 422) {
        message = 'Xroga Connect rejected this app request. Please check the selected app and required details, then try again.';
      } else if (response.status === 404) {
        message = 'The requested Xroga Connect resource was not found.';
      } else if (response.status === 409) {
        message = 'Xroga Connect reported a conflict with this app request. Refresh the connection and try again.';
      } else if (response.status === 410 || /ConnectedAccountExpired/i.test(String((payload as { error?: { slug?: unknown } } | null)?.error?.slug ?? ''))) {
        // Seen live: an account the provider still lists as ACTIVE refuses to run because its sign-in expired. Nothing ran.
        message = 'This app connection has expired. Reconnect the app in Plugins, then ask again.';
      } else if (response.status === 408) {
        message = 'Xroga Connect request timed out.';
      } else if (response.status === 413) {
        message = 'The external request was too large.';
      } else if (response.status === 429) {
        message = 'Xroga Connect is temporarily rate limited.';
      } else if (response.status >= 500) {
        message = 'Xroga Connect is temporarily unavailable. Please try again shortly.';
      }

      const failure = new ComposioClientError(message, {
        status: response.status >= 500 ? 502 : response.status,
        code: 'COMPOSIO_UPSTREAM_ERROR',
      });
      if (response.status === 429) Object.defineProperty(failure, 'busy', { value: { status: response.status, headers: response.headers } });
      // A rejected request (4xx) carries the provider's own short reason, so the caller can correct it. It is untrusted text.
      const reason = (payload as { error?: { message?: unknown } } | null)?.error?.message;
      if (response.status >= 400 && response.status < 500 && typeof reason === 'string' && reason.trim()) {
        Object.assign(failure, { providerMessage: xrogaBrandedText(reason.replace(/[\t\n\r ]+/g, ' ').trim()).slice(0, 300) });
      }
      throw failure;
    }

    return payload as T;
  } catch (error) {
    // Caller cancellation is terminal, not a provider timeout or retry signal.
    signal?.throwIfAborted();
    if (error instanceof ComposioClientError || error instanceof EgressDenied ||error instanceof AuthorityError) {
      throw error;
    }

    if (error instanceof Error && error.name === 'AbortError') {
      throw new ComposioClientError('Xroga Connect timed out.', {
        status: 504,
        code: 'COMPOSIO_TIMEOUT',
      });
    }

    throw new ComposioClientError('Xroga Connect is temporarily unavailable.', {
      status: 502,
      code: 'COMPOSIO_NETWORK_ERROR',
    });
  } finally {
    clearTimeout(timer);
  }
}

function enabledSessionTags(
  config: ComposioSessionConfig | undefined,
): string[] {
  const tags = config?.tags;

  if (!tags) {
    return [];
  }

  if (Array.isArray(tags)) {
    return tags.filter(
      (tag): tag is string => typeof tag === 'string',
    );
  }

  return [...(tags.enabled ?? []), ...(tags.enable ?? [])];
}

async function getCurrentSessionConfig(
  sessionId: string,
  session: ComposioSession,
  requireTags: boolean,
  tenantContext?: TenantContext,
): Promise<ComposioSessionConfig | undefined> {
  const actor=requireTenantContext(tenantContext);
  if (
    session.config?.user_id &&
    (!requireTags || enabledSessionTags(session.config).length > 0)
  ) {
    return session.config;
  }

  const history = await composioRequest<ComposioConfigHistoryResponse>(
    `/tool_router/session/${encodeURIComponent(
      sessionId,
    )}/config_history?limit=1`,{},actor
  );

  const current=history.items?.filter(item=>item.is_current===true);
  if(current?.length!==1||!current[0].config)throw new AuthorityError('COMPOSIO_CURRENT_CONFIG_UNAVAILABLE');
  return current[0].config;
}

function validateSafeRuntimeConfig(
  config: ComposioSessionConfig | undefined,
): void {
  const sandbox = config?.sandbox ?? config?.workbench;

  if (sandbox?.enable === true) {
    throw new ComposioClientError(
      'Xroga Connect rejected a session with sandbox access enabled.',
      {
        status: 403,
        code: 'COMPOSIO_SANDBOX_BLOCKED',
      },
    );
  }

  if (
    sandbox?.proxy_execution_enabled === true ||
    sandbox?.enable_proxy_execution === true
  ) {
    throw new ComposioClientError(
      'Xroga Connect rejected a session with proxy execution enabled.',
      {
        status: 403,
        code: 'COMPOSIO_PROXY_EXECUTION_BLOCKED',
      },
    );
  }

  if (config?.execute?.enable_multi_execute === true) {
    throw new ComposioClientError(
      'Xroga Connect rejected a session with multi-execution enabled.',
      {
        status: 403,
        code: 'COMPOSIO_MULTI_EXECUTE_BLOCKED',
      },
    );
  }
}

function validateReadOnlyConfig(
  config: ComposioSessionConfig | undefined,
): void {
  const enabled = enabledSessionTags(config);

  if (!enabled.includes(READ_ONLY_TAG)) {
    throw new ComposioClientError(
      'Xroga Connect session is missing the required read-only policy.',
      {
        status: 403,
        code: 'COMPOSIO_READ_ONLY_POLICY_MISSING',
      },
    );
  }

  if (enabled.includes(DESTRUCTIVE_TAG)) {
    throw new ComposioClientError(
      'Xroga Connect rejected an unsafe read-only session policy.',
      {
        status: 403,
        code: 'COMPOSIO_UNSAFE_POLICY',
      },
    );
  }
}

async function createComposioSession(
  userId: string,
  mode: XrogaConnectMode,
  tenantContext?: TenantContext,
): Promise<ComposioSession> {
  const actor=requireComposioActor(userId,tenantContext);
  const body: Record<string, unknown> = {
    user_id: composioUserId(userId),
    workbench: {
      enable: false,
      enable_proxy_execution: false,
    },
    search: {
      enable: true,
    },
    execute: {
      enable_multi_execute: false,
    },
    // A user may authorize more than one account for a toolkit. Confirmation
    // binds the exact account, and execute passes that ID explicitly; without
    // multi-account mode Composio rejects the account field and we must fail
    // closed whenever a second account exists.
    multi_account: {
      enable: true,
      require_explicit_selection: true,
    },
    manage_connections: {
      enable: true,
      enable_wait_for_connections: false,
      enable_connection_removal: false,
    },
  };

  if (mode === 'read') {
    body.tags = [READ_ONLY_TAG];
  }

  const session = await composioRequest<ComposioSession>(
    '/tool_router/session',
    {
      method: 'POST',
      body,
    },actor
  );

  if (!session.session_id || !session.session_id.startsWith('trs_')) {
    throw new ComposioClientError(
      'Xroga Apps could not start a valid connection session.',
      {
        status: 502,
        code: 'COMPOSIO_SESSION_MISSING',
      },
    );
  }

  // Session creation is a provider receipt, never ownership proof by itself.
  return assertComposioSession(userId,session.session_id,mode,actor);
}

export async function createReadOnlyComposioSession(
  userId: string,
  tenantContext?: TenantContext,
): Promise<ComposioSession> {
  const actor=requireComposioActor(userId,tenantContext);
  return createComposioSession(userId, 'read',actor);
}

export async function createActionComposioSession(
  userId: string,
  tenantContext?: TenantContext,
): Promise<ComposioSession> {
  const actor=requireComposioActor(userId,tenantContext);
  return createComposioSession(userId, 'action',actor);
}

export async function getComposioSession(
  sessionId: string,
  tenantContext?: TenantContext,
): Promise<ComposioSession> {
  const actor=requireTenantContext(tenantContext);
  const clean = cleanSessionId(sessionId);

  const session=await composioRequest<ComposioSession>(
    `/tool_router/session/${encodeURIComponent(clean)}`,{},actor
  );
  if(session.session_id!==clean)throw new AuthorityError('COMPOSIO_SESSION_CHANGED');
  const config=await getCurrentSessionConfig(clean,session,false,actor),owners=[session.config?.user_id,config?.user_id].filter(value=>typeof value==='string'&&value.length>0);
  if(!owners.length||owners.some(owner=>owner!==composioUserId(actor.userId)))throw new AuthorityError('COMPOSIO_SESSION_FORBIDDEN');
  validateSafeRuntimeConfig(config);return{...session,config};
}

export async function assertComposioSession(
  userId: string,
  sessionId: string,
  mode: XrogaConnectMode,
  tenantContext?: TenantContext,
): Promise<ComposioSession> {
  const actor=requireComposioActor(userId,tenantContext);
  const clean = cleanSessionId(sessionId);
  const session = await getComposioSession(clean,actor);
  const currentConfig = await getCurrentSessionConfig(
    clean,
    session,
    mode === 'read',actor
  );
  const expectedUserId = composioUserId(userId);

  const owners = [session.config?.user_id, currentConfig?.user_id].filter(
    (value): value is string =>
      typeof value === 'string' && value.length > 0,
  );

  if (owners.length === 0) {
    throw new ComposioClientError(
      'Xroga Connect could not verify session ownership.',
      {
        status: 403,
        code: 'COMPOSIO_SESSION_OWNER_MISSING',
      },
    );
  }

  if (owners.some((owner) => owner !== expectedUserId)) {
    throw new ComposioClientError(
      'Xroga Connect session does not belong to this user.',
      {
        status: 403,
        code: 'COMPOSIO_SESSION_FORBIDDEN',
      },
    );
  }

  validateSafeRuntimeConfig(currentConfig);

  if (mode === 'read') {
    validateReadOnlyConfig(currentConfig);
  }

  return {
    ...session,
    config: currentConfig ?? session.config,
  };
}

export async function assertReadOnlyComposioSession(
  userId: string,
  sessionId: string,
  tenantContext?: TenantContext,
): Promise<ComposioSession> {
  const actor=requireComposioActor(userId,tenantContext);
  return assertComposioSession(userId, sessionId, 'read',actor);
}

function mapSearchTool(
  tool: ComposioToolSchema & {
    toolkit: string;
    tool_slug: string;
  },
  mode: XrogaConnectMode,
): XrogaConnectTool {
  const risk =
    mode === 'read'
      ? 'read'
      : classifyComposioToolRisk(tool.tool_slug);

  return {
    slug: tool.tool_slug,
    toolkit: tool.toolkit,
    description: tool.description,
    inputSchema: tool.input_schema,
    risk,
    requiresConfirmation: risk === 'destructive',
  };
}

/** One app, however its name is written: "Google Doc", "google-docs" and "googledocs" are the same. */
const appKey = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '').replace(/s$/, '');
const isApp = (said: string, item: { name?: string; toolkit: string }) => [item.name, item.toolkit].some((name) => Boolean(name) && appKey(name!) === appKey(said));

/** Keep explicit app names local; discovery receives only the app's public slug. */
/** The one connected app the request asks to work in. A name merely mentioned in passing does not count (INV-11). */
export function explicitlyNamedConnectedToolkit(
  query: string,
  toolkits: Pick<XrogaConnectToolkit, 'toolkit' | 'name'>[],
): string | undefined {
  const matches = intendedApps(query, toolkits, (item) => [item.name, item.toolkit]);
  return matches.length === 1 ? matches[0]!.toolkit.toLowerCase() : undefined;
}

/**
 * The tools a session was really given, kept as long as an approval lasts. A call has to use a tool that was discovered in its own
 * session; that used to be proven by searching again before every single call (a second or more each). The owner of the session, the
 * connected account and the tool's current definition are still read from the provider at each call.
 */
const FOUND_FOR_MS = 15 * 60_000;
const foundInSession = new Map<string, { userId: string; at: number; tools: Map<string, { tool: XrogaConnectTool; read: boolean }> }>();
function rememberFound(userId: string, sessionId: string, mode: XrogaConnectMode, tools: readonly XrogaConnectTool[]): void {
  const now = Date.now();
  for (const [key, one] of foundInSession) if (one.at + FOUND_FOR_MS < now) foundInSession.delete(key);
  const held = foundInSession.get(sessionId), kept = held?.userId === userId ? held.tools : new Map<string, { tool: XrogaConnectTool; read: boolean }>();
  for (const tool of tools) kept.set(tool.slug, { tool, read: mode === 'read' || kept.get(tool.slug)?.read === true });
  foundInSession.set(sessionId, { userId, at: now, tools: kept });
}
function foundEarlier(userId: string, sessionId: string, mode: XrogaConnectMode, slug: string): XrogaConnectTool | undefined {
  const held = foundInSession.get(sessionId);
  if (!held || held.userId !== userId || held.at + FOUND_FOR_MS < Date.now()) return undefined;
  const one = held.tools.get(slug);
  return one && (mode === 'action' || one.read) ? one.tool : undefined;
}

export async function searchComposioTools(
  userId: string,
  input: {
    query: string;
    sessionId?: string;
    mode?: XrogaConnectMode;
    /** The app the work belongs in, when it is known. A name inside the request may only say where its facts come from. */
    app?: string;
    /** The planner's plain description of the operation (no private detail). When usable it replaces the fixed-word search. */
    intent?: string;
  },
  tenantContext?: TenantContext,
): Promise<XrogaConnectSearchResult> {
  const actor=requireComposioActor(userId,tenantContext);
  input=structuredClone(input);
  const query = input.query.trim();
  if(classifyOutboundData({query},'USER_PRIVATE').classification==='CREDENTIAL_SECRET')throw new EgressDenied('SECRET_EGRESS_DENIED');

  // Only words from a fixed list and app names leave the server, so a request of any length is fine here.
  if (query.length < 2) {
    throw new ComposioClientError(
      'Search query needs at least 2 characters.',
      {
        status: 400,
        code: 'INVALID_COMPOSIO_QUERY',
      },
    );
  }

  const mode = input.mode ?? 'read';
  // A session that is named is checked by the app list below, before anything found with it is used.
  const session = input.sessionId
    ? {session_id:cleanSessionId(input.sessionId)}
    : await createComposioSession(userId, mode,actor);

  // Discovery receives a finite server vocabulary and provider-owned app IDs.
  // Names, recipients, private project text and query values stay local for the
  // existing selector. Metadata never supplies execution authority.
  const connected=await listSessionComposioToolkits(userId,{sessionId:session.session_id,mode,connectedOnly:true},actor);
  const wanted=input.app?.trim();
  const meant=wanted?connected.find(item=>item.connected&&isApp(wanted,item))?.toolkit.toLowerCase()
    ??(await listComposioCatalog({search:wanted.slice(0,100),limit:50},actor).catch(()=>undefined))?.items.find(item=>isApp(wanted,{name:item.name,toolkit:item.slug}))?.slug.toLowerCase():undefined;
  const explicitlyRequestedToolkit=meant??(wanted?undefined:explicitlyNamedConnectedToolkit(query,connected));
  const apps=meant?[meant]:connected.filter(item=>item.connected&&!item.toolkit.toLowerCase().startsWith('custom_')&&/^[a-z0-9_-]{1,80}$/i.test(item.toolkit)).map(item=>item.toolkit.toLowerCase()).filter(slug=>!explicitlyRequestedToolkit||slug===explicitlyRequestedToolkit);
  const vocabulary=['get','list','find','search','read','send','create','update','delete','archive','upload','download','publish','message','email','task','issue','file','event','contact','row','record','invoice','calendar','channel','document','spreadsheet',
    'add','append','insert','write','retrieve','fetch','query','page','database','block','heading','table','sheet','draft','comment','folder','label','note','value','cell','column','append'];
  const words=new Set(query.toLowerCase().match(/[a-z]+/g)??[]),terms=vocabulary.filter(word=>words.has(word));
  // When the request names a connected app, the search is for that app alone: a search that lists every connected app returns a mixed set and
  // buries the one app the user asked about. The app list is the provider's own app IDs, never text from the request.
  const flat=(text:string)=>text.toLowerCase().replace(/[^a-z0-9]+/g,'');
  const asked=flat(query);
  const named=wanted?[]:apps.filter(app=>flat(app).length>=4&&asked.includes(flat(app).replace(/s$/,'')));
  const intent=searchIntent(input.intent);
  const publicQuery=`Find ${mode} tools for ${(named.length?named:apps).join(', ')||'available applications'}: ${intent ?? `${terms.join(' ')||'available operations'}.`}`;
  const payload={queries:[{use_case:publicQuery}],search_strategy:'tool_search'};
  const digest=preparedActionDigest(payload);
  await enforceEgress({context:actor,actionClass:'READ',destination:COMPOSIO_API_BASE,recipient:'composio-owned-session-metadata',purpose:'finite-tool-discovery',payload,declaredClass:'PUBLIC',toolTrust:'SERVER_REGISTERED',binding:{userId,provider:'composio',connectedAccountId:'catalog',operation:'DISCOVER_TOOL_METADATA',targetDigest:digest,planDigest:digest}},receipt=>persistSecurityDecision(actor,receipt));
  const response = await checkedLookup(assertComposioSession(userId,session.session_id,mode,actor),composioRequest<ComposioSearchResponse>(
    `/tool_router/session/${encodeURIComponent(session.session_id)}/search`,
    {
      method: 'POST',
      body: payload,
      onlyLooks: true,
    },actor
  ));

  const tools = Object.values(response.tool_schemas ?? {})
    .filter(
      (
        tool,
      ): tool is ComposioToolSchema & {
        toolkit: string;
        tool_slug: string;
      } => Boolean(tool.toolkit && tool.tool_slug),
    )
    .filter(
      (tool) => !tool.tool_slug.toUpperCase().startsWith('COMPOSIO_'),
    )
    .filter(
      (tool) => mode === 'action' || !looksMutatingToolSlug(tool.tool_slug),
    )
    .filter(
      (tool) =>
        canUserAccessComposioToolkit(userId, tool.toolkit) &&
        canUserAccessComposioToolSlug(userId, tool.tool_slug),
    )
    .slice(0, MAX_SEARCH_RESULTS)
    .map((tool) => mapSearchTool(tool, mode));

  rememberFound(userId, session.session_id, mode, tools);

  const toolkits = (response.toolkit_connection_statuses ?? [])
    .filter(
      (
        status,
      ): status is typeof status & {
        toolkit: string;
      } => Boolean(status.toolkit),
    )
    .filter((status) =>
      canUserAccessComposioToolkit(userId, status.toolkit),
    )
    .slice(0, MAX_SEARCH_RESULTS)
    .map((status) => ({
      toolkit: status.toolkit,
      description: status.description,
      connected: Boolean(status.has_active_connection),
      statusMessage: status.status_message,
    }));

  const searchResult = response.results?.[0];

  return {
    sessionId: session.session_id,
    mode,
    ...(explicitlyRequestedToolkit ? { explicitlyRequestedToolkit } : {}),
    tools,
    toolkits,
    connected,
    guidance: searchResult?.execution_guidance,
    ...(searchResult
      ? {
          skill: {
            useCase: searchResult.use_case,
            primaryToolSlugs: Array.isArray(searchResult.primary_tool_slugs)
              ? searchResult.primary_tool_slugs.filter((slug) =>
                  canUserAccessComposioToolSlug(userId, slug),
                )
              : [],
            relatedToolSlugs: Array.isArray(searchResult.related_tool_slugs)
              ? searchResult.related_tool_slugs.filter((slug) =>
                  canUserAccessComposioToolSlug(userId, slug),
                )
              : [],
            difficulty: searchResult.difficulty,
            recommendedPlanSteps: Array.isArray(searchResult.recommended_plan_steps)
              ? searchResult.recommended_plan_steps
              : [],
            knownPitfalls: Array.isArray(searchResult.known_pitfalls)
              ? searchResult.known_pitfalls
              : [],
          },
        }
      : {}),
  };
}

export async function searchComposioActionTools(
  userId: string,
  input: {
    query: string;
    sessionId?: string;
    app?: string;
    intent?: string;
  },
  tenantContext?: TenantContext,
): Promise<XrogaConnectSearchResult> {
  const actor=requireComposioActor(userId,tenantContext);
  input=structuredClone(input);
  return searchComposioTools(userId, {
    ...input,
    mode: 'action',
  },actor);
}

/**
 * A check and the lookup it guards, asked at the same time instead of one after the other. The lookup only reads the provider's
 * own metadata, and nothing of it is used unless the check passed, so what is allowed stays exactly the same.
 */
async function checkedLookup<T>(check:Promise<unknown>,lookup:Promise<T>):Promise<T>{
  const[,found]=await Promise.all([check,lookup]);return found;
}

async function listSessionComposioToolkits(
  userId: string,
  input: {
    sessionId: string;
    mode?: XrogaConnectMode;
    toolkits?: string[];
    connectedOnly?: boolean;
  },
  tenantContext?: TenantContext,
): Promise<XrogaConnectToolkit[]> {
  const actor=requireComposioActor(userId,tenantContext);
  input=structuredClone(input);
  const mode = input.mode ?? 'read';
  const sessionId = cleanSessionId(input.sessionId);

  const checked = assertComposioSession(userId, sessionId, mode,actor);
  // A refusal is met where it is waited for, below.
  checked.catch(()=>undefined);

  const toolkits = input.toolkits?.length
    ? [...new Set(input.toolkits.map(cleanToolkit))]
    : undefined;

  const collected: XrogaConnectToolkit[] = [];
  let cursor: string | undefined;
  let pages = 0;

  do {
    const params = new URLSearchParams();
    params.set('limit', String(MAX_TOOLKIT_PAGE_SIZE));

    if (input.connectedOnly) {
      params.set('is_connected', 'true');
    }

    if (toolkits?.length) {
      params.set('toolkits', toolkits.join(','));
    }

    if (cursor) {
      params.set('cursor', cursor);
    }

    const response = await checkedLookup(checked,composioRequest<ComposioSessionToolkitResponse>(
      `/tool_router/session/${encodeURIComponent(
        sessionId,
      )}/toolkits?${params.toString()}`,{},actor
    ));

    if((response.items??[]).some(item=>item.connected_account?.user_id&&item.connected_account.user_id!==composioUserId(userId)))throw new AuthorityError('COMPOSIO_CONNECTED_ACCOUNT_OWNER_CHANGED');
    collected.push(
      ...(response.items ?? [])
        .filter(
          (
            item,
          ): item is typeof item & {
            slug: string;
          } => typeof item.slug === 'string' && item.slug.length > 0,
        )
        .map((item) => ({
          toolkit: item.slug,
          name: item.name,
          description: item.meta?.description,
          logo: item.meta?.logo,
          connected:
            item.is_no_auth === true || item.meta?.isNoAuth===true || Boolean(item.connected_account?.id&&item.connected_account.status?.toUpperCase()==='ACTIVE'),
          ...(item.connected_account?.id
            ? {
                connectedAccountId: item.connected_account.id,
              }
            : {}),
          statusMessage: item.connected_account?.status,
          noAuth:
            item.is_no_auth === true || item.meta?.isNoAuth === true,
        })),
    );

    cursor =
      typeof response.next_cursor === 'string' && response.next_cursor.length > 0
        ? response.next_cursor
        : undefined;
    pages += 1;

    if (toolkits?.length) {
      // Specific-toolkit lookups are expected to fit in one page.
      break;
    }
  } while (cursor && pages < 30);

  return collected.filter((item) =>
    canUserAccessComposioToolkit(userId, item.toolkit),
  );
}

export async function listComposioToolkits(
  userId: string,
  input: {
    sessionId: string;
    mode?: XrogaConnectMode;
    toolkits?: string[];
  },
  tenantContext?: TenantContext,
): Promise<XrogaConnectToolkit[]> {
  const actor=requireComposioActor(userId,tenantContext);
  input=structuredClone(input);
  return listSessionComposioToolkits(userId, {
    ...input,
    connectedOnly: false,
  },actor);
}

/** Apps this person did connect whose connection stopped working, and which they have not connected again since. */
export async function listLapsedComposioToolkits(connected: readonly XrogaConnectToolkit[], tenantContext: TenantContext): Promise<XrogaConnectToolkit[]> {
  const context = requireTenantContext(tenantContext), owner = composioUserId(context.userId);
  const params = new URLSearchParams({ user_ids: owner, limit: '100' });
  for (const status of ['EXPIRED', 'REVOKED', 'FAILED', 'INACTIVE']) params.append('statuses', status);
  const accounts = await composioRequest<ComposioConnectedAccountsResponse>(`/connected_accounts?${params.toString()}`, {}, context);
  const seen = new Set(connected.filter((one) => one.connected).map((one) => one.toolkit.toLowerCase()));
  return (accounts.items ?? []).flatMap((one): XrogaConnectToolkit[] => {
    const toolkit = one.toolkit?.slug?.toLowerCase();
    if (!toolkit || !one.id || one.user_id !== owner || seen.has(toolkit)) return [];
    const app: XrogaConnectToolkit = { toolkit, connected: false, connectedAccountId: one.id, statusMessage: one.status };
    if (!connectionLapsed(app)) return [];
    seen.add(toolkit);
    return [app];
  });
}

export async function listConnectedComposioToolkits(
  userId: string,
  input: {
    sessionId: string;
    mode?: XrogaConnectMode;
    toolkits?: string[];
  },
  tenantContext?: TenantContext,
): Promise<XrogaConnectToolkit[]> {
  const actor=requireComposioActor(userId,tenantContext);
  input=structuredClone(input);
  return listSessionComposioToolkits(userId, {
    ...input,
    connectedOnly: true,
  },actor);
}

export async function listComposioCatalog(
  input: {
    search?: string;
    category?: string;
    sortBy?: 'usage' | 'alphabetically';
    limit?: number;
    cursor?: string;
    fresh?:boolean;
  } = {},
  tenantContext?: TenantContext,
): Promise<XrogaConnectCatalogPage> {
  const actor=tenantContext===undefined?undefined:requireTenantContext(tenantContext);if(actor)requireComposioActor(actor.userId,actor);
  input=structuredClone(input);
  const params = new URLSearchParams();
  const limit = Math.min(
    Math.max(Math.trunc(input.limit ?? 120), 1),
    MAX_CATALOG_PAGE_SIZE,
  );

  if(classifyOutboundData({search:input.search??'',category:input.category??'',cursor:input.cursor??''},'USER_PRIVATE').classification==='CREDENTIAL_SECRET')throw new EgressDenied('SECRET_EGRESS_DENIED');
  if(input.search?.trim()){
    const query=input.search.trim().toLowerCase();if(query.length>120)throw new ComposioClientError('Catalog search is too long.',{status:400,code:'INVALID_CATALOG_SEARCH'});
    const offsetMatch=input.cursor?.match(/^xroga-search-(\d+)$/);if(input.cursor&&!offsetMatch)throw new ComposioClientError('Restart this catalog search.',{status:400,code:'INVALID_CATALOG_CURSOR'});
    const offset=offsetMatch?Number(offsetMatch[1]):0;if(!Number.isSafeInteger(offset)||offset>10000)throw new ComposioClientError('Invalid catalog position.',{status:400,code:'INVALID_CATALOG_CURSOR'});
    const matches:XrogaConnectCatalogToolkit[]=[];let cursor:string|undefined,pages=0;
    do{
      const page=await listComposioCatalog({sortBy:input.sortBy,limit:MAX_CATALOG_PAGE_SIZE,...(input.category?{category:input.category}:{}),...(cursor?{cursor}:{}),fresh:input.fresh},actor);
      matches.push(...page.items.filter(item=>`${item.slug} ${item.name} ${item.description??''}`.toLowerCase().includes(query)));
      cursor=page.nextCursor;pages++;
    }while(cursor&&pages<20);
    if(cursor)throw new ComposioClientError('Catalog search exceeded its safe page limit. Narrow the app category.',{status:422,code:'CATALOG_SEARCH_LIMIT'});
    const items=matches.slice(offset,offset+limit),next=offset+items.length;
    return{items,totalItems:matches.length,currentPage:Math.floor(offset/limit)+1,totalPages:Math.max(1,Math.ceil(matches.length/limit)),...(next<matches.length?{nextCursor:`xroga-search-${next}`}:{})};
  }

  params.set('limit', String(limit));
  params.set('sort_by', input.sortBy ?? 'usage');
  params.set('managed_by', 'all');
  params.set('include_deprecated', 'false');

  if (input.category?.trim()) {
    params.set('category', input.category.trim());
  }

  if (input.cursor?.trim()) {
    params.set('cursor', input.cursor.trim());
  }

  const cacheKey = `catalog:${actor?.userId??'public'}:${params.toString()}`;

  return cachedComposioValue(cacheKey, async () => {
    const response = await composioRequest<ComposioCatalogToolkitListResponse>(
      `/toolkits?${params.toString()}`,{},actor
    );

    const items = (response.items ?? [])
      .map(mapCatalogToolkit)
      .filter(
        (item): item is XrogaConnectCatalogToolkit => Boolean(item),
      ).filter(item=>actor?canUserAccessComposioToolkit(actor.userId,item.slug):!item.slug.startsWith('custom_')&&canUserAccessComposioToolkit('',item.slug));

    return {
      items,
      ...(response.next_cursor
        ? {
            nextCursor: response.next_cursor,
          }
        : {}),
      totalPages: response.total_pages,
      currentPage: response.current_page,
      totalItems:
        typeof response.total_items === 'number'
          ? response.total_items
          : items.length,
    };
  },input.fresh===true);
}


export async function listComposioCatalogGroup(
  input: {
    group: XrogaCatalogGroup;
    limit?: number;
    cursor?: string;
  },
  tenantContext?: TenantContext,
): Promise<XrogaConnectCatalogPage> {
  const actor=tenantContext===undefined?undefined:requireTenantContext(tenantContext);if(actor)requireComposioActor(actor.userId,actor);
  input=structuredClone(input);
  const limit = Math.min(
    Math.max(Math.trunc(input.limit ?? 120), 1),
    MAX_CATALOG_PAGE_SIZE,
  );
  const offsetMatch = input.cursor?.match(/^xroga-group-(\d+)$/);
  const offset = offsetMatch ? Number(offsetMatch[1]) : 0;

  return cachedComposioValue(
    `catalog:group:${actor?.userId??'public'}:${input.group}:all`,
    async () => {
      const items: XrogaConnectCatalogToolkit[] = [];
      let cursor: string | undefined;
      let pages = 0;

      do {
        const page = await listComposioCatalog({
          sortBy: 'usage',
          limit: MAX_CATALOG_PAGE_SIZE,
          ...(cursor ? { cursor } : {}),
        },actor);

        items.push(
          ...page.items.filter(
            (toolkit) =>
              (toolkit.xrogaGroup ?? xrogaCatalogGroupFor(toolkit)) ===
              canonicalXrogaCatalogGroup(input.group),
          ),
        );

        cursor = page.nextCursor;
        pages += 1;
      } while (cursor && pages < 20);

      return {
        items,
        totalItems: items.length,
      };
    },
  ).then((all) => {
    const pageItems = all.items.slice(offset, offset + limit);
    const nextOffset = offset + pageItems.length;

    return {
      items: pageItems,
      totalItems: all.totalItems,
      currentPage: Math.floor(offset / limit) + 1,
      totalPages: Math.max(1, Math.ceil(all.totalItems / limit)),
      ...(nextOffset < all.totalItems
        ? { nextCursor: `xroga-group-${nextOffset}` }
        : {}),
    };
  });
}

export async function listComposioCatalogCategories(): Promise<
  Array<{ id: string; name: string }>
> {
  return cachedComposioValue('catalog:categories', async () => {
    const response =
      await composioRequest<ComposioCatalogCategoryListResponse>(
        '/toolkits/categories',
      );

    return (response.items ?? [])
      .filter(
        (item): item is { id: string; name: string } =>
          typeof item.id === 'string' &&
          item.id.length > 0 &&
          typeof item.name === 'string' &&
          item.name.length > 0,
      )
      // The provider repeats categories (about 68,000 rows for some 800 ids); show each once.
      .filter(function firstOfId(this: Set<string>, item) { if (this.has(item.id)) return false; this.add(item.id); return true; }, new Set<string>())
      .map((item) => ({
        id: item.id,
        name: item.name,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  });
}

export async function getComposioCatalogToolkit(
  toolkitSlug: string,
  tenantContext?: TenantContext,
): Promise<XrogaConnectCatalogToolkit> {
  const actor=tenantContext===undefined?undefined:requireTenantContext(tenantContext);if(actor)requireComposioActor(actor.userId,actor);
  const slug = cleanToolkit(toolkitSlug);
  if(slug.startsWith('custom_')&&(!actor||!slug.startsWith(xrogaCustomToolkitPrefix(actor.userId))))throw new AuthorityError('COMPOSIO_CUSTOM_METADATA_FORBIDDEN');

  return cachedComposioValue(`catalog:toolkit:${slug}`, async () => {
    const response = await composioRequest<ComposioCatalogToolkitResponse>(
      `/toolkits/${encodeURIComponent(slug)}?version=latest`,{},actor
    );

    const toolkit = mapCatalogToolkit(response);

    if (!toolkit||toolkit.slug!==slug) {
      throw new ComposioClientError('Plugin metadata was not found.', {
        status: 404,
        code: 'COMPOSIO_TOOLKIT_NOT_FOUND',
      });
    }

    return toolkit;
  },slug.startsWith('custom_'));
}

export async function listComposioCatalogTools(
  toolkitSlug: string,
  input: {
    limit?: number;
    cursor?: string;
  } = {},
  tenantContext?: TenantContext,
): Promise<XrogaConnectCatalogToolPage> {
  const actor=tenantContext===undefined?undefined:requireTenantContext(tenantContext);if(actor)requireComposioActor(actor.userId,actor);
  input=structuredClone(input);
  const toolkit = cleanToolkit(toolkitSlug);
  if(toolkit.startsWith('custom_')&&(!actor||!toolkit.startsWith(xrogaCustomToolkitPrefix(actor.userId))))throw new AuthorityError('COMPOSIO_CUSTOM_METADATA_FORBIDDEN');
  const limit = Math.min(
    Math.max(Math.trunc(input.limit ?? 250), 1),
    MAX_CATALOG_PAGE_SIZE,
  );

  const params = new URLSearchParams();
  params.set('toolkit_slug', toolkit);
  params.set('toolkit_versions', 'latest');
  params.set('include_deprecated', 'false');
  params.set('limit', String(limit));

  if (input.cursor?.trim()) {
    params.set('cursor', input.cursor.trim());
  }

  const cacheKey = `catalog:tools:${toolkit}:${params.toString()}`;

  return cachedComposioValue(cacheKey, async () => {
    const response = await composioRequest<ComposioCatalogToolListResponse>(
      `/tools?${params.toString()}`,{},actor
    );

    const items = (response.items ?? [])
      .filter(
        (item): item is ComposioCatalogToolResponse & { slug: string } =>
          typeof item.slug === 'string' && item.slug.length > 0,
      )
      .map((item) => {
        const tags = Array.isArray(item.tags)
          ? item.tags.filter((value): value is string => typeof value === 'string')
          : [];
        const risk = classifyComposioToolRisk(item.slug, tags);

        return {
          slug: item.slug,
          toolkit: item.toolkit?.slug || toolkit,
          name: item.name,
          description: item.description,
          scopes: Array.isArray(item.scopes)
            ? item.scopes.filter((value): value is string => typeof value === 'string')
            : [],
          tags,
          version: item.version,
          deprecated: item.is_deprecated === true,
          important: item.important === true,
          risk,
          requiresConfirmation: risk === 'destructive',
        };
      });

    return {
      items,
      ...(response.next_cursor
        ? {
            nextCursor: response.next_cursor,
          }
        : {}),
      totalPages: response.total_pages,
      currentPage: response.current_page,
      totalItems:
        typeof response.total_items === 'number'
          ? response.total_items
          : items.length,
    };
  });
}

export async function listComposioTriggerTypes(
  toolkitSlug: string,
  input: {
    limit?: number;
    cursor?: string;
  } = {},
  tenantContext?: TenantContext,
): Promise<XrogaConnectTriggerPage> {
  const actor=tenantContext===undefined?undefined:requireTenantContext(tenantContext);if(actor)requireComposioActor(actor.userId,actor);
  input=structuredClone(input);
  const toolkit = cleanToolkit(toolkitSlug);
  if(toolkit.startsWith('custom_')&&(!actor||!toolkit.startsWith(xrogaCustomToolkitPrefix(actor.userId))))throw new AuthorityError('COMPOSIO_CUSTOM_METADATA_FORBIDDEN');
  const limit = Math.min(
    Math.max(Math.trunc(input.limit ?? MAX_TRIGGER_PAGE_SIZE), 1),
    MAX_TRIGGER_PAGE_SIZE,
  );

  const params = new URLSearchParams();
  params.set('toolkit_slugs', toolkit);
  params.set('toolkit_versions', 'latest');
  params.set('limit', String(limit));

  if (input.cursor?.trim()) {
    params.set('cursor', input.cursor.trim());
  }

  const cacheKey = `catalog:triggers:${toolkit}:${params.toString()}`;

  return cachedComposioValue(cacheKey, async () => {
    const response = await composioRequest<ComposioTriggerTypeListResponse>(
      `/triggers_types?${params.toString()}`,{},actor
    );

    const items = (response.items ?? [])
      .filter(
        (item): item is ComposioTriggerTypeResponse & { slug: string } =>
          typeof item.slug === 'string' && item.slug.length > 0,
      )
      .map((item) => ({
        slug: item.slug,
        name: item.name?.trim() || item.slug,
        description: item.description,
        instructions: item.instructions,
        type: item.type,
        version: item.version,
        config: item.config,
      }));

    return {
      items,
      ...(response.next_cursor
        ? {
            nextCursor: response.next_cursor,
          }
        : {}),
      totalPages: response.total_pages,
      currentPage: response.current_page,
      totalItems:
        typeof response.total_items === 'number'
          ? response.total_items
          : items.length,
    };
  });
}

export async function resolveComposioTriggerTarget(actor:TenantContext,input:{toolkit:string;triggerSlug:string;triggerConfig:Record<string,unknown>}){
  actor=requireComposioActor(actor.userId,actor);const userId=actor.userId;
  const toolkit = cleanToolkit(input.toolkit);
  const triggerSlug = input.triggerSlug.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]{2,119}$/.test(triggerSlug)
    || !canUserAccessComposioToolkit(userId, toolkit)
    || JSON.stringify(input.triggerConfig).length > 8_000) {
    throw new ComposioClientError('This trigger is not available for your connected apps.', { status: 403, code: 'COMPOSIO_TRIGGER_NOT_ALLOWED' });
  }
  if(toolkit.startsWith('custom_'))throw new EgressDenied('UNTRUSTED_TOOL_REQUIRES_SANDBOX');
  if(classifyOutboundData(input.triggerConfig,'USER_PRIVATE').classification==='CREDENTIAL_SECRET')throw new EgressDenied('SECRET_EGRESS_DENIED');
  const type = await composioRequest<ComposioTriggerTypeResponse>(`/triggers_types/${encodeURIComponent(triggerSlug)}`,{},actor);
  if (type.toolkit?.slug?.trim().toLowerCase() !== toolkit) {
    throw new ComposioClientError('The selected trigger does not belong to that app.', { status: 422, code: 'COMPOSIO_TRIGGER_TOOLKIT_MISMATCH' });
  }
  const session = await createReadOnlyComposioSession(userId,actor);
  const connected = await listConnectedComposioToolkits(userId, { sessionId: session.session_id, toolkits: [toolkit] },actor);
  const account=connected.find(item=>item.connected&&item.toolkit.toLowerCase()===toolkit&&!item.noAuth&&item.connectedAccountId);
  if (!account?.connectedAccountId) {
    throw new ComposioClientError('Connect this app before enabling its trigger.', { status: 409, code: 'COMPOSIO_TRIGGER_CONNECTION_REQUIRED' });
  }
  return{toolkit,triggerSlug,connectedAccountId:account.connectedAccountId};
}

/** Called only inside the existing exact native configuration confirmation. */
export async function upsertComposioTriggerForUser(
  userId:string,
  input:{toolkit:string;triggerSlug:string;triggerConfig:Record<string,unknown>},
  tenantContext?:TenantContext,
  control?:{admission:ComposioControlAdmission;parameters:Record<string,unknown>;expectedAccount:string},
):Promise<string>{
  const actor=requireComposioActor(userId,tenantContext);input=structuredClone(input);
  if(!control)throw new AuthorityError('COMPOSIO_TRIGGER_APPROVAL_REQUIRED');
  const approval=requireComposioControl(control.admission,actor,'CREATE_AUTOMATION_TRIGGER',control.parameters),target=await resolveComposioTriggerTarget(actor,input);
  const schedule=(control.parameters.input as{schedule?:{kind?:string;toolkit?:string;triggerSlug?:string;triggerConfig?:unknown}})?.schedule;
  if(target.connectedAccountId!==control.expectedAccount||control.parameters.account!==target.connectedAccountId||control.parameters.resource!==`${target.toolkit}:${target.triggerSlug}:${target.connectedAccountId}`||control.parameters.connection!==composioControlSource(actor)||schedule?.kind!=='trigger'||preparedActionDigest({toolkit:schedule.toolkit,triggerSlug:schedule.triggerSlug,triggerConfig:schedule.triggerConfig})!==preparedActionDigest(input))throw new AuthorityError('COMPOSIO_TRIGGER_SCOPE_CHANGED');
  const{triggerSlug}=target;
  const result = await composioRequest<{ trigger_id?: string }>(`/trigger_instances/${encodeURIComponent(triggerSlug)}/upsert`, {
    method: 'POST',
    beforeDispatch:async()=>{await approval.beforeDispatch();const current=await resolveComposioTriggerTarget(actor,input);if(current.connectedAccountId!==control.expectedAccount)throw new AuthorityError('COMPOSIO_TRIGGER_ACCOUNT_CHANGED');await approval.check();},
    body: { user_id: composioUserId(userId), connected_account_id:control.expectedAccount,trigger_config: input.triggerConfig },
  },actor);
  if (!result.trigger_id?.startsWith('ti_')) throw new ComposioClientError('Xroga Connect did not return an event subscription.', { status: 502, code: 'COMPOSIO_TRIGGER_CREATE_FAILED' });
  return result.trigger_id;
}

/** Ends one event subscription of this person, as the review that started it said. The caller names only one saved on their own task. */
export async function removeComposioTriggerForUser(tenantContext:TenantContext,triggerId:string):Promise<void>{
  const actor=requireComposioActor(tenantContext.userId,tenantContext);
  if(!/^ti_[A-Za-z0-9_-]{1,120}$/.test(triggerId))throw new AuthorityError('COMPOSIO_TRIGGER_SCOPE_CHANGED');
  await composioRequest(`/trigger_instances/manage/${encodeURIComponent(triggerId)}`,{method:'DELETE'},actor);
}

export async function getComposioToolDetails(
  toolSlug: string,
  tenantContext?: TenantContext,
): Promise<XrogaConnectToolDetails> {
  const actor=tenantContext===undefined?undefined:requireTenantContext(tenantContext);if(actor)requireComposioActor(actor.userId,actor);
  const clean = cleanToolSlug(toolSlug);
  if(classifyOutboundData({toolSlug:clean},'PUBLIC').classification==='CREDENTIAL_SECRET')throw new EgressDenied('SECRET_EGRESS_DENIED');
  if(clean.toLowerCase().startsWith('custom_')&&(!actor||!clean.toLowerCase().startsWith(xrogaCustomToolkitPrefix(actor.userId))))throw new AuthorityError('COMPOSIO_CUSTOM_METADATA_FORBIDDEN');

  const details = await composioRequest<ComposioToolDetailsResponse>(
    `/tools/${encodeURIComponent(clean)}?toolkit_versions=latest`,{},actor
  );

  const resolvedSlug = details.slug ?? clean;
  if (resolvedSlug !== clean) {
    throw new ComposioClientError('The app provider returned metadata for a different action.', {
      status: 502, code: 'COMPOSIO_TOOL_METADATA_MISMATCH',
    });
  }
  const toolkit = details.toolkit?.slug;

  if (!toolkit) {
    throw new ComposioClientError(
      'The app provider did not return action metadata.',
      {
        status: 502,
        code: 'COMPOSIO_TOOL_METADATA_MISSING',
      },
    );
  }

  const tags = Array.isArray(details.tags)
    ? details.tags.filter(
        (value): value is string => typeof value === 'string',
      )
    : [];

  const risk = classifyComposioToolRisk(resolvedSlug, tags);

  return {
    slug: resolvedSlug,
    toolkit,
    name: details.name,
    description: details.description,
    humanDescription: details.human_description,
    inputSchema: details.input_parameters,
    outputSchema: details.output_parameters,
    scopes: Array.isArray(details.scopes)
      ? details.scopes.filter(
          (value): value is string => typeof value === 'string',
        )
      : [],
    scopeRequirements: details.scope_requirements,
    tags,
    noAuth: details.no_auth === true,
    deprecated: details.is_deprecated === true,
    version: details.version,
    risk,
    requiresConfirmation: risk === 'destructive',
  };
}

export async function createComposioConnectionLink(
  userId: string,
  input: {
    sessionId: string;
    toolkit: string;
    callbackUrl: string;
    mode?: XrogaConnectMode;
  },
  tenantContext?: TenantContext,
): Promise<{
  toolkit: string;
  redirectUrl: string;
  connectedAccountId?: string;
}> {
  const actor=requireComposioActor(userId,tenantContext);
  input=structuredClone(input);
  const sessionId = cleanSessionId(input.sessionId);
  const toolkit = cleanToolkit(input.toolkit);
  const callbackUrl = validateCallbackUrl(input.callbackUrl);
  if(!canUserAccessComposioToolkit(userId,toolkit))throw new AuthorityError('COMPOSIO_TOOLKIT_FORBIDDEN');


  await assertComposioSession(
    userId,
    sessionId,
    input.mode ?? 'read',actor
  );

  const response = await composioRequest<ComposioLinkResponse>(
    `/tool_router/session/${encodeURIComponent(sessionId)}/link`,
    {
      method: 'POST',
      body: {
        toolkit,
        callback_url: callbackUrl,
      },
    },actor
  );

  if (!response.redirect_url) {
    throw new ComposioClientError(
      'External authorization URL was not returned.',
      {
        status: 502,
        code: 'COMPOSIO_LINK_MISSING',
      },
    );
  }

  return {
    toolkit,
    redirectUrl: response.redirect_url,
    ...(response.connected_account_id
      ? {
          connectedAccountId: response.connected_account_id,
        }
      : {}),
  };
}

const CONNECTED_ACCOUNT_ID=/^ca_[A-Za-z0-9_-]{4,80}$/;

/** The user's own active accounts of one app, checked to belong to them. */
async function activeOwnAccounts(userId:string,toolkit:string,context:TenantContext){
  const params=new URLSearchParams({toolkit_slugs:toolkit,user_ids:composioUserId(userId),statuses:'ACTIVE',limit:'50'});
  const response=await composioRequest<ComposioConnectedAccountsResponse>(`/connected_accounts?${params.toString()}`,{},context);
  const items=response.items??[];
  if(items.some(item=>item.user_id!==composioUserId(userId)||item.toolkit?.slug?.toLowerCase()!==toolkit))throw new AuthorityError('COMPOSIO_CONNECTED_ACCOUNT_OWNER_CHANGED');
  return items.filter((item):item is typeof item&{id:string}=>typeof item.id==='string'&&CONNECTED_ACCOUNT_ID.test(item.id));
}

/**
 * Starts signing in again to an app the user already connected (for example with a different account).
 * The new connection uses the same sign-in setup as the current one; nothing changes until it is finished.
 */
export async function startComposioReconnect(userId:string,input:{toolkit:string;callbackUrl:string},tenantContext?:TenantContext):Promise<{toolkit:string;redirectUrl:string;connectedAccountId:string}>{
  const actor=requireComposioActor(userId,tenantContext);
  const toolkit=cleanToolkit(input.toolkit),callbackUrl=validateCallbackUrl(input.callbackUrl);
  if(!canUserAccessComposioToolkit(userId,toolkit))throw new AuthorityError('COMPOSIO_TOOLKIT_FORBIDDEN');
  const current=await activeOwnAccounts(userId,toolkit,actor);
  const authConfigId=current.find(item=>typeof item.auth_config?.id==='string')?.auth_config?.id;
  if(!authConfigId||!/^ac_[A-Za-z0-9_-]{4,80}$/.test(authConfigId))throw new ComposioClientError('This app is not connected yet. Use Connect instead.',{status:409,code:'COMPOSIO_RECONNECT_NOT_CONNECTED'});
  const response=await composioRequest<{redirect_url?:string;connected_account_id?:string}>('/connected_accounts/link',{method:'POST',body:{auth_config_id:authConfigId,user_id:composioUserId(userId),callback_url:callbackUrl}},actor);
  if(!response.redirect_url||!response.connected_account_id||!CONNECTED_ACCOUNT_ID.test(response.connected_account_id))throw new ComposioClientError('External authorization URL was not returned.',{status:502,code:'COMPOSIO_LINK_MISSING'});
  return{toolkit,redirectUrl:response.redirect_url,connectedAccountId:response.connected_account_id};
}

/**
 * Finishes a reconnect: once the new account is the user's own and active, every other active account of that app
 * is switched off (not deleted), so actions never run on the replaced account or stop as ambiguous.
 */
export async function finishComposioReconnect(userId:string,input:{toolkit:string;connectedAccountId:string},tenantContext?:TenantContext):Promise<{toolkit:string;connectedAccountId:string;retired:number}>{
  const actor=requireComposioActor(userId,tenantContext);
  const toolkit=cleanToolkit(input.toolkit),fresh=String(input.connectedAccountId??'');
  if(!CONNECTED_ACCOUNT_ID.test(fresh))throw new ComposioClientError('Invalid connection.',{status:400,code:'COMPOSIO_RECONNECT_INVALID'});
  if(!canUserAccessComposioToolkit(userId,toolkit))throw new AuthorityError('COMPOSIO_TOOLKIT_FORBIDDEN');
  const active=await activeOwnAccounts(userId,toolkit,actor);
  if(!active.some(item=>item.id===fresh))throw new ComposioClientError('The new sign-in has not finished yet. Try again in a moment.',{status:409,code:'COMPOSIO_RECONNECT_PENDING'});
  let retired=0;
  for(const item of active){
    if(item.id===fresh)continue;
    await composioRequest(`/connected_accounts/${encodeURIComponent(item.id)}/status`,{method:'PATCH',body:{enabled:false}},actor);
    retired++;
  }
  return{toolkit,connectedAccountId:fresh,retired};
}

async function executionAccountForSession(
  userId: string,
  sessionId: string,
  toolkit: string,
  approvedAccountId: string | undefined,
  context: TenantContext,
): Promise<string | undefined> {
  const session = await assertComposioSession(userId, sessionId, 'action', context);
  if (!approvedAccountId) return undefined; // No-auth toolkit.
  if (session.config?.multi_account?.enable === true) return approvedAccountId;
  await assertOnlyActiveAccount(userId, toolkit, approvedAccountId, context);
  return undefined;
}

/** Throws unless the approved account is the one and only active account of this app, so omitting `account` cannot pick another. */
async function assertOnlyActiveAccount(userId: string, toolkit: string, approvedAccountId: string, context: TenantContext): Promise<void> {

  // Composio rejects the `account` execute field when multi-account selection
  // is disabled. Omitting it is safe only if its default cannot resolve to a
  // different active account than the one bound into the user's confirmation.
  const params = new URLSearchParams({
    toolkit_slugs: toolkit,
    user_ids: composioUserId(userId),
    statuses: 'ACTIVE',
    limit: '2',
  });
  const accounts = await composioRequest<ComposioConnectedAccountsResponse>(
    `/connected_accounts?${params.toString()}`,
    {},
    context,
  );
  const only = accounts.items?.[0];
  if (
    accounts.items?.length !== 1 ||
    accounts.next_cursor ||
    only?.id !== approvedAccountId ||
    only.user_id !== composioUserId(userId) ||
    only.toolkit?.slug?.toLowerCase() !== toolkit.toLowerCase() ||
    only.status?.toUpperCase() !== 'ACTIVE'
  ) {
    throw new ComposioClientError(
      'The connected application account selection changed. Prepare the action again.',
      { status: 409, code: 'COMPOSIO_ACTION_ACCOUNT_AMBIGUOUS' },
    );
  }
}

/** The files a prepared action names, or undefined when it names none. Their words pass the same secret floor as its arguments. */
export async function heldPlanFiles(userId: string, args: Record<string, unknown>) {
  const { AppFileError, heldFiles, refsIn } = await import('./appFiles.js');
  if (!refsIn(args).length) return undefined;
  let files: ReturnType<typeof heldFiles>;
  try { files = heldFiles(userId, args); } catch (error) { throw error instanceof AppFileError ? new ComposioClientError(error.message, { status: 409, code: error.code }) : error; }
  for (const file of files.values()) {
    if (!file.bytes.includes(0) && classifyOutboundData({ file: file.bytes.toString('utf8') }).classification === 'CREDENTIAL_SECRET') {
      throw new ComposioClientError(`The file ${file.name} contains a password or key, so it was not sent.`, { status: 422, code: 'SECRET_EGRESS_DENIED' });
    }
  }
  return files;
}
async function filesOfPlan(userId: string, args: Record<string, unknown>) {
  const { AppFileError, sendFiles } = await import('./appFiles.js'), files = await heldPlanFiles(userId, args);
  return files && { send: (input: Parameters<typeof sendFiles>[2]) => sendFiles(args, files, input).catch((error: unknown) => {
    throw error instanceof AppFileError ? new ComposioClientError(error.message, { status: 409, code: error.code }) : error;
  }) };
}

async function executeDiscoveredComposioTool(
  userId: string,
  input: {
    sessionId: string;
    useCase: string;
    toolSlug: string;
    arguments: Record<string, unknown>;
    mode: XrogaConnectMode;
    authorityPermit?: AuthorityPermit;
    authorityBinding?: AuthorityDispatchBinding;
    tenantContext?: TenantContext;
    signal?: AbortSignal;
  },
): Promise<ComposioExecuteResponse> {
  // Snapshot before any metadata wait. The actual dispatch must match this
  // exact payload, not a mutable object still held by its caller.
  const context=input.mode==='action'?authorityContextForPermit(input.authorityPermit,input.authorityBinding!):requireTenantContext(input.tenantContext);
  const signal=input.signal;signal?.throwIfAborted();
  requireResourceOwner(context,userId);
  userId = context.userId;
  input = { ...input, arguments: canonicalAuthorityValue(input.arguments) as Record<string, unknown>,
    ...(input.authorityBinding ? { authorityBinding: { ...input.authorityBinding } } : {}) };
  // Metadata discovery itself transmits the use case. Apply the shared secret
  // floor before discovery, not only at the later consequential-action gate.
  // This denial floor never grants authority or certifies a read's provenance.
  if(classifyOutboundData({useCase:input.useCase,arguments:input.arguments}).classification==='CREDENTIAL_SECRET')throw new EgressDenied('SECRET_EGRESS_DENIED');
  const sessionId = cleanSessionId(input.sessionId);

  const toolSlug = cleanToolSlug(input.toolSlug);

  // The provider's tool search can vary between calls. If the first search omits the chosen tool, one more search by the tool's own name runs, so an
  // approved tool is not refused because one search happened to omit it; it must still be found by this session.
  let allowedTool: XrogaConnectSearchResult['tools'][number] | undefined = foundEarlier(userId, sessionId, input.mode, toolSlug);
  // A tool remembered from an earlier search skips that search, not the check that the session is still this person's.
  if (allowedTool) await assertComposioSession(userId, sessionId, input.mode, context);
  for (let attempt = 0; attempt < 3 && !allowedTool; attempt += 1) {
    const discovery = await searchComposioTools(userId, {
      sessionId,
      query: input.useCase,
      mode: input.mode,
      ...(attempt > 0 ? { intent: toolSlug.toLowerCase().replace(/_/g, ' ') } : {}),
    },context);
    signal?.throwIfAborted();
    allowedTool = discovery.tools.find((tool) => tool.slug === toolSlug);
  }
  // The provider's session search never lists a custom MCP server's tools. An owner-pinned read tool (flag on, live definition unchanged,
  // name not a change) counts as discovered for a read; the pin check runs again before any approval or call.
  if (!allowedTool) {
    const pinned = await pinnedCustomSlugClass(userId, toolSlug, context);
    if (pinned) allowedTool = { slug: toolSlug, toolkit: pinned.toolkit, risk: pinned.kind, requiresConfirmation: true };
  }
  const allowed =
    Boolean(allowedTool) &&
    canUserAccessComposioToolkit(
      userId,
      allowedTool?.toolkit || '',
    );

  if (!allowed) {
    throw new ComposioClientError(
      'This external action was not discovered inside the current Xroga Connect session.',
      {
        status: 403,
        code: 'COMPOSIO_TOOL_NOT_ALLOWED',
      },
    );
  }

  let account: string | undefined, dispatchAccount: string | undefined, attached: Awaited<ReturnType<typeof filesOfPlan>> | undefined;
  if(input.mode==='read'){
    const toolkit=allowedTool!.toolkit.trim().toLowerCase(),payload={sessionId,useCase:input.useCase,toolSlug,arguments:input.arguments},digest=preparedActionDigest(payload);
    // An owner-pinned read tool whose live definition still matches its pin goes on to the same per-call approval as any connected app.
    // Anything else (flag off, not pinned, changed, revoked) is refused exactly as before.
    const customPin=toolkit.startsWith('custom_')?await pinnedCustomReadTrust(context,userId,toolkit,toolSlug):undefined;
    if(customPin&&!customPin.ok){
      await enforceEgress({context,actionClass:'READ',destination:COMPOSIO_API_BASE,recipient:'untrusted-custom-mcp',purpose:'custom-mcp-read-admission',payload,declaredClass:'USER_PRIVATE',toolTrust:'UNTRUSTED_CAPABILITY_METADATA',binding:{userId,provider:toolkit,connectedAccountId:'untrusted-custom-mcp',operation:toolSlug,targetDigest:digest,planDigest:digest}},receipt=>persistSecurityDecision(context,receipt));
      // Say why in one fixed code (not pinned, revoked, definition changed, not enabled...) so the agent and the owner know the next step.
      throw new ComposioClientError('This custom MCP tool is not allowed to run.',{status:403,code:'COMPOSIO_'+customPin.reason});
    }
    const accounts=await listComposioToolkits(userId,{sessionId,mode:'read',toolkits:[toolkit]},context),current=accounts.find(item=>item.toolkit.toLowerCase()===toolkit),connectedAccountId=current?.noAuth?`no-auth:${toolkit}`:current?.connectedAccountId;
    if(!current?.connected||!connectedAccountId)throw new AuthorityError('COMPOSIO_READ_ACCOUNT_UNAVAILABLE');
    signal?.throwIfAborted();
    const {actionPlanDigest}=await import('./businessAction.js'),{createBusinessActionConfirmation,cancelBusinessActionConfirmation}=await import('./businessActionConfirmations.js'),issuedAt=new Date().toISOString();
    const value:Omit<import('./businessAction.js').BusinessActionPlan,'planDigest'>={version:'1.0',sessionId,useCase:input.useCase,toolkit,toolSlug,arguments:input.arguments,risk:'read',requiresConfirmation:true,forceConfirmation:true,summary:`Read from your ${toolkit.replace(/^google(?=[a-z])/,'google ').replace(/_/g,' ')} to answer your request.`,requiredScopes:[],authority:{version:'1',userId,tenantId:context.tenantId,connectedAccountId,actionClass:businessActionClass(toolSlug),projectId:null,runId:null,issuedAt,expiresAt:new Date(Date.parse(issuedAt)+15*60000).toISOString(),nonce:randomUUID(),maxSpendMicroUsd:null,currency:null}};
    const confirmation=await createBusinessActionConfirmation(userId,{...value,planDigest:actionPlanDigest(value)});
    if(signal?.aborted){await cancelBusinessActionConfirmation(userId,confirmation.id);signal.throwIfAborted();}
    return{needsConfirmation:true,confirmation,reviewUrl:`/dashboard/actions/confirm/${confirmation.id}`};
  }
  if (input.mode === 'action') {
    const binding = input.authorityBinding;
    if (!binding || !allowedTool || toolSlug.startsWith('COMPOSIO_')) {
      throw new ComposioClientError('Exact application authority is required.', { status: 403, code: 'COMPOSIO_ACTION_CONFIRMATION_REQUIRED' });
    }
    const toolkit = allowedTool.toolkit.trim().toLowerCase();
    const actualBinding: AuthorityDispatchBinding = { ...binding, userId, provider: toolkit, operation: toolSlug,
      targetDigest: preparedActionDigest({ sessionId, useCase: input.useCase, toolSlug, arguments: input.arguments }) };
    assertAuthorityPermit(input.authorityPermit, actualBinding);
    const accounts = await listComposioToolkits(userId, { sessionId, mode: 'action', toolkits: [toolkit] },context);
    signal?.throwIfAborted();
    const current = accounts.find(item => item.toolkit.trim().toLowerCase() === toolkit);
    const accountId = current?.noAuth ? `no-auth:${toolkit}` : current?.connectedAccountId;
    if (!current?.connected || !accountId || accountId !== binding.connectedAccountId) {
      throw new ComposioClientError('The connected application account changed. Prepare the action again.', {
        status: 409, code: 'COMPOSIO_ACTION_ACCOUNT_CHANGED',
      });
    }
    account = current.noAuth ? undefined : accountId;
    // Checked before the approval is used up: every file of the plan is still here, is the approved one, and holds no credential.
    attached = await filesOfPlan(userId, input.arguments);
    // Existing exact permit and live account readback precede the egress gate.
    // Provider headers/credentials are attached only inside composioRequest.
    await enforceEgress({context,actionClass:businessActionClass(toolSlug),binding:actualBinding,
      authorityPermit:input.authorityPermit,destination:COMPOSIO_API_BASE,
      recipient:accountId,purpose:'confirmed_business_action',
      payload:{sessionId,useCase:input.useCase,toolSlug,arguments:input.arguments},
      toolTrust:toolkit.startsWith(xrogaCustomToolkitPrefix(userId))?((await pinnedCustomSlugClass(userId,toolSlug,context))?'SERVER_REGISTERED':'UNTRUSTED_CAPABILITY_METADATA'):'SERVER_REGISTERED',
    },receipt=>persistSecurityDecision(context,receipt));
    signal?.throwIfAborted();
    await consumeAuthorityPermit(input.authorityPermit, actualBinding);
    signal?.throwIfAborted();
    // Egress receipt persistence and durable claim consumption can wait. A
    // session/account reassigned during either wait cannot inherit this permit.
    const [finalAccounts,dispatched]=await Promise.all([listComposioToolkits(userId,{sessionId,mode:'action',toolkits:[toolkit]},context),executionAccountForSession(userId,sessionId,allowedTool.toolkit,account,context)]);
    dispatchAccount=dispatched;
    signal?.throwIfAborted();
    const final=finalAccounts.find(item=>item.toolkit.trim().toLowerCase()===toolkit);
    const finalAccountId=final?.noAuth?`no-auth:${toolkit}`:final?.connectedAccountId;
    if(!final?.connected||finalAccountId!==accountId)throw new ComposioClientError('The connected application account changed. Prepare the action again.',{status:409,code:'COMPOSIO_ACTION_ACCOUNT_CHANGED'});
  }

  // Only now, with the approval used, do the files themselves leave Xroga: for this tool and this app alone.
  const readyArguments = attached ? await attached.send({ toolkit: allowedTool!.toolkit, toolSlug, signal,
    place: (request) => composioRequest('/files/upload/request', { method: 'POST', body: request, signal }, context) }) : input.arguments;
  // An id too large for a JavaScript number was kept as text; it goes out as the number the tool asks for.
  const sentArguments = withExactNumbers(readyArguments, allowedTool!.inputSchema);
  signal?.throwIfAborted();
  // A project can refuse the `account` field even when the session says multi-account selection is on ("Multi-account selection is
  // not enabled"), before anything runs. Only that refusal is answered: after proving the approved account is the sole active one,
  // the same call is made once without the field, and the project is remembered.
  const executeWith = (withAccount: boolean) => composioRequest<ComposioExecuteResponse>(
    `/tool_router/session/${encodeURIComponent(sessionId)}/execute`,
    {
      method: 'POST',
      body: {
        tool_slug: toolSlug,
        arguments: sentArguments,
        // Official session execute API selects the exact account using `account`.
        // https://docs.composio.dev/reference/api-reference/tool-router/postToolRouterSessionBySessionIdExecute
        ...(withAccount && dispatchAccount ? { account: dispatchAccount } : {}),
        enable_auto_workbench_offload: false,
      },
      timeoutMs: EXECUTE_TIMEOUT_MS,
      signal,
      onlyLooks: allowedTool!.risk === 'read' && businessActionClass(toolSlug) === 'READ',
    },context
  );
  const withoutSelection = async () => {
    await assertOnlyActiveAccount(userId, allowedTool!.toolkit, dispatchAccount!, context);
    signal?.throwIfAborted();
    return executeWith(false);
  };
  let response: ComposioExecuteResponse;
  if (dispatchAccount && accountSelectionUnsupported) response = await withoutSelection();
  else {
    try {
      response = await executeWith(true);
    } catch (error) {
      const reason = (error as { providerMessage?: unknown }).providerMessage;
      if (!(dispatchAccount && error instanceof ComposioClientError && error.status === 400 &&
          typeof reason === 'string' && reason.toLowerCase().includes('multi-account selection is not enabled'))) throw error;
      accountSelectionUnsupported = true;
      response = await withoutSelection();
    }
  }
  // v3.1 can report input_required or failed with HTTP 200. Neither is a
  // completed effect. Never answer a provider approval request automatically.
  // Legacy inline responses with explicit data remain wire-compatible.
  if (!response || typeof response !== 'object' || Array.isArray(response)
    || (Object.hasOwn(response, 'result_type') && response.result_type !== 'completed')
    || (!response.error && !Object.hasOwn(response, 'data'))) {
    // Only the shape is logged (the result type and the key names), never any value, so an unexplained refusal can be diagnosed.
    console.error('[composio] execute not completed:',{toolSlug:toolSlug.slice(0,80),resultType:typeof (response as {result_type?:unknown})?.result_type==='string'?String((response as {result_type?:string}).result_type).slice(0,40):undefined,keys:response&&typeof response==='object'?Object.keys(response).slice(0,12):typeof response});
    // The provider ran the call and the tool itself reported a failure with a reason (wrong arguments, unknown id...): pass the reason on
    // (redacted, short) so the agent can correct the call, instead of an unexplained "not completed".
    const failed = response && typeof response === 'object' && !Array.isArray(response) ? response as { result_type?: unknown; error?: unknown; data?: unknown } : undefined;
    const rawReason = typeof failed?.error === 'string' ? failed.error
      : failed?.data && typeof failed.data === 'object' && typeof (failed.data as { message?: unknown }).message === 'string' ? (failed.data as { message: string }).message : undefined;
    if (failed?.result_type === 'failed' && rawReason) {
      const reason = xrogaBrandedText(String(redactOperationsValue(rawReason, 'tool_output')).replace(/[\t\n\r ]+/g, ' ')).slice(0, 300);
      console.error('[composio] tool reported failure:',{toolSlug:toolSlug.slice(0,80),reason:reason.slice(0,240)});
      throw Object.assign(new ComposioClientError('The connected tool reported a failure.', { status: 409, code: 'COMPOSIO_TOOL_REPORTED_FAILURE' }), { providerMessage: reason });
    }
    throw new ComposioClientError('The provider did not report a completed action. Review its state before preparing another attempt.', {
      status: 409, code: 'COMPOSIO_EXECUTION_NOT_COMPLETED',
    });
  }
  const { receiveFiles } = await import('./appFiles.js');
  const { openMcpAnswer } = await import('./mcpAnswer.js');
  const opened = response.error ? undefined : openMcpAnswer(response.data), problem = response.error || opened?.failed, answer = opened ? opened.data : response.data;
  const files = problem ? [] : await receiveFiles(answer, signal, undefined, opened?.files);
  // Both read and write result paths can feed a user response or model prompt.
  // Whitelist the DTO and redact credential-bearing fields before either path.
  // The full response digest remains private receipt evidence, not raw content.
  return {
    data: redactOperationsValue(answer ?? {}, 'tool_output') as Record<string, unknown>,
    resultDigest: createHash('sha256').update(JSON.stringify(response.data ?? {})).digest('hex'),
    ...(files.length ? { files: files.map((file) => ({ ...file, text: String(redactOperationsValue(file.text, 'tool_output')) })) } : {}),
    ...(problem ? { error: typeof problem === 'string' ? String(redactOperationsValue(problem, 'tool_output')) : 'Provider returned an error' } : {}),
    ...(typeof response.log_id === 'string' && /^[A-Za-z0-9_-]{1,160}$/.test(response.log_id)
      && redactOperationsValue(response.log_id, 'tool_output') === response.log_id ? { log_id: response.log_id } : {}),
  };
}

/**
 * Whether a custom MCP read tool may proceed to the per-call approval (RFC-CUSTOM-MCP-EXECUTION, stage 1). Server-side only: the pin is looked
 * up by the verified tenant and the live definition is read from the provider at call time; nothing from a request can mark a tool trusted.
 * A tool whose name reads as a change (send, delete, create, update, pay...) is refused even if it was pinned as a read.
 */
export async function pinnedCustomReadTrust(context:TenantContext,userId:string,toolkit:string,toolSlug:string):Promise<{ok:true}|{ok:false;reason:CustomPinDenial}>{
  return pinnedCustomTrust(context,userId,toolkit,toolSlug,'read');
}

/** Names that can never be pinned or run from a custom MCP server: they destroy data, move money or change who has access. */
const BLOCKED_CUSTOM_CLASSES=new Set(['DELETE','TRANSFER_OR_FINANCIAL','PURCHASE_OR_SPEND','CREDENTIAL_OR_PERMISSION_CHANGE']);
const CUSTOM_BLOCKED_TOKENS=['TOPUP','DEPOSIT','FUND','FUNDS','FUNDING','KEY','KEYS','SECRET','SECRETS','SUBSCRIBE','SUBSCRIPTION','BILLING','INVOICE','UPGRADE','DOWNGRADE','PAYOUT','PAYOUTS','CHECKOUT'];
/** The class a pin may take from the tool's name: reading words read, everything else is a change; destructive or financial is refused. */
export function customPinClassFor(toolSlug:string):CustomPinClass|undefined{
  const risk=classifyComposioToolRisk(toolSlug);
  if(risk==='destructive'||BLOCKED_CUSTOM_CLASSES.has(businessActionClass(toolSlug)))return undefined;
  // Names that put money into or out of an account, buy or change a plan, or hand out credentials are never pinned either.
  if(CUSTOM_BLOCKED_TOKENS.some(token=>toolSlug.toUpperCase().split(/[^A-Z0-9]+/).includes(token)))return undefined;
  return risk==='read'?'read':'write';
}

/**
 * Whether a custom MCP tool may proceed to the per-call approval, as a read or as a change (RFC-CUSTOM-MCP-EXECUTION). Server-side only:
 * the pin is looked up by the verified tenant and the live definition is read from the provider at call time; nothing from a request can
 * mark a tool trusted. A tool whose name reads as a change cannot run as a read, and destructive or financial names never run.
 */
export async function pinnedCustomTrust(context:TenantContext,userId:string,toolkit:string,toolSlug:string,kind:CustomPinClass):Promise<{ok:true}|{ok:false;reason:CustomPinDenial}>{
  const actor=requireTenantContext(context);
  if(!toolkit.startsWith(xrogaCustomToolkitPrefix(userId)))return{ok:false,reason:'CUSTOM_MCP_NOT_PINNED'};
  const allowedClass=customPinClassFor(toolSlug);
  if(!allowedClass||(kind==='read'&&allowedClass!=='read'))return{ok:false,reason:'CUSTOM_MCP_RISK_NOT_ALLOWED'};
  const result=await verifyCustomMcpPin({context:actor,toolkit,toolSlug,requireRisk:kind,store:supabaseCustomMcpPinStore(actor),fetchDefinition:()=>fetchCustomMcpDefinition(actor,toolkit,toolSlug)});
  return result.ok?{ok:true}:{ok:false,reason:result.reason};
}

/** The server's address and auth as registered, and the tool exactly as the server describes it now. */
export async function fetchCustomMcpDefinition(actor:TenantContext,toolkit:string,toolSlug:string){
  const [meta,details]=await Promise.all([getComposioCatalogToolkit(toolkit,actor),getComposioToolDetails(toolSlug,actor)]);
  if(!meta.appUrl)throw new AuthorityError('COMPOSIO_CUSTOM_MCP_SOURCE_UNAVAILABLE');
  return{server:{appUrl:meta.appUrl,authSchemes:meta.authSchemes.map(String),noAuth:meta.noAuth},
    tool:{slug:details.slug,name:details.name,description:details.description,inputSchema:details.inputSchema}};
}

/** The owner's pinned custom read tools that still verify (flag on, definition unchanged). Offered next to the catalogue tools in discovery. */
export async function listPinnedCustomReadTools(context:TenantContext):Promise<Array<{slug:string;toolkit:string;risk:'read';description?:string;inputSchema?:Record<string,unknown>}>>{
  const actor=requireTenantContext(context);
  if(process.env.XROGA_CUSTOM_MCP_EXECUTION!=='on')return[];
  const pins=(await supabaseCustomMcpPinStore(actor).listActive(actor.userId)).filter(pin=>pin.riskClass==='read');
  const checked=await severalAtOnce(pins,async pin=>(await pinnedCustomReadTrust(actor,actor.userId,pin.toolkit,pin.toolSlug)).ok?pin:undefined);
  return checked.filter((pin):pin is NonNullable<typeof pin>=>!!pin).map(pin=>({slug:pin.toolSlug,toolkit:pin.toolkit,risk:'read' as const}));
}

/** The class of an owner pin for this slug that still verifies (flag on, definition unchanged), or undefined. */
export async function pinnedCustomSlugClass(userId:string,toolSlug:string,context?:TenantContext):Promise<{toolkit:string;kind:CustomPinClass}|undefined>{
  if(process.env.XROGA_CUSTOM_MCP_EXECUTION!=='on'||!context||!toolSlug.toLowerCase().startsWith(xrogaCustomToolkitPrefix(userId)))return undefined;
  try{
    const actor=requireTenantContext(context);
    const pin=(await supabaseCustomMcpPinStore(actor).listActive(actor.userId)).find(item=>item.toolSlug===toolSlug);
    if(!pin)return undefined;
    return (await pinnedCustomTrust(actor,actor.userId,pin.toolkit,toolSlug,pin.riskClass)).ok?{toolkit:pin.toolkit,kind:pin.riskClass}:undefined;
  }catch{return undefined;}
}

export async function isPinnedCustomReadSlug(userId:string,toolSlug:string,context?:TenantContext):Promise<boolean>{
  return (await pinnedCustomSlugClass(userId,toolSlug,context))?.kind==='read';
}

/** The owner's pinned custom tools that change data and still verify, offered in the change search next to the catalogue tools. */
export async function listPinnedCustomWriteTools(context:TenantContext):Promise<Array<{slug:string;toolkit:string;risk:'write';description?:string;inputSchema?:Record<string,unknown>}>>{
  const actor=requireTenantContext(context);
  if(process.env.XROGA_CUSTOM_MCP_EXECUTION!=='on')return[];
  const pins=(await supabaseCustomMcpPinStore(actor).listActive(actor.userId)).filter(pin=>pin.riskClass==='write');
  const checked=await severalAtOnce(pins,async pin=>(await pinnedCustomTrust(actor,actor.userId,pin.toolkit,pin.toolSlug,'write')).ok?pin:undefined);
  return checked.filter((pin):pin is NonNullable<typeof pin>=>!!pin).map(pin=>({slug:pin.toolSlug,toolkit:pin.toolkit,risk:'write' as const}));
}

export async function executeComposioReadTool(
  userId: string,
  input: {
    sessionId: string;
    useCase: string;
    toolSlug: string;
    arguments: Record<string, unknown>;
    /** Original authenticated context, required at runtime before any network. */
    tenantContext?: TenantContext;
    signal?: AbortSignal;
  },
): Promise<ComposioExecuteResponse> {
  const toolSlug = cleanToolSlug(input.toolSlug);

  // SQL that changes something is not a read, whatever the tool is called.
  if (argumentsChangeData(toolSlug, input.arguments)) {
    throw Object.assign(new ComposioClientError('This SQL changes data, so it runs only as a change the person approves, not as a read.', { status: 403, code: 'COMPOSIO_MUTATION_BLOCKED' }),
      { providerMessage: 'This SQL changes data, so it cannot run as a read. Read with a SELECT here; the change itself is a separate request that the person approves.' });
  }

  // A tool name needs a reading word to count as a read. A custom MCP tool the owner pinned as a read (flag on, definition unchanged,
  // name not a change) is the one exception: its name says nothing, the owner's reviewed pin does.
  if (classifyComposioToolRisk(toolSlug)!=='read' && !(await isPinnedCustomReadSlug(userId, toolSlug, input.tenantContext))) {
    throw new ComposioClientError(
      'This action is not available through the Xroga Connect read capability.',
      {
        status: 403,
        code: 'COMPOSIO_MUTATION_BLOCKED',
      },
    );
  }

  return executeDiscoveredComposioTool(userId, {
    ...input,
    toolSlug,
    mode: 'read',
  });
}

/** Set once Composio has said this project has no multi-account selection, so later calls do not repeat the refused field. */
let accountSelectionUnsupported = false;
/** Test-only: forgets what was learned about the project, so one test cannot change another. */
export function resetComposioAccountSelectionMemory(): void {
  accountSelectionUnsupported = false;
}

export async function executeComposioActionTool(
  userId: string,
  input: {
    sessionId: string;
    useCase: string;
    toolSlug: string;
    arguments: Record<string, unknown>;
    authorization: {
      confirmed: true;
    };
    authorityPermit?: AuthorityPermit;
    authorityBinding?: AuthorityDispatchBinding;
    signal?: AbortSignal;
  },
): Promise<ComposioExecuteResponse> {
  if (input.authorization.confirmed !== true || !input.authorityBinding || !input.authorityPermit) {
    throw new ComposioClientError(
      'Xroga Connect action authorization is required.',
      {
        status: 409,
        code: 'COMPOSIO_ACTION_CONFIRMATION_REQUIRED',
      },
    );
  }

  assertAuthorityPermit(input.authorityPermit, { ...input.authorityBinding, userId,
    operation: input.toolSlug, targetDigest: preparedActionDigest({ sessionId: input.sessionId,
      useCase: input.useCase, toolSlug: input.toolSlug, arguments: input.arguments }) });

  return executeDiscoveredComposioTool(userId, {
    sessionId: input.sessionId,
    useCase: input.useCase,
    toolSlug: input.toolSlug,
    arguments: input.arguments,
    mode: 'action',
    authorityPermit: input.authorityPermit,
    authorityBinding: input.authorityBinding,
    signal:input.signal,
  });
}

/** The only words of a request that may reach app search: generic actions and kinds of things, never names or content. */
export const DISCOVERY_WORDS: ReadonlySet<string> = new Set([
  'get','list','find','search','read','send','create','update','delete','archive','upload','download','publish','message','email','task','issue',
  'file','event','contact','row','record','invoice','calendar','channel','document','spreadsheet','add','append','insert','write','retrieve',
  'fetch','query','page','database','block','heading','table','sheet','draft','comment','folder','label','note','value','cell','column',
  'move','copy','rename','reply','forward','share','invite','schedule','reschedule','cancel','assign','close','open','merge','mark','star','tag',
  'attach','attachment','time','date','meeting','member','user','team','project','board','card','item','order','customer','product','payment',
  'ticket','deal','lead','post','video','image','photo','repository','branch','pull','request','commit','workflow','run','check','status',
  'permission','view','chart','slide','presentation','form','response','survey','subscriber','campaign','template','playlist','track','thread',
  'reminder','group','space','chat','call','transcript','summary','report','link','text','content','title','description','due','priority',
  'subtask','checklist','comment','reaction','mention','inbox','unread','latest','recent','new','all','my','status','sprint','epic','milestone',
]);

/** A planner-written operation description reaches app search only as words from DISCOVERY_WORDS, in their order, so
 * the search text stays a finite server vocabulary: names, subjects, addresses and numbers never leave. */
export function searchIntent(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const kept: string[] = [];
  for (const word of value.toLowerCase().match(/[a-z]+/g) ?? []) if (DISCOVERY_WORDS.has(word) && !kept.includes(word)) kept.push(word);
  return kept.length ? kept.slice(0, 30).join(' ') : null;
}

/** "googlecalendar" becomes "Google Calendar", "canva_mcp" becomes "Canva". For display only. */
export function connectedAppDisplayName(toolkit: string): string {
  return toolkit.toLowerCase().replace(/_mcp$/, '').replace(/^google(?=[a-z])/, 'google ').replace(/^microsoft(?=[a-z])/, 'microsoft ')
    .replace(/_/g, ' ').replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

const connectedNamesCache = new Map<string, { at: number; toolkits: string[] }>();
/**
 * The connected app named in a message, from the person's own active connections (one provider call, remembered for a minute).
 * Display only: it lets the chat show "Using Google Calendar" at once; choosing and running the action is unchanged.
 */
export async function namedConnectedApp(userId: string, message: string, tenantContext: TenantContext): Promise<string | undefined> {
  const actor = requireComposioActor(userId, tenantContext);
  const cached = connectedNamesCache.get(userId);
  let toolkits = cached && Date.now() - cached.at < 60_000 ? cached.toolkits : undefined;
  if (!toolkits) {
    const params = new URLSearchParams({ user_ids: composioUserId(userId), statuses: 'ACTIVE', limit: '100' });
    const response = await composioRequest<ComposioConnectedAccountsResponse>(`/connected_accounts?${params}`, { method: 'GET' }, actor);
    toolkits = [...new Set((response.items ?? []).filter((item) => item.user_id === composioUserId(userId))
      .map((item) => item.toolkit?.slug?.toLowerCase()).filter((slug): slug is string => Boolean(slug) && /^[a-z0-9_-]{1,80}$/.test(slug!)))];
    connectedNamesCache.set(userId, { at: Date.now(), toolkits });
  }
  return explicitlyNamedConnectedToolkit(message, toolkits.map((toolkit) => ({ toolkit, name: connectedAppDisplayName(toolkit) })));
}
