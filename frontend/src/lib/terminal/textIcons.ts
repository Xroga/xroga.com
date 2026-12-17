/**
 * A picture for any step, whatever the person asked: the nouns in the step's own words are matched to the name of a
 * Lucide icon (almost two thousand exist), with a table of everyday synonyms for the words an icon is not named after
 * ("invoice" is a receipt, "flight" is a plane, "driver" is a chip). Nothing is limited to a list of topics; a step whose
 * words match nothing simply keeps the picture of its kind.
 */
const SYNONYMS: Record<string, string> = {
  invoice: 'receipt', invoices: 'receipt', bill: 'receipt', bills: 'receipt', receipt: 'receipt', statement: 'receipt', tax: 'receipt',
  flight: 'plane', flights: 'plane', airline: 'plane', airport: 'plane', travel: 'plane', trip: 'luggage', hotel: 'bed', hotels: 'bed', booking: 'calendar-check', reservation: 'calendar-check',
  car: 'car', cars: 'car', vehicle: 'car', towing: 'truck', tow: 'truck', truck: 'truck', delivery: 'truck', shipping: 'truck', parcel: 'package', order: 'package',
  weather: 'cloud-sun', rain: 'cloud-rain', forecast: 'cloud-sun', temperature: 'thermometer', heat: 'thermometer',
  price: 'tag', prices: 'tag', pricing: 'tag', cost: 'tag', cheap: 'tag', discount: 'percent', offer: 'percent', deal: 'percent', sale: 'percent',
  payment: 'credit-card', pay: 'credit-card', card: 'credit-card', checkout: 'credit-card', money: 'banknote', cash: 'banknote', bank: 'landmark', loan: 'landmark', salary: 'banknote', budget: 'wallet', expense: 'wallet', expenses: 'wallet',
  stock: 'chart-line', stocks: 'chart-line', market: 'chart-line', crypto: 'bitcoin', bitcoin: 'bitcoin', chart: 'chart-bar', charts: 'chart-bar', graph: 'chart-line', analytics: 'chart-column', statistics: 'chart-column', report: 'file-chart-column', reports: 'file-chart-column', spreadsheet: 'table', excel: 'table', sheet: 'table', table: 'table', csv: 'table',
  shop: 'shopping-cart', shopping: 'shopping-cart', cart: 'shopping-cart', store: 'store', product: 'package', products: 'package', buy: 'shopping-bag', purchase: 'shopping-bag',
  school: 'graduation-cap', course: 'graduation-cap', exam: 'graduation-cap', study: 'book-open', homework: 'book-open', lesson: 'book-open', university: 'graduation-cap',
  health: 'heart-pulse', doctor: 'stethoscope', medicine: 'pill', medical: 'stethoscope', symptom: 'stethoscope', fitness: 'dumbbell', workout: 'dumbbell', diet: 'apple',
  food: 'utensils', recipe: 'utensils', restaurant: 'utensils', meal: 'utensils', coffee: 'coffee', cooking: 'chef-hat',
  song: 'music', songs: 'music', audio: 'audio-lines', podcast: 'podcast', voice: 'mic', speech: 'mic', microphone: 'mic', movie: 'film', film: 'film', video: 'video', videos: 'video', youtube: 'video', game: 'gamepad-2', games: 'gamepad-2',
  photo: 'image', photos: 'image', picture: 'image', pictures: 'image', image: 'image', images: 'image', logo: 'badge', design: 'palette', colour: 'palette', color: 'palette', font: 'type', draw: 'pen-tool', drawing: 'pen-tool',
  map: 'map', maps: 'map', location: 'map-pin', address: 'map-pin', directions: 'navigation', route: 'route', nearby: 'map-pin',
  calendar: 'calendar', meeting: 'calendar-clock', schedule: 'calendar-clock', appointment: 'calendar-check', reminder: 'bell', alarm: 'alarm-clock', time: 'clock', timer: 'timer', deadline: 'timer',
  email: 'mail', emails: 'mail', gmail: 'mail', inbox: 'inbox', message: 'message-circle', messages: 'message-circle', chat: 'message-circle', whatsapp: 'message-circle', slack: 'message-square', sms: 'message-square', call: 'phone', phone: 'phone', contact: 'contact', contacts: 'contact',
  person: 'user', people: 'users', team: 'users', customer: 'user-round', customers: 'users', candidate: 'user-search', resume: 'file-user', cv: 'file-user', job: 'briefcase', jobs: 'briefcase', career: 'briefcase', company: 'building-2', business: 'building-2', office: 'building',
  house: 'house', home: 'house', property: 'house', rent: 'house', apartment: 'building',
  law: 'scale', legal: 'scale', contract: 'file-signature', agreement: 'file-signature', policy: 'file-text', passport: 'id-card', visa: 'id-card', license: 'id-card', id: 'id-card',
  password: 'key-round', passwords: 'key-round', login: 'log-in', logout: 'log-out', security: 'shield-check', privacy: 'shield', virus: 'shield-alert', malware: 'shield-alert', hack: 'shield-alert', scam: 'triangle-alert', phishing: 'triangle-alert', lock: 'lock', encrypt: 'lock', backup: 'hard-drive-download', restore: 'history',
  bug: 'bug', error: 'circle-alert', errors: 'circle-alert', crash: 'circle-alert', log: 'scroll-text', logs: 'scroll-text', test: 'flask-conical', tests: 'flask-conical', debug: 'bug', deploy: 'rocket', release: 'rocket', build: 'hammer', compile: 'hammer',
  code: 'code', script: 'file-code', program: 'app-window', app: 'app-window', software: 'app-window', install: 'package-plus', update: 'refresh-cw', upgrade: 'arrow-up-circle', uninstall: 'package-minus', driver: 'cpu', drivers: 'cpu', gpu: 'cpu', cpu: 'cpu', ram: 'memory-stick', memory: 'memory-stick', battery: 'battery-medium', power: 'power',
  wifi: 'wifi', internet: 'globe', network: 'network', bluetooth: 'bluetooth', router: 'router', vpn: 'shield', printer: 'printer', scanner: 'scan', usb: 'usb', keyboard: 'keyboard', mouse: 'mouse', screen: 'monitor', display: 'monitor', monitor: 'monitor', laptop: 'laptop', tablet: 'tablet', camera: 'camera', speaker: 'speaker', headphones: 'headphones',
  slow: 'gauge', speed: 'gauge', fast: 'zap', performance: 'gauge', lag: 'gauge', startup: 'power', temp: 'trash-2', cache: 'eraser', clean: 'brush-cleaning', cleanup: 'brush-cleaning', storage: 'hard-drive', disk: 'hard-drive', space: 'hard-drive',
  cloud: 'cloud', server: 'server', database: 'database', api: 'webhook', webhook: 'webhook', integration: 'plug', connect: 'plug', sync: 'refresh-cw', backup2: 'hard-drive-download',
  news: 'newspaper', article: 'newspaper', blog: 'newspaper', research: 'search', paper: 'file-text', papers: 'file-text', study2: 'book-open', wikipedia: 'book-open', dictionary: 'book-a', translate: 'languages', translation: 'languages', language: 'languages',
  idea: 'lightbulb', ideas: 'lightbulb', plan: 'list-checks', goal: 'target', task: 'list-checks', tasks: 'list-checks', todo: 'list-todo', note: 'notebook-pen', notes: 'notebook-pen', summary: 'text-quote', summarize: 'text-quote', compare: 'git-compare-arrows', review: 'scan-eye', reviews: 'star', rating: 'star', ratings: 'star',
  social: 'share-2', instagram: 'camera', facebook: 'users', twitter: 'message-circle', linkedin: 'briefcase', tiktok: 'music', share: 'share-2', ads: 'megaphone', ad: 'megaphone', marketing: 'megaphone', seo: 'search-check', campaign: 'megaphone', keyword: 'key', keywords: 'key',
  ai: 'bot', agent: 'bot', model: 'brain', training: 'brain-circuit', prompt: 'message-square-text',
  energy: 'zap', electricity: 'zap', solar: 'sun', fire: 'flame', water: 'droplets', plant: 'leaf', garden: 'flower-2', animal: 'paw-print', pet: 'paw-print', dog: 'dog', cat: 'cat', fish: 'fish', bird: 'bird',
  gift: 'gift', party: 'party-popper', wedding: 'heart', love: 'heart', birthday: 'cake', holiday: 'tree-palm', festival: 'party-popper', sport: 'trophy', football: 'trophy', cricket: 'trophy', match: 'trophy', score: 'trophy',
  religion: 'book-heart', prayer: 'book-heart', quran: 'book-open', bible: 'book-open', news2: 'newspaper', politics: 'landmark', election: 'vote', government: 'landmark',
  science: 'atom', physics: 'atom', chemistry: 'flask-conical', math: 'calculator', calculate: 'calculator', calculator: 'calculator', formula: 'sigma', equation: 'sigma', unit: 'ruler', convert: 'arrow-left-right', currency: 'circle-dollar-sign', dollar: 'circle-dollar-sign', exchange: 'arrow-left-right',
  mp4: 'film', mov: 'film', mkv: 'film', mp3: 'music', wav: 'music', png: 'image', jpg: 'image', jpeg: 'image', svg: 'image', html: 'code-xml', css: 'palette', zip: 'file-archive', iso: 'disc', docx: 'file-text', xlsx: 'table', pptx: 'presentation',
  download: 'download', upload: 'upload', export: 'file-output', import: 'file-input', print: 'printer', scan2: 'scan', qr: 'qr-code', barcode: 'scan-barcode', pdf: 'file-text', word: 'file-text', slides: 'presentation', presentation: 'presentation', powerpoint: 'presentation', document: 'file-text', docs: 'file-text', form: 'clipboard-list', survey: 'clipboard-list', checklist: 'list-checks',
  website: 'globe', webpage: 'globe', site: 'globe', page: 'file', link: 'link', links: 'link', url: 'link', domain: 'globe', dns: 'globe', hosting: 'server', browser: 'globe', tab: 'app-window', tabs: 'app-window', extension: 'puzzle', plugin: 'puzzle', plugins: 'puzzle',
};

/** Words that say little about what a step is about. */
const WEAK = new Set(['command', 'commands', 'the', 'and', 'for', 'with', 'from', 'your', 'you', 'this', 'that', 'into', 'onto', 'about', 'all', 'any', 'new', 'old', 'out', 'step', 'steps', 'work', 'working', 'thing', 'things', 'item', 'items', 'data', 'info', 'information', 'result', 'results', 'file', 'files', 'folder', 'folders', 'computer', 'window', 'windows', 'request', 'answer', 'now', 'next', 'then', 'again', 'more', 'some', 'what', 'how', 'why', 'where', 'when', 'its', 'are', 'was', 'has', 'have', 'not', 'but', 'can', 'will', 'did', 'does', 'done', 'doing', 'make', 'made', 'making', 'get', 'got', 'getting', 'use', 'using', 'used', 'find', 'found', 'finding', 'look', 'looking', 'looked', 'read', 'reading', 'open', 'opening', 'opened', 'check', 'checking', 'checked', 'run', 'running', 'ran', 'show', 'showing', 'see', 'seeing', 'open', 'start', 'started', 'starting', 'finish', 'finished', 'working', 'worked', 'search', 'searching', 'searched']);

const words = (text: string): string[] => (text.toLowerCase().match(/[a-z][a-z0-9]{1,}/g) ?? []);
const singular = (word: string): string => word.endsWith('ies') ? `${word.slice(0, -3)}y` : word.endsWith('es') && word.length > 4 ? word.slice(0, -2) : word.endsWith('s') && word.length > 3 ? word.slice(0, -1) : word;

/** "designed", "translating" and "booked" mean what "design", "translate" and "booking" mean; only the table is asked. */
const verbForms = (word: string): string[] => {
  const stem = word.replace(/(?:ed|ing)$/, '');
  return stem === word || stem.length < 3 ? [] : [stem, `${stem}e`, `${stem}ing`, stem.replace(/(.)\1$/, '$1')];
};

/**
 * The Lucide name for a step's words, or undefined. `known` is the set of icon names that exist. Adjacent words are
 * tried together first ("credit card" is credit-card), then each word, a synonym before the plain name, specific
 * words before weak ones.
 */
export function lucideNameForText(text: string, known: ReadonlySet<string>): string | undefined {
  const list = words(text);
  for (let i = 0; i < list.length - 1; i += 1) {
    const joined = `${list[i]}-${list[i + 1]}`;
    if (known.has(joined)) return joined;
  }
  const pick = (word: string): string | undefined => {
    const found = SYNONYMS[word] ?? SYNONYMS[singular(word)];
    if (found && known.has(found)) return found;
    if (known.has(word)) return word;
    const base = singular(word);
    return known.has(base) ? base : undefined;
  };
  for (const word of list) if (!WEAK.has(word)) { const hit = pick(word); if (hit) return hit; }
  // The thing named wins; only when nothing is does the action ("designed", "translating") choose.
  for (const word of list) if (!WEAK.has(word)) { const hit = verbForms(word).map(form => SYNONYMS[form]).find(found => found && known.has(found)); if (hit) return hit; }
  return undefined;
}
