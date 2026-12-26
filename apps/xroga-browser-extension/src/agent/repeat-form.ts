/**
 * A form filled by a run is often one of many (a list of people to mail, records to enter), worked one model turn at a time.
 * The one-call way is said once, at the first form, with the control names already read off the calls. It never blocks anything.
 */
export class RepeatedForm {
  readonly #fields = new Map<string, { role: string; name: string; from: string }>();
  #said = false;

  /** The text of a direct, successful fill_form or set. Returns the note to add, or ''. */
  seen(tool: string, text: string): string {
    if (this.#said) return '';
    for (const [, role, name] of text.matchAll(/set · \[\w+\] (textbox|searchbox|combobox) «([^»]+)»/g)) {
      this.#fields.set(`${role}\n${name}`, { role: role!, name: name!, from: name!.toLowerCase().replace(/\W+/g, '_') });
    }
    // Two or more fields filled in one go: a form. One field alone is a search box or a correction.
    if (tool !== 'fill_form' || this.#fields.size < 2) return '';
    this.#said = true;
    return `\nIf this form is to be sent for more than this one item, send all the others in ONE submit_each call once this one has worked: fields=${JSON.stringify([...this.#fields.values()])} (add any field filled separately, such as a message body), plus open (the button that opens an empty form, if one was needed), submit, sent (the text shown after it works) and items with every item's full text under those keys.`;
  }
}
