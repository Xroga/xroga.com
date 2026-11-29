'use client';

import React, { useState, type ReactElement, type ReactNode } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';

type WithChildren = { children?: ReactNode };

/** The visible words of a rendered cell. */
export function cellText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(cellText).join('');
  if (React.isValidElement<WithChildren>(node)) return cellText(node.props.children);
  return '';
}

/** A cell's number when the cell is a figure ("Rs 1,200", "45%", "-3.5"), so numbers sort as numbers. */
export function cellNumber(text: string): number | undefined {
  const match = /-?\d[\d,]*(?:\.\d+)?/.exec(text);
  const rest = match ? text.replace(match[0], '').replace(/\b(?:rs|pkr|usd|inr|aed|eur|gbp|k|m|bn|lakh|crore|kb|mb|gb|tb|kg|g|km|w|kw|hrs?|mins?|days?|years?)\b|[\s$€£₹%.()+~≈/-]/gi, '') : '';
  if (!match || rest) return undefined;
  const value = Number(match[0].replace(/,/g, ''));
  return Number.isFinite(value) ? value : undefined;
}

export function compareCells(a: string, b: string): number {
  const x = cellNumber(a), y = cellNumber(b);
  if (x !== undefined && y !== undefined) return x - y;
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

const elements = (node: ReactNode) => React.Children.toArray(node).filter(React.isValidElement) as ReactElement<WithChildren>[];

/** An answer table whose header cells sort its rows; the written order returns on the third press. */
export function SortableAnswerTable({ children, header }: { children: ReactNode; header?: (cell: ReactNode) => ReactNode }) {
  const [sort, setSort] = useState<{ column: number; direction: 1 | -1 }>();
  const [head, body, ...rest] = elements(children);
  const rows = body ? elements(body.props.children) : [];
  if (!head || !body || rows.length < 2) return <table className="w-full text-[13px] sm:text-[14px]">{children}</table>;
  const headerRow = elements(head.props.children)[0];
  const headers = headerRow ? elements(headerRow.props.children) : [];
  const press = (column: number) => setSort(current => current?.column !== column ? { column, direction: 1 }
    : current.direction === 1 ? { column, direction: -1 } : undefined);
  const sortedRows = sort ? [...rows].sort((a, b) => sort.direction * compareCells(
    cellText(elements(a.props.children)[sort.column]), cellText(elements(b.props.children)[sort.column]))) : rows;
  const newHead = headerRow ? React.cloneElement(head, {}, React.cloneElement(headerRow, {}, headers.map((cell, column) =>
    React.cloneElement(cell, { key: column }, <button type="button" className="xv-sort" onClick={() => press(column)}
      aria-label={'Sort by ' + cellText(cell.props.children).replace(/^\{[^}]*\}\s*/, '')}>
      {header ? header(cell.props.children) : cell.props.children}
      {sort?.column === column ? sort.direction === 1 ? <ArrowUp size={12} aria-hidden="true" /> : <ArrowDown size={12} aria-hidden="true" /> : null}
    </button>)))) : head;
  return <table className="w-full text-[13px] sm:text-[14px]">{newHead}{React.cloneElement(body, {}, sortedRows)}{rest}</table>;
}
