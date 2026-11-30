import { createContext } from 'react';

/** The pages searched for the answer being shown, for an item's details. */
export interface AnswerSource { title: string; url: string; snippet?: string }
export const AnswerSourcesContext = createContext<ReadonlyArray<AnswerSource>>([]);

const words = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(word => word.length > 0);

/** Sources whose title or excerpt names every word of the item, allowing the maker's name to be left out. */
export function sourcesAbout(name: string, sources: ReadonlyArray<AnswerSource>, limit = 6): AnswerSource[] {
  const wanted = words(name);
  if (!wanted.length) return [];
  const forms = wanted.length > 2 ? [wanted, wanted.slice(1)] : [wanted];
  return sources.filter(source => {
    const have = new Set(words(source.title + ' ' + (source.snippet ?? '')));
    return forms.some(form => form.every(word => have.has(word)));
  }).slice(0, limit);
}
