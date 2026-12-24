/**
 * Exact figures from open public services that need no account: the model names the service and what to look up on one of its own
 * search lines ("data: worldbank PK SP.POP.TOTL"), so there is no extra model call and no list of subjects here. A line that
 * finds nothing is simply left out; the web searches beside it always run.
 *
 * Only the fixed hosts below are ever asked. A model that has read an untrusted page must not be able to send words to an address
 * of its choosing, so there is no way to name another host.
 */
export type OpenDataResult = { title: string; url: string; site_name: string; excerpts: string[]; publish_date?: string };
export type ReadJson = (url: string) => Promise<unknown>;
export type ReadText = (url: string) => Promise<string>;

type Json = Record<string, unknown>;
const obj = (value: unknown): Json => value && typeof value === 'object' && !Array.isArray(value) ? value as Json : {};
const list = (value: unknown): Json[] => Array.isArray(value) ? value.map(obj) : [];
const say = (value: unknown): string => typeof value === 'string' ? value : typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
const plain = (value: unknown, max = 1_100): string => {
  const text = say(value).replace(/<[^>]*>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  return text.length <= max ? text : text.slice(0, max).replace(/\s+\S*$/, '') + ' …';
};
const join = (...parts: (string | false | undefined)[]) => parts.flatMap((part) => part ? [part.replace(/\.\s*$/, '')] : []).join('. ');
const day = (value: unknown): string | undefined => { const text = say(value); return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : undefined; };
const dated = (value: unknown) => { const date = day(value); return date ? { publish_date: date } : {}; };
const q = encodeURIComponent;

type Reader = { json: ReadJson; text: ReadText; now: Date };
type Service = { how: string; read: (terms: string, io: Reader) => Promise<OpenDataResult[]> };

/** Where each language keeps its packages. Every address below is fixed; only the name of the package is put in. */
type Registry = { site: string; named: RegExp; notices?: string; page: (name: string) => string; read: (name: string, io: Reader) => Promise<{ version: string; licence?: string; summary?: string; needs?: string }> };
const words = (value: unknown): string => Array.isArray(value) ? value.map(say).filter(Boolean).join(', ') : say(value);
const REGISTRIES: Record<string, Registry> = {
  npm: { site: 'npm', named: /^(?:@[\w.-]+\/)?[\w.-]+$/, notices: 'npm', page: (name) => `https://www.npmjs.com/package/${name}`, async read(name, io) {
    const info = obj(await io.json(`https://registry.npmjs.org/${name.replace('/', '%2F')}/latest`));
    return { version: say(info.version), licence: say(info.license), summary: say(info.description) };
  } },
  pypi: { site: 'PyPI', named: /^[\w.-]+$/, notices: 'pip', page: (name) => `https://pypi.org/project/${name}/`, async read(name, io) {
    const info = obj(obj(await io.json(`https://pypi.org/pypi/${q(name)}/json`)).info), python = say(info.requires_python);
    return { version: say(info.version), licence: say(info.license_expression ?? info.license), summary: say(info.summary), ...(python ? { needs: `Needs Python ${python}` } : {}) };
  } },
  crates: { site: 'crates.io', named: /^[\w-]+$/, notices: 'rust', page: (name) => `https://crates.io/crates/${name}`, async read(name, io) {
    const got = obj(await io.json(`https://crates.io/api/v1/crates/${q(name)}`)), about = obj(got.crate), version = say(about.max_stable_version) || say(about.max_version);
    const one = list(got.versions).find((entry) => entry.num === version), rust = say(one?.rust_version);
    return { version, licence: say(one?.license), summary: say(about.description), ...(rust ? { needs: `Needs Rust ${rust}` } : {}) };
  } },
  rubygems: { site: 'RubyGems', named: /^[\w.-]+$/, notices: 'rubygems', page: (name) => `https://rubygems.org/gems/${name}`, async read(name, io) {
    const info = obj(await io.json(`https://rubygems.org/api/v1/gems/${q(name)}.json`));
    return { version: say(info.version), licence: words(info.licenses), summary: say(info.info) };
  } },
  packagist: { site: 'Packagist', named: /^[\w.-]+\/[\w.-]+$/, notices: 'composer', page: (name) => `https://packagist.org/packages/${name}`, async read(name, io) {
    const info = list(obj(obj(await io.json(`https://repo.packagist.org/p2/${name.toLowerCase()}.json`)).packages)[name.toLowerCase()])[0] ?? {}, php = say(obj(info.require).php);
    return { version: say(info.version), licence: words(info.license), summary: say(info.description), ...(php ? { needs: `Needs PHP ${php}` } : {}) };
  } },
  nuget: { site: 'NuGet', named: /^[\w.-]+$/, notices: 'nuget', page: (name) => `https://www.nuget.org/packages/${name}`, async read(name, io) {
    const info = list(obj(await io.json(`https://azuresearch-usnc.nuget.org/query?q=packageid:${q(name)}&take=1&semVerLevel=2.0.0`)).data)[0] ?? {};
    return { version: say(info.version), summary: say(info.description) };
  } },
  maven: { site: 'Maven Central', named: /^[\w.-]+:[\w.-]+$/, notices: 'maven', page: (name) => `https://central.sonatype.com/artifact/${name.replace(':', '/')}`, async read(name, io) {
    // The search service of Maven Central runs months behind; this file is written with each release.
    const [group = '', artifact = ''] = name.split(':'), told = await io.text(`https://repo1.maven.org/maven2/${group.replace(/\./g, '/')}/${artifact}/maven-metadata.xml`);
    return { version: plain(/<release>([^<]+)</.exec(told)?.[1] ?? /<latest>([^<]+)</.exec(told)?.[1], 80) };
  } },
  go: { site: 'Go packages', named: /^[\w.~-]+(?:\/[\w.~-]+)+$/, notices: 'go', page: (name) => `https://pkg.go.dev/${name}`, async read(name, io) {
    // The Go proxy writes a capital letter as "!" and the small one.
    return { version: say(obj(await io.json(`https://proxy.golang.org/${name.replace(/[A-Z]/g, (letter) => `!${letter.toLowerCase()}`)}/@latest`)).Version) };
  } },
  pub: { site: 'pub.dev', named: /^\w+$/, notices: 'pub', page: (name) => `https://pub.dev/packages/${name}`, async read(name, io) {
    const latest = obj(obj(await io.json(`https://pub.dev/api/packages/${q(name)}`)).latest), spec = obj(latest.pubspec), dart = say(obj(spec.environment).sdk);
    return { version: say(latest.version), summary: say(spec.description), ...(dart ? { needs: `Needs Dart ${dart}` } : {}) };
  } },
  docker: { site: 'Docker Hub', named: /^(?:[\w.-]+\/)?[\w.-]+$/, page: (name) => name.includes('/') ? `https://hub.docker.com/r/${name}` : `https://hub.docker.com/_/${name}`, async read(name, io) {
    const tags = list(obj(await io.json(`https://hub.docker.com/v2/repositories/${name.includes('/') ? name : `library/${name}`}/tags?page_size=25`)).results);
    return { version: tags.length ? `tags, last pushed first: ${tags.map((tag) => `${say(tag.name)} (${day(tag.last_updated) ?? 'no date'})`).join(', ')}` : '' };
  } },
};
const KINDS: Record<string, string> = { ...Object.fromEntries(Object.keys(REGISTRIES).map((kind) => [kind, kind])), pip: 'pypi', python: 'pypi', cargo: 'crates', rust: 'crates', gem: 'rubygems', ruby: 'rubygems', composer: 'packagist', php: 'packagist', dotnet: 'nuget', gradle: 'maven', java: 'maven', golang: 'go', dart: 'pub', flutter: 'pub' };

/** A place by its name; the terms of OpenStreetMap allow single look-ups like this one. */
async function placeOf(name: string, io: Reader) {
  const [place] = list(await io.json(`https://nominatim.openstreetmap.org/search?q=${q(name)}&format=json&limit=1&accept-language=en`));
  const lat = Number(place?.lat), lon = Number(place?.lon);
  return place && Number.isFinite(lat) && Number.isFinite(lon) ? { name: plain(place.display_name, 160), lat: lat.toFixed(3), lon: lon.toFixed(3) } : undefined;
}

const SERVICES: Record<string, Service> = {
  worldbank: {
    how: 'worldbank PK;IN SP.POP.TOTL (country codes, then a World Bank indicator code; yearly figures since 1960)',
    async read(terms, io) {
      const code = terms.split(/\s+/).find((part) => /^[A-Za-z]{2}\.[\w.]+$/.test(part))?.toUpperCase();
      const countries = terms.split(/[\s;,]+/).filter((part) => /^[A-Za-z]{2,3}$/.test(part)).map((part) => part.toUpperCase());
      if (!code || !countries.length) return [];
      const [, rows] = await io.json(`https://api.worldbank.org/v2/country/${countries.map(q).join(';')}/indicator/${q(code)}?format=json&per_page=${countries.length * 40}`) as [unknown, unknown] ?? [];
      const series = new Map<string, { name: string; what: string; id: string; years: string[] }>();
      for (const row of list(rows)) {
        const id = say(obj(row.country).id), value = say(row.value);
        if (!value) continue;
        const one = series.get(id) ?? { name: say(obj(row.country).value), what: say(obj(row.indicator).value), id, years: [] };
        one.years.push(`${say(row.date)}: ${value}`);
        series.set(id, one);
      }
      return [...series.values()].map((one) => ({ title: `${one.what}, ${one.name}`, site_name: 'World Bank',
        url: `https://data.worldbank.org/indicator/${code}?locations=${q(one.id)}`, excerpts: [plain(`${one.what}, ${one.name}. ${one.years.join('; ')}`)] }));
    },
  },
  papers: {
    how: 'papers semaglutide heart failure (medical and life-science studies with abstracts)',
    async read(terms, io) {
      const found = obj(await io.json(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${q(terms)}&format=json&pageSize=5&resultType=core`));
      return list(obj(found.resultList).result).map((paper) => ({ title: plain(paper.title, 300), site_name: 'Europe PMC',
        url: `https://europepmc.org/article/${q(say(paper.source))}/${q(say(paper.id))}`, ...dated(paper.firstPublicationDate),
        excerpts: [plain(join(plain(paper.authorString, 160), plain(obj(obj(paper.journalInfo).journal).title, 120), `Cited by ${say(paper.citedByCount) || 'an unknown number'}`, plain(paper.abstractText)))] }));
    },
  },
  arxiv: {
    how: 'arxiv mixture of experts routing (papers in physics, mathematics, computing, economics)',
    async read(terms, io) {
      // Plain words are ranked by relevance. Asking for every one of them finds nothing as soon as one is "of".
      const words = terms.match(/[\p{L}\p{N}.-]+/gu) ?? [];
      if (!words.length) return [];
      const feed = await io.text(`https://export.arxiv.org/api/query?search_query=${q(words.join(' '))}&max_results=5&sortBy=relevance`);
      return [...feed.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].flatMap(([, entry = '']) => {
        const tag = (name: string) => plain(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`).exec(entry)?.[1]);
        const id = /arxiv\.org\/abs\/([\w./-]+)/.exec(entry)?.[1];
        const people = [...entry.matchAll(/<name>([\s\S]*?)<\/name>/g)].slice(0, 6).map(([, name]) => plain(name, 80)).join(', ');
        return id ? [{ title: tag('title'), url: `https://arxiv.org/abs/${id}`, site_name: 'arXiv', ...dated(tag('published')), excerpts: [plain(join(people, tag('summary')))] }] : [];
      });
    },
  },
  doi: {
    how: 'doi 10.1038/nature14539 (one publication or data set by its DOI)',
    async read(terms, io) {
      const doi = /10\.\d{4,9}\/\S+/.exec(terms)?.[0];
      if (!doi) return [];
      const at = doi.split('/').map(q).join('/');
      // Data sets, software and theses are mostly registered with DataCite, which Crossref does not know.
      const work = obj(obj(await io.json(`https://api.crossref.org/works/${at}`).catch(() => undefined)).message);
      if (!Object.keys(work).length) {
        const about = obj(obj(obj(await io.json(`https://api.datacite.org/dois/${at}`)).data).attributes), named = plain(list(about.titles)[0]?.title, 300);
        return named ? [{ title: named, url: `https://doi.org/${doi}`, site_name: 'DataCite', excerpts: [plain(join(list(about.creators).slice(0, 8).map((person) => say(person.name)).join(', '),
          say(about.publisher) || say(obj(about.publisher).name), say(obj(about.types).resourceTypeGeneral), say(about.publicationYear) && `Published ${say(about.publicationYear)}`, say(about.version) && `Version ${say(about.version)}`,
          say(list(about.rightsList)[0]?.rights) && `Licence: ${say(list(about.rightsList)[0]?.rights)}`, plain(list(about.descriptions)[0]?.description)))] }] : [];
      }
      const title = plain(Array.isArray(work.title) ? work.title[0] : '', 300);
      const when = (obj(work.issued)['date-parts'] as unknown[][] | undefined)?.[0]?.map(say).join('-');
      return title ? [{ title, url: `https://doi.org/${doi}`, site_name: 'Crossref', excerpts: [plain(join(
        list(work.author).slice(0, 8).map((person) => `${say(person.given)} ${say(person.family)}`.trim()).join(', '),
        plain(Array.isArray(work['container-title']) ? work['container-title'][0] : '', 160), say(work.publisher), when && `Published ${when}`,
        `Cited by ${say(work['is-referenced-by-count']) || '0'}`, plain(work.abstract)))] }] : [];
    },
  },
  trials: {
    how: 'trials semaglutide obesity (clinical trials with status and phase)',
    async read(terms, io) {
      const found = obj(await io.json(`https://clinicaltrials.gov/api/v2/studies?query.term=${q(terms)}&pageSize=6&fields=NCTId,BriefTitle,OverallStatus,Phase,BriefSummary,StartDate,EnrollmentCount,LocationCountry`));
      return list(found.studies).map((study) => {
        const part = obj(study.protocolSection), id = say(obj(part.identificationModule).nctId), status = obj(part.statusModule), design = obj(part.designModule);
        const countries = [...new Set(list(obj(part.contactsLocationsModule).locations).map((place) => say(place.country)).filter(Boolean))].slice(0, 12);
        return { title: plain(obj(part.identificationModule).briefTitle, 300), url: `https://clinicaltrials.gov/study/${q(id)}`, site_name: 'ClinicalTrials.gov',
          excerpts: [plain(join(`${id}, ${say(status.overallStatus)}`, Array.isArray(design.phases) && `Phase: ${design.phases.map(say).join(', ')}`,
            say(obj(design.enrollmentInfo).count) && `Participants: ${say(obj(design.enrollmentInfo).count)}`, say(obj(status.startDateStruct).date) && `Start: ${say(obj(status.startDateStruct).date)}`,
            countries.length > 0 && `In: ${countries.join(', ')}`, plain(obj(part.descriptionModule).briefSummary, 600)))] };
      });
    },
  },
  recalls: {
    how: 'recalls food peanut butter (United States recalls; food, drug or device, then the product)',
    async read(terms, io) {
      const kind = /^(food|drug|device)\b/i.exec(terms)?.[1]?.toLowerCase() ?? 'food';
      const words = terms.replace(/^(food|drug|device)\b/i, '').match(/[\p{L}\p{N}]+/gu) ?? [];
      if (!words.length) return [];
      const found = obj(await io.json(`https://api.fda.gov/${kind}/enforcement.json?search=${words.map((word) => `product_description:${q(word)}`).join('+AND+')}&limit=6&sort=report_date:desc`));
      return list(found.results).map((one) => {
        const date = say(one.report_date).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
        return { title: `${say(one.recalling_firm)}: ${plain(one.product_description, 160)}`, site_name: 'FDA', ...dated(date),
          url: `https://www.accessdata.fda.gov/scripts/ires/?Event=${q(say(one.event_id))}`,
          excerpts: [plain(join(`${say(one.classification)}, ${say(one.status)}, reported ${date}`, `Reason: ${plain(one.reason_for_recall, 400)}`, `Sold in: ${plain(one.distribution_pattern, 200)}`, plain(one.product_description, 400)))] };
      });
    },
  },
  weather: {
    how: 'weather Lahore (forecast for the next days at a named place)',
    async read(terms, io) {
      const place = await placeOf(terms, io);
      if (!place) return [];
      const forecast = obj(obj(await io.json(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${place.lat}&lon=${place.lon}`)).properties);
      const days = new Map<string, { low: number; high: number; rain: number; wind: number }>();
      const hours = list(forecast.timeseries);
      for (const hour of hours) {
        const data = obj(hour.data), now = obj(obj(data.instant).details), temperature = Number(now.air_temperature), date = say(hour.time).slice(0, 10);
        if (!date || !Number.isFinite(temperature)) continue;
        const one = days.get(date) ?? { low: temperature, high: temperature, rain: 0, wind: 0 };
        one.low = Math.min(one.low, temperature); one.high = Math.max(one.high, temperature);
        one.wind = Math.max(one.wind, Number(now.wind_speed) || 0);
        // Hours are given one by one at first and six at a time later on; each stretch is counted once.
        const next = data.next_1_hours ? obj(data.next_1_hours) : obj(data.next_6_hours);
        one.rain += Number(obj(next.details).precipitation_amount) || 0;
        days.set(date, one);
      }
      const first = obj(obj(obj(hours[0]?.data).instant).details);
      if (!days.size) return [];
      return [{ title: `Weather forecast, ${place.name}`, url: `https://www.yr.no/en/forecast/daily-table/${place.lat},${place.lon}`, site_name: 'MET Norway',
        excerpts: [plain(join(`Now ${say(first.air_temperature)} °C, humidity ${say(first.relative_humidity)} %, wind ${say(first.wind_speed)} m/s`,
          [...days].slice(0, 9).map(([date, one]) => `${date}: ${one.low} to ${one.high} °C, rain ${one.rain.toFixed(1)} mm, wind up to ${one.wind} m/s`).join('; '), 'Days are counted in UTC'))] }];
    },
  },
  rates: {
    how: 'rates USD EUR PKR INR (first currency into the others, today and a year ago)',
    async read(terms, io) {
      const [base, ...others] = [...new Set((terms.match(/\b[A-Za-z]{3}\b/g) ?? []).map((code) => code.toUpperCase()))];
      if (!base || !others.length) return [];
      const read = async (date?: string) => list(await io.json(`https://api.frankfurter.dev/v2/rates?base=${base}&quotes=${others.join(',')}${date ? `&date=${date}` : ''}`)).filter((one) => say(one.rate));
      const past = new Date(io.now); past.setUTCFullYear(past.getUTCFullYear() - 1);
      const [now, before] = await Promise.allSettled([read(), read(past.toISOString().slice(0, 10))]);
      if (now.status === 'rejected' || !now.value.length) return [];
      const line = (rates: Json[]) => rates.length > 0 && `${say(rates[0]!.date)}: ${rates.map((one) => `1 ${base} = ${say(one.rate)} ${say(one.quote)}`).join(', ')}`;
      return [{ title: `${base} reference exchange rates`, url: 'https://frankfurter.dev/', site_name: 'Frankfurter (central bank rates)', ...dated(now.value[0]!.date),
        excerpts: [join(line(now.value), before.status === 'fulfilled' && line(before.value))] }];
    },
  },
  holidays: {
    how: 'holidays DE 2027 (public holidays of a country)',
    async read(terms, io) {
      const country = /\b[A-Za-z]{2}\b/.exec(terms)?.[0].toUpperCase(), year = /\b(?:19|20)\d{2}\b/.exec(terms)?.[0] ?? String(io.now.getUTCFullYear());
      if (!country) return [];
      const days = list(await io.json(`https://date.nager.at/api/v3/PublicHolidays/${year}/${country}`));
      return days.length ? [{ title: `Public holidays ${year}, ${country}`, url: `https://date.nager.at/PublicHoliday/${country}/${year}`, site_name: 'Nager.Date',
        excerpts: [plain(days.map((one) => `${say(one.date)} ${say(one.localName)}${one.name === one.localName ? '' : ` (${say(one.name)})`}${one.global === false ? '*' : ''}`).join('; ') + '. * only in some regions')] }] : [];
    },
  },
  quakes: {
    how: 'quakes Japan 5 (latest earthquakes, optionally near a place and above a magnitude)',
    async read(terms, io) {
      const size = /\b\d(?:\.\d)?\b/.exec(terms)?.[0] ?? '4.5', name = terms.replace(/\b\d(?:\.\d)?\b/, '').trim();
      const place = name ? await placeOf(name, io) : undefined;
      if (name && !place) return [];
      const found = obj(await io.json(`https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&orderby=time&limit=10&minmagnitude=${size}${place ? `&latitude=${place.lat}&longitude=${place.lon}&maxradiuskm=1000` : ''}`));
      const quakes = list(found.features).map((one) => obj(one.properties));
      return quakes.length ? [{ title: `Latest earthquakes of magnitude ${size} or more${place ? ` within 1,000 km of ${place.name}` : ''}`, url: say(quakes[0]!.url) || 'https://earthquake.usgs.gov/', site_name: 'USGS',
        excerpts: [plain(quakes.map((one) => `Magnitude ${say(one.mag)}, ${say(one.place)}, ${new Date(Number(one.time)).toISOString().slice(0, 16).replace('T', ' ')} UTC`).join('; '))] }] : [];
    },
  },
  package: {
    how: 'package npm react (newest version, licence and known security notices; npm, pypi, crates, rubygems, packagist, nuget, maven group:artifact, go, pub, or docker for the newest tags of an image)',
    async read(terms, io) {
      const [, first = '', rest = ''] = /^\s*([a-z.]+)\s+(\S+)/i.exec(terms) ?? [], known = KINDS[first.toLowerCase()] ?? (rest ? undefined : 'npm');
      const kind = known ?? 'npm', name = known && rest ? rest : terms.trim().split(/\s+/)[0] ?? '', registry = REGISTRIES[kind]!;
      if (!registry.named.test(name) || name.includes('..')) return [];
      const [about, notices] = await Promise.allSettled([registry.read(name, io),
        registry.notices ? io.json(`https://api.github.com/advisories?ecosystem=${registry.notices}&affects=${q(name)}&per_page=5`) : Promise.resolve([])]);
      if (about.status === 'rejected' || !about.value.version) return [];
      const { version, licence, summary, needs } = about.value;
      return [{ title: `${name} ${version}`, url: registry.page(name), site_name: registry.site, excerpts: [join(`Newest version ${version}`,
        licence && `Licence: ${plain(licence, 80)}`, plain(summary, 300), needs)] },
      ...(notices.status === 'fulfilled' ? list(notices.value) : []).map((one) => ({ title: plain(one.summary, 200), url: say(one.html_url), site_name: 'GitHub Advisory Database', ...dated(one.published_at),
        excerpts: [plain(join(`${say(one.severity)} severity, ${say(one.cve_id) || say(one.ghsa_id)}`, list(one.vulnerabilities).map((hit) => `Affected ${say(hit.vulnerable_version_range)}, fixed in ${say(hit.first_patched_version) || 'no version yet'}`).slice(0, 4).join('; '), plain(one.description, 500)))] }))];
    },
  },
  apps: {
    how: 'apps Duolingo US (App Store apps with rating and price, with an optional country code)',
    async read(terms, io) {
      const country = /\s([A-Z]{2})$/.exec(terms)?.[1];
      const found = obj(await io.json(`https://itunes.apple.com/search?term=${q(country ? terms.slice(0, -3) : terms)}&entity=software&limit=6${country ? `&country=${country}` : ''}`));
      return list(found.results).flatMap((app) => say(app.trackViewUrl) ? [{ title: plain(app.trackName, 160), url: say(app.trackViewUrl), site_name: 'App Store', ...dated(app.currentVersionReleaseDate),
        excerpts: [plain(join(`By ${say(app.sellerName)}`, `Rated ${Number(app.averageUserRating ?? 0).toFixed(1)} of 5 by ${say(app.userRatingCount) || '0'} people`, `Price ${say(app.formattedPrice) || 'not given'}`,
          `Version ${say(app.version)}`, plain(app.description, 500)))] }] : []);
    },
  },
  hackernews: {
    how: 'hackernews sqlite in production (what developers said about it)',
    async read(terms, io) {
      const found = obj(await io.json(`https://hn.algolia.com/api/v1/search?query=${q(terms)}&hitsPerPage=6&tags=story`));
      return list(found.hits).map((one) => ({ title: plain(one.title, 200), url: `https://news.ycombinator.com/item?id=${q(say(one.objectID))}`, site_name: 'Hacker News', ...dated(one.created_at),
        excerpts: [plain(join(`${say(one.points) || '0'} points, ${say(one.num_comments) || '0'} comments`, say(one.url) && `About ${plain(one.url, 300)}`, plain(one.story_text, 500)))] }));
    },
  },
  defi: {
    how: 'defi aave (money locked in a decentralised finance protocol now, by its DefiLlama name)',
    async read(terms, io) {
      const name = terms.trim().toLowerCase().replace(/\s+/g, '-');
      if (!/^[a-z0-9.-]+$/.test(name)) return [];
      const locked = Number(await io.json(`https://api.llama.fi/tvl/${name}`));
      return Number.isFinite(locked) && locked > 0 ? [{ title: `Total value locked in ${terms.trim()}`, url: `https://defillama.com/protocol/${name}`, site_name: 'DefiLlama',
        excerpts: [`Total value locked: ${Math.round(locked).toLocaleString('en-US')} US dollars, read ${io.now.toISOString().slice(0, 10)}`] }] : [];
    },
  },
  cryptomood: {
    how: 'cryptomood (the crypto Fear and Greed Index for the last 30 days)',
    async read(_terms, io) {
      const days = list(obj(await io.json('https://api.alternative.me/fng/?limit=30')).data);
      return days.length ? [{ title: 'Crypto Fear and Greed Index', url: 'https://alternative.me/crypto/fear-and-greed-index/', site_name: 'Alternative.me',
        excerpts: [days.map((one) => `${new Date(Number(one.timestamp) * 1_000).toISOString().slice(0, 10)}: ${say(one.value)} (${say(one.value_classification)})`).join('; ')] }] : [];
    },
  },
  filings: {
    how: 'filings 320193 (a United States listed company’s newest SEC filings, by its CIK number)',
    async read(terms, io) {
      const cik = /\b\d{1,10}\b/.exec(terms)?.[0];
      if (!cik) return [];
      const company = obj(await io.json(`https://data.sec.gov/submissions/CIK${cik.padStart(10, '0')}.json`)), recent = obj(obj(company.filings).recent);
      const column = (name: string) => Array.isArray(recent[name]) ? recent[name] as unknown[] : [];
      const forms = column('form').map((form, index) => ({ form: say(form), date: say(column('filingDate')[index]), about: say(column('primaryDocDescription')[index]),
        url: `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${say(column('accessionNumber')[index]).replace(/-/g, '')}/${say(column('primaryDocument')[index])}` }));
      // Insider trades fill the list of a large company; its reports and announcements are what a reader looks for.
      return forms.filter((one) => !/^(?:3|4|5|144)(?:\/A)?$/.test(one.form)).slice(0, 8).map((one) => ({ title: `${say(company.name)}: ${one.form}, ${one.date}`, url: one.url, site_name: 'SEC EDGAR', ...dated(one.date),
        excerpts: [join(`${one.form} filed ${one.date}`, one.about !== one.form && one.about)] }));
    },
  },
};

/** What the model is told: each service with one example line. */
export const OPEN_DATA_RULE = `When one of these open services holds the exact figures, one of the lines can be "data:" with its name and what to look up, beside the ordinary searches and never instead of them: ${
  Object.values(SERVICES).map((service) => service.how).join('; ')}.`;

/** The service a line names, or undefined for an ordinary web search. */
export function openDataLine(line: string): { service: string; terms: string } | undefined {
  const [, name = '', terms = ''] = /^\s*data\s*:\s*([a-z]+)\b[\s:]*([\s\S]*)$/i.exec(line) ?? [];
  return name ? { service: name.toLowerCase(), terms: terms.trim() } : undefined;
}

/** Everything one line finds. A service that is unknown, down or without an answer gives nothing. */
export async function readOpenData(line: string, io: { json: ReadJson; text: ReadText; now?: Date }): Promise<OpenDataResult[]> {
  const asked = openDataLine(line), service = asked && Object.hasOwn(SERVICES, asked.service) ? SERVICES[asked.service] : undefined;
  if (!asked || !service) return [];
  const found = await service.read(asked.terms, { json: io.json, text: io.text, now: io.now ?? new Date() });
  return found.filter((one) => one.title && one.url.startsWith('https://') && one.excerpts.some(Boolean));
}

/** The web searches and the open-data lines apart. There is always one web search: a lone data line is also searched for by its words. */
export function splitSearchLines(first: string | undefined, others: readonly string[]): { first: string | undefined; others: string[]; data: string[] } {
  if (first === undefined) return { first, others: others.filter((line) => !openDataLine(line)), data: others.filter((line) => openDataLine(line)) };
  const all = [first, ...others], web = all.filter((line) => !openDataLine(line)), data = all.filter((line) => openDataLine(line));
  const lone = !web.length && data.length ? openDataLine(data[0]!)! : undefined;
  return { first: web[0] ?? (lone ? `${lone.service} ${lone.terms}`.trim() : first), others: web.slice(1), data };
}
