# Workspace Batch 7 — every feature of the 20 repositories

Date: 2026-12-26. One row per feature. **264 rows: 231 built (143 of them this round), 0 not built, 33 cannot.**

**How the list was made.** Each repository was fetched again (file lists, at the commit beside its name) and its modules,
object types and screens were listed from them, then checked against this Batch's earlier reading. A feature is a module or
object family, not every setting or file: Odoo alone has 394 addons beside its country packages. Not every file was read.
No code was copied.

**What "built" means.** The ability is in Xroga's own code and reachable by Builder (and so by chat builds and the computer
agent's `build`), or by the chat's calculators. "app library" is `engines/appData.ts`, `appView.ts` and `blueprints.ts`,
packed as `./xroga-records.js`; "studio" is `engines/studio.ts` in `./xroga-design.js`. None of it has been tried with a live model.

| Repository | Built | Not built | Cannot |
|---|---|---|---|
| 122 dsh-verify | 10 | 0 | 3 |
| 123 Lighthouse | 11 | 0 | 3 |
| 124 Great Expectations | 12 | 0 | 2 |
| 125 Twenty | 14 | 0 | 3 |
| 126 Frappe CRM | 12 | 0 | 2 |
| 127 EspoCRM | 13 | 0 | 1 |
| 128 Chatwoot | 11 | 0 | 1 |
| 129 Plane | 11 | 0 | 1 |
| 130 OpenProject | 9 | 0 | 1 |
| 131 Taiga | 7 | 0 | 1 |
| 132 ERPNext | 23 | 0 | 2 |
| 133 Odoo | 21 | 0 | 2 |
| 134 Akaunting | 9 | 0 | 1 |
| 135 Bigcapital | 9 | 0 | 1 |
| 136 Cal.diy | 13 | 0 | 1 |
| 137 Medusa | 9 | 0 | 2 |
| 138 Saleor | 9 | 0 | 1 |
| 139 Vendure | 7 | 0 | 1 |
| 140 Kolibri | 9 | 0 | 3 |
| 141 Penpot | 12 | 0 | 1 |

## 122 dsh-verify (bb5c06a8, MIT)

| Feature | Outcome | Where, or why not |
|---|---|---|
| Spec of steps and checks written from the request | Built | programs.ts harness, loop.ts |
| Console, page and network errors | Built | browserCheck.ts |
| A run that checks nothing is not a pass | Built | checks.ts, site audit |
| Find controls by accessible name | Built | pageAudit.ts |
| Screenshot as evidence | Built | browserCheck.ts |
| Repair loop from the report | Built | loop.ts |
| Desktop and phone viewports | Built | browserCheck.ts |
| Visual baseline comparison | Built (this round) | comparePictures in xroga-testing, with boxes meant to change left out |
| Recording clicks into a spec | Built (this round) | record and replay in xroga-testing, by the names a person sees; no record button over Builder’s preview |
| Starter spec generation command (init, gen) | Built (this round) | starter(root) in xroga-testing |
| Firefox and WebKit engines | Cannot | the check runs in the person's own browser; others need a download |
| CI action and MCP server | Cannot | tools around its own runner; Builder runs without a server |
| Model leaderboard (arena) | Cannot | a benchmark of models, not a product ability |

## 123 Lighthouse (f4d6ae06, Apache-2.0)

| Feature | Outcome | Where, or why not |
|---|---|---|
| Names, labels, contrast, keyboard, tap size, headings | Built | pageAudit.ts |
| ARIA roles, states, hidden focus, required parents | Built | pageAudit.ts |
| Tables, lists, frames, duplicate ids, language, zoom | Built | pageAudit.ts, siteAudit.ts |
| Title, description, canonical, hreflang, robots, crawlable links, structured data | Built | siteAudit.ts |
| Unsized images, render-blocking scripts, page weight, unminified files | Built | siteAudit.ts |
| llms.txt, AI crawler rules, forms that declare tools (WebMCP) | Built | siteAudit.ts |
| HTTPS, security headers, paste prevention | Built | siteAudit.ts, pageAudit.ts |
| Not-measured is reported as not measured | Built | notChecked |
| Unused CSS and JavaScript, duplicated libraries | Built (this round) | site audit: unused inline style rules on pages without scripts, and a library loaded twice; unused JavaScript needs coverage from a driven browser and is not measured |
| Agent resource catalogue (ARD) schema | Built (this round) | checkCatalog in xroga-testing: the main rules of the draft, not signatures |
| Largest paint, layout shift, blocking and response time | Built (this round) | measureSpeed: the open page measures itself |
| Speed index, traces, throttled runs | Cannot | need a browser controlled from outside the page |
| Field data from real visitors | Cannot | belongs to Google's collection, not to the tool |
| Report viewer, tree map, plug-ins, command line | Cannot | tools around its own report |

## 124 Great Expectations (8af0e83b, Apache-2.0)

| Feature | Outcome | Where, or why not |
|---|---|---|
| Column presence, type, nulls, uniqueness | Built | checks.ts |
| Ranges, sets, patterns, lengths, dates, JSON, order | Built | checks.ts |
| Min, max, mean, median, stdev, sum, quantiles, z-scores, outliers | Built | checks.ts |
| Row and column counts, column order | Built | checks.ts |
| Comparisons between columns, compound uniqueness, sums across columns | Built | checks.ts |
| References to another table | Built | checks.ts |
| Distribution drift (chi-square, KS) | Built | compareTables |
| Suggested rules from data, sample of failing rows | Built | suggestChecks, checkTable |
| Known kinds of values (about 50) | Built | kinds.ts |
| Match a JSON schema per cell, strftime formats | Built (this round) | check_table: schema (common words; others are refused) and date format |
| KL divergence, Cramér's phi | Built (this round) | compare_tables reports both |
| Stored rule sets run on each import | Built | the app keeps its rules as data and runs them |
| Spark, Snowflake, BigQuery, SQL engines | Cannot | need the person's warehouse and credentials |
| Data docs site, checkpoints, actions, cloud service | Cannot | parts of its own platform; reports are shown in the app or answer |

## 125 Twenty (921a02c3, AGPL-3.0)

| Feature | Outcome | Where, or why not |
|---|---|---|
| Companies, people, opportunities, tasks, notes | Built (this round) | app library: crm |
| Own objects and fields defined by the person | Built (this round) | app library: definition; admin adds fields while using it |
| Table, board, calendar views with filters and sort | Built (this round) | app library |
| Saved views | Built (this round) | app library |
| Record page with timeline, notes, files | Built (this round) | app library |
| Roles with rights per object, own records only | Built (this round) | app library; appSql writes the database rules for them (never run against a real database) |
| Workflows: trigger, filter, action, form step | Built (this round) | rules and actions in the app library, xroga-flow |
| Dashboards with counts and charts | Built (this round) | app library: home and report |
| Import and export CSV | Built (this round) | app library |
| Global search, record merge, duplicates | Built (this round) | app library |
| Bulk actions | Built (this round) | app library |
| API over the records | Built | xroga-rest |
| Field-level rights per role beyond hiding | Built (this round) | app library: lock (see, not change) as well as hide; both hold on the screens, the shared database guards whole rows by role |
| Keyboard command menu, favourites | Built (this round) | app library: Ctrl+K menu, favourites, opened lately |
| Email and calendar sync, call recording | Cannot | need the person's connected account |
| AI agents inside the CRM | Cannot | Builder apps use the person's own model key (ai-features skill) |
| Its app marketplace, billing, multi-workspace hosting | Cannot | parts of its hosted service |

## 126 Frappe CRM (033a9e2f, AGPL-3.0)

| Feature | Outcome | Where, or why not |
|---|---|---|
| Leads with statuses and sources | Built (this round) | app library: crm |
| Lead to contact and deal | Built (this round) | action Convert |
| Organisations, contacts, deals, products, lost reason | Built (this round) | app library: crm |
| Tasks, notes, call log | Built (this round) | app library: activities, calls |
| Kanban, list, saved views, dashboard | Built (this round) | app library |
| Service levels and promised answer times | Built | dueBy, answerTimes |
| Assignment in turn, holiday lists, territory rules | Built | shareWork, workCalendar, rules |
| Booking page with hosts | Built | booking.ts, app library: booking |
| Forecast by month | Built | forecast |
| Lead form sync from Facebook | Built (this round) | inbound ?from=facebook; server function (engines/server.ts); deployed by the person with their own keys; tried against stand-ins only |
| Enrichment runs over domains | Built (this round) | lookup, up to 25 public sites; server function (engines/server.ts); deployed by the person with their own keys; tried against stand-ins only |
| Twilio calling and WhatsApp | Built (this round) | send channel call or whatsapp; server function (engines/server.ts); deployed by the person with their own keys; tried against stand-ins only |
| Exotel calling | Cannot | another telephone account; not written |
| ERPNext product sync | Cannot | needs that system; data-pipelines covers syncing |

## 127 EspoCRM (8b1a63d6, AGPL-3.0)

| Feature | Outcome | Where, or why not |
|---|---|---|
| Accounts, contacts, leads, opportunities, cases | Built (this round) | app library: crm and helpdesk |
| Meetings, calls, tasks, calendar | Built (this round) | app library |
| Campaigns and lead counts | Built (this round) | app library: campaigns |
| Knowledge base articles and categories | Built (this round) | app library: helpdesk articles |
| Roles: own, team, all | Built (this round) | app library own/all; createAccess for teams in custom apps |
| Duplicate check, merge, stream and history, kanban | Built (this round) | app library |
| Custom entities and fields | Built (this round) | definition, add a field |
| Formulas, working-time calendar, numbering | Built | formula.ts, workCalendar, nextNumber |
| Lead capture form | Built | portal or public role |
| Target lists and mass email | Built (this round) | app library: chosen rows opened in the person’s own mail; no queue, the app sends nothing |
| Email inbox, filters, templates, PDF templates editor | Built (this round) | incoming mail becomes tickets or leads with the app’s filters; letters can be sent; print layout per kind; server function (engines/server.ts); deployed by the person with their own keys; tried against stand-ins only |
| Portal where a customer signs in and sees own records | Built (this round) | app library: a role with signup and see own (device accounts; with Supabase an admin approves each new account) |
| Sign in with Google, GitHub, Microsoft and others, or an emailed link | Built (this round) | signIn option of createApp; turned on in the person’s Supabase; not tried live |
| LDAP, own OAuth server, codes by phone | Cannot | need the person’s identity or telephone provider |

## 128 Chatwoot (611e861c, MIT)

| Feature | Outcome | Where, or why not |
|---|---|---|
| Conversations as tickets with states, priority, team, assignee | Built (this round) | app library: helpdesk |
| Canned responses | Built (this round) | saved answers |
| Help centre with articles and categories | Built (this round) | app library: portal |
| Contacts, custom attributes, notes | Built (this round) | app library |
| Satisfaction rating and reports | Built (this round) | rating field, report view, surveyResult |
| Automatic assignment by skill and load | Built | shareWork |
| Answer-time measures, working hours | Built | answerTimes |
| Automation rules and macros | Built | matches, firedRules |
| Live chat widget on a website with typing and presence | Built (this round) | createChat in the app library on the person’s Supabase; not tried against a real project |
| Campaign messages to visitors, mentions with notifications | Built (this round) | app library: @name notices and watching; messages go out through the person’s own mail |
| WhatsApp, Facebook, Instagram, Telegram, email, SMS channels | Built (this round) | send and inbound with the person’s own accounts; server function (engines/server.ts); deployed by the person with their own keys; tried against stand-ins only |
| Agent bots and voice | Cannot | need the person's bot or telephony service |

## 129 Plane (6f140554, AGPL-3.0)

| Feature | Outcome | Where, or why not |
|---|---|---|
| Work items with states, priority, assignee, labels | Built (this round) | app library: projects (type, priority) |
| Cycles with points | Built (this round) | app library: cycles |
| Intake of requests | Built (this round) | app library: intake, Make it a task |
| Pages (wiki) | Built (this round) | app library: pages |
| Board, list, calendar, timeline layouts; saved views | Built (this round) | app library |
| Burndown and forecast, ordering by drag | Built | burndown, forecastFinish, rankBetween |
| Dependencies and schedule | Built | schedule |
| Shared text editing | Built | createSharedText |
| Free labels with colours, sub-items, stickies, favourites, recent | Built (this round) | app library: tags, tree view, favourites, recent (no stickies) |
| Modules and estimates as their own screens | Built (this round) | projects definition: modules, estimated hours |
| GitHub and Slack integration, webhooks | Built (this round) | notify: signed webhooks, Slack messages, GitHub issues; server function (engines/server.ts); deployed by the person with their own keys; tried against stand-ins only |
| Public publish of a board by their server, importers from Jira and others | Cannot | need their hosted service or the other account |

## 130 OpenProject (4a21f04b, GPL-3.0)

| Feature | Outcome | Where, or why not |
|---|---|---|
| Work packages, types, statuses | Built (this round) | app library: projects |
| Boards, calendar, timeline (Gantt) | Built (this round) | app library views |
| Time and cost entries, budgets | Built (this round) | time, expenses, xroga-books budget |
| Meetings, wiki | Built (this round) | activities, pages |
| Links between tasks, lags, working days, critical path, baselines | Built | schedule, comparePlans |
| Resource load and team planner | Built | workload |
| Earned value, reports | Built | earnedValue, report view |
| Drag bars on the Gantt to move dates | Built (this round) | app library: timeline bars and calendar entries drag; arrow keys too |
| Product backlog with sprints drag, documents module with versions | Built (this round) | app library: backlog column on the board, versioned long fields with restore |
| BIM models, repositories, external storages, LDAP, OIDC | Cannot | need their formats or the person's server |

## 131 Taiga (53733d6f, MPL-2.0)

| Feature | Outcome | Where, or why not |
|---|---|---|
| Epics, stories, tasks, issues | Built (this round) | app library: type field and links |
| Kanban and sprint board with points | Built (this round) | app library: board, cycles |
| Wiki, custom attributes, attachments, history, comments | Built (this round) | app library |
| Order between cards, own steps and roles, refused moves say why | Built | rankBetween, mayMove |
| Swimlanes, WIP limits on columns | Built (this round) | app library: lanes and stage limits |
| Project templates, voting, watching | Built (this round) | app library: duplicate with its children, vote, watch |
| Video conference link and webhooks | Built (this round) | Jitsi link button; notify function |
| Importers from other tools beyond CSV | Cannot | need the other account |

## 132 ERPNext (d5f4810f, GPL-3.0)

| Feature | Outcome | Where, or why not |
|---|---|---|
| Sales invoices, quotations, payments, credit notes | Built (this round) | app library: accounting |
| Purchase orders, supplier bills, expenses, vendors | Built (this round) | app library: inventory, accounting |
| Sales orders, delivery from stock | Built (this round) | app library: inventory |
| Stock items, batches, serial numbers, corrections | Built (this round) | app library: inventory |
| Work orders using parts | Built (this round) | app library: production |
| Quality checks | Built (this round) | app library: quality checks |
| Assets, maintenance, repairs | Built (this round) | app library: maintenance |
| Leads, opportunities, campaigns, contracts dates | Built (this round) | app library: crm; due date reminders |
| Projects, tasks, timesheets | Built (this round) | app library: projects |
| Support issues and warranty | Built (this round) | app library: helpdesk |
| Chart of accounts, journal entries that balance | Built (this round) | app library: accounting |
| Repeating invoices and bills | Built (this round) | app library: repeat |
| General ledger, trial balance, statements, period closing | Built | createBooks |
| Cost by first in, last in, average; landed cost; reorder; ageing | Built | stock.ts |
| Parts explosion, capacity planning, job cards | Built | explodeParts, planMachines |
| Bank statements and matching, dunning, budgets, revaluation, depreciation | Built | moneyFiles, matchBank, budget.ts |
| Price lists, offers, loyalty, point of sale, till closing | Built | orders.ts, till.ts |
| Payslips by entered rules, rotas, leave | Built | team.ts |
| Supplier quotes and scorecards, forecast, ratios, consolidation, tax by rate, commission | Built | buying.ts, figures.ts |
| Request for quotation to several suppliers as linked papers | Built (this round) | inventory definition: requests for quotation and supplier quotes |
| Delivery trips, shipment booking, putaway screens | Built (this round) | inventory definition: trips and warehouse transfers; booking a carrier needs the carrier’s service |
| Share register and transfers, cheque printing, bank guarantees | Built (this round) | accounting definition: share register, cheques (printed page), guarantees |
| Subcontracting orders | Built (this round) | inventory definition: materials sent leave stock |
| Country tax and e-invoice filing, regional reports | Cannot | law of each country; rates are entered by the person |
| Telephony, EDI code lists, bank clearance | Cannot | need the person's providers |

## 133 Odoo (dbaa4adb, LGPL-3.0; 394 non-country addons)

| Feature | Outcome | Where, or why not |
|---|---|---|
| CRM, contacts, sales, quotations | Built (this round) | app library: crm |
| Invoicing, accounting, expenses | Built (this round) | app library: accounting |
| Inventory, purchase, manufacturing | Built (this round) | app library: inventory |
| Website shop, coupons | Built (this round) | app library: shop |
| Employees, time off, attendance, recruitment, expense claims | Built (this round) | app library: hr |
| Project, timesheets, to-do | Built (this round) | app library: projects |
| Events and registrations | Built (this round) | app library: events |
| Maintenance, fleet, repairs | Built (this round) | app library: maintenance |
| Appointments and calendar | Built (this round) | app library: booking |
| Surveys | Built | xroga-forms; learning quizzes |
| eLearning courses and quizzes | Built (this round) | app library: learning |
| Product catalogue, barcodes, units | Built (this round) | app library, barcode, convertUnits |
| Taxes, payment terms, reconciliation rules | Built | invoiceTotals, paymentPlan, matchBank |
| Point of sale, loyalty, gift cards, price lists | Built | till.ts, orders.ts |
| Gamification, lead scoring, utm counting | Built | rewards.ts, learnChances, campaigns |
| Restaurant tables and bill split, lunch costs | Built | events.ts |
| Payment QR codes (SEPA, UPI and others) | Built | paymentCode |
| Discuss (internal chat), forum, blog, slides, website builder blocks | Built (this round) | team rooms with createChat, forum and ideas with the community definition; Builder writes blog, slides and pages itself |
| Point-of-sale screen | Built (this round) | app library: touch counter with receipt, change and group prices |
| Rental, sign, planning-by-drag screens | Built (this round) | app library: rental definition, signature field, draggable timeline |
| Mail marketing and SMS sending, online payment providers | Built (this round) | send to up to 100 receivers at a time; payment by Stripe only; server function (engines/server.ts); deployed by the person with their own keys; tried against stand-ins only |
| IoT boxes, receipt printers, scales | Cannot | hardware |
| About 270 country packages | Cannot | law and charts of accounts that change |

## 134 Akaunting (3ca1adde, BSL-1.1; no code used)

| Feature | Outcome | Where, or why not |
|---|---|---|
| Customers, vendors, items | Built (this round) | app library: accounting |
| Invoices, bills, payments, estimates, credit notes | Built (this round) | app library |
| Recurring invoices and expenses | Built (this round) | app library: repeat |
| Banking accounts, transactions, transfers | Built (this round) | accounts and journal; match_bank |
| Categories, reports, dashboard widgets | Built (this round) | report view, home |
| Multi currency, taxes, reconciliation | Built | books.ts, invoiceTotals, matchBank |
| Users, roles, several companies | Built | roles; teams-and-api-access |
| Client portal with online payment | Built (this round) | pay and pay-webhook with Stripe Checkout; server function (engines/server.ts); deployed by the person with their own keys; tried against stand-ins only |
| Email templates sent from the app | Built (this round) | send with Resend from the letter window; server function (engines/server.ts); deployed by the person with their own keys; tried against stand-ins only |
| Its app store modules | Cannot | sold by its makers |

## 135 Bigcapital (3d001746, AGPL-3.0)

| Feature | Outcome | Where, or why not |
|---|---|---|
| Sales estimates, invoices, receipts, payments, credit notes | Built (this round) | app library: accounting |
| Bills, vendor credits, expenses, vendors, items | Built (this round) | app library |
| Manual journals, chart of accounts, inventory adjustments | Built (this round) | app library |
| Trial balance, profit and loss, balance sheet, cash flow, ageing | Built | createBooks, agedDebts |
| Transaction locking, undo entries, cost methods, landed cost | Built | close, undo, stock.ts |
| Bank rules, matching, exclusion | Built | matchBank, matches |
| Audit log | Built | record history |
| Warehouse transfers and branches as screens | Built (this round) | inventory definition: warehouses and transfers |
| PDF template designer | Built (this round) | per kind: which fields, their order, heading, colour and closing words, with the letterhead; no free placing on the page |
| Plaid bank feeds, Stripe links, S3, their AI assistant | Cannot | need the person's accounts |

## 136 Cal.diy (f54cedca, MIT)

| Feature | Outcome | Where, or why not |
|---|---|---|
| Booking page with services, team, free times | Built (this round) | app library: booking |
| Time off | Built (this round) | app library: time off |
| No double booking, cancel | Built (this round) | app library; unique slot in the database |
| Schedules, exceptions, buffers, notice, limits, zones, DST | Built | freeTimes |
| Round robin, collective, weights | Built | pickPerson, freeTimes |
| Recurring series, calendar files in and out | Built | repeatTimes, calendarFile, readCalendar |
| Routing forms | Built | forms.ts |
| Seats, reschedule with history | Built | createBookings |
| Days a person is away are not offered or taken | Built (this round) | app library: booking.away |
| Embed widget, workflows with reminders | Built (this round) | xroga-widget embeds; a record with a date goes into the person’s calendar with a reminder; the app sends nothing itself |
| Signed webhooks, API keys, teams with sub-pages | Built (this round) | notify, api (keys kept as hashes), booking link per team member (#with=name); server function (engines/server.ts); deployed by the person with their own keys; tried against stand-ins only |
| Calendar subscription and video links | Built (this round) | calendar feed and a Jitsi link button (its host must sign in there) |
| Two-way calendar sync and about 100 app connectors | Cannot | need the person’s accounts |
| Paid bookings | Built (this round) | the service price is charged with Stripe; server function (engines/server.ts); deployed by the person with their own keys; tried against stand-ins only |

## 137 Medusa (3cc37a33, MIT)

| Feature | Outcome | Where, or why not |
|---|---|---|
| Products, orders, returns, customers | Built (this round) | app library: shop |
| Cart, checkout, discount codes, stock | Built (this round) | app library: store |
| Promotions with limits and stacking | Built | priceCart |
| Price lists by region and group | Built | priceFor |
| Fulfilment places, shipping options | Built | sendFrom, deliveryWays |
| Order states, part payments and refunds, exchanges | Built | createOrder, refundFor |
| Workflows with undo | Built | xroga-flow |
| Variants with option matrix in the ready shop | Built (this round) | shop definition: sizes and colours with own price and stock (no option matrix) |
| Sales channels, API keys, admin translations | Built (this round) | channel on each order with a chart; api keys; screen texts translated with words |
| Payment, tax, fulfilment, file and notification providers | Cannot | need the person's accounts |
| Its module framework, event buses, cache, CLI | Cannot | its own server infrastructure |

## 138 Saleor (30e96205, BSD-3-Clause)

| Feature | Outcome | Where, or why not |
|---|---|---|
| Catalogue, categories, orders, customers, staff roles | Built (this round) | app library: shop |
| Discount codes | Built (this round) | app library: coupons |
| Gift cards, preorders, vouchers, taxes, channels prices | Built | createCard, preorders, priceCart, priceFor |
| Warehouses and allocation, payment states | Built | sendFrom, createOrder |
| Checkout price and stock recheck | Built | checkBasket |
| GraphQL API | Built | xroga-graphql |
| Pages and navigation menus edited by staff, attributes, translations of catalogue | Built (this round) | shop definition: staff pages linked on the front, product translations, variants |
| Invoices generated from orders in the ready shop | Built (this round) | shop definition: Make the invoice |
| Webhooks from the server | Built (this round) | notify; server function (engines/server.ts); deployed by the person with their own keys; tried against stand-ins only |
| Payment and tax apps, plugins | Cannot | need outside services |

## 139 Vendure (d6871b65, GPL-3.0 or commercial)

| Feature | Outcome | Where, or why not |
|---|---|---|
| Products, collections, customers, orders, roles | Built (this round) | app library: shop |
| Variants and options, facets, search | Built | xroga-shop, xroga-search |
| Promotions, shipping methods, tax zones, stock movements | Built | priceCart, deliveryWays, stock.ts |
| Guest and saved basket joined, seller split | Built | joinBaskets, splitBySeller |
| Order states with refusals | Built | mayMove, createOrder |
| Customer groups and channels as screens | Built (this round) | shop definition: customer groups with a percent off at the counter; sales channels are not built |
| Asset server with image sizes | Built (this round) | a small copy of each picture is kept for lists; no server of sizes |
| Its plug-in, job queue, email, admin UI and server options | Cannot | its own server; a built app is changed by Builder |

## 140 Kolibri (193de5bb, MIT)

| Feature | Outcome | Where, or why not |
|---|---|---|
| Courses, lessons, quizzes, results | Built (this round) | app library: learning |
| Teacher and learner roles | Built (this round) | app library |
| Mastery, progress, class report, attendance | Built | learn.ts |
| Question files (QTI, GIFT, Aiken) | Built | readQuiz |
| Offline work, resumable transfers, storage limits | Built | offline.ts |
| Badges and streaks | Built | rewards.ts |
| Viewers for video, audio, PDF, slides | Built | xroga-media, xroga-documents |
| EPUB reader, bookmarks, learner groups with assigned lessons | Built (this round) | app library: EPUB reader that keeps the chapter, groups and assignments, favourites |
| Perseus exercises | Built (this round) | own exercises in the ready course app: one or several choices, ordering, matching, numbers, written answers, and import of GIFT, Aiken and QTI; Perseus’s graphing and other widgets are not copied |
| H5P and HTML5 app players | Cannot | run foreign programs; Builder's sealed frame does not |
| Finding and syncing nearby devices, server install | Cannot | a web page may not |
| Its content library | Cannot | each item has its own licence |

## 141 Penpot (7d269efb, MPL-2.0)

| Feature | Outcome | Where, or why not |
|---|---|---|
| Canvas with boards, shapes, text, pictures; drag, resize, snap | Built (this round) | studio (xroga-design createStudio) |
| Layers list, lock, hide, copy, group, undo and redo | Built (this round) | studio |
| Boolean shapes | Built (this round) | studio |
| Clickable prototype with links | Built (this round) | studio Play |
| SVG, CSS and project files out and in | Built (this round) | studio |
| Auto layout (flex, grid), pins, components, tokens, themes | Built | design.ts |
| Gradients, shadows, blur, masks, corners | Built | design.ts |
| Vector path editing | Built | shapes.ts, and the studio pen and point dragging |
| Version history by undo and saved files | Built | createDesign |
| Pen drawing, point editing on canvas, colour and text panels for gradients, shadows and tokens | Built (this round) | studio: pen, draggable points, gradient, shadow and shared colour controls |
| Comments pinned on the canvas, guides, rulers | Built (this round) | studio |
| Live pointers of other people | Built (this round) | createPointers on the person’s Supabase (studio option live); not tried against a real project |
| Their team libraries, plug-in system, exporter and render services | Cannot | their own servers |
