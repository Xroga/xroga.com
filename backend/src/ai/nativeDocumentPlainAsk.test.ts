import assert from 'node:assert/strict';
import { test } from 'node:test';
import { requestedNativeDocumentFormat } from './nativeDocumentDownload.js';

test('everyday file requests produce the file', () => {
  for (const [prompt, format] of [
    ['make me an excel file of a monthly home budget', 'xlsx'],
    ['can you give me this as a google sheet', 'xlsx'],
    ['I need a spreadsheet file for my inventory', 'xlsx'],
    ['send me a pdf of a packing list', 'pdf'],
    ['please create me a word document about our bakery', 'docx'],
    ['make me a powerpoint about volcanoes', 'pptx'],
  ]) assert.equal(requestedNativeDocumentFormat(prompt!), format, prompt);
});

test('questions, software work, refusals and ordinary words do not create files', () => {
  for (const prompt of [
    'how do I make an excel file?', 'build me a pdf viewer', 'create an app that exports excel files', 'make me a spreadsheet formula',
    'give me a word that rhymes with orange', 'make me a pdf, but do not create a file', 'create a PDF report or an Excel spreadsheet',
    'what is in this pdf?', 'summarize this pdf',
  ]) assert.equal(requestedNativeDocumentFormat(prompt), undefined, prompt);
});
