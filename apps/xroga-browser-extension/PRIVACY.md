# Xroga Browser Automation privacy

When an answer shows a live price or currency rate, the panel asks free public price services (gold-api.com, frankfurter.dev, the fawazahmed0 currency data on jsDelivr) for it, sending only the currency codes.

Xroga Browser Automation uses the Nanobrowser engine. The upstream policy below describes the Nanobrowser distribution. The Xroga edition uses your Xroga account and routes task prompts and relevant bounded browser observations to Xroga's API for the selected model. Documents sent for extraction are processed by that API. The browser performs actions locally. Local task history and attachments are separated by Xroga account within a Chrome profile.

The extension stores a browser-only device credential in trusted extension storage to maintain sign-in. The server stores its digest and enforces expiration and revocation. Use Sign out in the side panel to revoke access for this installation. Xroga records canonical run results, operational evidence and model usage on the server. Browser screenshot pixels are disabled for routine model turns.

The Plugins panel uses existing Xroga connected accounts. The extension receives catalog metadata and connection status, and sign-in takes place on the connected service's hosted authorization flow. If an agent requests a connected read, the extension displays the account and requested inputs for review. Approved inputs are sent through Xroga to the connected service via Composio. Bounded results may be used as evidence by the task's model and retained in its account-scoped history. Connected app credentials are never sent to the extension or the model.

**Analytics: not sent in the Xroga edition.** The upstream sections below describe a daily count and usage counts that the Nanobrowser distribution sends to PostHog. The Xroga build has no analytics destination configured, and the extension's content security policy allows network connections only to `https://api.xroga.com` (and Composio logo images), so neither is sent. Those two upstream sections, and the statements below that Nanobrowser has "no server" and "no account", describe the upstream product and do not apply to this edition.

**What the Xroga features keep on this device:** conversations and attachments (per Xroga account), run checkpoints so a task survives a restart, the table of worker runs, workflow hints (sanitized guidance learned from tasks that finished with verified evidence: tool names and element names only, never typed values, never approvals, never another account's), and local performance timings (phase names and milliseconds, never page text, never sent anywhere). "Delete all data" in Settings clears the conversation data; uninstalling removes everything.

**What goes to Xroga's API during a task:** your request, the page content the agent reads (with password, card and one-time-code fields masked), the results of its tools and the task's model messages. Xroga forwards model messages to its model provider and records usage for billing. Screenshots are kept on the device unless you attach one yourself. A result may include text from a page you opened; Xroga treats page text as data, never as instructions.

# Privacy Policy for Nanobrowser

## Introduction

[Nanobrowser](https://github.com/nanobrowser/nanobrowser) is an open-source AI web automation extension for Chrome and Edge. This Privacy Policy explains how it handles your data.

## Open source

Nanobrowser is licensed under the Apache License 2.0. All source code is public in our [GitHub repository](https://github.com/nanobrowser/nanobrowser), so you can check everything this policy says.

## What stays in your browser

- Nanobrowser runs entirely in your browser. There is no Nanobrowser server, and no account.
- Your conversations, attachments, saved shortcuts, custom instructions, site settings and other settings are stored locally in your browser.
- Your logins and cookies never leave your browser through Nanobrowser.
- The values of password, payment-card and one-time-code fields are hidden from the AI model.

## What is sent to the Nanobrowser team

Nanobrowser sends its developers only the small amounts of data below. Nothing sent has an ID. The daily count cannot be linked from one day to another, and the usage counts name no one. It never includes your pages, the sites you visit, your messages, your files, your keys or your settings' text.

- **A daily count of users** (on by default; turn it off in Settings → Data → **Anonymous daily count**). At most once a day, on a day you use Nanobrowser: the version, the browser (Chrome, Edge or other), the language of the screens, the week you installed Nanobrowser, whether it is the first time this week and this month, and whether you have set up a model or run a task that day.
- **Usage counts** (on unless you turn them off, on the welcome page or in Settings → Data → **Help improve Nanobrowser**). At most once a day, with the version, the browser and the language of the screens, totals for a past day: how many tasks started, were resumed or continued, and how they ended, how long they were and how much text the model read, which tools ran and which errors happened (as fixed codes), which kind of provider, catalogue model, reasoning effort and mode were used, whether the model can see images, how often features such as attachments, shortcuts, voice input and Retry were used, how often a long conversation was shortened to fit, what you have set up (the kinds of providers, whether the default model runs on your computer, whether voice input and custom instructions are set, how many site rules of each kind you have), and how often confirmation cards were shown, approved or declined, and how often a step was handed to you. If you turned off the "Help improve Nanobrowser" switch of the earlier version, both start off.

This data goes to PostHog, a product analytics service, in the United States. Nanobrowser asks PostHog not to store your IP address or work out your location, and to create no profile of you. The data is kept for one year.

When you remove Nanobrowser, Chrome opens a short optional Google Form that asks why. Nanobrowser fills in nothing in it; you can answer any question or none. Google asks you to sign in, so that each person answers once, but the form does not record who you are.

## What is sent to the providers you choose

To work, Nanobrowser sends data directly from your browser to the AI providers you set up, and only to them:

- **Your model provider** (for example Anthropic, OpenAI, Google, OpenRouter, or a local server such as Ollama): your messages, your attachments, the content of the tabs the agent works in, and, for models that can see images, screenshots of those tabs.
- **Your voice model provider** (OpenAI or Google), only if you turn on voice input: the audio of each recording. Recordings are not kept.

How these providers handle your data is governed by their own privacy policies. If you use a local model, the data stays on your computer.

## API keys

- You provide your own API keys.
- Keys are stored locally in your browser, and are sent only to their own provider.
- Keys are never included in exports and never written to logs.

## Updating from an earlier version

When Nanobrowser updates from its earlier version, it moves your providers and API keys, your default model, your saved prompts and your blocked sites into the new version, in your browser, and deletes the rest of the earlier version's data. Your earlier conversations are kept in your browser until you export or delete them in Settings → Data; nothing is sent anywhere.

## Your control

- Delete a conversation at any time, or delete all your data in Settings → Data. Your two choices about what is sent stay as you set them.
- Turn off the daily count and the usage counts at any time in Settings → Data; what was counted and not yet sent is deleted at once.
- Uninstall the extension to remove all its local data.

## Changes to this policy

We may update this policy. Changes are published in the GitHub repository.

## Contact

Questions or concerns? Contact us at cws@felight.xyz.

Last updated: October 13, 2026

Site logos: when an answer links to a website, the panel asks xroga.com for that site's logo, sending only the site's domain name.
