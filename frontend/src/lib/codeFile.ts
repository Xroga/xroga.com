/** The file a code or data block can be saved as, named from its declared language. */
const EXTENSIONS: Readonly<Record<string, string>> = {
  csv: 'csv', tsv: 'tsv', json: 'json', xml: 'xml', yaml: 'yaml', yml: 'yml', toml: 'toml', ini: 'ini',
  html: 'html', css: 'css', scss: 'scss', js: 'js', javascript: 'js', jsx: 'jsx', ts: 'ts', typescript: 'ts', tsx: 'tsx',
  py: 'py', python: 'py', java: 'java', c: 'c', cpp: 'cpp', 'c++': 'cpp', cs: 'cs', csharp: 'cs', go: 'go', rust: 'rs', rs: 'rs',
  php: 'php', ruby: 'rb', rb: 'rb', swift: 'swift', kotlin: 'kt', sql: 'sql', sh: 'sh', shell: 'sh', bash: 'sh',
  powershell: 'ps1', ps1: 'ps1', bat: 'bat', dockerfile: 'dockerfile', md: 'md', markdown: 'md', svg: 'svg',
  ics: 'ics', vcf: 'vcf', srt: 'srt', text: 'txt', plaintext: 'txt', txt: 'txt',
};

export function codeFile(code: string, language?: string): { name: string; type: string; content: string } {
  const key = language?.trim().toLowerCase() ?? '';
  const extension = Object.hasOwn(EXTENSIONS, key) ? EXTENSIONS[key]! : 'txt';
  // Spreadsheet programs read a CSV as UTF-8 only when it says so at the start.
  const mark = extension === 'csv' || extension === 'tsv' ? '\ufeff' : '';
  return { name: `xroga-file.${extension}`, type: 'text/plain;charset=utf-8', content: `${mark}${code}\n` };
}
