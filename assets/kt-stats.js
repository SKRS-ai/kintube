/* =====================================================================
   AI PREMIERES — real analytics (views + Bravo/Splat reactions)
   ---------------------------------------------------------------------
   Loaded after assets/kt-admin.js on every page (the SCRIPTS block
   in build.py). This is the ONLY reader/writer of the tube's public
   numbers, and it invents nothing:

     * VIEW COUNTS come from public.kt_catalog (migration 0019's
       public view over kt_videos) — the row's own views column.
     * A PLAY is counted by the kt_count_view RPC (draft migration
       0020): the watch page fires it on the feature's first 'play'
       event, once per viewing session per video (sessionStorage
       guard, the same session persistence the player pass uses for
       playbackRate). Page loads never count; the pre-roll element
       is a different element and never counts.
     * REACTION COUNTS (Bravo = 'like', Splat = 'dislike' in the
       platform's kind vocabulary — Concept B, Neo's corrected
       pick, Jan 1, 2027: clapping hands + the tomato splat, the
       old show-business verdicts, never thumbs) are
       counted LIVE from public.kt_reactions by the
       kt_reaction_counts RPC (0020) — RLS lets a member read only
       their own reaction rows, so the aggregate count is a
       security-definer question, and the same call returns the
       viewer's own kind for the pressed state.
     * REACTION WRITES are the viewer's own kt_reactions row
       (insert/upsert to set, delete to clear), under the member
       RLS policy — then the counts are RE-READ from the platform
       before they are painted. Signed-out clicks go to sign-in
       with a return path, YouTube-style.
     * FALLBACK HONESTY: a number is painted only when the platform
       answered for it. A catalog query that succeeds and finds no
       row reports the true recorded state — zero. A query or RPC
       that errors (platform unreachable, 0020 not yet applied)
       paints nothing: the watch page keeps the neutral dash its
       markup ships with, and channel cards keep no count at all.
       Sample listings have no platform row (no db_id in the seed
       data) — their reaction buttons ship disabled and nothing
       about them is ever counted.

     * CARD META LINES (card-meta pass, Jan 1, 2027): every
       video card carries "N views • <uploaded>" directly under
       its title. annotateCardMeta paints the views half from
       ONE batched kt_catalog read per call (a true zero paints
       "0 views"; an error leaves the shipped dash) and the
       uploaded half from the record's own date through the
       shared relative-time formatter (absolute date on the
       title attribute). Sample listings render no views span
       at all — they are not countable videos.

   The founding catalog rows this layer reads are seeded by draft
   migration 0020 under the deterministic ids the seed data carries
   as db_id (build.py DB_VIDEO_IDS + the studio channels' db_id).
   Until 0020 is applied, kt_catalog answers empty and the RPCs do
   not exist — the pages show the zero/unavailable states above,
   exactly as designed.

   Requires, in order: the supabase-js bundle, assets/kt-config.js,
   assets/kt-auth.js (window.KT). assets/kt-admin.js is optional —
   its isMissing() classifier is reused when present.
   ===================================================================== */
(function () {
  "use strict";

  function db() {
    return window.KT && window.KT.isConfigured() ? window.KT.client() : null;
  }
  function unavailable() {
    return Promise.resolve({ data: null, error: { message: "platform-unconfigured", ktMissing: true } });
  }
  function isMissing(err) {
    if (window.KT_ADMIN && window.KT_ADMIN.isMissing) return window.KT_ADMIN.isMissing(err);
    if (!err) return false;
    if (err.ktMissing) return true;
    var m = (err.message || "") + " " + (err.code || "");
    return /does not exist|schema cache|Could not find|42P01|PGRST205|42883/i.test(m);
  }
  function wrap(p) {
    return p.then(function (r) {
      if (r.error) r.missing = isMissing(r.error);
      return r;
    }, function (e) {
      return { data: null, error: e, missing: isMissing(e) };
    });
  }

  /* Full numbers, grouped — Neo: "we should know the number." */
  function formatCount(n) {
    var v = Number(n);
    if (!isFinite(v) || v < 0) v = 0;
    return v.toLocaleString("en-US");
  }

  /* ---------- dates: the shared formatters (card-meta pass) ---------- */

  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
                "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  /* "2026-12-31" (or an ISO timestamp) -> "Dec 31, 2026". The
     card renderers (build.py's abs_date_py, kt-data.js's
     KT_ABS_DATE) print this form; this twin serves the watch
     page, whose date arrives at runtime. */
  function absDate(iso) {
    if (!iso) return "";
    var d = String(iso).slice(0, 10).split("-");
    if (d.length !== 3) return "";
    var m = parseInt(d[1], 10), day = parseInt(d[2], 10);
    if (!(m >= 1 && m <= 12) || !(day >= 1 && day <= 31)) return "";
    return MONTHS[m - 1] + " " + day + ", " + d[0];
  }

  /* THE one relative-time formatter for the whole tube
     (card-meta pass, Jan 1, 2027): a record date -> "3 days
     ago". Boundaries: under a minute "just now"; minutes;
     hours; days under a week; weeks under a 30-day month;
     months under a 365-day year; years beyond. A date in the
     future (clock skew) reads "just now" — never a negative
     age. Unparseable input returns "" and callers keep the
     absolute text they shipped with. */
  function relTime(iso, now) {
    var t = Date.parse(iso);
    if (!isFinite(t)) return "";
    var n = now != null ? now : Date.now();
    var s = Math.floor((n - t) / 1000);
    if (s < 60) return "just now";
    var m = Math.floor(s / 60);
    if (m < 60) return m + (m === 1 ? " minute ago" : " minutes ago");
    var h = Math.floor(m / 60);
    if (h < 24) return h + (h === 1 ? " hour ago" : " hours ago");
    var d = Math.floor(h / 24);
    if (d < 7) return d + (d === 1 ? " day ago" : " days ago");
    if (d < 30) { var w = Math.floor(d / 7); return w + (w === 1 ? " week ago" : " weeks ago"); }
    if (d < 365) { var mo = Math.floor(d / 30); return mo + (mo === 1 ? " month ago" : " months ago"); }
    var y = Math.floor(d / 365);
    return y + (y === 1 ? " year ago" : " years ago");
  }

  /* Paint relative text into every [data-rel-date] under root.
     The element's title attribute already carries the absolute
     date from the renderers; an unparseable date keeps the
     absolute text it shipped with. */
  function applyRelDates(root) {
    var scope = root || document;
    if (!scope.querySelectorAll) return;
    Array.prototype.forEach.call(scope.querySelectorAll("[data-rel-date]"), function (el) {
      var r = relTime(el.getAttribute("data-rel-date"));
      if (r) el.textContent = r;
    });
  }

  /* ---------- card meta lines (card-meta pass, Jan 1, 2027) ---------- */

  /* Every card's meta line — "N views • <uploaded>", directly
     under the title (Neo's order) — is painted HERE, from the
     live catalog, in ONE batched read for every [data-card-views]
     span under root (the annotateShorts batching pattern, widened
     to all cards). Dates need no network: applyRelDates runs
     first, from the records' own dates. Honesty, same as
     everywhere in this layer: a successful read is the whole
     truth (a catalog video with no row yet, or a row at zero,
     paints "0 views" — never blanked, never inflated); an error
     or an unconfigured platform paints nothing and the span keeps
     the neutral dash it shipped with. Sample listings render no
     span at all (the renderers omit it) — they are not countable
     videos and never gain a number here. */
  /* When no count can be read (platform unconfigured or the read
     failed), the views span hides rather than sitting on its
     shipped dash — a permanent "– views" reads as breakage, and
     counts stay real or absent, never decorative (Jan 2, 2027). */
  function hideViews(spans) {
    Array.prototype.forEach.call(spans, function (span) {
      span.style.display = "none";
      var sib = span.nextSibling;
      if (sib && sib.nodeType === 3 && /·/.test(sib.textContent)) sib.textContent = "";
    });
  }
  function annotateCardMeta(root) {
    var scope = root || document;
    if (!scope.querySelectorAll) return;
    applyRelDates(scope);
    var spans = scope.querySelectorAll("[data-card-views]");
    if (!spans.length) return;
    if (!db()) { hideViews(spans); return; }
    var byDb = {};
    Array.prototype.forEach.call(spans, function (span) {
      var id = span.getAttribute("data-card-views");
      if (id) { byDb[id] = byDb[id] || []; byDb[id].push(span); }
    });
    var ids = Object.keys(byDb);
    if (!ids.length) return;
    var c = db();
    wrap(c.from("kt_catalog").select("id, views").in("id", ids)).then(function (r) {
      if (r.error) {
        ids.forEach(function (id) { hideViews(byDb[id] || []); });
        return;
      }
      var views = {};
      (r.data || []).forEach(function (row) { views[row.id] = row.views; });
      ids.forEach(function (id) {
        byDb[id].forEach(function (span) {
          span.textContent = formatCount(views[id] != null ? views[id] : 0) + " views";
        });
      });
    });
  }

  /* ---------- reads ---------- */

  /* The catalog row for one video (views + likes columns). A
     successful answer with data = null means the title is not in
     the catalog yet — its recorded counts are zero. */
  function catalogRow(dbId) {
    var c = db(); if (!c) return unavailable();
    return wrap(c.from("kt_catalog").select("id, views, likes").eq("id", dbId).maybeSingle());
  }

  /* Every catalog row for one channel (id + views), for the
     channel page's card counts. */
  function channelViews(channelDbId) {
    var c = db(); if (!c) return unavailable();
    return wrap(c.from("kt_catalog").select("id, views").eq("channel_id", channelDbId));
  }

  /* Live reaction counts for one video, counted from kt_reactions
     by the 0020 RPC, plus the signed-in viewer's own kind. */
  function reactionCounts(dbId) {
    var c = db(); if (!c) return unavailable();
    return wrap(c.rpc("kt_reaction_counts", { p_video_id: dbId })).then(function (r) {
      if (r.error) return r;
      var row = Array.isArray(r.data) ? r.data[0] : r.data;
      if (!row) return { data: { likes: 0, dislikes: 0, myKind: null }, error: null, missing: false };
      return {
        data: {
          likes: Number(row.likes) || 0,
          dislikes: Number(row.dislikes) || 0,
          myKind: row.my_kind || null
        },
        error: null, missing: false
      };
    });
  }

  /* ---------- writes ---------- */

  /* Count one play. Returns the platform's new view count for the
     video, or an error (pre-0020 the RPC does not exist — the play
     is simply not recorded, and the displayed count is not moved). */
  function countView(dbId) {
    var c = db(); if (!c) return unavailable();
    return wrap(c.rpc("kt_count_view", { p_video_id: dbId }));
  }

  /* Set (kind = 'like' | 'dislike') or clear (kind = null) the
     signed-in viewer's own reaction row. The caller checks the
     session first (signed-out goes to sign-in instead); this
     resolves the unified customer and writes under member RLS. */
  function setReaction(dbId, kind) {
    var c = db(); if (!c) return unavailable();
    return window.KT.getCustomerId().then(function (cid) {
      if (!cid) return { data: null, error: { message: "no-customer" }, missing: false };
      if (kind) {
        return wrap(c.from("kt_reactions").upsert(
          { customer_id: cid, video_id: dbId, kind: kind },
          { onConflict: "customer_id,video_id" }
        ));
      }
      return wrap(c.from("kt_reactions").delete().eq("customer_id", cid).eq("video_id", dbId));
    }, function (e) {
      return { data: null, error: e, missing: isMissing(e) };
    });
  }

  /* ---------- watch page wiring ---------- */

  /* v = the seed video record; vid = the feature <video> element.
     Paints the true view count into [data-view-count], the true
     Bravo/Splat counts into the pills, counts the play, and
     runs the reaction buttons. Videos without a platform row
     (samples) get disabled buttons and no numbers — nothing about
     them is counted or displayed. */
  function wireWatch(v, vid) {
    var likeBtn = document.querySelector("[data-like]");
    var dislikeBtn = document.querySelector("[data-dislike]");
    if (!likeBtn || !dislikeBtn) return;
    var likeCount = document.querySelector("[data-like-count]");
    var dislikeCount = document.querySelector("[data-dislike-count]");
    var viewEl = document.querySelector("[data-view-count]");
    /* The under-title meta line's views span (card-meta pass,
       Jan 1, 2027): the same true count, without the desc-meta
       line's trailing separator. Painted wherever the catalog
       answer paints [data-view-count], and again when this
       viewer's own play is counted. */
    var plainEls = document.querySelectorAll("[data-view-count-plain]");
    function paintViews(n) {
      if (viewEl) viewEl.textContent = formatCount(n) + " views · ";
      Array.prototype.forEach.call(plainEls, function (el) {
        el.textContent = formatCount(n) + " views";
      });
    }

    if (!v.db_id || !db()) {
      likeBtn.disabled = true;
      dislikeBtn.disabled = true;
      var why = v.db_id
        ? "Reactions reach the platform when it answers — this page could not reach it."
        : "Reactions open when this title is in the catalog.";
      likeBtn.title = why;
      dislikeBtn.title = why;
      return;
    }

    var myKind = null;
    var busy = false;

    function paint(rc) {
      likeCount.textContent = formatCount(rc.likes);
      dislikeCount.textContent = formatCount(rc.dislikes);
      myKind = rc.myKind || null;
      likeBtn.classList.toggle("on", myKind === "like");
      dislikeBtn.classList.toggle("on", myKind === "dislike");
      likeBtn.setAttribute("aria-pressed", myKind === "like" ? "true" : "false");
      dislikeBtn.setAttribute("aria-pressed", myKind === "dislike" ? "true" : "false");
    }
    function refreshCounts() {
      return reactionCounts(v.db_id).then(function (r) {
        if (!r.error) paint(r.data);
      });
    }

    /* The recorded view count, from the catalog row. A successful
       answer with no row is the true state before 0020 seeds the
       title: zero recorded views. An error paints nothing. */
    catalogRow(v.db_id).then(function (r) {
      if (r.error) return;
      paintViews(r.data ? r.data.views : 0);
    });
    refreshCounts();

    /* The play itself: the feature's first 'play' event — never
       the page load, never the pre-roll (a different element) —
       once per viewing session per video. The platform's returned
       count replaces the displayed one. */
    if (vid && v.src) {
      var key = "kt_viewed_" + v.db_id;
      var counted = false;
      try { counted = !!sessionStorage.getItem(key); } catch (e) { /* private mode: count once per page view */ }
      vid.addEventListener("play", function () {
        if (counted) return;
        counted = true;
        try { sessionStorage.setItem(key, "1"); } catch (e) { /* the in-page guard above still holds */ }
        countView(v.db_id).then(function (r) {
          if (!r.error && typeof r.data === "number") paintViews(r.data);
        });
      });
    }

    function react(kind) {
      if (busy) return;
      window.KT.getSession().then(function (session) {
        if (!session) {
          /* YouTube-style: reacting takes an account. Sign-in
             returns the viewer to this watch page. */
          window.location.href = window.KT.loginUrl() + "?next=" + encodeURIComponent(window.location.href);
          return;
        }
        busy = true;
        setReaction(v.db_id, myKind === kind ? null : kind).then(function (r) {
          busy = false;
          if (r.error) return;
          /* Counts are re-read from the platform after the write —
             the painted number is the database's, not the click's. */
          refreshCounts();
        });
      });
    }
    likeBtn.addEventListener("click", function () { react("like"); });
    dislikeBtn.addEventListener("click", function () { react("dislike"); });
  }

  /* ---------- channel page wiring ---------- */

  /* ch = the seed channel record; vids = its seed videos.
     Since the card-meta pass (Jan 1, 2027) every card carries
     its own meta line with a [data-card-views] span, so the
     channel page's counts are painted by annotateCardMeta over
     the grid — the channel-scoped append into .sub-meta this
     function used to do would double-print the count beside
     the new line. The signature stays for the channel page's
     call; the work is the shared annotator's. */
  function annotateChannelCards(ch, vids) {
    var grid = document.querySelector("[data-chan-grid]");
    if (!grid) return;
    annotateCardMeta(grid);
  }

  /* ---------- shorts shelf wiring ---------- */

  /* Shorts shelf counts (shorts surfacing pass, Jan 1, 2027;
     superseded by the card-meta pass the same night: short
     cards now carry the standard meta line and are painted by
     annotateCardMeta — this reader remains for any legacy
     [data-views-for] span, and finds none in the current
     templates). Every [data-views-for="<seed id>"] span under
     root gets its video's REAL view count — one catalog read
     for all of them. Same honesty as everywhere in this layer:
     a successful answer is the whole truth (a db-backed video
     with no row yet reads zero); an error or an unconfigured
     platform paints nothing, and a video with no platform row
     (samples) never gains a number. */
  function annotateShorts(root) {
    var scope = root || document;
    var spans = scope.querySelectorAll ? scope.querySelectorAll("[data-views-for]") : [];
    if (!spans.length || !db()) return;
    var byDb = {};
    Array.prototype.forEach.call(spans, function (span) {
      var v = window.KT_DATA && window.KT_DATA.BY_ID[span.getAttribute("data-views-for")];
      if (v && v.db_id) { byDb[v.db_id] = byDb[v.db_id] || []; byDb[v.db_id].push(span); }
    });
    var ids = Object.keys(byDb);
    if (!ids.length) return;
    var c = db();
    wrap(c.from("kt_catalog").select("id, views").in("id", ids)).then(function (r) {
      if (r.error) return;
      var views = {};
      (r.data || []).forEach(function (row) { views[row.id] = row.views; });
      ids.forEach(function (id) {
        byDb[id].forEach(function (span) {
          span.textContent = " · " + formatCount(views[id] != null ? views[id] : 0) + " views";
        });
      });
    });
  }

  window.KT_STATS = {
    available: function () { return !!db(); },
    formatCount: formatCount,
    absDate: absDate,
    relTime: relTime,
    applyRelDates: applyRelDates,
    annotateCardMeta: annotateCardMeta,
    catalogRow: catalogRow,
    channelViews: channelViews,
    reactionCounts: reactionCounts,
    countView: countView,
    setReaction: setReaction,
    wireWatch: wireWatch,
    annotateChannelCards: annotateChannelCards,
    annotateShorts: annotateShorts
  };

  /* Boot (card-meta pass, Jan 1, 2027): static cards ship in
     the page body and the inline render scripts run before
     DOMContentLoaded, so one pass over the document covers
     everything present at load; surfaces rendered later
     (the watch rail, the library's saved shelf) call
     annotateCardMeta on their own roots as they render. */
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { annotateCardMeta(document); });
  } else {
    annotateCardMeta(document);
  }
})();
