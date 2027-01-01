/* =====================================================================
   AI PREMIERES — PROMOTED · NETWORK SLOT (standalone embed)
   ---------------------------------------------------------------------
   The Network tier's off-tube half: a self-contained module the
   sister sites (Cast AI Stars, KinRealm Pictures) drop in with one
   script tag and one container div — see the integration note in
   BUILD-NOTES.md (Promote pass, Jan 1, 2027). It has NO dependency
   on the tube's own scripts: it reads approved NETWORK campaigns
   straight from the platform's public REST surface with the anon
   key (row-level security governs what an anonymous read can see),
   renders one labeled "Promoted" card per campaign, and counts a
   serve through the same kt_count_ad_serve RPC the tube uses —
   the RPC re-checks approval + payment + window server-side, so
   nothing here can make an unpaid or unapproved campaign count.

   Configuration (optional): set window.KT_NETWORK_ADS before the
   script tag to override the platform endpoint/key, e.g. for a
   future project move. Defaults are the live platform values —
   the same public anon key every network site ships.

   Markup contract:
     <div data-kt-network-ad></div>
     <script src="https://aipremieres.com/assets/promoted-network.js" defer></script>
   An empty or unanswerable platform leaves the container empty —
   the host page is never broken by this module.
   ===================================================================== */
(function () {
  "use strict";

  var cfg = window.KT_NETWORK_ADS || {};
  var BASE = cfg.SUPABASE_URL || "https://vdppesvpnhoqxfjniplf.supabase.co";
  var KEY = cfg.SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZkcHBlc3ZwbmhvcXhmam5pcGxmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTg0MDYzODksImV4cCI6MjExMzk4MjM4OX0.Y991fJiBb8MqFxUVAiCTG-iS_AEkRZOoEG62BBVDKqU";

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (m) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m];
    });
  }

  function headers() {
    return { "apikey": KEY, "Authorization": "Bearer " + KEY, "Content-Type": "application/json" };
  }

  function gate(row) {
    if (!row || row.tier !== "network") return false;
    if (row.approval_status !== "approved" || row.payment_status !== "paid") return false;
    if (row.active === false) return false;
    var t = Date.now();
    if (row.starts_at && new Date(row.starts_at).getTime() > t) return false;
    if (row.ends_at && new Date(row.ends_at).getTime() < t) return false;
    return true;
  }

  function countServe(id) {
    try {
      fetch(BASE + "/rest/v1/rpc/kt_count_ad_serve", {
        method: "POST", headers: headers(),
        body: JSON.stringify({ p_ad_id: id })
      }).catch(function () {});
    } catch (e) { /* counting is best-effort; rendering is the job */ }
  }

  function cardHTML(ad) {
    var title = String(ad.name || "Promoted video").replace(/ — Promote$/, "");
    var media = ad.creative_type === "image"
      ? '<img src="' + esc(ad.creative_url) + '" alt="" loading="lazy" style="width:100%;height:100%;object-fit:cover">'
      : '<video src="' + esc(ad.creative_url) + '" muted loop autoplay playsinline preload="metadata" style="width:100%;height:100%;object-fit:cover"></video>';
    return '<article style="max-width:420px;border:1px solid rgba(127,127,127,.35);border-radius:14px;overflow:hidden;font-family:inherit">'
      + '<a href="' + esc(ad.click_url) + '" rel="sponsored noopener" style="display:block;position:relative;aspect-ratio:16/9;background:#000">'
      + media
      + '<span style="position:absolute;top:8px;left:8px;background:rgba(0,0,0,.72);color:#fff;font-size:11px;letter-spacing:.08em;text-transform:uppercase;padding:3px 8px;border-radius:999px">Promoted</span></a>'
      + '<div style="padding:10px 14px"><strong style="font-size:15px"><a href="' + esc(ad.click_url) + '" rel="sponsored noopener" style="color:inherit;text-decoration:none">'
      + esc(title) + '</a></strong>'
      + '<p style="margin:4px 0 0;font-size:12.5px;opacity:.75">Promoted on the network via AI Premieres.</p></div></article>';
  }

  function fill(container) {
    var now = new Date().toISOString();
    var url = BASE + "/rest/v1/kt_ads?select=*&tier=eq.network&approval_status=eq.approved"
      + "&payment_status=eq.paid&active=eq.true"
      + "&starts_at=lte." + encodeURIComponent(now) + "&ends_at=gte." + encodeURIComponent(now)
      + "&order=created_at.asc&limit=10";
    fetch(url, { headers: headers() }).then(function (r) {
      if (!r.ok) return null;
      return r.json();
    }).then(function (rows) {
      if (!rows || !rows.length) return;
      var good = rows.filter(gate);
      if (!good.length) return;
      container.innerHTML = good.map(cardHTML).join("");
      container.style.display = "flex";
      container.style.flexWrap = "wrap";
      container.style.gap = "16px";
      good.forEach(countServe);
    }).catch(function () { /* leave the slot empty — never break the host page */ });
  }

  function init() {
    var slots = document.querySelectorAll("[data-kt-network-ad]");
    for (var i = 0; i < slots.length; i++) fill(slots[i]);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  window.KT_NETWORK_ADS_MODULE = { gate: gate, cardHTML: cardHTML };
})();
