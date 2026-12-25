import assert from 'node:assert/strict';
import test from 'node:test';
import { iconNames } from 'lucide-react/dynamic';
import { lucideNameForText } from './textIcons';
import { stepLogos } from './stepLogos';

const known = new Set<string>(iconNames);

test('steps from any kind of work get their own picture out of the whole icon set', () => {
  const tasks = ['Booked the flight to Dubai', 'Prepared the invoice', 'Translating the letter', 'Designed the wedding card', 'Searched for a dentist appointment',
    'Summarized the contract', 'Planned the workout', 'Downloaded trip.mp4', 'Checked the weather', 'Compared laptop prices', 'Edited index.html', 'Installed Git', 'Sent the email'];
  const icons = tasks.map(task => lucideNameForText(task, known));
  assert.ok(icons.every(Boolean), JSON.stringify(tasks.map((task, i) => [task, icons[i]])));
  assert.ok(new Set(icons).size >= 11, JSON.stringify(icons));
});

test('any company named by its site shows its logo, and a file name never does', () => {
  assert.deepEqual(stepLogos({ text: 'Compared prices on daraz.pk and booking.com' }), ['daraz.pk', 'booking.com']);
  assert.deepEqual(stepLogos({ text: 'Edited app.tsx', command: 'Set-Content report.docx x; node main.js' }), ['nodejs.org']);
  assert.deepEqual(stepLogos({ text: 'Read https://www.hp.com/drivers', command: undefined }), ['hp.com']);
  assert.deepEqual(stepLogos({ text: 'Opened setup.exe on printer.local' }), []);
});
