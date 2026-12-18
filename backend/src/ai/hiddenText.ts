/**
 * Characters a person cannot see but a model reads, used to hide instructions inside outside text
 * (the idea is from github-mcp-server, MIT). Joiners that ordinary Urdu, Persian, Indic text and emoji
 * need (U+200C, U+200D) and direction marks are kept.
 */
const HIDDEN = /(?<!\u{1F3F4}[\u{E0020}-\u{E007F}]{0,8})[\u{E0001}\u{E0020}-\u{E007F}]|[​⁠-⁤‪-‮⁦-⁩᠎﻿]/gu;

export const withoutHiddenText = (text: string): string => text.replace(HIDDEN, '');
