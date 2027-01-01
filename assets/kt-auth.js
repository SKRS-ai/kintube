/* =====================================================================
   AI PREMIERES — platform client (Supabase Auth)
   ---------------------------------------------------------------------
   The AI Premieres counterpart to the network's per-site auth clients
   (mp-auth.js, yra-auth.js, mak-auth.js, cas-auth.js) — same
   platform project, same contract, so an account created on any
   network domain is the same account here:

     * ONE auth identity (Supabase Auth). The 0009 trigger turns a
       new sign-up into the ONE unified customer from the first
       minute, on any site.
     * Signups here pass app_domain "aipremieres.com" (the
       property's domain — the brand key, see kt-config.js) +
       app_id "kintube" (the internal platform slug, unchanged by
       the Jan 1, 2027 rename to AI Premieres) and a channel_name
       (the name the member's videos publish under). Since the
       master-profile pass (Jan 1, 2027) signups ALSO pass the
       YouTube-customary record: channel_handle (the member's
       unique @handle, format-validated on join.html; uniqueness
       enforced by the platform — kt_channels.handle is UNIQUE in
       draft migration 0019) and date_of_birth (13+ validated on
       join.html, re-validated when the channel is created).
     * VERIFICATION CONTRACT: an account is UNVERIFIED until its
       email is confirmed (auth record email_confirmed_at). The
       verified checkmark on a channel derives from that fact, and
       upload.html refuses its form to unconfirmed sessions. When
       migration 0019 lands, kt_channels.verified mirrors the same
       fact (see the amendment in the draft + BUILD-NOTES).
     * CONFIRM_URL is empty until the aipremieres.com wiring pass
       lands (domain purchase + Supabase allowlist): while empty,
       signUp OMITS emailRedirectTo and Supabase falls back to the
       project Site URL. That is a stated launch condition, not AI
       Premieres wiring — see kt-config.js and BUILD-NOTES.md.
     * MEMBER SURFACES (upload.html, studio.html,
       subscriptions.html, library.html) are session-gated in this
       client: nothing member-facing renders before getSession()
       returns a live session, and an unauthenticated visit is
       redirected to login.html. When the AI Premieres video tables land
       (draft migration 0019), their reads/writes run under
       owner/member RLS — this file adds no video data surface
       until then (launch state, stated plainly on the pages).
     * GOOGLE SIGN-IN (sharing pass, Jan 1, 2027): signInWithGoogle
       runs the platform OAuth flow from the sign-in/join pages; a
       first-time Google member has no channel row, so the pages
       route them through the "finish your channel" step backed by
       needsChannel()/createChannel() below. Until the provider is
       enabled in the dashboard, refusals surface as one calm
       notice (see friendlyError) — never a raw error.

   Requires, in order:
     1. the supabase-js v2 browser bundle (window.supabase)
     2. assets/kt-config.js (window.KT_CONFIG)
   ===================================================================== */
(function () {
  "use strict";

  var cfg = window.KT_CONFIG || {};
  var keyMissing =
    !cfg.SUPABASE_ANON_KEY || cfg.SUPABASE_ANON_KEY.indexOf("__PASTE") === 0;
  var libMissing = typeof window.supabase === "undefined";
  var client = null;

  if (!keyMissing && !libMissing) {
    client = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
  }

  function isConfigured() { return !!client; }

  function configProblem() {
    if (libMissing) return "The sign-in library could not be loaded. Check your connection and reload this page.";
    if (keyMissing) return "The member platform is not connected yet: the project sign-in key has not been added to this site. The public pages are unaffected — please check back shortly.";
    return null;
  }

  /* ---------- error wording: plain language, no raw codes ---------- */
  function friendlyError(err) {
    if (!err) return "Something went wrong. Please try again.";
    var msg = ((err.message || String(err)) + " " + (err.code || "")).toString();
    var low = msg.toLowerCase();
    if (isProviderDisabled(err)) return "Google sign-in is being switched on — please use email for now.";
    if (low.indexOf("duplicate key") !== -1 || low.indexOf("23505") !== -1) return "That @handle is already taken on the tube — handles are unique; pick another.";
    if (low.indexOf("invalid login credentials") !== -1) return "That email and password do not match an account. Check both and try again — or join below if you are new.";
    if (low.indexOf("email not confirmed") !== -1) return "Your account is created but not confirmed yet. Open the confirmation email we sent and follow its link, then sign in.";
    if (low.indexOf("already registered") !== -1 || low.indexOf("already been registered") !== -1) return "An account with this email already exists — on AI Premieres, Cast AI Stars, REALAiiD or any network site, the account is one and the same. Sign in instead.";
    if (low.indexOf("password should be at least") !== -1) return "Your password is too short. Use at least 8 characters.";
    if (low.indexOf("rate limit") !== -1 || low.indexOf("too many") !== -1) return "Too many attempts in a short window. Wait a minute, then try again.";
    if (low.indexOf("failed to fetch") !== -1 || low.indexOf("network") !== -1) return "The platform could not be reached. Check your connection and try again.";
    if (low.indexOf("row-level security") !== -1 || low.indexOf("violates row-level") !== -1) return "Your account records are still being provisioned. Sign out and back in; if this persists, contact the AI Premieres desk.";
    return msg;
  }

  /* ---------- auth (identical contract to the network clients) ---- */
  function pageUrl(name) {
    return window.location.origin + window.location.pathname.replace(/[^/]*$/, "") + name;
  }
  function loginUrl() { return pageUrl("login.html"); }
  function joinUrl() { return pageUrl("join.html"); }

  function getSession() {
    if (!client) return Promise.resolve(null);
    return client.auth.getSession().then(function (r) { return r.data.session; });
  }
  function getUser() {
    return getSession().then(function (s) { return s ? s.user : null; });
  }
  function signIn(email, password) {
    return client.auth.signInWithPassword({ email: email, password: password });
  }
  function signUp(displayName, email, password, channelName, extras) {
    var opts = {
      /* app_domain is the network-wide brand key for the per-domain
         confirmation email (the property's domain,
         aipremieres.com); app_id is this property's internal
         platform slug (unchanged by the rename); channel_name is
         the member's channel on the tube; channel_handle +
         date_of_birth are the customary account record (join.html
         validates both before this call). */
      data: {
        display_name: displayName,
        channel_name: channelName || "",
        channel_handle: (extras && extras.handle) || "",
        date_of_birth: (extras && extras.dob) || "",
        app_domain: cfg.APP_DOMAIN || "aipremieres.com",
        app_id: cfg.APP_ID || "kintube"
      }
    };
    /* CONFIRM_URL empty → no emailRedirectTo: Supabase falls back
       to the project Site URL. Set CONFIRM_URL in kt-config.js in
       the post-purchase wiring pass (domain live + allowlisted). */
    if (cfg.CONFIRM_URL) opts.emailRedirectTo = cfg.CONFIRM_URL;
    return client.auth.signUp({ email: email, password: password, options: opts });
  }
  function resetPassword(email) {
    return client.auth.resetPasswordForEmail(email, { redirectTo: joinUrl() });
  }
  function signOut() {
    if (!client) return Promise.resolve();
    return client.auth.signOut();
  }

  /* ---------- Google sign-in (sharing pass, Jan 1, 2027) ----------
     "Continue with Google" on the sign-in and join pages runs the
     platform's OAuth flow (supabase-js signInWithOAuth). The Google
     provider is switched on in the Supabase dashboard as its own
     step; until it is, the back end refuses, and this layer turns
     that refusal into the calm notice in friendlyError — never a
     raw error, never a dead button. When GoTrue can answer in-page
     it returns an "unsupported provider" error; when it cannot, it
     sends the browser back to redirectTo carrying the refusal in
     the URL, which oauthReturnError() reads on arrival. */
  function isProviderDisabled(err) {
    if (!err) return false;
    if (err.ktProviderDisabled) return true;
    var m = ((err.message || "") + " " + (err.code || "")).toLowerCase();
    return m.indexOf("provider is not enabled") !== -1 || m.indexOf("unsupported provider") !== -1;
  }
  function signInWithGoogle(returnTo) {
    if (!client) return Promise.resolve({ data: null, error: { message: "platform-unconfigured" } });
    return client.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: returnTo || loginUrl() }
    }).then(function (res) {
      if (res && res.error && isProviderDisabled(res.error)) {
        return { data: null, error: { ktProviderDisabled: true, message: res.error.message } };
      }
      return res;
    }, function (e) {
      if (isProviderDisabled(e)) return { data: null, error: { ktProviderDisabled: true, message: e.message } };
      return { data: null, error: e };
    });
  }
  function oauthReturnError() {
    var raw = (window.location.hash || "") + "&" + (window.location.search || "");
    var m = raw.match(/error_description=([^&]+)/) || raw.match(/error=([^&]+)/);
    if (!m) return null;
    try { return decodeURIComponent(m[1].replace(/\+/g, " ")); } catch (e) { return m[1]; }
  }

  /* ---------- the channel step after an OAuth return ----------
     Google supplies a name and an email — never a channel name or
     an @handle — so a first-time Google member's account exists
     with NO kt_channels row (the 0019 creation trigger only fires
     for signups carrying channel metadata). needsChannel() tells
     the sign-in/join pages to show the "finish your channel" step;
     createChannel() writes the row under the member-insert RLS
     policy. The platform silent or the tables absent → "cannot
     tell" → false: the member is never trapped in a step that
     cannot save. */
  function needsChannel() {
    return getSession().then(function (s) {
      if (!s) return false;
      if (!window.KT_ADMIN || !window.KT_ADMIN.myChannel) return false;
      return window.KT_ADMIN.myChannel().then(function (r) {
        if (!r || r.error || r.missing) return false;
        return !r.data;
      }, function () { return false; });
    });
  }
  function createChannel(name, handle) {
    if (!client) return Promise.resolve({ data: null, error: { message: "platform-unconfigured" } });
    return getUser().then(function (user) {
      return getCustomerId().then(function (cid) {
        if (!cid) return { data: null, error: { message: "Your account records are still being provisioned. Sign out and back in, then try again." } };
        var row = { customer_id: cid, name: name, handle: handle, approval_status: "pending" };
        /* verified mirrors the member's confirmed email — the same
           fact public.kt_sync_channel_verified maintains for the
           email flow. A Google account arrives email-confirmed, so
           its channel is born carrying the checkmark it earned. */
        var confirmed = user && (user.email_confirmed_at || user.confirmed_at);
        if (confirmed) { row.verified = true; row.verified_at = confirmed; }
        return client.from("kt_channels").insert(row).select().single().then(
          function (r) { return r; },
          function (e) { return { data: null, error: e }; });
      }, function (e) { return { data: null, error: e }; });
    });
  }
  function onAuthChange(cb) {
    if (client) client.auth.onAuthStateChange(function (_evt, session) { cb(session); });
  }

  /* The unified customer behind the session (migration 0009 RPC) —
     the same customer row every network site resolves. */
  function getCustomerId() {
    if (!client) return Promise.resolve(null);
    return client.rpc("current_customer_id").then(function (r) {
      if (r.error) throw r.error;
      return r.data || null;
    });
  }

  /* ---------- the session gate for member surfaces -----------------
     upload.html, studio.html, subscriptions.html and library.html
     carry [data-gate] sections that stay hidden until this resolves
     a live session. No session → redirect to login.html with a
     return path. Presentation gating over an account-only surface
     today; when the video tables land, RLS is the data gate. */
  function requireSession(returnTo) {
    return getSession().then(function (session) {
      if (!session) {
        var target = loginUrl();
        if (returnTo) target += "?next=" + encodeURIComponent(returnTo);
        window.location.replace(target);
        return null;
      }
      return session;
    });
  }
  function openGate() {
    document.querySelectorAll("[data-gate]").forEach(function (el) {
      el.hidden = false;
      el.classList.add("open");
    });
    var wait = document.querySelector("[data-gate-wait]");
    if (wait) wait.style.display = "none";
  }

  window.KT = {
    isConfigured: isConfigured,
    configProblem: configProblem,
    friendlyError: friendlyError,
    client: function () { return client; },
    getSession: getSession,
    getUser: getUser,
    signIn: signIn,
    signUp: signUp,
    resetPassword: resetPassword,
    signOut: signOut,
    signInWithGoogle: signInWithGoogle,
    isProviderDisabled: isProviderDisabled,
    oauthReturnError: oauthReturnError,
    needsChannel: needsChannel,
    createChannel: createChannel,
    pageUrl: pageUrl,
    onAuthChange: onAuthChange,
    loginUrl: loginUrl,
    joinUrl: joinUrl,
    getCustomerId: getCustomerId,
    requireSession: requireSession,
    openGate: openGate
  };
})();
