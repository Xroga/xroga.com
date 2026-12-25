'use client';

import { readTest, testRows } from '@/lib/experiment';

const share = (value: number, signed = false) => `${signed && value > 0 ? '+' : ''}${(value * 100).toFixed(Math.abs(value) < 0.1 ? 2 : 1)}%`;
const SAID = { first: 'Compared with this', better: 'Better', worse: 'Worse', 'no clear difference': 'No clear difference', 'too early': 'Too few people yet' } as const;

/** The counted result of a test between versions, written in an answer as an abtest block. */
export default function TestCard({ code }: { code: string }) {
  const rows = testRows(code);
  if (!rows) return <ul className="xv-plain-block">{code.split(/\r?\n/).filter((line) => line.trim()).map((line, i) => <li key={i} dir="auto">{line.replace(/\s*\|\s*/g, ' · ')}</li>)}</ul>;
  const { versions, perVersion } = readTest(rows);
  return <figure className="xv-block" aria-label="Test result" style={{ overflowX: 'auto' }}>
    <table><thead><tr><th>Version</th><th>People</th><th>Did it</th><th>Rate</th><th>Change</th><th>Likely between</th><th>Result</th></tr></thead>
      <tbody>{versions.map((one, i) => <tr key={i}>
        <td dir="auto">{one.name}</td><td>{one.people.toLocaleString()}</td><td>{one.hits.toLocaleString()}</td><td>{share(one.rate)}</td>
        <td>{one.change === undefined ? '' : share(one.change, true)}</td><td>{one.low === undefined ? '' : `${share(one.low, true)} to ${share(one.high!, true)}`}</td>
        <td><strong>{SAID[one.verdict]}</strong>{one.better === undefined || one.verdict === 'too early' ? '' : `, ${Math.min(99.9, Math.max(0.1, one.better * 100)).toFixed(1)}% chance it beats the first`}</td>
      </tr>)}</tbody></table>
    {perVersion ? <figcaption>About {perVersion.toLocaleString()} people for each version would settle a difference of this size.</figcaption> : null}
  </figure>;
}
