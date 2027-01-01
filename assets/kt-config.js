/* =====================================================================
   KINTUBE — platform client configuration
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

   WHAT THIS SITE IS on the platform: KinTube is the network's tube
   for AI-GENERATED VIDEOS ONLY — a separate project from Cast AI
   Stars (the registry), and a sibling of it in the Solomon Kin
   network. Its accounts are platform accounts: the 0009 trigger
   turns a sign-up on ANY network domain into the ONE unified
   customer. What is THIS property's own is the brand key: signups
   pass app_domain "kintube" + app_id "kintube" (below) so the
   platform's per-domain confirmation email (send-email-hook brand
   registry) can brand the message for KinTube once its entry is
   added, and return the member to KinTube's confirmation page.

   *** DOMAIN STATE (honest, Dec 31, 2026): KinTube has NO domain
   yet — none verified, none purchased. APP_DOMAIN "kintube" is a
   WORKING LABEL ONLY, chosen so the brand key exists in the code
   from day one; it is not a domain and must never be presented as
   one. When Neo selects and purchases the real domain, the parent
   agent updates, in one pass: APP_DOMAIN here, CONFIRM_URL here,
   the build.py BASE, the Supabase Auth redirect allowlist, and
   the send-email-hook brand registry. Until then CONFIRM_URL is
   EMPTY: kt-auth.js then omits emailRedirectTo, and Supabase falls
   back to the project Site URL — stated here so nobody mistakes
   the fallback for KinTube wiring. ***

   PLATFORM STATE for video: the platform schema has no KinTube
   site-enum value and no video tables/storage bucket yet (see
   BUILD-NOTES.md, draft follow-on migration 0019). Accounts are
   real today; video data activates when that migration lands.
   ===================================================================== */
window.KT_CONFIG = {
  SUPABASE_URL: "https://vdppesvpnhoqxfjniplf.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZkcHBlc3ZwbmhvcXhmam5pcGxmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTg0MDYzODksImV4cCI6MjExMzk4MjM4OX0.Y991fJiBb8MqFxUVAiCTG-iS_AEkRZOoEG62BBVDKqU",

  /* Brand keys. APP_DOMAIN is a WORKING LABEL ("kintube"), NOT a
     domain — see the header. APP_ID is this property's platform
     slug. */
  APP_DOMAIN: "kintube",
  APP_ID: "kintube",

  /* EMPTY until a real domain exists (see header). When the domain
     lands: "https://<domain>/email-confirmed.html", plus the
     matching allowlist pair in the Supabase dashboard. */
  CONFIRM_URL: "",

  /* The family this property belongs to. */
  CAST_URL: "https://castaistars.com/",
  KINREALM_URL: "https://kinrealmpictures.com/",
  LLC_URL: "https://www.solomonkinllc.com/"
};
