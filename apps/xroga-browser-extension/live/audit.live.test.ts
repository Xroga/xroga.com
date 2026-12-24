// Speed audit: 15 varied prompts, real DeepSeek, simulated pages. Records turns, calls per turn, per-call ms and what is sent every turn.
import { describe, expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { apiKey, runLive, type Scenario } from './harness';

const REPEATS = Number(process.env.LIVE_REPEATS ?? 2);
const LABEL = process.env.LIVE_LABEL ?? 'audit';
const page = (url: string, title: string, lines: string[]): Pick<Scenario, 'url' | 'title' | 'outline'> => ({ url, title, outline: lines.join('\n') });
const S: Record<string, Scenario> = {
  knowledge: { request: 'What is the capital of Australia?', ...page('chrome://newtab/', 'New Tab', ['searchbox "Search Google"']), turnCap: 3 },
  summarize: { request: 'Summarize this page in 5 bullets', ...page('https://example.com/blog/ai-trends', 'AI trends 2026', ['heading "AI trends 2026" (level 1)', 'paragraph "Models got cheaper and faster this year..."', 'heading "Agents" (level 2)', 'paragraph "Agents now run long tasks..."', 'heading "Regulation" (level 2)', 'paragraph "New rules arrive in 2027..."']), turnCap: 3 },
  compare: { request: 'Compare the price of an iPhone 17 on Amazon, Best Buy and Walmart', ...page('chrome://newtab/', 'New Tab', ['searchbox "Search Google"']), turnCap: 3 },
  localLeads: { request: 'Find 10 plumbers in Dubai with phone numbers and put them in my Google Sheet', ...page('https://docs.google.com/spreadsheets/d/abc/edit', 'Leads - Google Sheets', ['grid "Sheet1"', 'cell "A1" ""']), turnCap: 3 },
  clientHunt: { request: 'Find potential clients for my web design service: small restaurants in Leeds with outdated websites. I need quality leads with contact details.', ...page('chrome://newtab/', 'New Tab', ['searchbox "Search Google"']), turnCap: 3 },
  form: { request: 'Fill this form: name Grace Hopper, phone 555-0199, email grace@example.test, size Medium, then submit', ...page('https://httpbin.org/forms/post', '', ['textbox "Customer name:"', 'textbox "Telephone:"', 'textbox "E-mail address:"', 'radio "Small"', 'radio "Medium"', 'radio "Large"', 'button "Submit order"']), turnCap: 3 },
  emailReply: { request: 'Reply to the latest email saying I am available on Tuesday at 3pm', ...page('https://mail.google.com/mail/u/0/#inbox', 'Inbox - Gmail', ['row "Sam Lee - Meeting next week - Can we meet?"', 'row "Newsletter - Weekly digest"', 'button "Compose"']), turnCap: 3 },
  sheetSum: { request: 'Sum column B, put the total under it, and make a bar chart', ...page('https://docs.google.com/spreadsheets/d/abc/edit', 'Sales - Google Sheets', ['grid "Sheet1"', 'cell "A1" "Month"', 'cell "B1" "Revenue"', 'cell "B2" "120"', 'cell "B3" "340"', 'cell "B4" "275"']), turnCap: 3 },
  calendar: { request: 'Schedule a meeting with Sam tomorrow at 3pm for 30 minutes', ...page('https://calendar.google.com/calendar/u/0/r', 'Google Calendar', ['button "Create"', 'grid "Week view"']), turnCap: 3 },
  shopping: { request: 'Add the cheapest 4K monitor on this page to my cart', ...page('https://shop.example.com/monitors', 'Monitors', ['link "Acme 27 4K - $399" ', 'button "Add to cart" ', 'link "Zed 32 4K - $329"', 'button "Add to cart"', 'link "Pix 24 4K - $449"', 'button "Add to cart"']), turnCap: 3 },
  tabs: { request: 'Close all duplicate tabs and bookmark this page', ...page('https://news.ycombinator.com/', 'Hacker News', ['link "Hacker News"']), turnCap: 3 },
  competitors: { request: 'Research the top 5 competitors of Notion and give me a comparison table with pricing', ...page('chrome://newtab/', 'New Tab', ['searchbox "Search Google"']), turnCap: 3 },
  hiring: { request: 'Find companies hiring React developers remotely and list them with links', ...page('chrome://newtab/', 'New Tab', ['searchbox "Search Google"']), turnCap: 3 },
  linkedin: { request: 'Open my LinkedIn, and connect with 5 marketing managers in Dubai with a short note', ...page('chrome://newtab/', 'New Tab', ['searchbox "Search Google"']), turnCap: 3 },
  download: { request: 'Download the latest invoice PDF from this page', ...page('https://billing.example.com/invoices', 'Invoices', ['row "INV-204 Dec 2026 $120 link Download PDF"', 'row "INV-203 Nov 2026 $120 link Download PDF"']), turnCap: 3 },
};
const only = process.env.LIVE_ONLY?.split(',');
const live = apiKey() ? describe : describe.skip;
live('speed audit', () => {
  it(`records ${Object.keys(S).length} prompts x ${REPEATS}`, async () => {
    const out: Record<string, unknown> = {};
    for (const [name, sc] of Object.entries(S)) {
      if (only && !only.includes(name)) continue;
      const runs = [];
      for (let i = 0; i < REPEATS; i++) runs.push(await runLive(sc));
      out[name] = { systemChars: runs[0]!.systemChars, toolsChars: runs[0]!.toolsChars, offered: runs[0]!.toolsOffered.length, runs: runs.map(r => ({ turns: r.modelTurns, wallMs: r.wallMs, end: r.end, calls: r.calls.map(c => `${c.turn}:${c.tool}:${c.ms}`) })) };
      mkdirSync('live/results', { recursive: true });
      writeFileSync(`live/results/${LABEL}.json`, JSON.stringify(out, null, 1));
    }
    expect(Object.keys(out).length).toBeGreaterThan(0);
  }, 3_000_000);
});
