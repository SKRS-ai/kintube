/* =====================================================================
   AI PREMIERES — PROMOTE: self-serve advertising (member layer)
   ---------------------------------------------------------------------
   Neo's directive (Jan 1, 2027, approved 2:57 AM): advertising
   opens to the users. Any member can promote a video — their own
   first, or any public video on the tube — on three flat weekly
   tiers, no auctions:

     SPOTLIGHT  $25/week  — sponsored cards in the AI Premieres feeds
     PREMIERE   $75/week  — the 20-second pre-roll rotation PLUS
                            sponsored cards, on AI Premieres
     NETWORK    $195/week — Premiere, plus sponsored placement on
                            Cast AI Stars and KinRealm Pictures

   The money rail: payments ride the network's one Stripe account.
   Until that account finishes activation, KT_ADS_CHECKOUT_LIVE
   (kt-config.js) is FALSE and this layer is honest about it: the
   button reads "Reserve this campaign", the campaign is written
   with payment_status 'reserved', and a plain note says paid
   checkout opens when payments activate. No card fields, no fake
   payment UI. When the flag flips true, the same button hands the
   reserved campaign to the Stripe checkout URL with the campaign
   id as client_reference_id.

   The back end is draft migration 0023 (kt_ads advertiser
   columns + kt_count_ad_serve). Until it lands, every read/write
   here fails with a missing-relation/column error and the page
   says so plainly — campaigns open when the system table lands —
   never a visible crash, never an invented number. Served-play
   counts come from the kt_ads.serves column the RPC maintains;
   while the back end cannot answer, the dashboard shows dashes.

   Serving rules live in kt-ads.js and mirror the SQL gate: a user
   campaign serves ONLY when approval_status = 'approved' AND
   payment_status = 'paid' AND it is inside its window. Reserved
   campaigns wait — approval alone never serves an unpaid campaign,
   and God Mode approval of a PAID campaign is what starts its
   window (the console resets starts_at/ends_at on approval).
   ===================================================================== */
(function () {
  "use strict";

  /* ---------------- tiers (the approved design) ---------------- */

  var TIERS = {
    spotlight: {
      key: "spotlight", name: "Spotlight", price_cents: 2500,
      scope: "Sponsored cards in the AI Premieres feeds — your video, labeled Promoted, in the home and category shelves.",
      placements: ["feed"]
    },
    premiere: {
      key: "premiere", name: "Premiere", price_cents: 7500,
      scope: "The 20-second pre-roll rotation before features, plus sponsored cards in the feeds — all on AI Premieres.",
      placements: ["preroll", "feed"]
    },
    network: {
      key: "network", name: "Network", price_cents: 19500,
      scope: "Everything in Premiere, plus sponsored placement on Cast AI Stars and KinRealm Pictures — the wider network's AI-video pages.",
      placements: ["preroll", "feed", "network"]
    }
  };
  var TIER_ORDER = ["spotlight", "premiere", "network"];

  function priceFor(tierKey, weeks) {
    var t = TIERS[tierKey];
    if (!t) return null;
    var w = Math.min(4, Math.max(1, parseInt(weeks, 10) || 1));
    return { tier: t, weeks: w, total_cents: t.price_cents * w };
  }

  function money(cents) {
    if (cents == null || isNaN(cents)) return "—";
    return "$" + (cents / 100).toFixed(cents % 100 === 0 ? 0 : 2);
  }

  /* ---------------- campaign state (mirrors the SQL gate) ------- */

  /* The serve gate — the same predicate kt_count_ad_serve enforces
     in the database and kt-ads.js applies in the player. A legacy
     God Mode campaign (no tier) is NOT a user campaign and never
     passes through here. */
  function serveGate(row, now) {
    if (!row || !row.tier) return false;
    if (row.approval_status !== "approved") return false;
    if (row.payment_status !== "paid") return false;
    if (row.active === false) return false;
    var t = (now instanceof Date ? now : new Date(now || Date.now())).getTime();
    if (row.starts_at && new Date(row.starts_at).getTime() > t) return false;
    if (row.ends_at && new Date(row.ends_at).getTime() < t) return false;
    return true;
  }

  /* The dashboard status word for one campaign row. Order matters:
     a rejection is final; an ended window outranks everything but
     rejection; reserved (unpaid) waits ahead of approval state,
     because approval of an unpaid campaign still cannot serve. */
  function campaignStatus(row, now) {
    if (!row) return "—";
    if (row.approval_status === "rejected") return "Rejected";
    var t = (now instanceof Date ? now : new Date(now || Date.now())).getTime();
    if (row.ends_at && new Date(row.ends_at).getTime() < t && row.approval_status === "approved") return "Ended";
    if (row.payment_status !== "paid") return "Reserved";
    if (row.approval_status !== "approved") return "Pending approval";
    if (row.starts_at && new Date(row.starts_at).getTime() > t) return "Scheduled";
    return "Live";
  }

  /* ---------------- platform plumbing --------------------------- */

  function db() {
    return window.KT && window.KT.isConfigured() ? window.KT.client() : null;
  }
  function isMissing(err) {
    if (!err) return false;
    var m = (err.message || "") + " " + (err.code || "");
    return /does not exist|schema cache|Could not find|42P01|PGRST205|42703/i.test(m);
  }
  function wrap(p) {
    return p.then(function (r) {
      if (r.error) r.missing = isMissing(r.error);
      return r;
    }, function (e) { return { data: null, error: e, missing: isMissing(e) }; });
  }

  function checkoutLive() {
    return !!(window.KT_CONFIG && window.KT_CONFIG.KT_ADS_CHECKOUT_LIVE && window.KT_CONFIG.KT_ADS_CHECKOUT_URL);
  }

  /* My channels (all of them — one customer may hold several). */
  function myChannels() {
    var c = db(); if (!c) return Promise.resolve({ data: null, error: { message: "platform-unconfigured" } });
    return window.KT.getCustomerId().then(function (cid) {
      if (!cid) return { data: null, error: { message: "no-customer" } };
      return wrap(c.from("kt_channels").select("*").eq("customer_id", cid));
    });
  }

  /* Videos on the public catalog: mine first when channelIds are
     given, else a title search across the whole public catalog. */
  function catalogVideos(opts) {
    var c = db(); if (!c) return Promise.resolve({ data: null, error: { message: "platform-unconfigured" } });
    var q = c.from("kt_catalog").select("id, title, storage_path, thumb_path, channel_id, channel_name, duration_seconds").order("created_at", { ascending: false }).limit(60);
    if (opts && opts.channelIds && opts.channelIds.length) q = q.in("channel_id", opts.channelIds);
    else if (opts && opts.query) q = q.ilike("title", "%" + opts.query.replace(/[%_]/g, "") + "%");
    return wrap(q);
  }

  function createCampaign(rec) {
    var c = db(); if (!c) return Promise.resolve({ data: null, error: { message: "platform-unconfigured" } });
    return window.KT.getCustomerId().then(function (cid) {
      if (!cid) return { data: null, error: { message: "no-customer" } };
      rec.advertiser_customer_id = cid;
      rec.created_by = cid;
      return wrap(c.from("kt_ads").insert(rec).select().maybeSingle());
    });
  }

  function myCampaigns() {
    var c = db(); if (!c) return Promise.resolve({ data: null, error: { message: "platform-unconfigured" } });
    return window.KT.getCustomerId().then(function (cid) {
      if (!cid) return { data: null, error: { message: "no-customer" } };
      return wrap(c.from("kt_ads").select("*").eq("advertiser_customer_id", cid).order("created_at", { ascending: false }));
    });
  }

  /* Count one serve of a paid campaign (the RPC re-checks the
     whole gate server-side; a refused count is silent). */
  function countServe(adId) {
    var c = db(); if (!c || !adId) return Promise.resolve();
    return wrap(c.rpc("kt_count_ad_serve", { p_ad_id: adId })).then(function () {});
  }

  /* Approved + paid user campaigns for a serving surface
     ('preroll' | 'feed' | 'network'). Client-side gate applied on
     top of the query, so a row the database should not have
     answered still cannot serve. Any failure — including the
     pre-0023 missing columns — resolves to an empty list: house
     promotion carries on and nothing errors visibly. */
  function servableCampaigns(surface) {
    var c = db();
    if (!c || !window.KT || !window.KT.isConfigured()) return Promise.resolve([]);
    var q = c.from("kt_ads").select("*")
      .not("tier", "is", null)
      .eq("approval_status", "approved")
      .eq("payment_status", "paid")
      .eq("active", true)
      .order("created_at", { ascending: true }).limit(50);
    if (surface === "preroll") q = q.in("tier", ["premiere", "network"]);
    if (surface === "network") q = q.eq("tier", "network");
    /* spotlight serves only in feeds; feed surfaces take all tiers */
    return wrap(q).then(function (r) {
      if (r.error || !r.data) return [];
      var now = new Date();
      return r.data.filter(function (row) { return serveGate(row, now); });
    }).catch(function () { return []; });
  }

  window.KT_PROMOTE = {
    TIERS: TIERS,
    TIER_ORDER: TIER_ORDER,
    priceFor: priceFor,
    money: money,
    serveGate: serveGate,
    campaignStatus: campaignStatus,
    checkoutLive: checkoutLive,
    myChannels: myChannels,
    catalogVideos: catalogVideos,
    createCampaign: createCampaign,
    myCampaigns: myCampaigns,
    countServe: countServe,
    servableCampaigns: servableCampaigns
  };
})();
