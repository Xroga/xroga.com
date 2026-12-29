/**
 * A form filled by a run is often one of many (a list of people to mail, records to enter), worked one model turn at a time.
 * The one-call way is said once, at the first form, with the control names already read off the calls. It never blocks anything.
 */
export class RepeatedForm {
  readonly #fields = new Map<string, { role: string; name: string; from?: string; write?: string }>();
  #said = false;

  /** The text of a direct, successful fill_form or set. Returns the note to add, or ''. */
  seen(tool: string, text: string): string {
    if (this.#said) return '';
    for (const line of text.split(/(?=set · \[)/)) {
      const found = /^set · \[\w+\] (textbox|searchbox|combobox) «([^»]+)»/.exec(line);
      if (!found) continue;
      const [, role, name] = found;
      // A long written text is one to be written for each item (write); a short value comes from the item (from).
      const long = (/target value → «([^»]*)»/.exec(line)?.[1]?.length ?? 0) > 80;
      this.#fields.set(`${role}\n${name}`, { role: role!, name: name!, ...(long ? { write: '<your brief for this text>' } : { from: name!.toLowerCase().replace(/\W+/g, '_') }) });
    }
    // Two or more fields filled in one go: a form. One field alone is a search box or a correction.
    if (tool !== 'fill_form' || this.#fields.size < 2) return '';
    this.#said = true;
    return `\nIf this form is to be sent for more than this one item, do NOT write and send the others yourself: once this one has worked, send all of them in ONE submit_each call. It writes each full text itself, several at once, and sends them, many times faster than you can. fields=${JSON.stringify([...this.#fields.values()])} (a message body filled separately goes in too, as {role,name,write}), plus open (the button that opens an empty form, if one was needed), submit, sent (the text shown after it works) and items holding what you know about each one.`;
  }
}
