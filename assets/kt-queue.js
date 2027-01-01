/* =====================================================================
   AI PREMIERES — the AUTOPLAY QUEUE: a site-wide shuffle-bag
   (autoplay rework, Jan 1, 2027; Neo's direction, 2:58 AM).

   Neo, watching autoplay: it "should cycle through all of the
   videos that are loaded on the channel including any new videos
   loaded by any other member that joins" — the whole SITE's
   library, randomized. The watch-experience pass's queue was the
   same-channel suggestion list, so with a small library the same
   few videos repeated. This module replaces that logic:

   THE LIBRARY is every playable video on the site, from both
   sources, as equal citizens:
     * the seed library (assets/kt-data.js) — founding films,
       mirrored network videos, and any seed entry with a stream;
     * the platform's live catalog (public.kt_catalog — live,
       approved, public rows): mirrored titles already in the seed
       are recognized by db_id and counted ONCE; rows with no seed
       entry are member uploads and join as catalog citizens whose
       watch URL is watch.html?v=<uuid> (the watch page resolves
       the id against the catalog when the seed has no such id).
   A seed listing with NO stream (the labeled samples — no file
   exists) cannot be a stop in a playing cycle: nothing plays on
   its page, so the chain would die there. Playability, not
   provenance, is the criterion — a seed-only video WITH a stream
   is in; a catalog row is in; a streamless listing is not.

   THE BAG is shuffle-bag semantics over that library: a random
   order with NO repeats until every video has played once, then
   a fresh reshuffle that never opens with the video that just
   finished (no back-to-back repeat across the boundary either).
   The bag persists in sessionStorage, so it survives the page
   navigation autoplay itself performs. Each watch page reconciles
   the bag against the freshly-read library: the current video is
   marked played wherever it sat, vanished videos drop out, and
   NEW arrivals are inserted at random positions in the unplayed
   remainder — a member's fresh upload joins the running cycle,
   it does not wait for the next reshuffle.

   If the catalog fetch fails or the platform is unconfigured, the
   bag runs on the seed library alone — never an empty queue
   while playable seed videos exist.

   The watch page calls KT_QUEUE.prepare(currentKey) once per
   load; it resolves to { next, nextUrl, upcoming } — the autoplay
   target for kt-player.js (which still runs the destination
   page's own pre-roll treatment on arrival; this module never
   touches the promo element) and the "Up next" rail's contents,
   which are the queue's actual upcoming order.

   Requires, in order: the supabase-js bundle, assets/kt-config.js,
   assets/kt-auth.js (window.KT), assets/kt-data.js
   (window.KT_DATA). Every platform access degrades to the seed
   library on any failure.
   ===================================================================== */
(function () {
  "use strict";

  var BAG_KEY = "kt_autoplay_bag";
  var FETCH_TIMEOUT_MS = 3500;
  var RAIL_MAX = 8;

  /* ---------------- small helpers ---------------- */

  function esc(s) {
    return window.KT_ESC ? window.KT_ESC(s == null ? "" : String(s)) : String(s == null ? "" : s);
  }
  function fmtDur(seconds) {
    var s = parseInt(seconds, 10);
    if (!isFinite(s) || s < 0) return "";
    var m = Math.floor(s / 60), r = s % 60;
    return m + ":" + (r < 10 ? "0" : "") + r;
  }
  /* "2026-12-31" (or an ISO timestamp) -> "Dec 31, 2026" — the
     same absolute form the card renderers print (build.py's
     abs_date_py / kt-data.js's KT_ABS_DATE twins), for the rail
     meta line of a catalog citizen, whose date is its row's
     created_at. */
  function absDate(iso) {
    if (!iso) return "";
    var d = String(iso).slice(0, 10).split("-");
    if (d.length !== 3) return "";
    var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    var m = parseInt(d[1], 10), day = parseInt(d[2], 10);
    if (!(m >= 1 && m <= 12) || !(day >= 1 && day <= 31)) return "";
    return months[m - 1] + " " + day + ", " + d[0];
  }
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function publicUrl(bucket, path) {
    if (!path) return null;
    if (/^https?:\/\//i.test(path)) return path;
    var base = window.KT_CONFIG && window.KT_CONFIG.SUPABASE_URL;
    if (!base) return null;
    return String(base).replace(/\/+$/, "") + "/storage/v1/object/public/" + bucket + "/"
      + String(path).split("/").map(function (seg) { return encodeURIComponent(seg); }).join("/");
  }

  /* ---------------- the platform ---------------- */

  function db() {
    return window.KT && window.KT.isConfigured() ? window.KT.client() : null;
  }
  var CATALOG_COLS = "id, channel_id, channel_name, channel_handle, channel_verified, "
    + "title, description, category, storage_path, thumb_path, duration_seconds, created_at";

  /* The live catalog rows, or null on ANY failure (unconfigured,
     error, timeout) — null is the seed-fallback signal, never an
     exception and never an empty-but-authoritative answer. */
  function fetchCatalog() {
    var c = db();
    if (!c) return Promise.resolve(null);
    return new Promise(function (resolve) {
      var done = false;
      var timer = setTimeout(function () { if (!done) { done = true; resolve(null); } }, FETCH_TIMEOUT_MS);
      try {
        c.from("kt_catalog").select(CATALOG_COLS).then(function (r) {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve(r && !r.error && r.data ? r.data : null);
        }, function () {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve(null);
        });
      } catch (e) {
        if (!done) { done = true; clearTimeout(timer); resolve(null); }
      }
    });
  }
  function fetchCatalogRow(id) {
    var c = db();
    if (!c) return Promise.resolve(null);
    return new Promise(function (resolve) {
      var done = false;
      var timer = setTimeout(function () { if (!done) { done = true; resolve(null); } }, FETCH_TIMEOUT_MS);
      try {
        c.from("kt_catalog").select(CATALOG_COLS).eq("id", id).maybeSingle().then(function (r) {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve(r && !r.error && r.data ? r.data : null);
        }, function () {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve(null);
        });
      } catch (e) {
        if (!done) { done = true; clearTimeout(timer); resolve(null); }
      }
    });
  }

  /* ---------------- the library ---------------- */

  /* A queue entry: { key, href, title, seed (video object|null),
     row (catalog row|null), channelName, durationLabel, thumb }.
     key is the seed id for seed citizens and the catalog uuid for
     catalog-only citizens — the two namespaces cannot collide
     (slugs vs uuids), and the watch URL uses the same key. */
  function seedLibrary() {
    var out = [];
    var vids = (window.KT_DATA && window.KT_DATA.VIDEOS) || [];
    vids.forEach(function (v) {
      if (!v.src) return; /* no stream: not a playable cycle stop */
      out.push({
        key: v.id, href: "watch.html?v=" + v.id, title: v.title,
        seed: v, row: null,
        channelName: (window.KT_DATA.CHAN[v.channel] || {}).name || "",
        durationLabel: v.duration || "",
        thumb: "assets/thumbs/" + v.id + (v.founding ? ".jpg" : ".svg")
      });
    });
    return out;
  }
  function catalogEntry(row) {
    var src = publicUrl("kt-videos", row.storage_path);
    if (!src) return null;
    return {
      key: row.id, href: "watch.html?v=" + row.id, title: row.title || "Untitled premiere",
      seed: null, row: row,
      channelName: row.channel_name || "AI Premieres member",
      durationLabel: fmtDur(row.duration_seconds),
      thumb: publicUrl("kt-thumbs", row.thumb_path)
    };
  }
  /* Union of the seed library and the catalog rows. A catalog row
     whose id is a seed video's db_id is that same video — counted
     once, as its seed citizen. */
  function mergeCatalog(seedLib, rows) {
    var lib = seedLib.slice();
    var seedDbIds = {};
    seedLib.forEach(function (e) { if (e.seed && e.seed.db_id) seedDbIds[e.seed.db_id] = true; });
    (rows || []).forEach(function (row) {
      if (!row || !row.id || seedDbIds[row.id]) return;
      var e = catalogEntry(row);
      if (e) lib.push(e);
    });
    return lib;
  }
  function library() {
    var seedLib = seedLibrary();
    return fetchCatalog().then(function (rows) {
      return rows ? mergeCatalog(seedLib, rows) : seedLib;
    });
  }

  /* ---------------- the bag ---------------- */

  function loadBag() {
    try {
      var raw = window.sessionStorage.getItem(BAG_KEY);
      var bag = raw ? JSON.parse(raw) : null;
      if (bag && Object.prototype.toString.call(bag.queue) === "[object Array]"
        && Object.prototype.toString.call(bag.played) === "[object Array]") return bag;
    } catch (e) {}
    return null;
  }
  function saveBag(bag) {
    try { window.sessionStorage.setItem(BAG_KEY, JSON.stringify(bag)); } catch (e) {}
  }

  /* Reconcile the persisted bag against the current library and
     the video now playing. Pure with respect to its inputs apart
     from storage: returns the bag; the queue's head is next. */
  function reconcile(libKeys, currentKey) {
    var inLib = {};
    libKeys.forEach(function (k) { inLib[k] = true; });
    var bag = loadBag();
    if (bag) {
      /* Videos that left the library leave the bag. */
      bag.queue = bag.queue.filter(function (k) { return !!inLib[k]; });
      bag.played = bag.played.filter(function (k) { return !!inLib[k]; });
      var known = {};
      bag.queue.concat(bag.played).forEach(function (k) { known[k] = true; });
      /* New arrivals join the unplayed remainder at random
         positions — the running cycle absorbs them. */
      libKeys.forEach(function (k) {
        if (known[k] || k === currentKey) return;
        var pos = Math.floor(Math.random() * (bag.queue.length + 1));
        bag.queue.splice(pos, 0, k);
        known[k] = true;
      });
    } else {
      bag = { queue: shuffle(libKeys.filter(function (k) { return k !== currentKey; })), played: [] };
    }
    /* The current video has now played: out of the remainder,
       onto the played list, wherever it was sitting. */
    var qi = bag.queue.indexOf(currentKey);
    if (qi !== -1) bag.queue.splice(qi, 1);
    if (inLib[currentKey] && bag.played.indexOf(currentKey) === -1) bag.played.push(currentKey);
    if (!bag.queue.length) {
      var unplayed = libKeys.filter(function (k) { return bag.played.indexOf(k) === -1; });
      if (unplayed.length) {
        /* The bag ran dry with library videos unplayed (the
           library changed shape mid-cycle): serve them before
           any reshuffle — the cycle is not complete without them. */
        bag.queue = shuffle(unplayed);
      } else if (libKeys.length > 1) {
        /* Cycle complete: a fresh bag of the WHOLE library. The
           video that just finished re-enters at a random position
           from second onward — it plays again this cycle, but
           never back-to-back across the boundary. */
        var rest = shuffle(libKeys.filter(function (k) { return k !== currentKey; }));
        var pos = 1 + Math.floor(Math.random() * rest.length);
        rest.splice(pos, 0, currentKey);
        bag.queue = rest;
        bag.played = [];
      }
    }
    saveBag(bag);
    return bag;
  }

  /* ---------------- the public surface ---------------- */

  /* prepare(currentKey) -> Promise<{ next, nextUrl, upcoming }>.
     next/upcoming are queue entries; upcoming is the rail's
     order — the actual order the queue will play. */
  function prepare(currentKey) {
    return library().then(function (lib) {
      var byKey = {};
      lib.forEach(function (e) { byKey[e.key] = e; });
      var bag = reconcile(lib.map(function (e) { return e.key; }), currentKey);
      /* The rail is the queue's actual upcoming order. The current
         video can sit inside a fresh bag (it re-enters a new cycle
         from second position onward) — it is never listed as its
         own "up next", and the queue's head is never the current
         video, so the rail's head is the autoplay target. */
      var upcoming = [];
      bag.queue.forEach(function (k) {
        if (k !== currentKey && byKey[k] && upcoming.length < RAIL_MAX) upcoming.push(byKey[k]);
      });
      var next = upcoming.length ? upcoming[0] : null;
      return { next: next, nextUrl: next ? next.href : null, upcoming: upcoming };
    });
  }

  /* One rail row for a queue entry — the seed renderer for seed
     citizens (identical markup to every other rail on the site),
     the same classes for catalog citizens, whose thumbnails live
     in the platform bucket rather than the site tree. */
  function railItem(entry) {
    if (!entry) return "";
    if (entry.seed && window.KT_RAIL) return window.KT_RAIL(entry.seed);
    var thumb = entry.thumb
      ? '<img src="' + esc(entry.thumb) + '" alt="" loading="lazy">'
      : "";
    var dur = entry.durationLabel ? '<span class="dur">' + esc(entry.durationLabel) + '</span>' : "";
    /* Card meta line (card-meta pass, Jan 1, 2027): the same
       "N views • <uploaded>" the seed rail rows carry — views
       keyed by the catalog row's own id, the date the row's
       real created_at. The thumb also stamps the stream for
       the hover preview (assets/kt-preview.js): a member
       upload's stream lives in the bucket, not the seed data,
       so the row's public URL rides on the element itself. */
    var meta = "";
    var stamp = "";
    if (entry.row) {
      var parts = ['<span class="cm-views" data-card-views="' + esc(entry.row.id) + '">&ndash; views</span>'];
      if (entry.row.created_at) {
        parts.push('<time class="cm-date" datetime="' + esc(entry.row.created_at) + '" title="' + esc(absDate(entry.row.created_at)) + '" data-rel-date="' + esc(entry.row.created_at) + '">' + esc(absDate(entry.row.created_at)) + "</time>");
      }
      meta = '<small class="card-meta">' + parts.join(" &middot; ") + "</small>";
      var stream = publicUrl("kt-videos", entry.row.storage_path);
      if (stream) stamp = ' data-preview-src="' + esc(stream) + '"';
    }
    return '<a class="rail-item" href="' + esc(entry.href) + '"><span class="rail-thumb"' + stamp + '>' + thumb + dur + '</span>'
      + '<span class="rail-meta"><strong>' + esc(entry.title) + '</strong>' + meta + '<small>'
      + esc(entry.channelName) + ' · AI-generated</small></span></a>';
  }

  /* catalogVideo(id) -> Promise<{ v, ch } | null>: resolve a
     watch URL whose id is a catalog uuid (a member upload with no
     seed entry) into the video/channel object pair the watch page
     renders — the stream and thumbnail are the row's own bucket
     paths made public, the channel is the row's channel (or the
     seed channel when the row's channel is a seed channel). */
  function catalogVideo(id) {
    if (!id) return Promise.resolve(null);
    return fetchCatalogRow(id).then(function (row) {
      if (!row) return null;
      var src = publicUrl("kt-videos", row.storage_path);
      if (!src) return null;
      var seedCh = null;
      ((window.KT_DATA && window.KT_DATA.CHANNELS) || []).forEach(function (c) {
        if (c.db_id === row.channel_id) seedCh = c;
      });
      var cat = row.category || "";
      if (!window.KT_DATA || !window.KT_DATA.CATNAME[cat]) cat = "experimental";
      var ch = seedCh || {
        id: "member-channel",
        name: row.channel_name || "AI Premieres member",
        handle: row.channel_handle || "",
        subs: "Member channel",
        verified: !!row.channel_verified,
        db_id: row.channel_id,
        about: "",
        catalog: true
      };
      var v = {
        id: row.id,
        db_id: row.id,
        title: row.title || "Untitled premiere",
        channel: ch.id,
        category: cat,
        duration: fmtDur(row.duration_seconds),
        uploaded: row.created_at || null,
        age: "Member premiere",
        blurb: row.description || "",
        src: src,
        thumbAbs: publicUrl("kt-thumbs", row.thumb_path),
        captions: [],
        catalog: true
      };
      return { v: v, ch: ch };
    });
  }

  window.KT_QUEUE = {
    prepare: prepare,
    railItem: railItem,
    catalogVideo: catalogVideo,
    /* Harness surface: the pure pieces, exercised directly. */
    _test: {
      seedLibrary: seedLibrary,
      mergeCatalog: mergeCatalog,
      catalogEntry: catalogEntry,
      reconcile: reconcile,
      loadBag: loadBag,
      publicUrl: publicUrl,
      fmtDur: fmtDur,
      BAG_KEY: BAG_KEY
    }
  };
})();
