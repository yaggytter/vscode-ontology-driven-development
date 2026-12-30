/**
 * `vscode.l10n.t` for modules that must run without VS Code (their unit tests
 * do). The extension passes its translator on activation; without one, the
 * English text is used.
 */
type Translator = (message: string, ...args: string[]) => string;

/** Fills `{0}`, `{1}`, … with the values. */
export function formatMessage(message: string, ...args: string[]): string {
  return message.replace(/\{(\d+)\}/g, (placeholder, index: string) => args[Number(index)] ?? placeholder);
}

let translator: Translator = formatMessage;

export function setTranslator(next: Translator): void {
  translator = next;
}

/** `message` must be a literal that is in both files of `l10n/`. */
export function t(message: string, ...args: string[]): string {
  return translator(message, ...args);
}
