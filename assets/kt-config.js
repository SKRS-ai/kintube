/* =====================================================================
   AI PREMIERES — platform client configuration
   ---------------------------------------------------------------------
   Loaded by every page that talks to the platform, before
   assets/kt-auth.js. Mirrors the network pattern exactly (Cast AI
   Stars' cas-config.js, MyAiKin's mak-config.js, MedPass'
   mp-config.js, YourREALAiiD's yra-config.js): same platform
   project, same public anon key, same rules.

   SUPABASE_ANON_KEY is the project's ANON / publishable key. It is
   designed to be public: it ships in every browser, and all data
   access behind it is governed by the platform's row-level security
   (solomon-kin-platform supabase/migrations 0004 + 0009 + 0011 +
   0012 + 0014). NEVER put a service_role key in this file.

   WHAT THIS SITE IS on the platform: AI Premieres is the network's
   tube for AI-GENERATED VIDEOS ONLY — a separate project from Cast
   AI Stars (the registry), and a sibling of it in the Solomon Kin
   network. Its accounts are platform accounts: the 0009 trigger
   turns a sign-up on ANY network domain into the ONE unified
   customer. What is THIS property's own is the brand key: signups
   pass app_domain "aipremieres.com" + app_id "kintube" (below) so
   the platform's per-domain confirmation email (send-email-hook
   brand registry) can brand the message for AI Premieres once its
   entry is added, and return the member to AI Premieres'
   confirmation page.

   *** NAME + DOMAIN STATE (Jan 1, 2027): the property was renamed
   AI PREMIERES (built Dec 31, 2026 as "KinTube" — Neo's rename
   directive). Its domain is aipremieres.com — purchased by Neo at
   IONOS and live on hosting — and https://aipremieres.com is the
   canonical base (build.py BASE points there). APP_DOMAIN below is
   that domain. APP_ID stays "kintube": it is the internal
   platform slug this property was provisioned under, an identifier
   rather than a brand string, and it is deliberately NOT renamed
   (same rule as the kt- file prefixes). CONFIRM_URL is still EMPTY
   — checked Jan 1, 2027 in the God Mode pass against the platform
   records in ~/workspace/solomon-kin-platform: the send-email-hook
   brand registry (supabase/functions/send-email-hook/brands.ts,
   19 brands) carries NO aipremieres.com entry, and the
   email-confirmation system's site table (docs/
   email-confirmation-system.md) does not list the property, so the
   redirect pair "https://aipremieres.com/email-confirmed.html" +
   "https://aipremieres.com/**" is NOT confirmed present in the
   Supabase Auth allowlist from anything readable here (the
   dashboard itself is the only other record, and it is not
   readable from this environment). Per the standing rule — note
   it, do not invent it — CONFIRM_URL stays empty until the pair
   and the brand entry are confirmed; kt-auth keeps omitting
   emailRedirectTo and Supabase falls back to the project Site
   URL. The exact remaining steps are in BUILD-NOTES.md (God Mode
   pass section). ***

   PLATFORM STATE for video: the platform schema has no video
   tables/storage bucket for this property yet (see BUILD-NOTES.md,
   draft follow-on migration 0019, drafted under the property's
   internal slug). Accounts are real today; video data activates
   when that migration lands.
   ===================================================================== */
window.KT_CONFIG = {
  SUPABASE_URL: "https://vdppesvpnhoqxfjniplf.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZkcHBlc3ZwbmhvcXhmam5pcGxmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTg0MDYzODksImV4cCI6MjExMzk4MjM4OX0.Y991fJiBb8MqFxUVAiCTG-iS_AEkRZOoEG62BBVDKqU",

  /* Brand keys. APP_DOMAIN is the property's domain
     (aipremieres.com). APP_ID is the internal platform slug the
     property was provisioned under — an identifier, not a brand
     string; it does not change with the rename. */
  APP_DOMAIN: "aipremieres.com",
  APP_ID: "kintube",

  /* EMPTY until the post-purchase wiring pass lands (see header).
     When it does: "https://aipremieres.com/email-confirmed.html",
     plus the matching allowlist pair in the Supabase dashboard. */
  CONFIRM_URL: "",

  /* PROMOTE (self-serve advertising) checkout — Promote pass,
     Jan 1, 2027. KT_ADS_CHECKOUT_LIVE stays FALSE until the
     network's Stripe account finishes activation (Neo's hand at
     the Stripe screen). While false, the Promote creator's button
     reads "Reserve this campaign" and campaigns are written with
     payment_status 'reserved' — no card fields, no fake payment
     UI anywhere. When payments activate: set this true and put
     the Stripe checkout link (the buy.stripe.com pattern the
     network pay pages use) in KT_ADS_CHECKOUT_URL; the creator
     then hands the reserved campaign to that checkout with the
     campaign id as client_reference_id, and the campaign flips to
     'paid' when the payment confirms. */
  KT_ADS_CHECKOUT_LIVE: false,
  KT_ADS_CHECKOUT_URL: "",

  /* The family this property belongs to. */
  CAST_URL: "https://castaistars.com/",
  KINREALM_URL: "https://kinrealmpictures.com/",
  LLC_URL: "https://www.solomonkinllc.com/"
};
