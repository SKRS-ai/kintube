/* =====================================================================
   AI PREMIERES — the social layer: subscriptions, the notifications
   bell, and bookmarks (watch-experience pass, Jan 1, 2027).

   Three jobs, one rule for all of them — real data or an honest
   empty state, never an invented one:

   SUBSCRIPTIONS: the Subscribe buttons on the watch and channel
   pages write the viewer's own row in public.kt_subscriptions
   (migration 0019; member RLS — own rows only). This is the write
   the notifications bell reads. Sample channels have no platform
   row (no db_id in the seed data), so their buttons keep the
   local toggle the pages always had — nothing is claimed to be
   stored that is not.

   NOTIFICATIONS: the header bell lists new videos from the
   channels the signed-in viewer subscribes to, computed live from
   kt_subscriptions + kt_catalog (newest first). An unread dot
   shows when items are newer than the viewer's last-seen stamp
   (localStorage kt_notif_seen); opening the panel shows those
   items and marks them seen. Signed-out, the bell prompts
   sign-in. No subscriptions / nothing new / platform silent —
   each state says so plainly. No fake notifications, ever.

   BOOKMARKS: the Save button (watch page + video cards) and the
   library's Saved shelf. Signed-in saves write the viewer's own
   row in public.kt_bookmarks — DRAFT migration 0021, not yet
   applied — and until the platform answers for that table, saves
   degrade honestly to this device (localStorage
   kt_bookmarks_local) and the Saved view merges both sources.
   A save is never reported as account-saved when it only lives
   on the device: the library shelf labels which store it is
   reading.

   Requires, in order: the supabase-js bundle, assets/kt-config.js,
   assets/kt-auth.js (window.KT), assets/kt-data.js (window.KT_DATA).
   assets/kt-admin.js is optional — its isMissing() classifier is
   reused when present.
   ===================================================================== */
(function () {
  "use strict";

  var SEEN_KEY = "kt_notif_seen";
  var LOCAL_KEY = "kt_bookmarks_local";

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
  function esc(s) {
    return window.KT_ESC ? window.KT_ESC(s == null ? "" : String(s)) : String(s == null ? "" : s);
  }

  /* ---------- seed <-> platform id maps ---------- */
  function videoByDbId(dbId) {
    var vids = (window.KT_DATA && window.KT_DATA.VIDEOS) || [];
    for (var i = 0; i < vids.length; i++) if (vids[i].db_id === dbId) return vids[i];
    return null;
  }
  function channelByDbId(dbId) {
    var chs = (window.KT_DATA && window.KT_DATA.CHANNELS) || [];
    for (var i = 0; i < chs.length; i++) if (chs[i].db_id === dbId) return chs[i];
    return null;
  }

  /* ================= subscriptions ================= */

  function mySubscriptionIds() {
    var c = db(); if (!c) return unavailable();
    return window.KT.getCustomerId().then(function (cid) {
      if (!cid) return { data: [], error: null, missing: false };
      return wrap(c.from("kt_subscriptions").select("channel_id").eq("customer_id", cid))
        .then(function (r) {
          if (r.error) return r;
          return { data: (r.data || []).map(function (x) { return x.channel_id; }), error: null, missing: false };
        });
    }, function (e) {
      return { data: null, error: e, missing: isMissing(e) };
    });
  }

  function isSubscribed(channelDbId) {
    return mySubscriptionIds().then(function (r) {
      if (r.error) return r;
      return { data: (r.data || []).indexOf(channelDbId) !== -1, error: null, missing: false };
    });
  }

  function setSubscription(channelDbId, on) {
    var c = db(); if (!c) return unavailable();
    return window.KT.getCustomerId().then(function (cid) {
      if (!cid) return { data: null, error: { message: "no-customer" }, missing: false };
      if (on) {
        return wrap(c.from("kt_subscriptions").upsert(
          { customer_id: cid, channel_id: channelDbId },
          { onConflict: "customer_id,channel_id" }
        ));
      }
      return wrap(c.from("kt_subscriptions").delete().eq("customer_id", cid).eq("channel_id", channelDbId));
    }, function (e) {
      return { data: null, error: e, missing: isMissing(e) };
    });
  }

  /* Wire one Subscribe button to the platform. Channels with a
     platform row (db_id) get real reads/writes; signed-out clicks
     go to sign-in with a return path (the reaction rule). Sample
     channels keep the plain local toggle — their state is this
     page's only, and the button never pretends otherwise. */
  function wireSubscribe(btn, channel) {
    if (!btn || !channel) return;
    function paint(on) {
      btn.textContent = on ? "Subscribed" : "Subscribe";
      btn.classList.toggle("on", !!on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    }
    if (!channel.db_id || !db()) {
      var local = false;
      btn.addEventListener("click", function () { local = !local; paint(local); });
      return;
    }
    var state = false, busy = false;
    window.KT.getSession().then(function (session) {
      if (!session) return;
      isSubscribed(channel.db_id).then(function (r) { if (!r.error) { state = !!r.data; paint(state); } });
    });
    btn.addEventListener("click", function () {
      if (busy) return;
      window.KT.getSession().then(function (session) {
        if (!session) {
          window.location.href = window.KT.loginUrl() + "?next=" + encodeURIComponent(window.location.href);
          return;
        }
        busy = true;
        setSubscription(channel.db_id, !state).then(function (r) {
          busy = false;
          if (!r.error) { state = !state; paint(state); }
        });
      });
    });
  }

  /* ================= notifications ================= */

  function lastSeen() {
    try { return window.localStorage.getItem(SEEN_KEY) || null; } catch (e) { return null; }
  }
  function markSeen(iso) {
    if (!iso) return;
    var cur = lastSeen();
    if (cur && cur >= iso) return;
    try { window.localStorage.setItem(SEEN_KEY, iso); } catch (e) { /* private mode: the dot simply returns next visit */ }
  }

  /* The live computation: my subscriptions -> their newest
     catalog videos -> only those newer than my last-seen stamp.
     States: unavailable | signed-out | error | no-subs |
     caught-up | items. markTo is the stamp the panel writes
     when opened (the newest video stamp seen in this fetch). */
  function fetchNotifications() {
    if (!db()) return Promise.resolve({ state: "unavailable", items: [], markTo: null });
    return window.KT.getSession().then(function (session) {
      if (!session) return { state: "signed-out", items: [], markTo: null };
      return mySubscriptionIds().then(function (r) {
        if (r.error) return { state: "error", items: [], markTo: null };
        var subs = r.data || [];
        if (!subs.length) return { state: "no-subs", items: [], markTo: null };
        var c = db();
        return wrap(c.from("kt_catalog")
          .select("id, channel_id, channel_name, title, created_at")
          .in("channel_id", subs)
          .order("created_at", { ascending: false })
          .limit(20)
        ).then(function (q) {
          if (q.error) return { state: "error", items: [], markTo: null };
          var rows = q.data || [];
          var seen = lastSeen();
          var items = rows.filter(function (row) { return !seen || row.created_at > seen; })
            .map(function (row) {
              var v = videoByDbId(row.id);
              var ch = channelByDbId(row.channel_id);
              return {
                dbId: row.id,
                title: row.title,
                channelName: row.channel_name || (ch ? ch.name : "A channel you follow"),
                createdAt: row.created_at,
                href: v ? "watch.html?v=" + v.id : (ch ? "channel.html?ch=" + ch.id : null)
              };
            });
          return {
            state: items.length ? "items" : "caught-up",
            items: items,
            markTo: rows.length ? rows[0].created_at : null
          };
        });
      });
    }, function () {
      return { state: "error", items: [], markTo: null };
    });
  }

  function fmtDate(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  }

  function renderBellPanel(panel, res) {
    if (res.state === "signed-out") {
      panel.innerHTML = '<p class="bell-note">Sign in to see new premieres from the channels you subscribe to.</p>'
        + '<p class="bell-note"><a href="' + esc(window.KT.loginUrl() + "?next=" + encodeURIComponent(window.location.href)) + '">Sign in</a></p>';
      return;
    }
    if (res.state === "unavailable") {
      panel.innerHTML = '<p class="bell-note">Notifications arrive with the member platform — it could not be reached just now.</p>';
      return;
    }
    if (res.state === "error") {
      panel.innerHTML = '<p class="bell-note">Notifications could not be loaded just now. Nothing was marked as seen.</p>';
      return;
    }
    if (res.state === "no-subs") {
      panel.innerHTML = '<p class="bell-note">You are not subscribed to any channels yet. Subscribe on a channel page, and its new premieres will land here.</p>';
      return;
    }
    if (res.state === "caught-up" || !res.items.length) {
      panel.innerHTML = '<p class="bell-note">No new premieres from your subscriptions since your last visit.</p>';
      return;
    }
    panel.innerHTML = res.items.map(function (it) {
      var inner = "<strong>" + esc(it.title) + "</strong><small>" + esc(it.channelName) + " · " + esc(fmtDate(it.createdAt)) + "</small>";
      return it.href
        ? '<a class="bell-item" role="menuitem" href="' + esc(it.href) + '">' + inner + "</a>"
        : '<span class="bell-item" role="menuitem">' + inner + "</span>";
    }).join("");
  }

  function wireBell() {
    var btn = document.querySelector("[data-bell]");
    var panel = document.querySelector("[data-bell-panel]");
    if (!btn || !panel) return;
    var dot = document.querySelector("[data-bell-dot]");
    var pending = null;
    function refresh() {
      pending = fetchNotifications();
      pending.then(function (res) {
        if (dot) dot.hidden = !(res.items && res.items.length);
      });
    }
    refresh();
    if (window.KT && window.KT.onAuthChange) {
      window.KT.onAuthChange(function () { refresh(); });
    }
    btn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      if (!panel.hidden) {
        panel.hidden = true;
        btn.setAttribute("aria-expanded", "false");
        return;
      }
      panel.hidden = false;
      btn.setAttribute("aria-expanded", "true");
      panel.innerHTML = '<p class="bell-note">Checking your subscriptions…</p>';
      (pending || fetchNotifications()).then(function (res) {
        renderBellPanel(panel, res);
        /* Opening the panel marks seen — but only a real answer
           moves the stamp; an error leaves the dot for next time. */
        if (res.state === "items" || res.state === "caught-up") {
          markSeen(res.markTo);
          if (dot) dot.hidden = true;
        }
      });
    });
    document.addEventListener("click", function (ev) {
      if (!panel.hidden && !panel.contains(ev.target) && ev.target !== btn) {
        panel.hidden = true;
        btn.setAttribute("aria-expanded", "false");
      }
    });
  }

  /* ================= bookmarks ================= */

  var bookmarksDbOk = null; /* null = untested, true = the table answers, false = it does not (0021 pending or platform down) */

  function localList() {
    try {
      var raw = JSON.parse(window.localStorage.getItem(LOCAL_KEY) || "[]");
      return Array.isArray(raw) ? raw.filter(function (x) { return x && x.id; }) : [];
    } catch (e) { return []; }
  }
  function localSave(list) {
    try { window.localStorage.setItem(LOCAL_KEY, JSON.stringify(list)); } catch (e) { /* device-only shelf is best-effort */ }
  }
  function localSet(seedId, on) {
    var list = localList().filter(function (x) { return x.id !== seedId; });
    if (on) list.unshift({ id: seedId, at: new Date().toISOString() });
    localSave(list);
  }

  function dbBookmarkRows() {
    var c = db(); if (!c) return unavailable();
    return window.KT.getCustomerId().then(function (cid) {
      if (!cid) return { data: [], error: null, missing: false };
      return wrap(c.from("kt_bookmarks").select("video_id, created_at").eq("customer_id", cid));
    }, function (e) {
      return { data: null, error: e, missing: isMissing(e) };
    });
  }
  function dbSetBookmark(videoDbId, on) {
    var c = db(); if (!c) return unavailable();
    return window.KT.getCustomerId().then(function (cid) {
      if (!cid) return { data: null, error: { message: "no-customer" }, missing: false };
      if (on) {
        return wrap(c.from("kt_bookmarks").upsert(
          { customer_id: cid, video_id: videoDbId },
          { onConflict: "customer_id,video_id" }
        ));
      }
      return wrap(c.from("kt_bookmarks").delete().eq("customer_id", cid).eq("video_id", videoDbId));
    }, function (e) {
      return { data: null, error: e, missing: isMissing(e) };
    });
  }

  /* The merged shelf: device saves + account saves, newest
     first, resolved to seed videos (the only cards the site can
     render). dbState says which stores actually answered:
     'account' (the table read fine), 'device' (local only —
     signed out, platform down, or 0021 not yet applied). */
  function getBookmarks() {
    var entries = {};
    localList().forEach(function (x) { entries[x.id] = x.at || ""; });
    var base = function (dbState) {
      var ids = Object.keys(entries).sort(function (a, b) {
        return entries[a] < entries[b] ? 1 : entries[a] > entries[b] ? -1 : 0;
      });
      return { ids: ids, dbState: dbState };
    };
    if (!db()) return Promise.resolve(base("device"));
    return window.KT.getSession().then(function (session) {
      if (!session) return base("device");
      return dbBookmarkRows().then(function (r) {
        if (r.error) { bookmarksDbOk = false; return base("device"); }
        bookmarksDbOk = true;
        (r.data || []).forEach(function (row) {
          var v = videoByDbId(row.video_id);
          if (v && !(v.id in entries)) entries[v.id] = row.created_at || "";
          else if (v && row.created_at > entries[v.id]) entries[v.id] = row.created_at;
        });
        return base("account");
      });
    }, function () { return base("device"); });
  }

  /* Toggle one video's save. The device copy is written first
     (it always works); the account row follows when the video
     has one, the viewer is signed in, and the table answers.
     Resolves the TRUE merged state after the write. */
  function toggleBookmark(video) {
    if (!video || !video.id) return Promise.resolve({ on: false, dbState: "device" });
    return getBookmarks().then(function (cur) {
      var on = cur.ids.indexOf(video.id) === -1;
      localSet(video.id, on);
      paintCardButtons(video.id, on);
      if (!video.db_id || !db()) return getBookmarks();
      return window.KT.getSession().then(function (session) {
        if (!session || bookmarksDbOk === false) return getBookmarks();
        return dbSetBookmark(video.db_id, on).then(function (r) {
          bookmarksDbOk = !r.error;
          return getBookmarks();
        });
      });
    }).then(function (merged) {
      return { on: merged.ids.indexOf(video.id) !== -1, dbState: merged.dbState };
    });
  }

  function paintBookmarkButton(btn, on) {
    btn.classList.toggle("on", !!on);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    var label = btn.querySelector("[data-bookmark-label]");
    if (label) label.textContent = on ? "Saved" : "Save";
    else if (btn.getAttribute("data-bookmark-text") === "1") btn.textContent = on ? "Saved" : "Save";
  }

  function wireBookmark(btn, video) {
    if (!btn || !video) return;
    var busy = false;
    getBookmarks().then(function (m) { paintBookmarkButton(btn, m.ids.indexOf(video.id) !== -1); });
    btn.addEventListener("click", function () {
      if (busy) return;
      busy = true;
      toggleBookmark(video).then(function (res) {
        busy = false;
        paintBookmarkButton(btn, res.on);
      });
    });
  }

  /* Card save buttons (rendered by KT_CARD with
     [data-card-save="<seed id>"]) — one delegated handler for
     every grid on the site, plus a MutationObserver that paints
     the saved state onto cards as pages render them. */
  function paintCardButtons(seedId, on) {
    document.querySelectorAll('[data-card-save="' + seedId + '"]').forEach(function (b) {
      b.classList.toggle("on", !!on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }
  function paintAllCardButtons() {
    getBookmarks().then(function (m) {
      var set = {};
      m.ids.forEach(function (id) { set[id] = true; });
      document.querySelectorAll("[data-card-save]").forEach(function (b) {
        var on = !!set[b.getAttribute("data-card-save")];
        b.classList.toggle("on", on);
        b.setAttribute("aria-pressed", on ? "true" : "false");
      });
    });
  }
  function wireCardButtons() {
    document.addEventListener("click", function (ev) {
      var t = ev.target;
      var b = t && t.closest ? t.closest("[data-card-save]") : null;
      if (!b) return;
      ev.preventDefault();
      ev.stopPropagation();
      var v = window.KT_DATA && window.KT_DATA.BY_ID[b.getAttribute("data-card-save")];
      if (!v) return;
      toggleBookmark(v).then(function (res) { paintCardButtons(v.id, res.on); });
    });
    if (window.MutationObserver) {
      var scheduled = false;
      var obs = new MutationObserver(function () {
        if (scheduled) return;
        scheduled = true;
        setTimeout(function () { scheduled = false; paintAllCardButtons(); }, 60);
      });
      obs.observe(document.documentElement, { childList: true, subtree: true });
    }
    paintAllCardButtons();
  }

  /* The library's Saved shelf: merged bookmarks as real cards. */
  function renderSaved(grid, emptyEl, noteEl) {
    if (!grid) return Promise.resolve();
    return getBookmarks().then(function (m) {
      var vids = m.ids.map(function (id) { return window.KT_DATA && window.KT_DATA.BY_ID[id]; }).filter(Boolean);
      grid.innerHTML = vids.map(window.KT_CARD).join("");
      /* Card meta lines (card-meta pass, Jan 1, 2027): the
         shelf renders after the stats layer's boot pass, so
         the cards just rendered get their real counts and
         relative dates from the shared annotator. */
      if (window.KT_STATS && window.KT_STATS.annotateCardMeta) window.KT_STATS.annotateCardMeta(grid);
      if (emptyEl) emptyEl.hidden = vids.length > 0;
      if (noteEl) {
        noteEl.textContent = m.dbState === "account"
          ? "Saved to your account — the same shelf on every device you sign in on."
          : "Saved on this device for now — the account shelf opens with the tube's next platform update, and these saves stay yours here until then.";
      }
      paintAllCardButtons();
    });
  }

  /* ---------- self-wiring: the header bell + card buttons ---------- */
  function boot() {
    wireBell();
    wireCardButtons();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  window.KT_SOCIAL = {
    mySubscriptionIds: mySubscriptionIds,
    isSubscribed: isSubscribed,
    setSubscription: setSubscription,
    wireSubscribe: wireSubscribe,
    fetchNotifications: fetchNotifications,
    getBookmarks: getBookmarks,
    toggleBookmark: toggleBookmark,
    wireBookmark: wireBookmark,
    renderSaved: renderSaved,
    paintAllCardButtons: paintAllCardButtons
  };
})();
