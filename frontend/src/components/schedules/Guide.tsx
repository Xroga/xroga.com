'use client';

/** How to say things, with examples that can be tapped into the box. Closed until asked for, so the page stays quiet. */
import { HelpCircle } from 'lucide-react';
import styles from './schedules.module.css';

export const GUIDE: ReadonlyArray<{ title: string; note?: string; examples: readonly string[] }> = [
  { title: 'Once', examples: ['Remind me tomorrow at 5 pm to send the invoices', 'In 2 hours, check that example.com opens'] },
  { title: 'Daily and weekly', examples: ['Every weekday at 9, give me a short news briefing for my industry', 'Every other Monday at 10, remind me to review the budget', 'Every day at 9 AM and 6 PM, check that example.com opens'] },
  { title: 'Monthly and yearly', examples: ['On the 1st of every month, remind me to pay the rent', 'Last Friday of each month at 4 pm, research my competitors and report', 'Every year on 5 March, remind me about the anniversary'] },
  { title: 'Every so often', examples: ['Check example.com every 2 hours between 9 and 5 on weekdays', 'Every 30 minutes for the next 6 times, tell me if example.com is down'] },
  { title: 'With a start or an end', examples: ['Every Monday at 9 until 31 March, send me a progress reminder', 'Starting next month, every Friday, research new AI tools'] },
  { title: 'Only when something happens', note: 'You hear nothing until it does.', examples: ['Tell me when the price on example.com/pricing changes', 'When a new post appears on example.com/blog, sum it up for me'] },
  { title: 'With your apps', note: 'Connect the app first.', examples: ['Every morning, summarise my unread Gmail', 'Every Friday at 5, add this week’s sales from Shopify to my Google Sheet'] },
  { title: 'Change what you have', examples: ['Move the news briefing to 8 am', 'Skip the next budget reminder', 'Pause the site check', 'Resume the site check', 'Run the news briefing now', 'What is scheduled?', 'Delete the rent reminder'] },
];

export function Guide({ pick, canPick }: { pick: (text: string) => void; canPick: boolean }) {
  return (
    <details className={styles.guide}>
      <summary><HelpCircle size={14} aria-hidden />What can I ask?</summary>
      <p className={styles.muted}>Say it in your own words and any language, here or in the Workspace chat. Tap an example to use it.</p>
      <div className={styles.guideGrid}>
        {GUIDE.map((group) => (
          <section key={group.title}>
            <h3>{group.title}</h3>
            {group.note && <p className={styles.muted}>{group.note}</p>}
            {group.examples.map((text) => <button type="button" key={text} disabled={!canPick} onClick={() => pick(text)}>{text}</button>)}
          </section>
        ))}
      </div>
    </details>
  );
}
