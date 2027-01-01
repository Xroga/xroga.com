# Deployment topology, source and dated evidence

Source SHA: `51dab3ca7af127d97f40bb479df06f1d1ae1f3c0`; exact current source/config hashes are in the JSON. Uncommitted source is not an accepted release.

| Dependency | Provider | State | Host/resource | Verification |
| --- | --- | --- | --- | --- |
| frontend | Vercel | ACTIVE | xroga.com, www.xroga.com | Observed evidence explicitly scoped below; not full journey certification |
| api | Google Cloud Run | ACTIVE | api.xroga.com | Observed evidence explicitly scoped below; not full journey certification |
| supabase | Supabase | ACTIVE | nzenxdfumxrnsmybazmo.supabase.co | Observed evidence explicitly scoped below; not full journey certification |
| supabase-legacy | Supabase | LEGACY | lztqfktsahpzitybthld.supabase.co | Observed evidence explicitly scoped below; not full journey certification |
| redis | Redis / BullMQ | CONFIGURED_BUT_UNVERIFIED | Unknown/not applicable | NOT_INDEPENDENTLY_VERIFIED |
| r2 | Cloudflare R2 (S3-compatible) | ACTIVE | *.r2.cloudflarestorage.com, api.cloudflare.com | Observed evidence explicitly scoped below; not full journey certification |
| local-media | Retained legacy API filesystem cache | LEGACY | Unknown/not applicable | NOT_INDEPENDENTLY_VERIFIED |
| google-execution | Google Compute Engine private execution slots | ACTIVE | compute.googleapis.com, oslogin.googleapis.com | Observed evidence explicitly scoped below; not full journey certification |
| credential-store | Google Cloud KMS with canonical Supabase CredentialVault | ACTIVE | cloudkms.googleapis.com, secretmanager.googleapis.com | Observed evidence explicitly scoped below; not full journey certification |
| browserbase | Browserbase | LEGACY | www.browserbase.com | NOT_INDEPENDENTLY_VERIFIED |
| google-delivery | Google Cloud Tasks and Cloud Run Jobs | ACTIVE | cloudtasks.googleapis.com, run.googleapis.com | Observed evidence explicitly scoped below; not full journey certification |
| cloudflare-workers-proposal | Cloudflare Workers | PROPOSED | Unknown/not applicable | NOT_INDEPENDENTLY_VERIFIED |
| cloudflare-voice | Cloudflare Workers AI, Workers Free | PROPOSED | api.cloudflare.com | NOT_INDEPENDENTLY_VERIFIED |
| zurelay-models | Zurelay | CONFIGURED_BUT_UNVERIFIED | api.zurelay.com | NOT_INDEPENDENTLY_VERIFIED |
| historical-openrouter | OpenRouter | LEGACY | openrouter.ai | NOT_INDEPENDENTLY_VERIFIED |
| historical-moonshot | Moonshot | LEGACY | api.moonshot.ai | NOT_INDEPENDENTLY_VERIFIED |
| historical-zhipu | Zhipu | LEGACY | open.bigmodel.cn | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-127-0-0-1 | Source-defined endpoint 127.0.0.1 | LOCAL_ONLY | 127.0.0.1 | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-3d-shep-bot | Source-defined endpoint 3d.shep.bot | CONFIGURED_BUT_UNVERIFIED | 3d.shep.bot | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-about-meta-com | Source-defined endpoint about.meta.com | CONFIGURED_BUT_UNVERIFIED | about.meta.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-accounts-google-com | Source-defined endpoint accounts.google.com | CONFIGURED_BUT_UNVERIFIED | accounts.google.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-addons-mozilla-org | Source-defined endpoint addons.mozilla.org | CONFIGURED_BUT_UNVERIFIED | addons.mozilla.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-ads-google-com | Source-defined endpoint ads.google.com | CONFIGURED_BUT_UNVERIFIED | ads.google.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-airtable-com | Source-defined endpoint airtable.com | CONFIGURED_BUT_UNVERIFIED | airtable.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-aistudio-google-com | Source-defined endpoint aistudio.google.com | CONFIGURED_BUT_UNVERIFIED | aistudio.google.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-alternative-me | Source-defined endpoint alternative.me | CONFIGURED_BUT_UNVERIFIED | alternative.me | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-analytics-ahrefs-com | Source-defined endpoint analytics.ahrefs.com | CONFIGURED_BUT_UNVERIFIED | analytics.ahrefs.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-m-paypal-com | Source-defined endpoint api-m.paypal.com | CONFIGURED_BUT_UNVERIFIED | api-m.paypal.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-m-sandbox-paypal-com | Source-defined endpoint api-m.sandbox.paypal.com | CONFIGURED_BUT_UNVERIFIED | api-m.sandbox.paypal.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-alternative-me | Source-defined endpoint api.alternative.me | CONFIGURED_BUT_UNVERIFIED | api.alternative.me | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-anaconda-org | Source-defined endpoint api.anaconda.org | CONFIGURED_BUT_UNVERIFIED | api.anaconda.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-apify-com | Source-defined endpoint api.apify.com | CONFIGURED_BUT_UNVERIFIED | api.apify.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-apis-guru | Source-defined endpoint api.apis.guru | CONFIGURED_BUT_UNVERIFIED | api.apis.guru | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-cartesia-ai | Source-defined endpoint api.cartesia.ai | CONFIGURED_BUT_UNVERIFIED | api.cartesia.ai | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-crossref-org | Source-defined endpoint api.crossref.org | CONFIGURED_BUT_UNVERIFIED | api.crossref.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-datacite-org | Source-defined endpoint api.datacite.org | CONFIGURED_BUT_UNVERIFIED | api.datacite.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-deepseek-com | Source-defined endpoint api.deepseek.com | CONFIGURED_BUT_UNVERIFIED | api.deepseek.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-deps-dev | Source-defined endpoint api.deps.dev | CONFIGURED_BUT_UNVERIFIED | api.deps.dev | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-dev-runwayml-com | Source-defined endpoint api.dev.runwayml.com | CONFIGURED_BUT_UNVERIFIED | api.dev.runwayml.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-dicebear-com | Source-defined endpoint api.dicebear.com | CONFIGURED_BUT_UNVERIFIED | api.dicebear.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-elevenlabs-io | Source-defined endpoint api.elevenlabs.io | CONFIGURED_BUT_UNVERIFIED | api.elevenlabs.io | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-exa-ai | Source-defined endpoint api.exa.ai | CONFIGURED_BUT_UNVERIFIED | api.exa.ai | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-example-com | Source-defined endpoint api.example.com | CONFIGURED_BUT_UNVERIFIED | api.example.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-expo-dev | Source-defined endpoint api.expo.dev | CONFIGURED_BUT_UNVERIFIED | api.expo.dev | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-fda-gov | Source-defined endpoint api.fda.gov | CONFIGURED_BUT_UNVERIFIED | api.fda.gov | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-fish-audio | Source-defined endpoint api.fish.audio | CONFIGURED_BUT_UNVERIFIED | api.fish.audio | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-frankfurter-dev | Source-defined endpoint api.frankfurter.dev | CONFIGURED_BUT_UNVERIFIED | api.frankfurter.dev | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-github-com | Source-defined endpoint api.github.com | CONFIGURED_BUT_UNVERIFIED | api.github.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-gold-api-com | Source-defined endpoint api.gold-api.com | CONFIGURED_BUT_UNVERIFIED | api.gold-api.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-groq-com | Source-defined endpoint api.groq.com | CONFIGURED_BUT_UNVERIFIED | api.groq.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-lemonsqueezy-com | Source-defined endpoint api.lemonsqueezy.com | CONFIGURED_BUT_UNVERIFIED | api.lemonsqueezy.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-llama-fi | Source-defined endpoint api.llama.fi | CONFIGURED_BUT_UNVERIFIED | api.llama.fi | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-lumalabs-ai | Source-defined endpoint api.lumalabs.ai | CONFIGURED_BUT_UNVERIFIED | api.lumalabs.ai | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-machines-dev | Source-defined endpoint api.machines.dev | CONFIGURED_BUT_UNVERIFIED | api.machines.dev | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-met-no | Source-defined endpoint api.met.no | CONFIGURED_BUT_UNVERIFIED | api.met.no | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-minimax-io | Source-defined endpoint api.minimax.io | CONFIGURED_BUT_UNVERIFIED | api.minimax.io | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-netlify-com | Source-defined endpoint api.netlify.com | CONFIGURED_BUT_UNVERIFIED | api.netlify.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-nuget-org | Source-defined endpoint api.nuget.org | CONFIGURED_BUT_UNVERIFIED | api.nuget.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-openai-com | Source-defined endpoint api.openai.com | CONFIGURED_BUT_UNVERIFIED | api.openai.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-openverse-org | Source-defined endpoint api.openverse.org | CONFIGURED_BUT_UNVERIFIED | api.openverse.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-osv-dev | Source-defined endpoint api.osv.dev | CONFIGURED_BUT_UNVERIFIED | api.osv.dev | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-polyhaven-com | Source-defined endpoint api.polyhaven.com | CONFIGURED_BUT_UNVERIFIED | api.polyhaven.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-sketchfab-com | Source-defined endpoint api.sketchfab.com | CONFIGURED_BUT_UNVERIFIED | api.sketchfab.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-stripe-com | Source-defined endpoint api.stripe.com | CONFIGURED_BUT_UNVERIFIED | api.stripe.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-suno-ai | Source-defined endpoint api.suno.ai | CONFIGURED_BUT_UNVERIFIED | api.suno.ai | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-supabase-com | Source-defined endpoint api.supabase.com | CONFIGURED_BUT_UNVERIFIED | api.supabase.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-vercel-com | Source-defined endpoint api.vercel.com | CONFIGURED_BUT_UNVERIFIED | api.vercel.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-whop-com | Source-defined endpoint api.whop.com | CONFIGURED_BUT_UNVERIFIED | api.whop.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-wikimedia-org | Source-defined endpoint api.wikimedia.org | CONFIGURED_BUT_UNVERIFIED | api.wikimedia.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-api-worldbank-org | Source-defined endpoint api.worldbank.org | CONFIGURED_BUT_UNVERIFIED | api.worldbank.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-app-netlify-com | Source-defined endpoint app.netlify.com | CONFIGURED_BUT_UNVERIFIED | app.netlify.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-appstoreconnect-apple-com | Source-defined endpoint appstoreconnect.apple.com | CONFIGURED_BUT_UNVERIFIED | appstoreconnect.apple.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-aptos-dev | Source-defined endpoint aptos.dev | CONFIGURED_BUT_UNVERIFIED | aptos.dev | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-arxiv-org | Source-defined endpoint arxiv.org | CONFIGURED_BUT_UNVERIFIED | arxiv.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-asana-com | Source-defined endpoint asana.com | CONFIGURED_BUT_UNVERIFIED | asana.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-auth-example-com | Source-defined endpoint auth.example.com | CONFIGURED_BUT_UNVERIFIED | auth.example.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-azuresearch-usnc-nuget-org | Source-defined endpoint azuresearch-usnc.nuget.org | CONFIGURED_BUT_UNVERIFIED | azuresearch-usnc.nuget.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-backend-composio-dev | Source-defined endpoint backend.composio.dev | CONFIGURED_BUT_UNVERIFIED | backend.composio.dev | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-base44-com | Source-defined endpoint base44.com | CONFIGURED_BUT_UNVERIFIED | base44.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-bioconductor-org | Source-defined endpoint bioconductor.org | CONFIGURED_BUT_UNVERIFIED | bioconductor.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-bolt-new | Source-defined endpoint bolt.new | CONFIGURED_BUT_UNVERIFIED | bolt.new | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-brandland-zendesk-com | Source-defined endpoint brandland.zendesk.com | CONFIGURED_BUT_UNVERIFIED | brandland.zendesk.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-build-avax-network | Source-defined endpoint build.avax.network | CONFIGURED_BUT_UNVERIFIED | build.avax.network | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-calendly-com | Source-defined endpoint calendly.com | CONFIGURED_BUT_UNVERIFIED | calendly.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-cdn-cocoapods-org | Source-defined endpoint cdn.cocoapods.org | CONFIGURED_BUT_UNVERIFIED | cdn.cocoapods.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-cdn-deepseek-com | Source-defined endpoint cdn.deepseek.com | CONFIGURED_BUT_UNVERIFIED | cdn.deepseek.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-cdn-jsdelivr-net | Source-defined endpoint cdn.jsdelivr.net | CONFIGURED_BUT_UNVERIFIED | cdn.jsdelivr.net | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-cdn-simpleicons-org | Source-defined endpoint cdn.simpleicons.org | CONFIGURED_BUT_UNVERIFIED | cdn.simpleicons.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-center2-conan-io | Source-defined endpoint center2.conan.io | CONFIGURED_BUT_UNVERIFIED | center2.conan.io | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-central-sonatype-com | Source-defined endpoint central.sonatype.com | CONFIGURED_BUT_UNVERIFIED | central.sonatype.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-chain-link | Source-defined endpoint chain.link | CONFIGURED_BUT_UNVERIFIED | chain.link | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-characters-opengame-io | Source-defined endpoint characters.opengame.io | CONFIGURED_BUT_UNVERIFIED | characters.opengame.io | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-cheatsheetseries-owasp-org | Source-defined endpoint cheatsheetseries.owasp.org | CONFIGURED_BUT_UNVERIFIED | cheatsheetseries.owasp.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-chrome-google-com | Source-defined endpoint chrome.google.com | CONFIGURED_BUT_UNVERIFIED | chrome.google.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-chromewebstore-googleapis-com | Source-defined endpoint chromewebstore.googleapis.com | CONFIGURED_BUT_UNVERIFIED | chromewebstore.googleapis.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-clinicaltrials-gov | Source-defined endpoint clinicaltrials.gov | CONFIGURED_BUT_UNVERIFIED | clinicaltrials.gov | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-cloud-google-com | Source-defined endpoint cloud.google.com | CONFIGURED_BUT_UNVERIFIED | cloud.google.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-cloud-langfuse-com | Source-defined endpoint cloud.langfuse.com | CONFIGURED_BUT_UNVERIFIED | cloud.langfuse.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-cloudflare-com | Source-defined endpoint cloudflare.com | CONFIGURED_BUT_UNVERIFIED | cloudflare.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-codeload-github-com | Source-defined endpoint codeload.github.com | CONFIGURED_BUT_UNVERIFIED | codeload.github.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-commons-wikimedia-org | Source-defined endpoint commons.wikimedia.org | CONFIGURED_BUT_UNVERIFIED | commons.wikimedia.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-console-cloud-google-com | Source-defined endpoint console.cloud.google.com | CONFIGURED_BUT_UNVERIFIED | console.cloud.google.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-coordinator | Source-defined endpoint coordinator | CONFIGURED_BUT_UNVERIFIED | coordinator | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-crandb-r-pkg-org | Source-defined endpoint crandb.r-pkg.org | CONFIGURED_BUT_UNVERIFIED | crandb.r-pkg.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-crates-io | Source-defined endpoint crates.io | CONFIGURED_BUT_UNVERIFIED | crates.io | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-cursor-com | Source-defined endpoint cursor.com | CONFIGURED_BUT_UNVERIFIED | cursor.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-dash-cloudflare-com | Source-defined endpoint dash.cloudflare.com | CONFIGURED_BUT_UNVERIFIED | dash.cloudflare.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-dashboard-render-com | Source-defined endpoint dashboard.render.com | CONFIGURED_BUT_UNVERIFIED | dashboard.render.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-data-jsdelivr-com | Source-defined endpoint data.jsdelivr.com | CONFIGURED_BUT_UNVERIFIED | data.jsdelivr.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-data-sec-gov | Source-defined endpoint data.sec.gov | CONFIGURED_BUT_UNVERIFIED | data.sec.gov | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-data-worldbank-org | Source-defined endpoint data.worldbank.org | CONFIGURED_BUT_UNVERIFIED | data.worldbank.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-date-nager-at | Source-defined endpoint date.nager.at | CONFIGURED_BUT_UNVERIFIED | date.nager.at | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-defillama-com | Source-defined endpoint defillama.com | CONFIGURED_BUT_UNVERIFIED | defillama.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-design-intuit-com | Source-defined endpoint design.intuit.com | CONFIGURED_BUT_UNVERIFIED | design.intuit.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-dev-whop-com | Source-defined endpoint dev.whop.com | CONFIGURED_BUT_UNVERIFIED | dev.whop.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-developer-android-com | Source-defined endpoint developer.android.com | CONFIGURED_BUT_UNVERIFIED | developer.android.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-developer-apple-com | Source-defined endpoint developer.apple.com | CONFIGURED_BUT_UNVERIFIED | developer.apple.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-developer-chrome-com | Source-defined endpoint developer.chrome.com | CONFIGURED_BUT_UNVERIFIED | developer.chrome.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-developer-godaddy-com | Source-defined endpoint developer.godaddy.com | CONFIGURED_BUT_UNVERIFIED | developer.godaddy.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-developer-mozilla-org | Source-defined endpoint developer.mozilla.org | CONFIGURED_BUT_UNVERIFIED | developer.mozilla.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-developers-brevo-com | Source-defined endpoint developers.brevo.com | CONFIGURED_BUT_UNVERIFIED | developers.brevo.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-developers-cloudflare-com | Source-defined endpoint developers.cloudflare.com | CONFIGURED_BUT_UNVERIFIED | developers.cloudflare.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-developers-google-com | Source-defined endpoint developers.google.com | CONFIGURED_BUT_UNVERIFIED | developers.google.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-developers-stellar-org | Source-defined endpoint developers.stellar.org | CONFIGURED_BUT_UNVERIFIED | developers.stellar.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-devpost-com | Source-defined endpoint devpost.com | CONFIGURED_BUT_UNVERIFIED | devpost.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-dl-polyhaven-org | Source-defined endpoint dl.polyhaven.org | CONFIGURED_BUT_UNVERIFIED | dl.polyhaven.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-docker-com | Source-defined endpoint docker.com | CONFIGURED_BUT_UNVERIFIED | docker.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-docs-anthropic-com | Source-defined endpoint docs.anthropic.com | CONFIGURED_BUT_UNVERIFIED | docs.anthropic.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-docs-aws-amazon-com | Source-defined endpoint docs.aws.amazon.com | CONFIGURED_BUT_UNVERIFIED | docs.aws.amazon.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-docs-base44-com | Source-defined endpoint docs.base44.com | CONFIGURED_BUT_UNVERIFIED | docs.base44.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-docs-chain-link | Source-defined endpoint docs.chain.link | CONFIGURED_BUT_UNVERIFIED | docs.chain.link | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-docs-cpanel-net | Source-defined endpoint docs.cpanel.net | CONFIGURED_BUT_UNVERIFIED | docs.cpanel.net | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-docs-cursor-com | Source-defined endpoint docs.cursor.com | CONFIGURED_BUT_UNVERIFIED | docs.cursor.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-docs-github-com | Source-defined endpoint docs.github.com | CONFIGURED_BUT_UNVERIFIED | docs.github.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-docs-google-com | Source-defined endpoint docs.google.com | CONFIGURED_BUT_UNVERIFIED | docs.google.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-docs-lovable-dev | Source-defined endpoint docs.lovable.dev | CONFIGURED_BUT_UNVERIFIED | docs.lovable.dev | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-docs-mcp-cloudflare-com | Source-defined endpoint docs.mcp.cloudflare.com | CONFIGURED_BUT_UNVERIFIED | docs.mcp.cloudflare.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-docs-python-org | Source-defined endpoint docs.python.org | CONFIGURED_BUT_UNVERIFIED | docs.python.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-docs-replit-com | Source-defined endpoint docs.replit.com | CONFIGURED_BUT_UNVERIFIED | docs.replit.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-docs-sui-io | Source-defined endpoint docs.sui.io | CONFIGURED_BUT_UNVERIFIED | docs.sui.io | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-docs-windsurf-com | Source-defined endpoint docs.windsurf.com | CONFIGURED_BUT_UNVERIFIED | docs.windsurf.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-doi-org | Source-defined endpoint doi.org | CONFIGURED_BUT_UNVERIFIED | doi.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-dorahacks-io | Source-defined endpoint dorahacks.io | CONFIGURED_BUT_UNVERIFIED | dorahacks.io | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-duckduckgo-com | Source-defined endpoint duckduckgo.com | CONFIGURED_BUT_UNVERIFIED | duckduckgo.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-earthquake-usgs-gov | Source-defined endpoint earthquake.usgs.gov | CONFIGURED_BUT_UNVERIFIED | earthquake.usgs.gov | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-en-wikipedia-org | Source-defined endpoint en.wikipedia.org | CONFIGURED_BUT_UNVERIFIED | en.wikipedia.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-esm-sh | Source-defined endpoint esm.sh | CONFIGURED_BUT_UNVERIFIED | esm.sh | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-ethereum-org | Source-defined endpoint ethereum.org | CONFIGURED_BUT_UNVERIFIED | ethereum.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-ethglobal-com | Source-defined endpoint ethglobal.com | CONFIGURED_BUT_UNVERIFIED | ethglobal.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-europepmc-org | Source-defined endpoint europepmc.org | CONFIGURED_BUT_UNVERIFIED | europepmc.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-example-com | Source-defined endpoint example.com | CONFIGURED_BUT_UNVERIFIED | example.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-example-invalid | Source-defined endpoint example.invalid | CONFIGURED_BUT_UNVERIFIED | example.invalid | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-example-test | Source-defined endpoint example.test | CONFIGURED_BUT_UNVERIFIED | example.test | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-exp-host | Source-defined endpoint exp.host | CONFIGURED_BUT_UNVERIFIED | exp.host | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-expo-dev | Source-defined endpoint expo.dev | CONFIGURED_BUT_UNVERIFIED | expo.dev | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-export-arxiv-org | Source-defined endpoint export.arxiv.org | CONFIGURED_BUT_UNVERIFIED | export.arxiv.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-fcm-googleapis-com | Source-defined endpoint fcm.googleapis.com | CONFIGURED_BUT_UNVERIFIED | fcm.googleapis.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-fixture | Source-defined endpoint fixture | CONFIGURED_BUT_UNVERIFIED | fixture | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-fixture-invalid | Source-defined endpoint fixture.invalid | CONFIGURED_BUT_UNVERIFIED | fixture.invalid | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-fixture-supabase-co | Source-defined endpoint fixture.supabase.co | CONFIGURED_BUT_UNVERIFIED | fixture.supabase.co | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-fixtureproject-supabase-co | Source-defined endpoint fixtureproject.supabase.co | CONFIGURED_BUT_UNVERIFIED | fixtureproject.supabase.co | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-fly-io | Source-defined endpoint fly.io | CONFIGURED_BUT_UNVERIFIED | fly.io | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-fonts-googleapis-com | Source-defined endpoint fonts.googleapis.com | CONFIGURED_BUT_UNVERIFIED | fonts.googleapis.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-fonts-gstatic-com | Source-defined endpoint fonts.gstatic.com | CONFIGURED_BUT_UNVERIFIED | fonts.gstatic.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-frankfurter-dev | Source-defined endpoint frankfurter.dev | CONFIGURED_BUT_UNVERIFIED | frankfurter.dev | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-freetheai-xyz | Source-defined endpoint freetheai.xyz | CONFIGURED_BUT_UNVERIFIED | freetheai.xyz | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-gemini-google-com | Source-defined endpoint gemini.google.com | CONFIGURED_BUT_UNVERIFIED | gemini.google.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-getfoundry-sh | Source-defined endpoint getfoundry.sh | CONFIGURED_BUT_UNVERIFIED | getfoundry.sh | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-github-com | Source-defined endpoint github.com | CONFIGURED_BUT_UNVERIFIED | github.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-gitlab-com | Source-defined endpoint gitlab.com | CONFIGURED_BUT_UNVERIFIED | gitlab.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-google-gemini-github-io | Source-defined endpoint google-gemini.github.io | CONFIGURED_BUT_UNVERIFIED | google-gemini.github.io | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-grab3d-com | Source-defined endpoint grab3d.com | CONFIGURED_BUT_UNVERIFIED | grab3d.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-gui-opengame-io | Source-defined endpoint gui.opengame.io | CONFIGURED_BUT_UNVERIFIED | gui.opengame.io | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-hardhat-org | Source-defined endpoint hardhat.org | CONFIGURED_BUT_UNVERIFIED | hardhat.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-hex-pm | Source-defined endpoint hex.pm | CONFIGURED_BUT_UNVERIFIED | hex.pm | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-hn-algolia-com | Source-defined endpoint hn.algolia.com | CONFIGURED_BUT_UNVERIFIED | hn.algolia.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-hpanel-hostinger-com | Source-defined endpoint hpanel.hostinger.com | CONFIGURED_BUT_UNVERIFIED | hpanel.hostinger.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-hub-docker-com | Source-defined endpoint hub.docker.com | CONFIGURED_BUT_UNVERIFIED | hub.docker.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-huggingface-co | Source-defined endpoint huggingface.co | CONFIGURED_BUT_UNVERIFIED | huggingface.co | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-i-postimg-cc | Source-defined endpoint i.postimg.cc | CONFIGURED_BUT_UNVERIFIED | i.postimg.cc | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-i-ytimg-com | Source-defined endpoint i.ytimg.com | CONFIGURED_BUT_UNVERIFIED | i.ytimg.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-iamcredentials-googleapis-com | Source-defined endpoint iamcredentials.googleapis.com | CONFIGURED_BUT_UNVERIFIED | iamcredentials.googleapis.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-icons-duckduckgo-com | Source-defined endpoint icons.duckduckgo.com | CONFIGURED_BUT_UNVERIFIED | icons.duckduckgo.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-index-crates-io | Source-defined endpoint index.crates.io | CONFIGURED_BUT_UNVERIFIED | index.crates.io | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-islamic-relief-org | Source-defined endpoint islamic-relief.org | CONFIGURED_BUT_UNVERIFIED | islamic-relief.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-itunes-apple-com | Source-defined endpoint itunes.apple.com | CONFIGURED_BUT_UNVERIFIED | itunes.apple.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-jobs-example-com | Source-defined endpoint jobs.example.com | CONFIGURED_BUT_UNVERIFIED | jobs.example.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-latest-currency-api-pages-dev | Source-defined endpoint latest.currency-api.pages.dev | CONFIGURED_BUT_UNVERIFIED | latest.currency-api.pages.dev | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-learn-microsoft-com | Source-defined endpoint learn.microsoft.com | CONFIGURED_BUT_UNVERIFIED | learn.microsoft.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-linear-app | Source-defined endpoint linear.app | CONFIGURED_BUT_UNVERIFIED | linear.app | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-localai-io | Source-defined endpoint localai.io | CONFIGURED_BUT_UNVERIFIED | localai.io | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-localhost | Source-defined endpoint localhost | LOCAL_ONLY | localhost | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-logos-composio-dev | Source-defined endpoint logos.composio.dev | CONFIGURED_BUT_UNVERIFIED | logos.composio.dev | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-lovable-dev | Source-defined endpoint lovable.dev | CONFIGURED_BUT_UNVERIFIED | lovable.dev | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-mailchimp-com | Source-defined endpoint mailchimp.com | CONFIGURED_BUT_UNVERIFIED | mailchimp.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-maps-google-com | Source-defined endpoint maps.google.com | CONFIGURED_BUT_UNVERIFIED | maps.google.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-mcp-context7-com | Source-defined endpoint mcp.context7.com | CONFIGURED_BUT_UNVERIFIED | mcp.context7.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-mcp-deepwiki-com | Source-defined endpoint mcp.deepwiki.com | CONFIGURED_BUT_UNVERIFIED | mcp.deepwiki.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-mcp-example-com | Source-defined endpoint mcp.example.com | CONFIGURED_BUT_UNVERIFIED | mcp.example.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-memory-invalid | Source-defined endpoint memory.invalid | CONFIGURED_BUT_UNVERIFIED | memory.invalid | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-metadata-google-internal | Source-defined endpoint metadata.google.internal | CONFIGURED_BUT_UNVERIFIED | metadata.google.internal | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-mixpanel-com | Source-defined endpoint mixpanel.com | CONFIGURED_BUT_UNVERIFIED | mixpanel.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-n8n-io | Source-defined endpoint n8n.io | CONFIGURED_BUT_UNVERIFIED | n8n.io | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-neon-com | Source-defined endpoint neon.com | CONFIGURED_BUT_UNVERIFIED | neon.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-news-ycombinator-com | Source-defined endpoint news.ycombinator.com | CONFIGURED_BUT_UNVERIFIED | news.ycombinator.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-nextjs-org | Source-defined endpoint nextjs.org | CONFIGURED_BUT_UNVERIFIED | nextjs.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-nodejs-org | Source-defined endpoint nodejs.org | CONFIGURED_BUT_UNVERIFIED | nodejs.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-nominatim-openstreetmap-org | Source-defined endpoint nominatim.openstreetmap.org | CONFIGURED_BUT_UNVERIFIED | nominatim.openstreetmap.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-oauth2-googleapis-com | Source-defined endpoint oauth2.googleapis.com | CONFIGURED_BUT_UNVERIFIED | oauth2.googleapis.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-packaging-python-org | Source-defined endpoint packaging.python.org | CONFIGURED_BUT_UNVERIFIED | packaging.python.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-packagist-org | Source-defined endpoint packagist.org | CONFIGURED_BUT_UNVERIFIED | packagist.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-partner-microsoft-com | Source-defined endpoint partner.microsoft.com | CONFIGURED_BUT_UNVERIFIED | partner.microsoft.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-paypal-com | Source-defined endpoint paypal.com | CONFIGURED_BUT_UNVERIFIED | paypal.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-pkg-go-dev | Source-defined endpoint pkg.go.dev | CONFIGURED_BUT_UNVERIFIED | pkg.go.dev | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-play-google-com | Source-defined endpoint play.google.com | CONFIGURED_BUT_UNVERIFIED | play.google.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-pollinations-ai | Source-defined endpoint pollinations.ai | CONFIGURED_BUT_UNVERIFIED | pollinations.ai | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-polyfork-dev | Source-defined endpoint polyfork.dev | CONFIGURED_BUT_UNVERIFIED | polyfork.dev | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-polygon-technology | Source-defined endpoint polygon.technology | CONFIGURED_BUT_UNVERIFIED | polygon.technology | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-postgresql-org | Source-defined endpoint postgresql.org | CONFIGURED_BUT_UNVERIFIED | postgresql.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-posthog-com | Source-defined endpoint posthog.com | CONFIGURED_BUT_UNVERIFIED | posthog.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-prefix-dev | Source-defined endpoint prefix.dev | CONFIGURED_BUT_UNVERIFIED | prefix.dev | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-proxy-golang-org | Source-defined endpoint proxy.golang.org | CONFIGURED_BUT_UNVERIFIED | proxy.golang.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-pub-dev | Source-defined endpoint pub.dev | CONFIGURED_BUT_UNVERIFIED | pub.dev | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-public-example-invalid | Source-defined endpoint public.example.invalid | CONFIGURED_BUT_UNVERIFIED | public.example.invalid | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-pypi-org | Source-defined endpoint pypi.org | CONFIGURED_BUT_UNVERIFIED | pypi.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-python-org | Source-defined endpoint python.org | CONFIGURED_BUT_UNVERIFIED | python.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-railway-app | Source-defined endpoint railway.app | CONFIGURED_BUT_UNVERIFIED | railway.app | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-raw-githubusercontent-com | Source-defined endpoint raw.githubusercontent.com | CONFIGURED_BUT_UNVERIFIED | raw.githubusercontent.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-react-dev | Source-defined endpoint react.dev | CONFIGURED_BUT_UNVERIFIED | react.dev | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-registry-modelcontextprotocol-io | Source-defined endpoint registry.modelcontextprotocol.io | CONFIGURED_BUT_UNVERIFIED | registry.modelcontextprotocol.io | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-registry-npmjs-org | Source-defined endpoint registry.npmjs.org | CONFIGURED_BUT_UNVERIFIED | registry.npmjs.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-repo-packagist-org | Source-defined endpoint repo.packagist.org | CONFIGURED_BUT_UNVERIFIED | repo.packagist.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-repo1-maven-org | Source-defined endpoint repo1.maven.org | CONFIGURED_BUT_UNVERIFIED | repo1.maven.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-rubygems-org | Source-defined endpoint rubygems.org | CONFIGURED_BUT_UNVERIFIED | rubygems.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-s3-amazonaws-com | Source-defined endpoint s3.amazonaws.com | CONFIGURED_BUT_UNVERIFIED | s3.amazonaws.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-schema-org | Source-defined endpoint schema.org | CONFIGURED_BUT_UNVERIFIED | schema.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-scs-owasp-org | Source-defined endpoint scs.owasp.org | CONFIGURED_BUT_UNVERIFIED | scs.owasp.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-sentry-io | Source-defined endpoint sentry.io | CONFIGURED_BUT_UNVERIFIED | sentry.io | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-site | Source-defined endpoint site | CONFIGURED_BUT_UNVERIFIED | site | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-sketchfab-com | Source-defined endpoint sketchfab.com | CONFIGURED_BUT_UNVERIFIED | sketchfab.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-skills-sh | Source-defined endpoint skills.sh | CONFIGURED_BUT_UNVERIFIED | skills.sh | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-solana-com | Source-defined endpoint solana.com | CONFIGURED_BUT_UNVERIFIED | solana.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-storage-googleapis-com | Source-defined endpoint storage.googleapis.com | CONFIGURED_BUT_UNVERIFIED | storage.googleapis.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-stripe-com | Source-defined endpoint stripe.com | CONFIGURED_BUT_UNVERIFIED | stripe.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-sts-googleapis-com | Source-defined endpoint sts.googleapis.com | CONFIGURED_BUT_UNVERIFIED | sts.googleapis.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-studio-youtube-com | Source-defined endpoint studio.youtube.com | CONFIGURED_BUT_UNVERIFIED | studio.youtube.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-supabase-management-tests-invalid | Source-defined endpoint supabase-management-tests.invalid | CONFIGURED_BUT_UNVERIFIED | supabase-management-tests.invalid | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-supabase-com | Source-defined endpoint supabase.com | CONFIGURED_BUT_UNVERIFIED | supabase.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-support-bolt-new | Source-defined endpoint support.bolt.new | CONFIGURED_BUT_UNVERIFIED | support.bolt.new | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-support-google-com | Source-defined endpoint support.google.com | CONFIGURED_BUT_UNVERIFIED | support.google.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-temporal-io | Source-defined endpoint temporal.io | CONFIGURED_BUT_UNVERIFIED | temporal.io | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-threejs-org | Source-defined endpoint threejs.org | CONFIGURED_BUT_UNVERIFIED | threejs.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-token-actions-githubusercontent-com | Source-defined endpoint token.actions.githubusercontent.com | CONFIGURED_BUT_UNVERIFIED | token.actions.githubusercontent.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-twitter-com | Source-defined endpoint twitter.com | CONFIGURED_BUT_UNVERIFIED | twitter.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-typescriptlang-org | Source-defined endpoint typescriptlang.org | CONFIGURED_BUT_UNVERIFIED | typescriptlang.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-upload-wikimedia-org | Source-defined endpoint upload.wikimedia.org | CONFIGURED_BUT_UNVERIFIED | upload.wikimedia.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-uploads-github-com | Source-defined endpoint uploads.github.com | CONFIGURED_BUT_UNVERIFIED | uploads.github.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-us-i-posthog-com | Source-defined endpoint us.i.posthog.com | CONFIGURED_BUT_UNVERIFIED | us.i.posthog.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-v0-dev | Source-defined endpoint v0.dev | CONFIGURED_BUT_UNVERIFIED | v0.dev | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-vercel-com | Source-defined endpoint vercel.com | CONFIGURED_BUT_UNVERIFIED | vercel.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-wa-me | Source-defined endpoint wa.me | CONFIGURED_BUT_UNVERIFIED | wa.me | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-web3-okx-com | Source-defined endpoint web3.okx.com | CONFIGURED_BUT_UNVERIFIED | web3.okx.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-whop-com | Source-defined endpoint whop.com | CONFIGURED_BUT_UNVERIFIED | whop.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-wordpress-com | Source-defined endpoint wordpress.com | CONFIGURED_BUT_UNVERIFIED | wordpress.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-wordpress-org | Source-defined endpoint wordpress.org | CONFIGURED_BUT_UNVERIFIED | wordpress.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-workspace-invalid | Source-defined endpoint workspace.invalid | CONFIGURED_BUT_UNVERIFIED | workspace.invalid | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-accessdata-fda-gov | Source-defined endpoint www.accessdata.fda.gov | CONFIGURED_BUT_UNVERIFIED | www.accessdata.fda.gov | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-anchor-lang-com | Source-defined endpoint www.anchor-lang.com | CONFIGURED_BUT_UNVERIFIED | www.anchor-lang.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-anera-org | Source-defined endpoint www.anera.org | CONFIGURED_BUT_UNVERIFIED | www.anera.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-anthropic-com | Source-defined endpoint www.anthropic.com | CONFIGURED_BUT_UNVERIFIED | www.anthropic.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-bnbchain-org | Source-defined endpoint www.bnbchain.org | CONFIGURED_BUT_UNVERIFIED | www.bnbchain.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-cloudflare-com | Source-defined endpoint www.cloudflare.com | CONFIGURED_BUT_UNVERIFIED | www.cloudflare.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-domainconnect-org | Source-defined endpoint www.domainconnect.org | CONFIGURED_BUT_UNVERIFIED | www.domainconnect.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-dropbox-com | Source-defined endpoint www.dropbox.com | CONFIGURED_BUT_UNVERIFIED | www.dropbox.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-ebi-ac-uk | Source-defined endpoint www.ebi.ac.uk | CONFIGURED_BUT_UNVERIFIED | www.ebi.ac.uk | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-facebook-com | Source-defined endpoint www.facebook.com | CONFIGURED_BUT_UNVERIFIED | www.facebook.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-figma-com | Source-defined endpoint www.figma.com | CONFIGURED_BUT_UNVERIFIED | www.figma.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-google-com | Source-defined endpoint www.google.com | CONFIGURED_BUT_UNVERIFIED | www.google.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-googleapis-com | Source-defined endpoint www.googleapis.com | CONFIGURED_BUT_UNVERIFIED | www.googleapis.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-googletagmanager-com | Source-defined endpoint www.googletagmanager.com | CONFIGURED_BUT_UNVERIFIED | www.googletagmanager.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-gstatic-com | Source-defined endpoint www.gstatic.com | CONFIGURED_BUT_UNVERIFIED | www.gstatic.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-hubspot-com | Source-defined endpoint www.hubspot.com | CONFIGURED_BUT_UNVERIFIED | www.hubspot.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-instagram-com | Source-defined endpoint www.instagram.com | CONFIGURED_BUT_UNVERIFIED | www.instagram.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-intercom-com | Source-defined endpoint www.intercom.com | CONFIGURED_BUT_UNVERIFIED | www.intercom.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-linkedin-com | Source-defined endpoint www.linkedin.com | CONFIGURED_BUT_UNVERIFIED | www.linkedin.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-mantle-xyz | Source-defined endpoint www.mantle.xyz | CONFIGURED_BUT_UNVERIFIED | www.mantle.xyz | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-map-org-uk | Source-defined endpoint www.map.org.uk | CONFIGURED_BUT_UNVERIFIED | www.map.org.uk | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-notion-so | Source-defined endpoint www.notion.so | CONFIGURED_BUT_UNVERIFIED | www.notion.so | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-npmjs-com | Source-defined endpoint www.npmjs.com | CONFIGURED_BUT_UNVERIFIED | www.npmjs.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-nuget-org | Source-defined endpoint www.nuget.org | CONFIGURED_BUT_UNVERIFIED | www.nuget.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-openstreetmap-org | Source-defined endpoint www.openstreetmap.org | CONFIGURED_BUT_UNVERIFIED | www.openstreetmap.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-pcrf-net | Source-defined endpoint www.pcrf.net | CONFIGURED_BUT_UNVERIFIED | www.pcrf.net | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-perplexity-ai | Source-defined endpoint www.perplexity.ai | CONFIGURED_BUT_UNVERIFIED | www.perplexity.ai | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-pinterest-com | Source-defined endpoint www.pinterest.com | CONFIGURED_BUT_UNVERIFIED | www.pinterest.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-postgresql-org | Source-defined endpoint www.postgresql.org | CONFIGURED_BUT_UNVERIFIED | www.postgresql.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-reddit-com | Source-defined endpoint www.reddit.com | CONFIGURED_BUT_UNVERIFIED | www.reddit.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-redditinc-com | Source-defined endpoint www.redditinc.com | CONFIGURED_BUT_UNVERIFIED | www.redditinc.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-sec-gov | Source-defined endpoint www.sec.gov | CONFIGURED_BUT_UNVERIFIED | www.sec.gov | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-semrush-com | Source-defined endpoint www.semrush.com | CONFIGURED_BUT_UNVERIFIED | www.semrush.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-shopify-com | Source-defined endpoint www.shopify.com | CONFIGURED_BUT_UNVERIFIED | www.shopify.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-spaceship-com | Source-defined endpoint www.spaceship.com | CONFIGURED_BUT_UNVERIFIED | www.spaceship.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-threads-net | Source-defined endpoint www.threads.net | CONFIGURED_BUT_UNVERIFIED | www.threads.net | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-tiktok-com | Source-defined endpoint www.tiktok.com | CONFIGURED_BUT_UNVERIFIED | www.tiktok.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-typescriptlang-org | Source-defined endpoint www.typescriptlang.org | CONFIGURED_BUT_UNVERIFIED | www.typescriptlang.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-unrwa-org | Source-defined endpoint www.unrwa.org | CONFIGURED_BUT_UNVERIFIED | www.unrwa.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-w3-org | Source-defined endpoint www.w3.org | CONFIGURED_BUT_UNVERIFIED | www.w3.org | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-xero-com | Source-defined endpoint www.xero.com | CONFIGURED_BUT_UNVERIFIED | www.xero.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-youtube-nocookie-com | Source-defined endpoint www.youtube-nocookie.com | CONFIGURED_BUT_UNVERIFIED | www.youtube-nocookie.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-youtube-com | Source-defined endpoint www.youtube.com | CONFIGURED_BUT_UNVERIFIED | www.youtube.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-www-yr-no | Source-defined endpoint www.yr.no | CONFIGURED_BUT_UNVERIFIED | www.yr.no | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-x-com | Source-defined endpoint x.com | CONFIGURED_BUT_UNVERIFIED | x.com | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-xroga-api-fly-dev | Source-defined endpoint xroga-api.fly.dev | CONFIGURED_BUT_UNVERIFIED | xroga-api.fly.dev | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-xrogaaicom-vercel-app | Source-defined endpoint xrogaaicom.vercel.app | CONFIGURED_BUT_UNVERIFIED | xrogaaicom.vercel.app | NOT_INDEPENDENTLY_VERIFIED |
| endpoint-your-website-com | Source-defined endpoint your-website.com | CONFIGURED_BUT_UNVERIFIED | your-website.com | NOT_INDEPENDENTLY_VERIFIED |
| runtime-controls-and-conditional-aliases | Existing operator/system configuration | CONFIGURED_BUT_UNVERIFIED | Unknown/not applicable | NOT_INDEPENDENTLY_VERIFIED |

## Accepted infrastructure checkpoint

Google Cloud Run hosts the API at api.xroga.com. Native Google identity, managed KMS, private Compute execution, Cloud Tasks and Cloud Run Jobs replace Fly runtime dependencies. The immutable forward/recovery images, live revisions, private Preview and cleanup receipts are preserved in docs/xroga/evidence/zero-fly/FINAL-PRODUCTION-ACCEPTANCE-20261027.json. This generation reuses that dated acceptance. It makes no new live-health, Phase4 or Batch1.5/2 activation claim.

Vercel remains the frontend, Supabase remains Auth/Postgres, and Cloudflare R2 remains private object storage. Historical October13 Fly facts remain in runtime-facts.mjs for provenance. Cold Fly resources and inert compatibility files are not active runtime dependencies and must not be re-enabled. Optional file-link signing was unconfigured at migration acceptance. Drive entitlement and activation remain separately gated.

## Evidence

- WEB-RELEASE-20261013: https://xroga.com/api/release; observed 2026-10-13T11:45:02.6304913Z; HTTP_200; 3b2bad21561e8abcb9a4a3bd0e98a7241d0efc3d.
- API-HEALTH-20261013: https://xroga-api.fly.dev/health; observed 2026-10-13T11:43:30.6359506Z; HTTP_200_OK; 41665b7f9a8e593c1d4d0ce42272c32f6ee7c6b2.
- API-READY-20261013: https://xroga-api.fly.dev/ready; observed 2026-10-13T11:43:31.1647828Z; HTTP_200_READY; 41665b7f9a8e593c1d4d0ce42272c32f6ee7c6b2.
- SUPABASE-PROJECT-20261013: Authenticated Supabase project metadata; observed 2026-10-13 (UTC day; RPC timestamp not returned); ACTIVE_HEALTHY; no application SHA claimed.
- SUPABASE-LEGACY-20261013: Authenticated Supabase project metadata; observed 2026-10-13 (UTC day; RPC timestamp not returned); INACTIVE; no application SHA claimed.
- VERCEL-PROJECT-20261013: Authenticated Vercel project metadata; observed 2026-10-13 (UTC day; RPC timestamp not returned); NEXTJS_CONFIGURED_NODE_24_X; no application SHA claimed.
- FLY-RELEASE-CI: https://github.com/Xroga/xroga.com/actions/runs/38135445708; observed 2026-10-13 (UTC observation day); EXISTING_DEPLOYMENT_SUCCESS; 41665b7f9a8e593c1d4d0ce42272c32f6ee7c6b2.
- FLY-SANDBOX-HISTORICAL: https://github.com/Xroga/xroga.com/actions/runs/37031296255; observed 2026-10-13 (UTC observation day); HISTORICAL_VERIFICATION_SUCCESS_NOT_CURRENT_LIVENESS; fc65cc3783cd307f180ee3e383d0d9859906a58f.
- GOOGLE-MIGRATION-20261027: docs/xroga/evidence/zero-fly/FINAL-PRODUCTION-ACCEPTANCE-20261027.json; observed 2026-10-27T11:55:15.691159+00:00; EXISTING_DEPLOYMENT_SUCCESS_ZERO_FLY_ACCEPTED; b11841ead316913cb46316fa7c16e76c6519b392.

## Candidate risks and independent release gates

Historical findings below remain as review obligations, not fresh observations. Accepted Phase1-3 and Google migration evidence supersede only their exact proven scope. New source, caller provenance, security, schema and product activation still require the original acceptance gates.

- P1 TEST_REALM_PIN: Production realm stays pinned; an explicit isolated CI build is now admitted, but real authenticated E2E configuration and verification remain blocked. Owner command: 007; RECORDED_PRE_EXISTING_RISK_NOT_WAIVED.
- P1 EPHEMERAL_ARTIFACT_FALLBACK: Canonical file fallback removed; legacy cached/public objects not migrated and full private R2/staging durability/quota acceptance remains blocked. Owner command: 007–010; RECORDED_PRE_EXISTING_RISK_NOT_WAIVED.
- P1 EPHEMERAL_BUDGET_FALLBACK: Absent durable billing credentials activates process-only cycles/reservations; quota also falls back after DB/RPC errors. Guest rate/token/concurrency/claim limits fall back from Redis to maps. UniversalCostLedger is explicitly in-process; BillingService also defines process-only fulfilled-payment deduplication. Restart/cross-process accounting cannot rely on these stores. Owner command: 008; RECORDED_PRE_EXISTING_RISK_NOT_WAIVED.
- P1 RUN_PERSISTENCE_GAP: Run persistence returns without service-role configuration and scheduled writes swallow failures; hot run maps are not durable evidence of saved history. Owner command: 007–008; RECORDED_PRE_EXISTING_RISK_NOT_WAIVED.
- P1 UNIVERSAL_MEMORY_ADMISSION: universalStore defaults to owner-keyed memory without a client; runtime-store and operational evidence/idempotency map implementations also exist. Durable production admission/caller reachability must be proved, not inferred from class names. Owner command: 007–008; RECORDED_PRE_EXISTING_RISK_NOT_WAIVED.
- P1 OAUTH_PLAINTEXT_MIRROR: OAuth/PKCE plaintext DB/private JSON mirror; encryption, expiry, one-use and KMS cutover need verified migration. Owner command: 009; RECORDED_PRE_EXISTING_RISK_NOT_WAIVED.
- P1 QUEUE_CONSUMERS_ABSENT: Four queue definitions, no discovered Worker consumers; client construction is not queue readiness. Owner command: LATER; RECORDED_PRE_EXISTING_RISK_NOT_WAIVED.
- P1 KMS_UNPROVEN: BYOK AES-GCM exists; encryptionKey can derive from platform service-role/JWT credentials and has a fixed development fallback guarded only by NODE_ENV. Actual managed production key authority/AAD/rotation is not established; no key values were read. Owner command: 009; RECORDED_PRE_EXISTING_RISK_NOT_WAIVED.
- P1 RELEASE_CONTROLS_UNENFORCED: Observed main and Production/Preview lack platform protection/restrictions; mandatory user release gates still apply. Owner command: 010; RECORDED_PRE_EXISTING_RISK_NOT_WAIVED.
- P2 HOST_TOOLCHAIN_DRIFT: Vercel project configured Node 24.x; canonical CI/API image is 22.21.1; Fly host test workflow has no explicit setup-node. Owner command: 006; RECORDED_PRE_EXISTING_RISK_NOT_WAIVED.

2701 memory/filesystem candidates require semantic review. Static collections and scratch writes are not blanket durability defects or certificates. Source-defined optional hosts do not establish runtime reachability. No secrets, production rows, IAM, DNS, deployment or provider operation were changed by this inventory generation.
