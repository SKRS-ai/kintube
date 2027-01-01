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
   directive). Its domain is aipremieres.com — purchase in progress
   at IONOS — and https://aipremieres.com is the canonical base
   going forward (build.py BASE already points there). APP_DOMAIN
   below is that domain. APP_ID stays "kintube": it is the internal
   platform slug this property was provisioned under, an identifier
   rather than a brand string, and it is deliberately NOT renamed
   (same rule as the kt- file prefixes). CONFIRM_URL is still EMPTY
   by design until the post-purchase wiring pass lands: the domain
   live on hosting + the pair "https://aipremieres.com/
   email-confirmed.html" and "https://aipremieres.com/**" added to
   the Supabase Auth redirect allowlist. While it is empty, kt-auth
   omits emailRedirectTo and Supabase falls back to the project
   Site URL — a stated launch condition, not AI Premieres wiring.
   The send-email-hook brand registry entry for this property is
   the same pass's follow-on. ***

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

  /* The family this property belongs to. */
  CAST_URL: "https://castaistars.com/",
  KINREALM_URL: "https://kinrealmpictures.com/",
  LLC_URL: "https://www.solomonkinllc.com/"
};
