# @visionmediahq/spam-guard

Spam protection for the forms on Vision Media's Astro sites.

- A honeypot field, then one provider per site: Google reCAPTCHA v3 (default) or ALTCHA
  (self-hosted proof-of-work: no Google, no cookies).
- Fails closed: missing configuration, a provider error or an unreachable Google rejects the post
  (503 / 400) instead of sending unverified mail. Only `astro dev` lets posts through on the
  honeypot alone.
- A filled honeypot with no token gets a fake success and is dropped. With a token it may be a
  password manager's autofill: the provider decides. A verified post is sent with
  `flag: 'honeypot'` (so `[misstänkt spam] ` in the subject) only if the honeypot holds a copy of
  another field (the visitor's name, e-mail or phone), as autofill does. A value of its own means a
  bot that solved the challenge: fake success, dropped, logged as
  `honeypot token=yes match=no kind=… len=…` (the shape of the value, never the value).
  Autofill of something the form doesn't ask for (a company, a street address) is dropped too, as
  before 1.3.0; the `data-*` opt-outs on `HoneypotField` keep most password managers out of the field.
- 5 verified posts per client per 10 minutes. Content rules (many links, very long fields, mostly
  non-Latin text, gibberish) never drop a message; they only flag it. Gibberish can be switched to
  dropping with `SPAM_GIBBERISH=drop` (see [Gibberish](#gibberish)).
- A browser post without JavaScript gets a 303 back to the form with `#skickat`, `#fel` or `#vanta`,
  shown by `<FormStatus />`.
- Swedish texts by default, English with `lang="en"`, Norwegian bokmål with `lang="nb"` (also on `HoneypotField` and `checkResponse`).

Requires Astro 6 or 7 with `output: 'server'` (Node adapter), Tailwind 4 and DaisyUI 5.

## Install

```json
"dependencies": {
  "@visionmediahq/spam-guard": "github:visionmediahq/spam-guard#semver:^1.0.0"
}
```

Run `npm install` on a machine with git and **commit `package-lock.json`**. Builds without git
(Docker) then download the pinned commit as a tarball with `npm ci`; an install without a lockfile
fails there. That download needs no token only because this repo is public, and it needs GitHub
reachable: if it isn't, the deploy's build fails and the running container keeps serving.

The site needs `.npmrc` with `legacy-peer-deps=true`, copied before every `npm ci` in the
Dockerfile (`COPY package*.json .npmrc ./`); add both if the site lacks them, then write the
lockfile. Without it, Astro's h3 1.x (via unstorage) clashes with altcha-lib's optional h3 2 peer:
npm 10 and 11 resolve that differently, and `npm ci` in the image can stop with "Missing" or
"Invalid" h3 / crossws "from lock file", whichever npm wrote the lockfile.

The package owns `altcha` and `altcha-lib`: remove them from the site's own dependencies.

## Wire a site

1. `src/styles/global.css`, after the Tailwind imports, so Tailwind generates the components' classes:

   ```css
   @source "../../node_modules/@visionmediahq/spam-guard/src";
   ```

2. `astro.config.ts`, so `astro dev` serves the browser helper (its worker import uses `?url`,
   which Vite's dependency pre-bundling cannot read; builds work either way):

   ```ts
   vite: {
     plugins: [tailwindcss()],
     optimizeDeps: { exclude: ['@visionmediahq/spam-guard'] },
   },
   ```

3. The two routes the browser helper calls, at exactly these paths:

   ```ts
   // src/pages/api/form-config.ts
   export { GET } from '@visionmediahq/spam-guard/routes/form-config'
   export const prerender = false
   ```

   ```ts
   // src/pages/api/altcha-challenge.ts
   export { GET } from '@visionmediahq/spam-guard/routes/altcha-challenge'
   export const prerender = false
   ```

   `prerender` must be in the page file itself: Astro does not read it through a re-export.

## Wire a form (3 places)

1. **Markup.** `<SpamNotice />` above the form (shown only without JavaScript: in both modes the
   form needs it), `<HoneypotField />` and `<FormStatus />` inside it:

   ```astro
   ---
   import SpamNotice from '@visionmediahq/spam-guard/components/SpamNotice.astro'
   import HoneypotField from '@visionmediahq/spam-guard/components/HoneypotField.astro'
   import FormStatus from '@visionmediahq/spam-guard/components/FormStatus.astro'
   ---
   <SpamNotice phone="063-12 34 56" email="info@kund.example" />
   <form method="post" action="/api/contact">
     …
     <HoneypotField />
     <FormStatus phone="063-12 34 56" email="info@kund.example" />
   </form>
   ```

   | Prop | Components | Meaning |
   |---|---|---|
   | `phone` | SpamNotice, FormStatus | Phone number as displayed. Without one, the texts point to `email`; without either, they ask the visitor to turn on JavaScript and try again (from 1.2.0). |
   | `phoneHref` | SpamNotice, FormStatus | `tel:` link when the displayed number can't be turned into one. |
   | `email` | SpamNotice, FormStatus | Optional e-mail address in the message. |
   | `lang` | SpamNotice, FormStatus, HoneypotField | `'sv'` (default), `'en'` or `'nb'` (Norwegian bokmål). On `HoneypotField` it sets the hidden label (from 1.5.0). |
   | `label` | HoneypotField | The site's own text for the hidden label; wins over `lang` (from 1.5.0). |
   | `text` | SpamNotice, FormStatus | The site's own wording for any part of the texts (from 1.1.0), see below. |
   | `form` | FormStatus | Only with more than one form on a page: a name per form (`a-z`, `0-9`, `-`), so the reply shows at the form that was sent (`#offert-fel`). |

   A site with its own voice replaces parts of the texts and keeps the rest. Pass the same
   object to both components; each sentence is built from these parts around the links
   (`src/lib/spam-text.ts` has the defaults):

   | Part | Swedish default | Used in |
   |---|---|---|
   | `needsJs` | Formuläret kräver JavaScript. | notice |
   | `call` | Ring oss på | notice, not sent (before the phone link) |
   | `or` | eller mejla | notice, not sent (before the e-mail link) |
   | `mail` | Mejla oss på | notice, not sent, when there is no phone |
   | `sent` | Tack! Vi hör av oss så snart vi kan. | sent |
   | `failed` | Meddelandet skickades inte. | not sent |
   | `wait` | Du har skickat flera meddelanden på kort tid. | too many messages |
   | `waitCall` / `waitMail` | Vänta en stund, eller ring oss på / … mejla oss på | too many messages |
   | `honeypot` | Lämna detta fält tomt | the hidden honeypot label (`HoneypotField` takes `lang` and `label`, not `text`) |
   | `turnOn` / `retry` / `waitRetry` | Slå på det för att skicka ett meddelande. / Formuläret kräver JavaScript: slå på det och försök igen. / Vänta en stund och försök igen. | notice / not sent / too many messages, without phone and e-mail |

   ```astro
   ---
   const text = { call: 'Ring', sent: 'Tack! Jag hör av mig så snart jag kan.' }
   ---
   <SpamNotice phone="063-12 34 56" text={text} />
   <FormStatus phone="063-12 34 56" text={text} />
   ```

2. **Submit script.**

   ```ts
   import { preloadSpamCheck, addSpamToken, spamSubmitted, SpamCheckError } from '@visionmediahq/spam-guard/client'

   if (form) preloadSpamCheck(form)
   let sending = false
   form.addEventListener('submit', async (event) => {
     event.preventDefault()
     if (sending) return                 // a payload is single-use: never post twice
     sending = true
     try {
       const data = new FormData(form)
       try {
         await addSpamToken(form, data, 'contact')   // or getSpamFields(form, 'contact') for JSON
       } catch (err) {
         if (err instanceof SpamCheckError) { /* show "ring oss" */ return }
         throw err
       }
       const res = await fetch('/api/contact', { method: 'POST', body: data })
       // …
     } finally {
       spamSubmitted(form)               // always: prepares a fresh solution for a retry
       sending = false
     }
   })
   ```

   Older forms on `addRecaptchaToken` / `preloadRecaptcha` (`@visionmediahq/spam-guard/recaptcha-client`)
   keep working in `recaptcha` mode only; move them before switching a site to `altcha`.

3. **API route.** Run the guard before validating or sending, with the same action name as the
   script, and always pass `request`:

   ```ts
   import { checkResponse, checkSubmission } from '@visionmediahq/spam-guard'
   import { env } from '@visionmediahq/spam-guard/env'
   import { withFormRedirect } from '@visionmediahq/spam-guard/form-redirect'

   async function handle(request: Request): Promise<Response> {
     const fields = Object.fromEntries(await request.formData())
     const spam = await checkSubmission(fields, request, { action: 'contact', messageFields: ['message'] })
     const stop = checkResponse(spam)    // honeypot → fake success, else 400 / 429 / 503
     if (stop) return stop
     // validate, then send; prefix the subject with '[misstänkt spam] ' when spam.flag is set
   }

   export const POST = withFormRedirect(handle)
   ```

   A Norwegian or English site passes the language on: `checkResponse(spam, 'nb')`, so the `error` text
   the form shows is in that language (Swedish by default).

   `guardSubmission(fields, action, request)` is the short form when the flag is not needed. It
   sends an autofilled-honeypot post without the subject prefix, since it never sees the flag.
   Read the route's own settings (`RESEND_API_KEY`, `CONTACT_TO`, …) with `env()` too: it reads
   `process.env` at runtime in production and `.env` in `astro dev`, and never puts build-time
   values into the server bundle.

Other entry points: `@visionmediahq/spam-guard/phone` (`telHref`), `@visionmediahq/spam-guard/fields`
(the field names), `formRedirect` from `/form-redirect`.

## Environment

All read at runtime (`process.env`); no build variables.

| Variable | Meaning |
|---|---|
| `SPAM_PROVIDER` | `recaptcha` (default when unset) or `altcha`. Anything else rejects every post (503). |
| `SITE_URL` | The site's URL. reCAPTCHA tokens must come from its host. |
| `PUBLIC_RECAPTCHA_SITE_KEY`, `RECAPTCHA_SECRET_KEY` | reCAPTCHA v3 keys (recaptcha mode). |
| `RECAPTCHA_ALLOWED_HOSTS` | Extra token hosts besides `SITE_URL`'s, comma-separated. |
| `ALTCHA_HMAC_SECRET` | altcha mode: at least 32 characters, unique per app (`openssl rand -hex 32`), never shared between apps. |
| `SPAM_BLOCK` | Optional sender blocklist for this site, see [Blocking a sender](#blocking-a-sender). |
| `SPAM_BLOCK_SHARED` | Optional shared blocklist, same form, normally `{{team.SPAM_BLOCK}}`. See [One list for every site](#one-list-for-every-site). |
| `SPAM_GIBBERISH` | Unset: gibberish posts are flagged. `drop`: dropped with the fake success. See [Gibberish](#gibberish). |

## Blocking a sender

Some spam passes every check: a person in a real browser solves the challenge and writes plain
text. When it keeps coming from the same address or number, list it in `SPAM_BLOCK` on the
Coolify app and restart the app (no rebuild):

```
SPAM_BLOCK=email:spam@example.se, email:@spamdomain.example, phone:070-000 00 00
```

- `email:address` matches that address, ignoring case and plus addressing (`spam@x.se` also
  matches `spam+offert@x.se`).
- `email:@domain` matches every address at that domain and its subdomains (`@spam.example`
  matches `a@mail.spam.example`, not `a@notspam.example`). A whole e-mail provider (`@gmail.com`,
  `@hotmail.se`, …) or a public suffix (`@co.uk`) is refused with a warning: one such entry would
  drop every customer there, on every site sharing the list. Block the address instead.
- `phone:number` matches the whole number in any form: `+46 70 …`, `0046 70 …` and `070-…` are
  the same, and so are `+1 555 …` and `001 555 …`. Write it with its area code (`0`, `+` or `00`
  first); an entry without one is skipped. Another area code is someone else (`08-123 45 67` does
  not match `018-123 45 67`), and a number the customer wrote without its area code (`123 45 67`)
  never matches anything.
- Entries are separated by commas, semicolons or line breaks. A bad or refused entry is skipped
  with one warning in the log that names its position, never its value.

Only fields whose whole value is an e-mail address or phone numbers are looked at, in nested JSON
too. Quotes, `<…>`, `mailto:`, zero-width spaces and trailing punctuation around an address are
ignored, dashes of any kind count as `-`, and several numbers in one field are split apart (at
commas, semicolons, or a space or slash before a new `0` or `+`, when every piece is a whole
number). The message fields (`messageFields`, default `['message']`) are skipped entirely, and an
address or number inside free text in any other field is never searched, so a customer who mentions
a blocked address still gets through. A match is dropped with the same fake success as a honeypot
hit, so the sender has no reason to switch address. It's logged as
`blocked kind=email|domain|phone provider=…`, without the value, and counts toward the rate limit.

Not matched, by design or as a known gap: a number with words around it (`Tel 070 …`,
`070 … (mobil)`); a number written without `0`, `+` or `00` (`46 70 …`, `555 123 4567`); a
foreign number written with its trunk 0 (`+44 020 …` is not `+44 20 …`); values over 254
characters and JSON nested deeper than 3 levels, which a normal form never sends but a hand-made
request can; and a domain entry in Unicode form against the same domain in punycode (`xn--…`).

A site can also add entries in code:
`checkSubmission(fields, request, { block: ['email:spam@example.se'] })`.

### One list for every site

`SPAM_BLOCK_SHARED` takes the same entries and adds to the site's own `SPAM_BLOCK`. Keep the
shared list in one Coolify team variable, `SPAM_BLOCK`, and give each app
`SPAM_BLOCK_SHARED={{team.SPAM_BLOCK}}` as a runtime variable (not a build variable). A site's own
entries stay in its `SPAM_BLOCK`.

- A change to the team variable reaches a site when its app restarts or redeploys; until then the
  site keeps the list it started with.
- Every entry drops that sender on every site, so list whole addresses and numbers. A domain
  entry belongs in the shared list only when nobody at that domain could be a customer.
- **Size limit: keep the list under 100 KB.** At about 40 bytes per address entry that is about
  2,500 entries; long addresses fit fewer, phone numbers more. Linux refuses an environment
  variable over 128 KB: the container does not start at all, on every app that uses the list.
  (Tested: 3,000 address entries, 124 KB, started; 4,000, 166 KB, did not.) The list is parsed
  once, not per submission.

## Gibberish

Bots that solve the challenge fill every field with one random mixed-case word
(`hwcxfAXYrTLOWycHCCtig`, #21). Since 1.3.1 these are dropped when they also fill the honeypot.
The gibberish rule recognises them by their content too, in case they stop.

A field counts as gibberish when its whole value is one word of letters only (no digits, spaces or
punctuation), at least 12 letters long, switches between capitals and small letters at least 5
times, and has two or more capitals in a row inside the word (`fAXYr`). CamelCase
(`MacBookProMax`), names, ordinary words, all-caps text and codes with digits don't count.

By default such a post is sent with `flag: 'gibberish'`, so `[misstänkt spam]` in the subject. The
log line names the fields that tripped it, never their values:
`accepted … flag=gibberish fields=name,message`. The `fields=` part is there whatever flag wins
(`flag=links fields=…`), and on `honeypot-overridden` lines too. A field name that isn't a plain
form name shows as `?`. Bots trip every field, while a real visitor's odd entry would trip one, so
these lines are the evidence for switching to dropping.

With `SPAM_GIBBERISH=drop` on the app, such posts get the fake success instead and are logged as
`blocked kind=gibberish fields=… provider=…`. Under `drop` the rule is checked right after the
sender blocklist: before the honeypot verdict and whatever other content rule matches, so a bot
that copies its gibberish into the honeypot or adds links is still dropped. Any other value flags,
with one warning in the log.

Before dropping, collect a few weeks of `fields=` lines from many sites: every hit should name all
of a form's text fields together. Look at any one-field hit with the site owner. Then turn on
`drop` site by site before using a shared `{{team.SPAM_GIBBERISH}}`. Known misses and false hits:
the rule misses all-lowercase or all-caps tokens, tokens with a digit or a dot, two-word values,
strict alternation (`aBcDeF…`) and tokens under 12 letters; it would flag a whole field such as
`MyHomeABInvest`, `xXDarkLordXx` or `hEJjAGvILLhAoFFERT` (caps lock, no spaces).

## Switching a site to ALTCHA

Every form must use `/client` (not the reCAPTCHA compat helpers). Set `SPAM_PROVIDER=altcha` and
`ALTCHA_HMAC_SECRET` before deploying, or every post answers 503.

### New, cloned or recreated apps

The two variables belong to the Coolify app, not to its domain:

- **Changing an app's domain** needs nothing for ALTCHA; the secret isn't tied to a host. Update
  `SITE_URL` if the app has it.
- **Cloning or recreating an app** makes a new app. Before its first deploy, give it
  `SPAM_PROVIDER=altcha` and its own new `ALTCHA_HMAC_SECRET` (`openssl rand -hex 32`), or every
  post answers 503. If the clone copied the variables, replace the secret: never reuse another
  app's secret.

Both are runtime variables: after changing them on a running app, restart it (no rebuild needed).

## Test message

To check that a client's form still sends mail (after an upgrade, a Coolify change or a new
`RESEND_API_KEY`), send the same standard test message every time:

```bash
node --experimental-strip-types ci/test-message.ts https://kund.se --repo kund            # dry run: shows the fields
node --experimental-strip-types ci/test-message.ts https://kund.se --repo kund --send     # sends it
```

It solves the site's ALTCHA challenge and posts to the real `/api/contact` with an empty honeypot,
as a browser does, so the spam check, the rate limit and the mail all run. The client receives:

| Field | Value |
|---|---|
| Name | `Vision Media (test)` |
| E-mail | `support@visionmedia.io` (the reply-to, so a reply reaches the shared inbox) |
| Company | `Vision Media` |
| Subject | `TEST från Vision Media (kan ignoreras)` |
| Message | `TEST – inget att åtgärda. Vi har uppdaterat skyddet mot skräppost i kontaktformuläret och kontrollerar att meddelanden kommer fram. Ni behöver inte svara. Hälsningar, Vision Media`, then `Sida: <host> · spam-guard v<X.Y.Z>` |

The version comes from the site repo's lockfile (`--repo <name>`, needs `gh`), or give it with
`--version`. It is the version the site runs once its last merge is deployed. The version line is
only in test messages; real client mail is unchanged.

Options for forms that differ: `--path /api/offert`, `--map namn=name` (send a standard value under
the form's own field name: `name`, `email`, `company`, `subject`, `message`, `phone`),
`--field antal=20` (an extra field the form requires), `--json` (a route that reads JSON), and
`--phone <number>` or `TEST_PHONE` in the environment where the form requires a phone number. Keep
the number out of this repo. `--omit company` (or `subject`, `phone`) leaves a field out.

With `--repo`, the script reads the site's route first and stops if the route treats a field it
would send as its own honeypot (an older copy, e.g. a hidden `company` field): such a post gets a
fake success and is never mailed, so the test would look delivered. Leave the field out with
`--omit` or rename it with `--map`.

- Each live send needs Jörgen's OK first: it lands in the client's inbox.
- One send per run. Each counts toward the site's rate limit (5 per client per 10 minutes).
- Then check the site's log for `[spam-guard] accepted` and no mail error, and Resend for
  `delivered`.

## Upgrading

Sites depend on `semver:^1.0.0`, so a site picks up a new 1.x tag at its next `npm install`
(`npm install --package-lock-only @visionmediahq/spam-guard` updates only the lockfile; run it with
the site's `.npmrc` in place, see [Install](#install)). Read
`CHANGELOG.md`: each version says whether a site needs to change anything.

## Development

```bash
npm ci
npm run check                                   # tsc
npm test                                        # vitest
npm run test:fixture -- 7.3.8 11.1.7            # pack → install into fixture/site → build, start, post test
npm run test:pack -- 7.3.8 11.1.7               # the same (astro-consent's name for it)
node --experimental-strip-types ci/wire-starter.ts <site dir> [dependency spec]   # copies → package
```

`ci/` and `fixture/` are repo tools: `files` is `["src"]`, so sites never install them.

## Releasing

CI green on `main` **including the `starter-install` job** (repo variable `STARTER_INSTALL=true` and
secret `STARTER_READ_TOKEN`), then bump `version`, add the `CHANGELOG.md` entry, tag `vX.Y.Z` and
push the tag. A pushed tag is live for every site on `semver:^1.0.0` at its next install. Tags are
never moved or deleted. Never add a script named `prepare`, `preinstall`, `install`, `postinstall`,
`prepack` or `build`, or a `workspaces` field, to `package.json`: a git dependency with one makes
npm install dev dependencies inside the site's Docker build.

Security fixes: see `SECURITY.md`.
