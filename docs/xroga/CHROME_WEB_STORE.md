# Chrome Web Store submission: Xroga Browser Automation 0.3.0

Upload file: `C:\xr-extension-store\xroga-browser-extension-0.3.0.zip` (built without a `key`, as the store requires).

## Only you can do these
1. Register a developer account at https://chrome.google.com/webstore/devconsole (one-time 5 US dollar fee, accept the developer agreement).
2. Privacy page for the listing: https://xroga.com/privacy/extension (live after the next web release).
3. Upload the zip, paste the text below, add screenshots (1280x800), submit.
4. After upload the store shows the item's **ID**. It will differ from the test ID `ogebkgkppocnjeojdbkiokcpeaenonop`. Set `XROGA_LOCAL_BROWSER_DEVICE_EXTENSION_ID` on the API to the store ID (and the public key from the store's Package tab for future test builds), or signed-in use will be refused.

## Listing
**Name:** Xroga Browser Automation
**Category:** Productivity > Workflow and planning
**Short description:** Use Xroga to work in your own Chrome tabs, with live actions and approval controls.

**Detailed description:**
Tell Xroga what you need and it does the work in your own Chrome tabs: research and compare, fill forms, collect data into tables and files, work through dashboards and admin panels, and report what it did with links.

- Works on the sites you are already signed in to.
- Shows each action as it happens. Stop at any time.
- Asks before it acts when you choose approval mode. Sending, publishing, deleting and payments ask first.
- Password, card and one-time-code fields are masked from the model.
- Uses your Xroga account.

**Single purpose:** Carry out the browser tasks the user asks for, in the user's own tabs.

## Permission reasons
| Permission | Why |
| --- | --- |
| debugger | Click, type, scroll and take screenshots in the tab the task is working on, as a person would. |
| tabs, tabGroups | Open, group and switch the tabs a task uses. |
| sidePanel | The chat panel where tasks are given and followed. |
| storage, unlimitedStorage | Conversations, attachments, run checkpoints and downloaded on-device models stay on the device. |
| webNavigation | Know when a page has finished loading before the next action. |
| alarms | Keep a long task running and resume it after Chrome suspends the worker. |
| offscreen | Read documents, images and audio on the device. |
| contextMenus | Send a selection or page to Xroga from the right-click menu. |
| scripting | Read the page the task is on. |
| downloads | Save the files a task produces and report where they are. |
| notifications, downloads.open, history, bookmarks (optional) | Asked only when the user turns on a task that needs them. |
| Host access `https://*/*` | The user can ask for a task on any website, so the sites cannot be listed in advance. |

**Remote code:** none. All scripts and WebAssembly are in the package. Model weights downloaded from huggingface.co are data used on the device.

## Privacy form
Collected: authentication information (Xroga device credential), website content (what the agent reads for a task), user activity (actions taken for a task). Used only to provide the feature. Not sold. Not used for credit or lending. Not transferred except to provide the service.

## Privacy text to publish
Xroga Browser Automation works in your own browser on the tasks you give it.

**What is sent to Xroga:** your request, the page content needed for the task (password, card and one-time-code fields masked), the results of its steps and the model messages for the task, so that it can be carried out. When an answer links to a website, the panel asks xroga.com for that site's logo, sending the site's domain name.

**What stays on your device:** conversations, attachments, run checkpoints and a browser-only sign-in credential. The server keeps a digest of that credential, with an expiry, and you can revoke it with Sign out.

**What we do not do:** the extension sends no analytics, does not sell data and does not use it for advertising or lending.

**Your control:** stop a task at any time, sign out in the panel, or remove the extension to delete what it kept on your device.

**Contact:** hello@xroga.com

Check this text against your own data retention and processing terms before publishing it.
