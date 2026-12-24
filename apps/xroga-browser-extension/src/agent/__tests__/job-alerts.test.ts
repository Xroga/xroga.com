import { describe, expect, it } from 'vitest';
import { jobAlerts, parseAlertMail } from '../job-alerts';

// Layouts follow the sample mails in zaz345/job-radar's tests (MIT); ids and companies are made up.
const HOURLY = `AI Software Engineer – Long-Term Remote Collabo...: https://www.upwork.com/jobs/~022118700635253528249?link=title&utm_medium=email

  Hourly: $25.00 - $47.00 · Est. time: More than 6 months · Posted Fri, Nov 06

We’re looking for an experienced engineer to help build AI-powered applications. We want someone who can understand... more: https://www.upwork.com/jobs/~022118700635253528249?link=more

Skills:
Artificial Intelligence: https://www.upwork.com/s/emails/nx/search/jobs/?a=1
React: https://www.upwork.com/s/emails/nx/search/jobs/?a=2
+3 more

Payment verified · 4.98 stars · $78K spent · United States`;
const FIXED = `Build a PDF to Excel converter...: https://www.upwork.com/jobs/~011122334455667788

  Fixed-price: $250.00 · Posted Fri, Nov 06

Need a script that turns scanned invoices into a spreadsheet.... more: https://www.upwork.com/jobs/~011122334455667788?link=more

Skills:
Python: https://www.upwork.com/s/emails/nx/search/jobs/?a=3

Payment verified · $1.2M spent · Canada`;
const NO_CLIENT = `Simple web scraping task...: https://www.upwork.com/jobs/~055566677788899900

  Fixed-price: $80.00 · Posted Fri, Nov 06

Scrape product prices from three sites into Google Sheets.`;
const wrap = (jobs: string[]) => `New job alert\n\nHi,\n\n----------\n\n${jobs.join('\n\n')}\n\n    ----------\n\nView job details: https://www.upwork.com/jobs/~0999?frkscc=abc\n\nYou received this email because Freelancer Plus members have access to job alerts.\n`;

describe('parseAlertMail: single-job alerts', () => {
  it('reads every field of an hourly job', () => {
    const [j] = parseAlertMail(wrap([HOURLY]));
    expect(j).toMatchObject({ id: '~022118700635253528249', budgetType: 'hourly', budgetMin: 25, budgetMax: 47, clientCountry: 'United States', clientRating: 4.98, clientSpent: 78000, paymentVerified: true });
    expect(j.skills).toEqual(['Artificial Intelligence', 'React']);
    expect(j.description).toContain('experienced engineer');
    expect(j.description).not.toContain('more:');
    expect(j.title).toBe('AI Software Engineer – Long-Term Remote Collabo');
  });
  it('reads a fixed price and millions spent', () => {
    const [j] = parseAlertMail(wrap([FIXED]));
    expect(j).toMatchObject({ budgetType: 'fixed', budgetMin: 250, budgetMax: 250, clientSpent: 1_200_000, clientCountry: 'Canada' });
  });
  it('leaves client fields empty when the mail has none, and makes no phantom jobs from link lines', () => {
    const [j] = parseAlertMail(wrap([NO_CLIENT]));
    expect(j.paymentVerified).toBeUndefined();
    expect(j.clientSpent).toBeUndefined();
    expect(j.budgetMin).toBe(80);
    expect(parseAlertMail(wrap([HOURLY]))).toHaveLength(1);
    expect(parseAlertMail(wrap([HOURLY, FIXED])).map(x => x.id)).toEqual(['~022118700635253528249', '~011122334455667788']);
  });
  it('reads mail whose links were read from a page as markdown links', () => {
    const page = HOURLY.replace(/^(.+?): (https:\/\/\S+)/, '[$1]($2)').replace('Artificial Intelligence: https://www.upwork.com/s/emails/nx/search/jobs/?a=1', '[Artificial Intelligence](https://www.upwork.com/s/emails/nx/search/jobs/?a=1)');
    const [j] = parseAlertMail(wrap([page]));
    expect(j.id).toBe('~022118700635253528249');
    expect(j.skills).toContain('Artificial Intelligence');
  });
});

describe('parseAlertMail: saved-search digest', () => {
  const digest = `New jobs that match your saved search\n\nPosted 6 hours ago\nBuild a booking site for a dental clinic\nFixed-price • $400\nWe need a simple booking website with a calendar and reminders for patients ... more\nWeb Development\nWordPress\n+2\nPayment verified • 5.0 • $3k spent • Canada\n\nPosted yesterday\nData entry from PDFs\nHourly • $10.00 - $15.00\nCopy figures from PDF reports into a sheet.\nData Entry\nPayment not verified • United Kingdom\n\nView all alerts\n© 2026 Upwork`;
  it('reads several postings and stops at the footer', () => {
    const jobs = parseAlertMail(digest, 'New jobs that match your saved search', '2026-12-17');
    expect(jobs).toHaveLength(2);
    expect(jobs[0]).toMatchObject({ title: 'Build a booking site for a dental clinic', budgetType: 'fixed', budgetMin: 400, skills: ['Web Development', 'WordPress'], clientRating: 5, clientSpent: 3000, clientCountry: 'Canada', paymentVerified: true, linkIsSearch: true, posted: '2026-12-17' });
    expect(jobs[0].description).toContain('booking website');
    expect(jobs[1]).toMatchObject({ budgetType: 'hourly', budgetMin: 10, budgetMax: 15, paymentVerified: false, clientCountry: 'United Kingdom', posted: '2026-12-16' });
  });
});

describe('jobAlerts tool', () => {
  it('lists each job once across several mails and says what it cannot know', () => {
    const r = jobAlerts({ emails: [{ text: wrap([HOURLY]) }, { text: wrap([HOURLY, FIXED]) }] });
    expect(r.isError).toBe(false);
    expect(r.text).toContain('2 jobs from 2 e-mails');
    expect(r.text).toContain('78K spent');
    expect(r.text).toContain('proposal count');
  });
  it('says plainly when no job is found, and rejects empty input', () => {
    expect(jobAlerts({ emails: [{ text: 'Hello, nothing here' }] }).text).toContain('No job was found');
    expect(jobAlerts({ emails: [] }).isError).toBe(true);
  });
});
