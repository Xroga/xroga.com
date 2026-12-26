# Reading documents: OpenDataLoader PDF, CERMINE and OCRmyPDF (2026-12-26)

Asked for as free, processor-only alternatives to what MinerU and GROBID still cover better. Read at the source; nothing installed on Xroga's servers, no paid service, no GPU.

| Project | Read at | Licence | How it was used |
|---|---|---|---|
| opendataloader-project/opendataloader-pdf | 5396a1d (2026-12-23) | Apache-2.0 | Ideas; own code. The computer agent may run the original (Java 11+). |
| CeON/CERMINE | 6a253f2 (2018-02-04) | AGPL-3.0 | No code copied. Own heuristics; the computer agent may run the original jar as a separate program. |
| ocrmypdf/OCRmyPDF | 9391d9c (2026-12-26) | MPL-2.0 | Ideas; own code. The computer agent may run the original. |

Not every file of the three was read line by line: the parts that decide reading order, triage, content filtering, page selection for OCR and text plausibility were read, and the rest was surveyed by file and commit list.

## Built

| Ability | Taken from | Where |
|---|---|---|
| Scanned pages read on the person's device (Tesseract, Apache-2.0, WebAssembly), straightened, doubtful words dropped and said, cached so a page is read once | OCRmyPDF | `frontend/src/lib/papers/ocr.ts`, used by chat (`documents.ts`) and the PDF tools (`make.ts`) |
| Searchable PDF from a scan | OCRmyPDF | `make.ts` (`searchable`) |
| 100+ languages, chosen from the request and the browser | OCRmyPDF | `ocr.ts` |
| Two to four columns read one after the other, also where a column has a gap | OpenDataLoader (XY-cut) | `pdfLayout.ts` (server and browser) |
| Text too small to see or off the page is left out, so it cannot carry orders to the model | OpenDataLoader | `pdfLayout.ts` |
| JSON with each page's words, places, tables and document type | OpenDataLoader | `make.ts` (`json`) |
| Title, authors, affiliations, abstract, keywords; references taken apart; BibTeX and RIS | CERMINE | `paperStructure.ts` |
| Document type (scanned, research paper, financial report, form, slides) | own | `paperStructure.ts` |
| Built apps can read scans (`ocrPdf`) | own | `browserBuilder/paperHelper.ts` |

The OCR engine is served from the site (`/ocr/`, copied from the installed packages at build) under its own content rule. Only the data file of a language is downloaded, from the jsDelivr mirror, the first time it is needed.

## Not matched

- MinerU's and GROBID's trained models: formulas to LaTeX, very irregular tables, and references in unusual styles.
- CERMINE's trained classifiers. When authors on one line are separated only by space, the line is kept whole and not divided.
- PDF/A output, background removal and image optimisation of OCRmyPDF.
- Reading a scan needs a browser. A file read only by the server (no browser) is not recognised there.

## Checked

In Chromium with the site's content rules for the page and the reader: two arXiv papers (1706.03762, 1810.04805), the Federal Reserve's 2023 annual report, OCRmyPDF's own scan samples (straight, crooked, fax, French, mixed six pages), and Hindi and Urdu pages made into pictures for the test. Not checked: a signed-in conversation with the live model, or the deployed site.

Known from those runs: the older table finder also reports some figures and equations as tables.
