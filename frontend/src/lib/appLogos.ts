import { siAirtable, siAnthropic, siApachekafka, siAsana, siCalendly, siClickup, siCloudflare, siDatabricks, siDiscord, siDocker, siDropbox, siElasticsearch, siFacebook, siFigma, siFirebase, siFlutter, siGithub, siGitlab, siGmail, siGoogle, siGooglecalendar, siGooglecloud, siGoogledrive, siGooglesheets, siGraphql, siHubspot, siInstagram, siIntercom, siJira, siKubernetes, siLinear, siMailchimp, siMake, siMeta, siMongodb, siMysql, siN8n, siNetlify, siNextdotjs, siNodedotjs, siNotion, siPaypal, siPostgresql, siPrisma, siPython, siQuickbooks, siRabbitmq, siRailway, siRazorpay, siReact, siRedis, siRender, siResend, siShopify, siSnowflake, siSquare, siStripe, siSupabase, siTelegram, siTiktok, siTrello, siTypeform, siTypescript, siVercel, siWhatsapp, siWise, siWoocommerce, siWordpress, siX, siXero, siYoutube, siZapier, siZendesk, siZoom, type SimpleIcon } from 'simple-icons';

// Local CC0 Simple Icons artwork, keyed by each product's own website. Marks belong to their owners.
const byHost: Record<string, SimpleIcon> = {
  'airtable.com': siAirtable, 'anthropic.com': siAnthropic, 'kafka.apache.org': siApachekafka, 'asana.com': siAsana, 'calendly.com': siCalendly,
  'clickup.com': siClickup, 'cloudflare.com': siCloudflare, 'databricks.com': siDatabricks, 'discord.com': siDiscord, 'docker.com': siDocker,
  'dropbox.com': siDropbox, 'elastic.co': siElasticsearch, 'facebook.com': siFacebook, 'figma.com': siFigma, 'firebase.google.com': siFirebase,
  'flutter.dev': siFlutter, 'github.com': siGithub, 'gitlab.com': siGitlab, 'gmail.com': siGmail, 'mail.google.com': siGmail, 'google.com': siGoogle,
  'calendar.google.com': siGooglecalendar, 'cloud.google.com': siGooglecloud, 'drive.google.com': siGoogledrive, 'sheets.google.com': siGooglesheets,
  'graphql.org': siGraphql, 'hubspot.com': siHubspot, 'instagram.com': siInstagram, 'intercom.com': siIntercom, 'atlassian.com': siJira,
  'kubernetes.io': siKubernetes, 'linear.app': siLinear, 'mailchimp.com': siMailchimp, 'make.com': siMake, 'meta.com': siMeta, 'mongodb.com': siMongodb,
  'mysql.com': siMysql, 'n8n.io': siN8n, 'netlify.com': siNetlify, 'nextjs.org': siNextdotjs, 'nodejs.org': siNodedotjs, 'notion.so': siNotion,
  'notion.com': siNotion, 'paypal.com': siPaypal, 'postgresql.org': siPostgresql, 'prisma.io': siPrisma, 'python.org': siPython,
  'quickbooks.intuit.com': siQuickbooks, 'rabbitmq.com': siRabbitmq, 'railway.app': siRailway, 'razorpay.com': siRazorpay, 'react.dev': siReact,
  'redis.io': siRedis, 'render.com': siRender, 'resend.com': siResend, 'shopify.com': siShopify, 'snowflake.com': siSnowflake, 'squareup.com': siSquare,
  'stripe.com': siStripe, 'supabase.com': siSupabase, 'telegram.org': siTelegram, 'tiktok.com': siTiktok, 'trello.com': siTrello,
  'typeform.com': siTypeform, 'typescriptlang.org': siTypescript, 'vercel.com': siVercel, 'whatsapp.com': siWhatsapp, 'wise.com': siWise,
  'woocommerce.com': siWoocommerce, 'wordpress.org': siWordpress, 'wordpress.com': siWordpress, 'x.com': siX, 'xero.com': siXero,
  'youtube.com': siYoutube, 'zapier.com': siZapier, 'zendesk.com': siZendesk, 'zoom.us': siZoom,
};

/** The product's real logo when it is one we carry locally. */
export function appLogo(host: string): SimpleIcon | undefined {
  return Object.hasOwn(byHost, host) ? byHost[host] : undefined;
}

/** A short readable name from a website, used for the logo's label and its letter when no picture is available. */
export function appName(host: string): string {
  const labels = host.split('.');
  const own = labels.length > 2 && labels[labels.length - 2]!.length <= 3 ? labels[labels.length - 3]! : labels[labels.length - 2] ?? labels[0]!;
  return appLogo(host)?.title ?? own.charAt(0).toUpperCase() + own.slice(1);
}
