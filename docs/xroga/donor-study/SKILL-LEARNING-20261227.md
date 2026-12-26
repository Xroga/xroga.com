# Skill learning: what was read and what was taken

Cloned on 2026-12-27 into a temporary folder: AgentScope, Qwen-Agent, Phero, Memento-Skills (Apache-2.0), GBase, Hermes Agent, A-Evolve and ECNU AutoSkill.
Only methods were taken; no code from them is in this repository. The licences of Hermes Agent, A-Evolve and AutoSkill were not verified as allowing reuse.

- Memento-Skills: learn from real use and replace a skill that failed (`core/skill/evolution/engine.py`).
- GBase and Memento-Skills rollback: what is replaced is kept, not deleted.

Xroga's form: `backend/src/ai/learnedSkills.ts`. The builder's own reply may name one habit, so there is no extra model call.
It is a note with `source = 'suggested'`, visible and removable in Settings, Memory. A replaced note is archived.
Nothing is learned when a page, file or looked-up text was part of the request.

Not done: learning from ordinary chat or computer work, and scoring whether a learned habit helped.
