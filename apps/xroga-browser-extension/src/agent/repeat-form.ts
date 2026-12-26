/**
 * The same form filled a second time means a run of them: the person's list is being worked one model turn at a time.
 * This says so once, at that moment, with the control names already read off the calls. It never blocks anything.
 */
export class RepeatedForm {
  readonly #times = new Map<string, number>();
  #said = false;

  /** The text of a direct, successful fill_form or set. Returns the note to add, or ''. */
  seen(tool: string, text: string): string {
    if (this.#said) return '';
    const filled = [...new Set([...text.matchAll(/set · \[\w+\] (textbox|searchbox|combobox) «([^»]+)»/g)].map(m => `${m[1]}\n${m[2]}`))];
    for (const key of filled) this.#times.set(key, (this.#times.get(key) ?? 0) + 1);
    // Two or more fields filled again: a form. One field alone filled twice is a search box or a correction.
    if (tool !== 'fill_form' || filled.filter(key => (this.#times.get(key) ?? 0) > 1).length < 2) return '';
    this.#said = true;
    const fields = [...this.#times].filter(([, n]) => n > 0).map(([key]) => {
      const [role, name] = key.split('\n');
      return { role, name, from: name!.toLowerCase().replace(/\W+/g, '_') };
    });
    return `\nThis form is being filled again. If more items are left, send ALL of them now in ONE submit_each call: fields=${JSON.stringify(fields)}, plus open (the button that opens an empty form, if one was needed), submit (the send button), sent (the text shown after it works) and items with every item's full text under those keys.`;
  }
}
