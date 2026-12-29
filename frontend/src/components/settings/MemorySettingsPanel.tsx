'use client';

import { useCallback, useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { clearHabits, habitAccount, readHabits, removeHabit, type Habit } from '@/lib/browserBuilder/deviceHabits';
import { Switch } from '@/components/ui/Switch';
import { SettingsPanelHeader, SettingsRow, SettingsStack } from '@/components/settings/SettingsPrimitives';

interface Note { id: string; text: string; kind: string; importance: number; scope: string; source?: string }

/** The person's saved notes: what Xroga carries into every mode. Everything saved is listed here and can be changed. */
export function MemorySettingsPanel() {
  const [enabled, setEnabled] = useState(true);
  const [notes, setNotes] = useState<Note[]>([]);
  const [draft, setDraft] = useState('');
  const [message, setMessage] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [account, setAccount] = useState<string>();
  const [habits, setHabits] = useState<Habit[]>([]);
  useEffect(() => { void habitAccount().then((id) => { setAccount(id); if (id) setHabits(readHabits(id)); }); }, []);
  const forget = (id: string) => { if (account) { removeHabit(account, id); setHabits(readHabits(account)); } };

  const load = useCallback(async () => {
    try {
      const data = await apiFetch<{ enabled: boolean; items: Note[] }>('/api/memory');
      setEnabled(data.enabled);
      setNotes(data.items);
      setMessage('');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Your saved notes could not be loaded.');
    } finally {
      setLoaded(true);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const fail = (error: unknown) => setMessage(error instanceof Error ? error.message : 'That did not work. Try again.');

  const add = async () => {
    const text = draft.trim();
    if (!text) return;
    try {
      const note = await apiFetch<Note>('/api/memory', { method: 'POST', body: JSON.stringify({ text }) });
      const there = notes.some((one) => one.id === note.id);
      setNotes((all) => [note, ...all.filter((one) => one.id !== note.id)]);
      setDraft('');
      setMessage(there ? 'You already saved this note.' : '');
    } catch (error) { fail(error); }
  };
  const remove = async (id: string) => {
    try { await apiFetch(`/api/memory/${id}`, { method: 'DELETE' }); setNotes((all) => all.filter((note) => note.id !== id)); } catch (error) { fail(error); }
  };
  const toggle = async (next: boolean) => {
    setEnabled(next);
    try { await apiFetch('/api/memory/settings', { method: 'PUT', body: JSON.stringify({ enabled: next }) }); } catch (error) { setEnabled(!next); fail(error); }
  };
  const clear = async () => {
    if (!window.confirm('Delete every saved note? This cannot be undone.')) return;
    try { await apiFetch('/api/memory', { method: 'DELETE' }); setNotes([]); if (account) { clearHabits(account); setHabits([]); } } catch (error) { fail(error); }
  };

  return (
    <SettingsStack>
      <SettingsPanelHeader
        title="Memory"
        description="Notes Xroga keeps across chats, in chat, builder, computer and the browser extension. You write them, you see all of them, and you can change or delete any. Passwords, keys and card numbers are never saved."
      />
      <SettingsRow>
        <Switch checked={enabled} onChange={(next) => void toggle(next)} label="Use my saved notes" description="When off, nothing is read from or added to your notes. They stay here until you delete them." />
      </SettingsRow>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          value={draft}
          maxLength={500}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter') void add(); }}
          placeholder="For example: use plain CSS, or my shop is called Azure & Gold"
          aria-label="New note"
          className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text-primary)]"
        />
        <button type="button" onClick={() => void add()} disabled={!draft.trim()} className="rounded-lg bg-[var(--foreground)] px-4 py-2 text-sm font-medium text-[var(--background)] disabled:opacity-50">Save note</button>
      </div>
      {message && <p role="alert" className="text-sm text-red-500">{message}</p>}
      {loaded && !notes.length && !message && <p className="text-sm text-[var(--text-secondary)]">No saved notes yet.</p>}
      <ul className="divide-y divide-[var(--border)]">
        {notes.map((note) => (
          <li key={note.id} className="flex items-center justify-between gap-3 py-3">
            <span className="min-w-0 flex-1 break-words text-sm text-[var(--text-primary)]">{note.text}{note.source === 'suggested' && <span className="block text-xs text-[var(--text-secondary)]">Learned from your work</span>}</span>
            <button type="button" onClick={() => void remove(note.id)} aria-label="Delete this note" className="rounded-md p-1.5 text-[var(--text-secondary)] hover:text-red-500"><Trash2 size={16} /></button>
          </li>
        ))}
      </ul>
      {habits.length > 0 && (
        <ul className="divide-y divide-[var(--border)]">
          {habits.map((habit) => (
            <li key={habit.id} className="flex items-center justify-between gap-3 py-3">
              <span className="min-w-0 flex-1 break-words text-sm text-[var(--text-primary)]">{habit.text}<span className="block text-xs text-[var(--text-secondary)]">Learned from your work, kept on this device</span></span>
              <button type="button" onClick={() => forget(habit.id)} aria-label="Delete this habit" className="rounded-md p-1.5 text-[var(--text-secondary)] hover:text-red-500"><Trash2 size={16} /></button>
            </li>
          ))}
        </ul>
      )}
      {(notes.length > 0 || habits.length > 0) && <button type="button" onClick={() => void clear()} className="self-start text-sm text-[var(--text-secondary)] underline hover:text-red-500">Delete all notes</button>}
    </SettingsStack>
  );
}
