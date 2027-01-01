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
      if (r.error || !viewEl) return;
      var n = r.data ? r.data.views : 0;
      viewEl.textContent = formatCount(n) + " views · ";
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
          if (!r.error && typeof r.data === "number" && viewEl) {
            viewEl.textContent = formatCount(r.data) + " views · ";
          }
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

  /* ch = the seed channel record; vids = its seed videos. Reads
     the channel's catalog rows once and writes each card's true
     view count into the card's meta line. A successful answer is
     the whole truth: a founding video with no row yet has zero
     recorded views. No answer → no card gains a number. */
  function annotateChannelCards(ch, vids) {
    if (!ch.db_id || !db()) return;
    var grid = document.querySelector("[data-chan-grid]");
    if (!grid) return;
    channelViews(ch.db_id).then(function (r) {
      if (r.error) return;
      var byId = {};
      (r.data || []).forEach(function (row) { byId[row.id] = row.views; });
      var cards = grid.querySelectorAll(".vcard");
      Array.prototype.forEach.call(cards, function (card) {
        var a = card.querySelector("a.thumb");
        if (!a) return;
        var m = /[?&]v=([^&]+)/.exec(a.getAttribute("href") || "");
        if (!m) return;
        var v = window.KT_DATA && window.KT_DATA.BY_ID[m[1]];
        if (!v || !v.db_id) return;
        var meta = card.querySelector(".sub-meta");
        if (!meta) return;
        var span = document.createElement("span");
        span.className = "card-views";
        span.textContent = " · " + formatCount(byId[v.db_id] != null ? byId[v.db_id] : 0) + " views";
        meta.appendChild(span);
      });
    });
  }

  /* ---------- shorts shelf wiring ---------- */

  /* Shorts shelf counts (shorts surfacing pass, Jan 1, 2027):
     every [data-views-for="<seed id>"] span under root gets its
     video's REAL view count — one catalog read for all of them.
     Same honesty as annotateChannelCards: a successful answer is
     the whole truth (a db-backed video with no row yet reads
     zero); an error or an unconfigured platform paints nothing,
     and a video with no platform row (samples) never gains a
     number. */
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
    catalogRow: catalogRow,
    channelViews: channelViews,
    reactionCounts: reactionCounts,
    countView: countView,
    setReaction: setReaction,
    wireWatch: wireWatch,
    annotateChannelCards: annotateChannelCards,
    annotateShorts: annotateShorts
  };
})();
