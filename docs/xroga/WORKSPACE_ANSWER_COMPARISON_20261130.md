# Answer comparison with ChatGPT (30 November 2026)

Thirty prompts were sent to the live Workspace (API and website of commit `fe04ebef4`, later `2041bfad0`)
in one signed-in chat, and the owner's signed-in ChatGPT was asked a subset (its tab stopped responding
under the long image-heavy chat, so about twelve prompts were compared directly). Figures are read from the
rendered page. Timings taken while a browser tab was in the background are inflated and are not used.

## What ChatGPT did that Xroga did not

| Area | ChatGPT | Xroga then | Action |
| --- | --- | --- | --- |
| Design, planning, money questions | 2,500 to 11,800 characters, many headings and tables | 2,000 to 3,500 characters | Complex requests now ask for the complete professional answer |
| Searched answers | Title, numbered sections, option cards, tables | Unmarked paragraphs with bold openings | Searched answers now require title, sections, lists, flow |
| Messages to send | "Writing" card in normal type | Monospace "Plain text" block | Writing card |
| Drawing a system | Layered boxes | Text only | "Draw" and architecture requests use a diagram |
| Local context | Used the person's country and currency | Often assumed United States | Open: the Workspace sends no locale |
| Product pictures, charts inside long answers | Yes | Charts only when asked | Open |
| Simple sums | A few seconds | About 14 seconds | Open: planning and answer are two model calls |

## Where Xroga already matched or did better

Short questions stayed short. Charts and the loan calculator were interactive. Spreadsheet requests gave a
file with working formulas. The 2026 World Cup answer was current, where ChatGPT gave the 2022 result.
Hindi, Urdu and mixed-language prompts were answered in kind.
