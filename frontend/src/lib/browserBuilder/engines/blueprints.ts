/**
 * Ready, whole definitions of the common business products, for createApp. Each is a start: `blueprint(name, changes)`
 * adds, replaces or (with null) takes away anything, so the finished app is the one the person asked for.
 */
import type { AppSpec, KindSpec } from './appData';

const person = (extra: KindSpec['fields'] = {}): KindSpec['fields'] => ({ name: 'text!', email: 'email', phone: 'phone', ...extra });

const BLUEPRINTS: Record<string, () => AppSpec> = {
  crm: () => ({
    name: 'Customers', about: 'Leads, contacts, companies and deals.',
    roles: { admin: { name: 'Admin', can: '*' }, sales: { name: 'Sales', can: { leads: 'see add edit', contacts: 'see add edit', companies: 'see add edit', deals: 'see add edit delete own', activities: 'all', quotes: 'see add edit', products: 'see', campaigns: 'see', calls: 'see add edit' } }, viewer: { name: 'Viewer', can: { contacts: 'see', companies: 'see', deals: 'see' } } },
    kinds: {
      leads: { icon: '🧲', fields: { name: 'text!', company: 'text', email: 'email', phone: 'phone', source: 'choice:Website|Referral|Call|Event|Advert|Other', campaign: 'link:campaigns', value: 'money', assigned: 'person', note: 'long' }, stage: { steps: ['New', 'Contacted', 'Qualified', 'Converted', 'Lost'] },
        actions: [{ label: 'Convert to contact and deal', when: { field: 'stage', test: 'not', value: 'Converted' }, set: { stage: 'Converted' }, make: { kind: 'deals', values: { title: '{name}: first deal', value: '{value}', assigned: '{assigned}' } } }] },
      contacts: { icon: '👤', fields: { ...person({ title: 'text', company: 'link:companies', tags: 'choices:Customer|Partner|Supplier|VIP' }), deals: 'count:deals.contact' } },
      companies: { icon: '🏢', fields: { name: 'text!*', website: 'url', industry: 'text', size: 'choice:1-10|11-50|51-250|250+', address: 'long', people: 'count:contacts.company', won: 'total:deals.value.company' } },
      deals: { icon: '💼', fields: { title: 'text!', company: 'link:companies', contact: 'link:contacts', value: 'money', chance: 'number', close: 'date', assigned: 'person', expected: 'formula:{value} * IF({chance} = "", 50, {chance}) / 100', lostReason: 'text' }, stage: { steps: ['Open', 'Proposal', 'Negotiation', 'Won', 'Lost'] } },
      quotes: { icon: '📄', title: 'number', fields: { number: 'text!*', company: 'link:companies', deal: 'link:deals', date: { type: 'date', value: '{today}' }, expires: 'date', items: { type: 'lines', columns: { product: 'link:products', what: 'text', qty: 'number!', price: 'money!' } }, total: 'sum:items.qty*price' }, stage: { steps: ['Draft', 'Sent', 'Won', 'Lost'] }, views: ['table', 'board'] },
      products: { icon: '📦', fields: { name: 'text!*', price: 'money', description: 'long' } },
      campaigns: { icon: '📣', fields: { name: 'text!', channel: 'choice:Email|Social|Event|Advert|Phone', start: 'date', end: 'date', budget: 'money', spent: 'money', leads: 'count:leads.campaign', note: 'long' }, end: 'end' },
      calls: { icon: '📞', title: 'subject', fields: { subject: 'text!', contact: 'link:contacts', direction: 'choice:Out|In', date: { type: 'date', value: '{today}' }, minutes: 'number', result: 'choice:Reached|No answer|Busy|Call back', note: 'long' } },
      activities: { icon: '🗓', fields: { subject: 'text!', type: 'choice:Call|Meeting|Email|Task', date: 'date!', time: 'time', contact: 'link:contacts', deal: 'link:deals', done: 'yes', note: 'long' }, views: ['table', 'calendar'] },
    },
    rules: [{ on: 'change', kind: 'deals', when: { field: 'stage', test: 'changed to', value: 'Won' }, notify: 'Deal won: {title}' }],
    home: [{ title: 'Open deals by stage', show: 'chart', kind: 'deals', field: 'value', by: 'stage' }, { title: 'Expected', show: 'total', kind: 'deals', field: 'expected', where: { field: 'stage', test: 'one of', value: ['Open', 'Proposal', 'Negotiation'] } }, { title: 'New leads', show: 'count', kind: 'leads', where: { field: 'stage', test: 'is', value: 'New' } }, { title: 'To do', show: 'list', kind: 'activities', where: { field: 'done', test: 'not', value: true } }],
    seed: { companies: [{ name: 'Example Traders', industry: 'Retail', size: '11-50' }], contacts: [{ name: 'Sam Example', company: '#1', email: 'sam@example.com', tags: ['Customer'] }], leads: [{ name: 'Priya Example', company: 'Northwind', source: 'Website', value: 1200 }], deals: [{ title: 'Yearly supply', company: '#1', contact: '#1', value: 5400, chance: 60, close: '{today+20}', stage: 'Proposal' }], activities: [{ subject: 'Call about the offer', type: 'Call', date: '{today+1}', contact: '#1', deal: '#1' }] },
  }),
  helpdesk: () => ({
    name: 'Help desk', about: 'Requests from customers, answered and followed to the end.',
    portal: { articles: 'articles', requests: 'tickets' },
    roles: { admin: { name: 'Admin', can: '*' }, agent: { name: 'Agent', can: { tickets: 'see add edit', customers: 'see add edit', answers: 'see add edit', articles: 'see add edit' } }, client: { name: 'Customer account', signup: true, can: { tickets: 'see add own', articles: 'see' } }, visitor: { name: 'Customer', public: true, can: { tickets: 'add', articles: 'see' } } },
    kinds: {
      tickets: { icon: '🎫', fields: { subject: 'text!', from: 'text', email: 'email!', message: 'long!', priority: { type: 'choice', choices: ['Low', 'Normal', 'High', 'Urgent'], value: 'Normal' }, team: 'choice:General|Billing|Technical', assigned: { type: 'person', value: '', hide: ['visitor'] }, opened: { type: 'date', value: '{today}', hide: ['visitor'] }, answer: { type: 'long', hide: ['visitor'] }, rating: { type: 'choice', choices: ['1', '2', '3', '4', '5'], hide: ['visitor'] } },
        stage: { steps: ['New', 'Open', 'Waiting', 'Solved', 'Closed'], moves: [['New', 'Open'], ['New', 'Solved'], ['Open', 'Waiting'], ['Open', 'Solved'], ['Waiting', 'Open'], ['Waiting', 'Solved'], ['Solved', 'Open'], ['Solved', 'Closed']] }, views: ['table', 'board'] },
      customers: { icon: '👤', fields: person({ company: 'text', note: 'long' }) },
      answers: { name: 'Saved answers', one: 'Saved answer', icon: '💬', fields: { title: 'text!', text: 'long!' } },
      articles: { name: 'Help articles', one: 'Article', icon: '📚', fields: { title: 'text!', category: 'choice:Start|Account|Payments|Problems', text: 'long!' } },
    },
    rules: [{ on: 'add', kind: 'tickets', when: { field: 'priority', test: 'is', value: 'Urgent' }, notify: 'Urgent request: {subject}' }],
    home: [{ title: 'By state', show: 'chart', kind: 'tickets', by: 'stage' }, { title: 'Waiting for us', show: 'list', kind: 'tickets', where: { field: 'stage', test: 'one of', value: ['New', 'Open'] } }, { title: 'By priority', show: 'chart', kind: 'tickets', by: 'priority' }],
    seed: { tickets: [{ subject: 'Cannot sign in', from: 'Alex', email: 'alex@example.com', message: 'The reset link does not arrive.', priority: 'High', team: 'Technical' }], articles: [{ title: 'How do I reset my password?', category: 'Account', text: 'Press “Forgot password” on the sign-in page and follow the link in the mail.' }], answers: [{ title: 'Password reset', text: 'Use the “Forgot password” link; the mail can take a few minutes.' }] },
  }),
  projects: () => ({
    name: 'Projects', about: 'Projects, tasks, cycles and time.',
    roles: { admin: { name: 'Admin', can: '*' }, member: { name: 'Member', can: { projects: 'see', cycles: 'see', tasks: 'see add edit', time: 'see add edit delete own', requests: 'see add edit', milestones: 'see', pages: 'see add edit', modules: 'see' } }, client: { name: 'Client', can: { projects: 'see', tasks: 'see' } } },
    kinds: {
      modules: { icon: '🧩', fields: { name: 'text!', project: 'link:projects', lead: 'person', tasks: 'count:tasks.module', points: 'total:tasks.points.module' } },
      projects: { icon: '📁', copy: ['tasks', 'milestones', 'pages'], fields: { name: 'text!*', about: 'long', start: 'date', end: 'date', lead: 'person', tasks: 'count:tasks.project', hours: 'total:tasks.hours.project' }, end: 'end' },
      cycles: { icon: '🔁', fields: { name: 'text!', project: 'link:projects', start: 'date!', end: 'date!', tasks: 'count:tasks.cycle', points: 'total:tasks.points.cycle' }, end: 'end' },
      tasks: { icon: '✅', vote: true, watch: true, fields: { title: 'text!', parent: { type: 'link:tasks', label: 'Part of' }, module: 'link:modules', labels: 'tags', estimate: { type: 'number', label: 'Estimated hours' }, project: 'link:projects!', cycle: 'link:cycles', type: 'choice:Feature|Bug|Chore|Epic', priority: 'choice:Low|Medium|High|Urgent', assigned: 'person', points: 'number', start: 'date', due: 'date', description: 'long', attachment: 'file', hours: 'total:time.hours.task' }, date: 'start', end: 'due', stage: { steps: ['Backlog', 'To do', 'Doing', 'Review', 'Done'], limits: { Doing: 6 } }, views: ['board', 'table', 'calendar', 'timeline', 'tree'] },
      requests: { name: 'Intake', one: 'Request', icon: '📨', fields: { title: 'text!', from: 'text', description: 'long', project: 'link:projects' }, stage: { steps: ['New', 'Accepted', 'Declined'] }, actions: [{ label: 'Make it a task', when: { all: [{ field: 'stage', test: 'is', value: 'New' }, { field: 'project', test: 'filled' }] }, set: { stage: 'Accepted' }, make: { kind: 'tasks', values: { title: '{title}', description: '{description}', project: '{project}' } } }] },
      milestones: { icon: '🚩', fields: { name: 'text!', project: 'link:projects', due: 'date!', reached: 'yes' } },
      pages: { name: 'Wiki', one: 'Page', icon: '📝', fields: { title: 'text!', project: 'link:projects', text: { type: 'long', versions: true } } },
      time: { name: 'Time', one: 'Time entry', icon: '⏱', fields: { task: 'link:tasks!', date: { type: 'date', required: true, value: '{today}' }, hours: 'number!', who: 'person', note: 'text' } },
    },
    home: [{ title: 'Tasks by state', show: 'chart', kind: 'tasks', by: 'stage' }, { title: 'Urgent and open', show: 'list', kind: 'tasks', where: { all: [{ field: 'priority', test: 'is', value: 'Urgent' }, { field: 'stage', test: 'not', value: 'Done' }] } }, { title: 'Hours', show: 'total', kind: 'time', field: 'hours' }],
    seed: { projects: [{ name: 'Website launch', start: '{today}', end: '{today+30}' }], cycles: [{ name: 'First fortnight', project: '#1', start: '{today}', end: '{today+13}' }], tasks: [{ title: 'Write the home page', project: '#1', cycle: '#1', type: 'Feature', priority: 'High', points: 3, start: '{today}', due: '{today+3}', stage: 'Doing' }, { title: 'Set up sign-in', project: '#1', cycle: '#1', type: 'Feature', priority: 'Urgent', points: 5, start: '{today+2}', due: '{today+8}', stage: 'To do' }] },
  }),
  accounting: () => ({
    name: 'Accounts', about: 'Invoices, bills, payments and the books.',
    roles: { admin: { name: 'Owner', can: '*' }, bookkeeper: { name: 'Bookkeeper', can: { customers: 'all', invoices: 'see add edit', payments: 'see add', bills: 'see add edit', accounts: 'see add edit', entries: 'see add', estimates: 'see add edit', creditNotes: 'see add', vendors: 'all', expenses: 'see add edit' } }, viewer: { name: 'Accountant (reads)', can: { customers: 'see', invoices: 'see', payments: 'see', bills: 'see', accounts: 'see', entries: 'see' } } },
    letters: [{ name: 'Send the invoice', kind: 'invoices', to: 'customer.email', subject: 'Invoice {number}', body: 'Hello {customer},\n\nInvoice {number} of {date} comes to {total}; {owed} is open, due {due}.\n\nThank you,\n{app}' }, { name: 'Payment reminder', kind: 'invoices', to: 'customer.email', subject: 'Reminder: invoice {number}', body: 'Hello {customer},\n\n{owed} of invoice {number} was due {due}. Please let us know when it will be paid.\n\n{app}' }],
    kinds: {
      shareholders: { icon: '🤝', fields: { name: 'text!*', email: 'email', received: 'total:shareMoves.shares.to', given: 'total:shareMoves.shares.from', held: 'formula:{received} - {given}' } },
      shareMoves: { name: 'Share register', one: 'Share entry', icon: '📜', title: 'note', fields: { date: { type: 'date', value: '{today}' }, from: 'link:shareholders', to: 'link:shareholders!', shares: 'number!', price: 'money', note: 'text!' } },
      cheques: { icon: '🖋', title: 'number', fields: { number: 'text!*', payee: 'text!', amount: 'money!', words: { type: 'text', label: 'Amount in words' }, date: { type: 'date', value: '{today}' } }, stage: { steps: ['Written', 'Given', 'Cashed', 'Stopped'] } },
      guarantees: { name: 'Bank guarantees', one: 'Guarantee', icon: '🏦', title: 'number', fields: { number: 'text!*', bank: 'text!', beneficiary: 'text!', amount: 'money!', from: 'date!', expires: 'date!', document: 'file' }, stage: { steps: ['Running', 'Released', 'Called'] } },
      invoices: { icon: '🧾', title: 'number', fields: { number: 'text!*', customer: 'link:customers!', date: { type: 'date', required: true, value: '{today}' }, due: 'date', items: { type: 'lines', columns: { what: 'text!', qty: 'number!', price: 'money!' } }, taxRate: { type: 'number', label: 'Tax %' }, net: 'sum:items.qty*price', tax: 'formula:ROUND({net} * IF({taxRate} = "", 0, {taxRate}) / 100, 2)', total: 'formula:{net} + {tax}', paid: 'total:payments.amount.invoice', credited: 'total:creditNotes.amount.invoice', owed: 'formula:{total} - {paid} - {credited}', repeats: 'choice:Weekly|Monthly|Yearly', next: { type: 'date', label: 'Next invoice on' } }, repeat: { field: 'repeats', date: 'next' }, stage: { steps: ['Draft', 'Sent', 'Paid', 'Cancelled'], moves: [['Draft', 'Sent'], ['Draft', 'Cancelled'], ['Sent', 'Paid'], ['Sent', 'Cancelled']] }, views: ['table', 'board', 'calendar'],
        actions: [{ label: 'Record a payment', when: { all: [{ field: 'stage', test: 'is', value: 'Sent' }, { field: 'owed', test: 'above', value: 0 }] }, make: { kind: 'payments', values: { invoice: '{id}', amount: '{owed}', date: '{today}', method: 'Bank' } } }] },
      customers: { icon: '👤', fields: person({ address: 'long', taxNumber: 'text', invoices: 'count:invoices.customer' }) },
      estimates: { icon: '📄', title: 'number', fields: { number: 'text!*', customer: 'link:customers!', date: { type: 'date', value: '{today}' }, expires: 'date', items: { type: 'lines', columns: { what: 'text!', qty: 'number!', price: 'money!' } }, total: 'sum:items.qty*price' }, stage: { steps: ['Draft', 'Sent', 'Accepted', 'Declined', 'Invoiced'] }, actions: [{ label: 'Make the invoice', when: { field: 'stage', test: 'is', value: 'Accepted' }, set: { stage: 'Invoiced' }, make: { kind: 'invoices', values: { number: 'INV-{number}', customer: '{customer}', items: '{items}', date: '{today}' } } }] },
      creditNotes: { name: 'Credit notes', one: 'Credit note', icon: '↩', title: 'number', fields: { number: 'text!*', invoice: 'link:invoices!', date: { type: 'date', value: '{today}' }, amount: 'money!', reason: 'text!' } },
      vendors: { icon: '🏭', fields: person({ address: 'long', taxNumber: 'text' }) },
      expenses: { icon: '💸', title: 'what', fields: { what: 'text!', date: { type: 'date', value: '{today}' }, amount: 'money!', vendor: 'link:vendors', category: 'choice:Office|Travel|Food|Software|Marketing|Other', receipt: 'file', repeats: 'choice:Weekly|Monthly|Yearly', next: 'date' }, repeat: { field: 'repeats', date: 'next' } },
      payments: { icon: '💳', fields: { invoice: 'link:invoices!', amount: 'money!', date: { type: 'date', required: true, value: '{today}' }, method: 'choice:Bank|Cash|Card|Online|Cheque' }, title: 'date' },
      bills: { icon: '📥', title: 'supplier', fields: { supplier: 'text!', date: 'date!', due: 'date', amount: 'money!', category: 'choice:Rent|Salaries|Goods|Utilities|Travel|Software|Other', receipt: 'file' }, stage: { steps: ['To pay', 'Paid'] }, views: ['table', 'board', 'calendar'] },
      accounts: { name: 'Chart of accounts', one: 'Account', icon: '📒', fields: { name: 'text!*', code: 'text*', type: 'choice:Asset|Liability|Equity|Income|Expense' } },
      entries: { name: 'Journal', one: 'Entry', icon: '✍', title: 'memo', fields: { memo: 'text!', date: { type: 'date', required: true, value: '{today}' }, lines: { type: 'lines', columns: { account: 'link:accounts!', debit: 'money', credit: 'money' } }, amount: 'sum:lines.debit' }, balance: ['lines', 'debit', 'credit'] },
    },
    home: [{ title: 'Owed to us', show: 'total', kind: 'invoices', field: 'owed', where: { field: 'stage', test: 'is', value: 'Sent' } }, { title: 'We owe', show: 'total', kind: 'bills', field: 'amount', where: { field: 'stage', test: 'is', value: 'To pay' } }, { title: 'Invoiced by month', show: 'chart', kind: 'invoices', field: 'total', by: 'date' }, { title: 'Spending', show: 'chart', kind: 'bills', field: 'amount', by: 'category' }],
    seed: { customers: [{ name: 'Example Traders', email: 'accounts@example.com' }], invoices: [{ number: 'INV-001', customer: '#1', date: '{today-10}', due: '{today+20}', taxRate: 0, items: [{ what: 'Design work', qty: 10, price: 45 }], stage: 'Sent' }], bills: [{ supplier: 'City Power', date: '{today-3}', due: '{today+10}', amount: 120, category: 'Utilities' }], accounts: [{ name: 'Bank', code: '1000', type: 'Asset' }, { name: 'Sales', code: '4000', type: 'Income' }] },
  }),
  inventory: () => ({
    name: 'Stock and orders', about: 'Products, suppliers, purchases, sales and production.',
    roles: { admin: { name: 'Manager', can: '*' }, warehouse: { name: 'Warehouse', can: { products: 'see edit', purchases: 'see edit', sales: 'see edit', suppliers: 'see', adjustments: 'see add', work: 'see edit', checks: 'see add edit', batches: 'see add edit' } }, sales: { name: 'Sales', can: { products: 'see', sales: 'see add edit', customers: 'all' } } },
    kinds: {
      warehouses: { icon: '🏬', fields: { name: 'text!*', address: 'long', branch: 'text', arriving: 'count:transfers.to' } },
      transfers: { icon: '🔀', title: 'number', fields: { number: 'text!*', from: 'link:warehouses!', to: 'link:warehouses!', date: { type: 'date', value: '{today}' }, items: { type: 'lines', columns: { product: 'link:products!', qty: 'number!' } }, note: 'long' }, stage: { steps: ['Planned', 'On the way', 'Received'], moves: [['Planned', 'On the way'], ['On the way', 'Received']] }, views: ['table', 'board'] },
      trips: { name: 'Delivery trips', one: 'Trip', icon: '🚚', title: 'number', fields: { number: 'text!*', driver: 'person', vehicle: 'text', date: { type: 'date', value: '{today}' }, stops: { type: 'lines', columns: { customer: 'link:customers!', address: 'text', parcels: 'number', delivered: 'yes' } } }, stage: { steps: ['Planned', 'Out', 'Done'] } },
      rfqs: { name: 'Requests for quotation', one: 'Request for quotation', icon: '📮', title: 'number', fields: { number: 'text!*', date: { type: 'date', value: '{today}' }, due: 'date', items: { type: 'lines', columns: { product: 'link:products!', qty: 'number!' } }, quotes: 'count:supplierQuotes.rfq' }, stage: { steps: ['Draft', 'Sent', 'Answered', 'Ordered'] } },
      supplierQuotes: { name: 'Supplier quotes', one: 'Supplier quote', icon: '📄', title: 'note', fields: { rfq: 'link:rfqs!', supplier: 'link:suppliers!', total: 'money!', days: { type: 'number', label: 'Delivery days' }, note: 'text!' } },
      subcontracts: { icon: '🏗', title: 'number', fields: { number: 'text!*', supplier: 'link:suppliers!', product: 'link:products!', qty: 'number!', sent: { type: 'lines', columns: { product: 'link:products!', qty: 'number!' } }, fee: 'money', due: 'date' }, stage: { steps: ['Ordered', 'Materials sent', 'Received'] }, actions: [{ label: 'Send the materials', when: { field: 'stage', test: 'is', value: 'Ordered' }, adjust: { lines: 'sent', link: 'product', quantity: 'qty', field: 'stock', by: -1 }, set: { stage: 'Materials sent' } }] },
      products: { icon: '📦', fields: { name: 'text!', sku: 'text*', barcode: 'text*', category: 'text', price: 'money', cost: 'money', stock: { type: 'number', value: 0 }, reorderAt: 'number', worth: 'formula:{stock} * IF({cost} = "", 0, {cost})' } },
      purchases: { icon: '🚚', title: 'number', fields: { number: 'text!*', supplier: 'link:suppliers!', date: { type: 'date', value: '{today}' }, items: { type: 'lines', columns: { product: 'link:products!', qty: 'number!', price: 'money' } }, total: 'sum:items.qty*price' }, stage: { steps: ['Draft', 'Ordered', 'Received'], moves: [['Draft', 'Ordered']] },
        actions: [{ label: 'Receive into stock', when: { field: 'stage', test: 'is', value: 'Ordered' }, adjust: { lines: 'items', link: 'product', quantity: 'qty', field: 'stock', by: 1 }, set: { stage: 'Received' } }] },
      sales: { name: 'Sales orders', one: 'Sales order', icon: '🛒', title: 'number', fields: { number: 'text!*', customer: 'link:customers!', date: { type: 'date', value: '{today}' }, items: { type: 'lines', columns: { product: 'link:products!', qty: 'number!', price: 'money!' } }, total: 'sum:items.qty*price' }, stage: { steps: ['Draft', 'Confirmed', 'Delivered', 'Cancelled'], moves: [['Draft', 'Confirmed'], ['Draft', 'Cancelled'], ['Confirmed', 'Cancelled']] },
        actions: [{ label: 'Deliver from stock', when: { field: 'stage', test: 'is', value: 'Confirmed' }, adjust: { lines: 'items', link: 'product', quantity: 'qty', field: 'stock', by: -1 }, set: { stage: 'Delivered' } }] },
      work: { name: 'Production', one: 'Work order', icon: '🏭', title: 'number', fields: { number: 'text!*', product: 'link:products!', qty: 'number!', parts: { type: 'lines', columns: { product: 'link:products!', qty: 'number!' } }, due: 'date' }, stage: { steps: ['Planned', 'In progress', 'Done'], moves: [['Planned', 'In progress']] },
        actions: [{ label: 'Use the parts', when: { field: 'stage', test: 'is', value: 'In progress' }, adjust: { lines: 'parts', link: 'product', quantity: 'qty', field: 'stock', by: -1 }, set: { stage: 'Done' }, make: { kind: 'adjustments', values: { product: '{product}', change: '{qty}', reason: 'Made in {number}' } } }] },
      adjustments: { name: 'Counts and corrections', one: 'Correction', icon: '🔧', title: 'reason', fields: { product: 'link:products!', change: 'number!', reason: 'text!', date: { type: 'date', value: '{today}' } } },
      suppliers: { icon: '🏭', fields: person({ address: 'long', leadDays: 'number', score: { type: 'choice', choices: ['A', 'B', 'C'] } }) },
      checks: { name: 'Quality checks', one: 'Quality check', icon: '🔍', title: 'what', fields: { what: 'text!', product: 'link:products', date: { type: 'date', value: '{today}' }, result: 'choice:Passed|Failed|To do', note: 'long', photo: 'file' } },
      batches: { name: 'Batches and serial numbers', one: 'Batch', icon: '🏷', title: 'number', fields: { number: 'text!*', product: 'link:products!', expires: 'date', qty: 'number', place: 'text' } },
      customers: { icon: '👤', fields: person({ address: 'long' }) },
    },
    home: [{ title: 'Stock value', show: 'total', kind: 'products', field: 'worth' }, { title: 'Units by category', show: 'chart', kind: 'products', field: 'stock', by: 'category' }, { title: 'To deliver', show: 'list', kind: 'sales', where: { field: 'stage', test: 'is', value: 'Confirmed' } }, { title: 'Arriving', show: 'list', kind: 'purchases', where: { field: 'stage', test: 'is', value: 'Ordered' } }],
    seed: { suppliers: [{ name: 'Example Supply', leadDays: 5 }], customers: [{ name: 'Corner Shop' }], products: [{ name: 'Green tea 100 g', sku: 'TEA-100', category: 'Tea', price: 4.5, cost: 2, stock: 40, reorderAt: 10 }, { name: 'Gift box', sku: 'BOX-1', category: 'Packing', price: 2, cost: 0.6, stock: 25, reorderAt: 20 }], purchases: [{ number: 'PO-1', supplier: '#1', items: [{ product: '#1', qty: 20, price: 2 }], stage: 'Ordered' }], sales: [{ number: 'SO-1', customer: '#1', items: [{ product: '#1', qty: 6, price: 4.5 }], stage: 'Confirmed' }] },
  }),
  shop: () => ({
    name: 'Shop', about: 'Order online; we will confirm it.',
    roles: { admin: { name: 'Owner', can: '*' }, staff: { name: 'Staff', can: { products: 'see edit', orders: 'see add edit', variants: 'see edit', sales: 'see add', customers: 'see add edit', customerGroups: 'see', invoices: 'see add', pages: 'see add edit' } }, visitor: { name: 'Customer', public: true, can: { products: 'see', orders: 'add', coupons: 'see', variants: 'see', pages: 'see' } } },
    store: { products: 'products', orders: 'orders', price: 'price', about: 'description', stock: 'stock', coupons: 'coupons', variants: { kind: 'variants', product: 'product', name: 'name', price: 'price', stock: 'stock' }, pages: 'pages' },
    till: { products: 'products', sales: 'sales', price: 'price', stock: 'stock', groups: { customers: 'customers', off: 'discount' } },
    kinds: {
      variants: { icon: '🎨', fields: { product: 'link:products!', name: 'text!', price: 'money', stock: { type: 'number', value: 10 } } },
      pages: { icon: '📄', fields: { title: 'text!', text: { type: 'long', versions: true } } },
      customerGroups: { name: 'Customer groups', one: 'Group', icon: '👥', fields: { name: 'text!*', discount: { type: 'number', label: 'Percent off' } } },
      customers: { icon: '👤', fields: person({ group: 'link:customerGroups' }) },
      sales: { name: 'Counter sales', one: 'Sale', icon: '🧾', title: 'date', fields: { date: { type: 'date', value: '{today}' }, method: 'choice:Cash|Card|Other', items: { type: 'lines', columns: { product: 'link:products!', qty: 'number!', price: 'money!' } }, total: 'sum:items.qty*price' } },
      invoices: { icon: '🧾', title: 'number', fields: { number: 'text!*', order: 'link:orders', name: 'text', date: { type: 'date', value: '{today}' }, items: { type: 'lines', columns: { product: 'link:products', qty: 'number!', price: 'money!' } }, total: 'sum:items.qty*price' } },
      products: { icon: '🛍', views: ['cards', 'table'], fields: { name: 'text!', price: 'money!', description: 'long', category: 'text', picture: 'file', stock: { type: 'number', value: 10 }, code: { type: 'text', label: 'Barcode or code' }, translations: { type: 'lines', columns: { language: 'text!', name: 'text', about: 'text' } } } },
      orders: { icon: '📦', title: 'name', fields: { name: 'text!', email: 'email!', phone: 'phone', address: 'long!', items: { type: 'lines', columns: { product: 'link:products!', variant: 'link:variants', qty: 'number!', price: 'money!' } }, coupon: { type: 'text', label: 'Discount code' }, channel: { type: 'choice', choices: ['Online', 'Phone', 'Marketplace', 'Wholesale'], value: 'Online' }, total: 'sum:items.qty*price', date: { type: 'date', value: '{today}' } }, stage: { steps: ['New', 'Paid', 'Sent', 'Done', 'Cancelled'], moves: [['New', 'Paid'], ['New', 'Cancelled'], ['Paid', 'Cancelled'], ['Sent', 'Done']] }, views: ['table', 'board'],
        actions: [{ label: 'Make the invoice', when: { field: 'stage', test: 'one of', value: ['Paid', 'Sent', 'Done'] }, make: { kind: 'invoices', values: { number: 'INV-{id}', order: '{id}', name: '{name}', items: '{items}', date: '{today}' } } }, { label: 'Take a return', when: { field: 'stage', test: 'one of', value: ['Sent', 'Done'] }, make: { kind: 'returns', values: { order: '{id}', reason: 'Returned', date: '{today}' } } }, { label: 'Send the parcel', when: { field: 'stage', test: 'is', value: 'Paid' }, adjust: { lines: 'items', link: 'product', quantity: 'qty', field: 'stock', by: -1 }, set: { stage: 'Sent' } }] },
      coupons: { name: 'Discount codes', one: 'Discount code', icon: '🏷', title: 'code', fields: { code: 'text!*', percent: 'number', amount: 'money', until: 'date' } },
      returns: { icon: '↩', title: 'reason', fields: { order: 'link:orders!', reason: 'text!', date: { type: 'date', value: '{today}' }, amount: 'money' }, stage: { steps: ['Asked', 'Received', 'Refunded', 'Refused'] } },
    },
    rules: [{ on: 'add', kind: 'orders', notify: 'New order from {name}' }],
    home: [{ title: 'New orders', show: 'list', kind: 'orders', where: { field: 'stage', test: 'is', value: 'New' } }, { title: 'Sales', show: 'total', kind: 'orders', field: 'total', where: { field: 'stage', test: 'one of', value: ['Paid', 'Sent', 'Done'] } }, { title: 'Sales by month', show: 'chart', kind: 'orders', field: 'total', by: 'date' }, { title: 'Sales by channel', show: 'chart', kind: 'orders', field: 'total', by: 'channel' }],
    seed: { coupons: [{ code: 'WELCOME10', percent: 10 }], products: [{ name: 'Olive soap', price: 6, description: 'Plain bar, 120 g.', category: 'Care', stock: 24 }, { name: 'Beeswax candle', price: 11, description: 'Burns about 30 hours.', category: 'Home', stock: 12 }] },
  }),
  booking: () => ({
    name: 'Bookings', about: 'Choose a service and a free time.',
    roles: { admin: { name: 'Owner', can: '*' }, staff: { name: 'Staff', can: { bookings: 'see add edit', services: 'see', people: 'see', timeOff: 'see add edit delete' } }, visitor: { name: 'Customer', public: true, can: { bookings: 'add', services: 'see', people: 'see', timeOff: 'see' } } },
    booking: { bookings: 'bookings', services: 'services', people: 'people', days: [1, 2, 3, 4, 5, 6], from: '09:00', to: '17:00', minutes: 30, away: 'timeOff' },
    kinds: {
      bookings: { icon: '📅', title: 'name', fields: { service: 'link:services!', with: 'link:people!', date: 'date!', time: 'time!', name: 'text!', phone: 'phone!', email: 'email', note: { type: 'text' }, paid: { type: 'choice', choices: ['No', 'Yes'], hide: ['visitor'] } }, stage: { steps: ['Booked', 'Arrived', 'Done', 'No show', 'Cancelled'] }, views: ['calendar', 'table', 'board'], noOverlap: { day: 'date', time: 'time', minutes: 'service.minutes', who: 'with', ignore: { field: 'stage', test: 'is', value: 'Cancelled' } } },
      // Customers' pages read these to offer only free times, so no reason is kept in them.
      timeOff: { name: 'Time off', one: 'Time off', icon: '🌴', title: 'with', fields: { with: 'link:people!', from: 'date!', to: 'date!' } },
      services: { icon: '✂', fields: { name: 'text!', minutes: 'number!', price: 'money' } },
      people: { name: 'Team', one: 'Team member', icon: '👤', fields: { name: 'text!', about: 'text' } },
    },
    home: [{ title: 'Coming', show: 'list', kind: 'bookings', where: { field: 'stage', test: 'is', value: 'Booked' } }, { title: 'By state', show: 'chart', kind: 'bookings', by: 'stage' }, { title: 'All bookings', show: 'count', kind: 'bookings' }],
    seed: { services: [{ name: 'Haircut', minutes: 30, price: 15 }, { name: 'Colour', minutes: 90, price: 55 }], people: [{ name: 'Noor' }, { name: 'Daniel' }] },
  }),
  learning: () => ({
    name: 'Courses', about: 'Lessons, quizzes and each learner’s progress.',
    roles: { admin: { name: 'Teacher', can: '*' }, student: { name: 'Student', signup: true, can: { courses: 'see', lessons: 'see', quizzes: 'see', results: 'see add own', groups: 'see', assignments: 'see' } } },
    learning: { quizzes: 'quizzes', results: 'results', lessons: 'lessons' },
    kinds: {
      groups: { icon: '👥', fields: { name: 'text!*', teacher: 'person', learners: { type: 'tags', label: 'Learners (names)' }, assigned: 'count:assignments.group' } },
      assignments: { icon: '📌', title: 'note', fields: { group: 'link:groups!', lesson: 'link:lessons', quiz: 'link:quizzes', note: 'text!', due: 'date' } },
      courses: { icon: '🎓', views: ['cards', 'table'], fields: { name: 'text!', about: 'long', level: 'choice:Beginner|Middle|Advanced', lessons: 'count:lessons.course' } },
      lessons: { icon: '📘', fields: { title: 'text!', course: 'link:courses!', order: 'number', text: 'long', video: 'url', file: 'file' } },
      quizzes: { name: 'Quizzes', one: 'Quiz', icon: '❓', fields: { title: 'text!', course: 'link:courses', questions: { type: 'lines', columns: { question: 'text!', type: 'choice:several|order|match|number|written', choices: { type: 'text', label: 'Choices, split by |' }, answer: 'text!' } } } },
      results: { icon: '🏅', title: 'student', fields: { student: 'text!', quiz: 'link:quizzes!', score: 'number', of: 'number', date: 'date', percent: 'formula:ROUND(100 * {score} / {of}, 0)' } },
    },
    home: [{ title: 'Courses', show: 'count', kind: 'courses' }, { title: 'Latest results', show: 'list', kind: 'results' }],
    seed: { courses: [{ name: 'Kitchen safety', level: 'Beginner' }], lessons: [{ title: 'Clean hands', course: '#1', order: 1, text: 'Wash for twenty seconds before touching food.' }], quizzes: [{ title: 'First check', course: '#1', questions: [{ question: 'How long should you wash your hands?', choices: '5 seconds|20 seconds|1 minute', answer: '20 seconds' }] }] },
  }),
  hr: () => ({
    name: 'Team', about: 'Staff, leave, hiring and equipment.',
    roles: { admin: { name: 'HR', can: '*' }, manager: { name: 'Manager', can: { staff: 'see', leave: 'see edit', candidates: 'see add edit', attendance: 'see add edit', claims: 'see edit' } }, employee: { name: 'Employee', can: { leave: 'see add own', claims: 'see add own', attendance: 'see add own' } } },
    kinds: {
      staff: { name: 'Staff', one: 'Staff member', icon: '👥', fields: person({ role: 'text', team: 'text', start: 'date', contract: 'file', daysAYear: { type: 'number', value: 24 }, taken: 'total:leave.counted.staff', left: 'formula:{daysAYear} - {taken}' }) },
      leave: { name: 'Leave', one: 'Leave request', icon: '🌴', title: 'reason', fields: { staff: 'link:staff', reason: 'text!', from: 'date!', to: 'date!', days: 'number!', kind: 'choice:Holiday|Sick|Unpaid|Other', counted: 'formula:IF({stage} = "Approved", {days}, 0)' }, date: 'from', end: 'to', stage: { steps: ['Asked', 'Approved', 'Refused'], moves: [['Asked', 'Approved', ['manager']], ['Asked', 'Refused', ['manager']]] }, views: ['table', 'calendar', 'board'] },
      candidates: { icon: '🧑‍💼', fields: person({ job: 'text!', cv: 'file', note: 'long' }), stage: { steps: ['Applied', 'Interview', 'Offer', 'Hired', 'Declined'] }, views: ['board', 'table'] },
      attendance: { name: 'Attendance', one: 'Day', icon: '🕘', title: 'date', fields: { staff: 'link:staff!', date: { type: 'date', value: '{today}' }, in: 'time', out: 'time', state: 'choice:Present|Remote|Sick|Absent|Holiday' } },
      claims: { name: 'Expense claims', one: 'Claim', icon: '🧾', title: 'what', fields: { staff: 'link:staff', what: 'text!', amount: 'money!', date: { type: 'date', value: '{today}' }, receipt: 'file' }, stage: { steps: ['Asked', 'Approved', 'Paid', 'Refused'], moves: [['Asked', 'Approved', ['manager']], ['Asked', 'Refused', ['manager']], ['Approved', 'Paid']] } },
      equipment: { icon: '💻', fields: { name: 'text!', serial: 'text*', holder: 'link:staff', given: 'date' } },
    },
    home: [{ title: 'Waiting for an answer', show: 'list', kind: 'leave', where: { field: 'stage', test: 'is', value: 'Asked' } }, { title: 'Hiring', show: 'chart', kind: 'candidates', by: 'stage' }, { title: 'Staff', show: 'count', kind: 'staff' }],
    seed: { staff: [{ name: 'Jordan Example', role: 'Designer', team: 'Product', start: '{today-200}' }], leave: [{ staff: '#1', reason: 'Family visit', from: '{today+14}', to: '{today+18}', days: 5, kind: 'Holiday' }] },
  }),
  events: () => ({
    name: 'Events', about: 'Programme, speakers and guests.',
    roles: { admin: { name: 'Organiser', can: '*' }, helper: { name: 'Helper', can: { talks: 'see', speakers: 'see', guests: 'see edit' } }, visitor: { name: 'Guest', public: true, can: { guests: 'add' } } },
    kinds: {
      talks: { name: 'Programme', one: 'Talk', icon: '🎤', fields: { title: 'text!', speaker: 'link:speakers', room: 'choice:Main hall|Room A|Room B', date: 'date!', time: 'time!', minutes: { type: 'number', value: 45 } }, views: ['table', 'calendar'], noOverlap: { day: 'date', time: 'time', minutes: 'minutes', who: 'room' } },
      speakers: { icon: '🧑', fields: person({ about: 'long', talks: 'count:talks.speaker' }) },
      guests: { icon: '🎟', fields: { name: 'text!', email: 'email!*', ticket: 'choice:Standard|Student|Speaker', table: { type: 'number', hide: ['visitor'] } }, stage: { steps: ['Registered', 'Paid', 'Arrived', 'Cancelled'] } },
    },
    home: [{ title: 'Guests by state', show: 'chart', kind: 'guests', by: 'stage' }, { title: 'Tickets', show: 'chart', kind: 'guests', by: 'ticket' }, { title: 'Talks', show: 'count', kind: 'talks' }],
    seed: { speakers: [{ name: 'Mina Example' }], talks: [{ title: 'Opening', speaker: '#1', room: 'Main hall', date: '{today+21}', time: '09:30' }] },
  }),
  maintenance: () => ({
    name: 'Maintenance', about: 'Machines, vehicles, faults and service.',
    roles: { admin: { name: 'Manager', can: '*' }, technician: { name: 'Technician', can: { assets: 'see edit', jobs: 'see add edit' } }, reporter: { name: 'Reports faults', can: { assets: 'see', jobs: 'see add own' } } },
    kinds: {
      assets: { name: 'Machines and vehicles', one: 'Machine', icon: '🚜', fields: { name: 'text!', number: 'text*', place: 'text', bought: 'date', warrantyUntil: 'date', jobs: 'count:jobs.asset', spent: 'total:jobs.cost.asset' } },
      jobs: { icon: '🔧', fields: { title: 'text!', asset: 'link:assets!', type: 'choice:Fault|Service|Inspection', date: { type: 'date', value: '{today}' }, assigned: 'person', cost: 'money', downtimeHours: 'number', photo: 'file', done: 'long' }, stage: { steps: ['Reported', 'Planned', 'Working', 'Fixed'] }, views: ['table', 'board', 'calendar'] },
    },
    home: [{ title: 'Open jobs', show: 'list', kind: 'jobs', where: { field: 'stage', test: 'not', value: 'Fixed' } }, { title: 'Cost by type', show: 'chart', kind: 'jobs', field: 'cost', by: 'type' }, { title: 'Hours out of use', show: 'total', kind: 'jobs', field: 'downtimeHours' }],
    seed: { assets: [{ name: 'Delivery van', number: 'VAN-1', place: 'Yard' }], jobs: [{ title: 'Brake noise', asset: '#1', type: 'Fault', stage: 'Reported' }] },
  }),
  rental: () => ({
    name: 'Rentals', about: 'What is out, to whom, and until when.',
    roles: { admin: { name: 'Owner', can: '*' }, staff: { name: 'Staff', can: { items: 'see', hirers: 'see add edit', hires: 'see add edit' } } },
    kinds: {
      items: { icon: '🛠', views: ['cards', 'table'], fields: { name: 'text!*', category: 'text', dayPrice: 'money!', picture: 'file', hires: 'count:hires.item', earned: 'total:hires.total.item' } },
      hirers: { icon: '👤', fields: person({ address: 'long', idSeen: 'yes' }) },
      hires: { icon: '📅', title: 'number', fields: { number: 'text!*', item: 'link:items!', hirer: 'link:hirers!', from: 'date!', to: 'date!', total: 'money', deposit: 'money', note: 'long', signed: { type: 'sign', label: 'Signature of the hirer' } }, date: 'from', end: 'to', due: 'to', done: ['Returned', 'Cancelled'], noOverlap: { from: 'from', to: 'to', who: 'item', ignore: { field: 'stage', test: 'is', value: 'Cancelled' } }, stage: { steps: ['Booked', 'Out', 'Returned', 'Cancelled'] }, views: ['timeline', 'table', 'calendar', 'board'] },
    },
    letters: [{ name: 'Confirm the hire', kind: 'hires', to: 'hirer.email', subject: 'Your hire {number}', body: 'Hello {hirer},\n\n{item} is yours from {from} to {to}.\n\n{app}' }],
    home: [{ title: 'Out now', show: 'list', kind: 'hires', where: { field: 'stage', test: 'is', value: 'Out' } }, { title: 'Earned by item', show: 'chart', kind: 'hires', field: 'total', by: 'item' }],
    seed: { items: [{ name: 'Pressure washer', category: 'Cleaning', dayPrice: 18 }, { name: 'Ladder 6 m', category: 'Access', dayPrice: 9 }], hirers: [{ name: 'Alex Example', email: 'alex@example.com' }] },
  }),
  community: () => ({
    name: 'Community', about: 'Questions, ideas and answers.',
    roles: { admin: { name: 'Moderator', can: '*' }, member: { name: 'Member', signup: true, can: { topics: 'see add', posts: 'see add' } } },
    kinds: {
      topics: { icon: '🗂', fields: { name: 'text!*', about: 'long', posts: 'count:posts.topic' } },
      posts: { icon: '💬', vote: true, watch: true, fields: { title: 'text!', topic: 'link:topics', replyTo: { type: 'link:posts', label: 'Reply to' }, labels: 'tags', text: 'long!', author: 'person', picture: 'file' }, views: ['tree', 'table'] },
    },
    home: [{ title: 'Newest', show: 'list', kind: 'posts' }, { title: 'Posts by topic', show: 'chart', kind: 'posts', by: 'topic' }],
    seed: { topics: [{ name: 'General', about: 'Anything about us.' }], posts: [{ title: 'Welcome', topic: '#1', text: 'Say who you are.' }] },
  }),
};

export const blueprintKinds: readonly string[] = Object.keys(BLUEPRINTS);

export type Changes = Partial<Omit<AppSpec, 'kinds' | 'roles'>> & {
  kinds?: Record<string, (Partial<Omit<KindSpec, 'fields'>> & { fields?: Record<string, KindSpec['fields'][string] | null> }) | null>;
  roles?: Record<string, NonNullable<AppSpec['roles']>[string] | null>;
};

/** A ready definition with your changes: a new field or kind is added, one you give replaces, and null takes away. */
export function blueprint(name: string, changes: Changes = {}): AppSpec {
  const make = BLUEPRINTS[name];
  if (!make) throw new Error(`There is no ready definition “${name}”. There are: ${blueprintKinds.join(', ')}.`);
  const spec = make(), { kinds, roles, ...rest } = changes;
  Object.assign(spec, rest);
  // Sample records of another business would mislead under a new name.
  if (changes.seed) spec.seed = changes.seed;
  for (const [id, change] of Object.entries(roles ?? {})) { if (change === null) delete spec.roles![id]; else spec.roles![id] = change; }
  for (const [id, change] of Object.entries(kinds ?? {})) {
    if (change === null) { delete spec.kinds[id]; delete spec.seed?.[id]; continue; }
    const old = spec.kinds[id], fields: Record<string, unknown> = { ...old?.fields };
    for (const [field, value] of Object.entries(change.fields ?? {})) { if (value === null) delete fields[field]; else fields[field] = value; }
    spec.kinds[id] = { ...old, ...change, fields } as KindSpec;
  }
  // What pointed at something taken away goes with it.
  for (const kind of Object.values(spec.kinds)) {
    const fields = kind.fields as Record<string, string | { type?: string; formula?: string; columns?: unknown }>;
    for (const [id, field] of Object.entries(fields)) {
      const text = typeof field === 'string' ? field : String(field.type ?? field.formula ?? '');
      const target = /^(?:link|count|total):([A-Za-z0-9_]+)/.exec(text)?.[1];
      if (target && !spec.kinds[target]) delete fields[id];
    }
    kind.actions = kind.actions?.filter((action) => !action.make || spec.kinds[action.make.kind]);
  }
  spec.home = spec.home?.filter((tile) => spec.kinds[tile.kind]);
  spec.rules = spec.rules?.filter((rule) => spec.kinds[rule.kind]);
  if (spec.store && !(spec.kinds[spec.store.products] && spec.kinds[spec.store.orders])) delete spec.store;
  if (spec.booking && !spec.kinds[spec.booking.bookings]) delete spec.booking;
  if (spec.learning && !spec.kinds[spec.learning.quizzes]) delete spec.learning;
  if (spec.till && !(spec.kinds[spec.till.products] && spec.kinds[spec.till.sales])) delete spec.till;
  if (spec.till?.groups && !spec.kinds[spec.till.groups.customers]) delete spec.till.groups;
  if (spec.store?.variants && !spec.kinds[spec.store.variants.kind]) delete spec.store.variants;
  if (spec.store?.pages && !spec.kinds[spec.store.pages]) delete spec.store.pages;
  spec.letters = spec.letters?.filter((letter) => spec.kinds[letter.kind]);
  // Line columns that link to something taken away go too.
  for (const kind of Object.values(spec.kinds)) for (const field of Object.values(kind.fields)) {
    const columns = typeof field === 'object' ? field.columns as Record<string, unknown> | undefined : undefined;
    for (const [id, column] of Object.entries(columns ?? {})) { const target = /^link:([A-Za-z0-9_]+)/.exec(typeof column === 'string' ? column : '')?.[1]; if (target && !spec.kinds[target]) delete columns![id]; }
  }
  return spec;
}
