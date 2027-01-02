/* =====================================================================
   AI PREMIERES — the ad layer (player pre-roll + between-videos)
   ---------------------------------------------------------------------
   Neo's directive (Jan 1, 2027): advertising is built into the tube
   front and back, because on a tube site that is where the revenue
   is. Campaigns live in public.kt_ads (migration 0019, Amendment B)
   and are managed from the God Mode Ad Manager. The player reads
   ACTIVE campaigns through KT_ADMIN — real platform reads,
   RLS-public for active rows.

   CROSS-PROMOTION DOCTRINE (Neo, Jan 1, 2027 — after watching the
   house pre-roll play the SAME video he had just selected): while
   the tube is small, the pre-roll slot advertises the tube's OWN
   videos. Advertising stays inside the domain until real campaigns
   exist. The rules, exactly as directed:

   1. The pool is the founding library — every video with a real
      stream (KT_DATA.VIDEOS with a src).
   2. NEVER promote the video the viewer just selected. The watch
      page hands the layer its video id (els.currentId) and that
      video is excluded from its own pre-roll. The pool ROTATES
      (the last-served promo is remembered for the session), so the
      same promo never plays back-to-back for a viewer.
   3. A promo is a SEGMENT, not the whole video: 20 seconds,
      starting at the video's strong moment — promo_at, the very
      timestamp its thumbnail frame was grabbed at — then it ends
      automatically into the selected feature.
   4. SKIPPABLE: the skip control arms after 5 seconds (the
      behavior Neo saw and approved); skipping jumps straight to
      the selected video.
   5. CONSISTENT: every watch page with a real stream runs this
      same treatment — there is one watch template and one layer.
   6. LABELED: "Advertisement · <the promoted video's title>", and
      clicking the promo opens that video's watch page.
   7. SOUND (Neo, Jan 1, 2027, 1:53 AM; AMENDED Jan 2, 2027,
      4:05 AM on Neo's word after he hit the silent-ad case
      himself): promos play WITH SOUND whenever the browser
      allows — the promoted video's own audio (score + narration)
      at full volume. The ad now carries its OWN mute/unmute
      button (Neo's amendment): when a browser rejects unmuted
      playback — the no-tap arrival via the autoplay flip is the
      common case — the layer falls back to muted playback and
      the button reads "Sound off"; one tap on it (a real user
      gesture) unmutes legally. The skip control remains as
      built. The feature player behind it keeps its full native
      controls, volume included, untouched.

   PRECEDENCE: God Mode campaigns still rule when they are real.
   An active EXTERNAL (non-house) campaign for the placement serves
   as a campaign (full creative, its own click-through). House
   campaigns and an unanswerable platform fall through to the
   cross-promotion rotation — the house seed's fixed creative (the
   Deadhead teaser before everything, including Deadhead itself)
   is exactly what this doctrine replaces.

   The between-videos card draws from the same pool with the same
   exclusion logic: a playlist hands over its own video ids and
   the card never promotes a video already in that list.

   The ads_enabled site setting (kt_site_settings) turns the whole
   layer off; the seed default is on.
   ===================================================================== */
(function () {
  "use strict";

  var PROMO_SECONDS = 20;   /* Neo: "only play like 30 seconds of it or 15 seconds" — 20s segment */
  var SKIP_AFTER = 5;       /* skip arms after 5 seconds, as built and approved */

  /* ---------------- the cross-promotion pool ---------------- */

  function promoPool() {
    var vids = (window.KT_DATA && window.KT_DATA.VIDEOS) || [];
    /* promo_exclude (shorts surfacing pass, Jan 1, 2027): a seed
       video flagged out of the pool — the KinRealm hero montage is
       a composite of the teasers themselves, never a pre-roll. */
    return vids.filter(function (v) { return !!v.src && !v.promo_exclude; });
  }

  /* Rotation state: the last promo this viewer was served, kept
     for the session so consecutive watch pages open with different
     promos and nothing repeats back-to-back. */
  var lastPromoId = null;
  try { lastPromoId = window.sessionStorage.getItem("kt_promo_last") || null; } catch (e) {}
  function rememberPromo(id) {
    lastPromoId = id;
    try { window.sessionStorage.setItem("kt_promo_last", id); } catch (e) {}
  }

  /* Pick the next promo in pool order after the last-served one,
     skipping every excluded id. Returns null when the pool has
     nothing eligible (e.g. the only streamed video is the one
     being watched). */
  function pickPromo(excludeIds) {
    var full = promoPool();
    if (!full.length) return null;
    var excluded = {};
    (excludeIds || []).forEach(function (id) { excluded[id] = true; });
    var start = 0;
    if (lastPromoId) {
      for (var i = 0; i < full.length; i++) {
        if (full[i].id === lastPromoId) { start = (i + 1) % full.length; break; }
      }
    }
    for (var j = 0; j < full.length; j++) {
      var cand = full[(start + j) % full.length];
      if (!excluded[cand.id]) { rememberPromo(cand.id); return cand; }
    }
    return null;
  }

  /* ---------------- campaigns (God Mode) ---------------- */

  function seedAds(placement) {
    var all = (window.KT_DATA && window.KT_DATA.ADS) || [];
    return all.filter(function (a) { return a.active && (!placement || a.placement === placement); });
  }

  function label(ad) { return ad && ad.house ? "House ad" : "Advertisement"; }

  /* Resolve what the pre-roll serves for the watch page showing
     currentId. Resolves one of:
       { type: "campaign", ad }  — an active external campaign
       { type: "promo", video }  — the cross-promotion rotation
       { type: "none" }          — ads off, or nothing eligible
     External campaigns take precedence; house campaigns and an
     unanswerable platform fall through to the rotation. */
  function resolvePreroll(currentId) {
    function promo() {
      var v = pickPromo(currentId ? [currentId] : []);
      return v ? { type: "promo", video: v } : { type: "none" };
    }
    /* PROMOTE (Jan 1, 2027): a member's paid campaign — approved,
       paid, in window, gate-checked in kt-promote.js — outranks
       the house rotation and serves the promoted video itself as
       the pre-roll creative (its own 20-second segment, labeled
       Advertisement, click-through to its watch page). Reserved
       campaigns never reach this list: the gate is approval AND
       payment, and kt_count_ad_serve re-checks it server-side. */
    function userCampaign() {
      if (!window.KT_PROMOTE) return Promise.resolve(null);
      return window.KT_PROMOTE.servableCampaigns("preroll").then(function (rows) {
        if (!rows || !rows.length) return null;
        /* Never pre-roll the viewer's own selected video (the
           house doctrine) — the campaign's video_id is a platform
           uuid, the watch page's currentId a seed id; the seed
           record's db_id bridges them. */
        var curDb = null;
        var seed = currentId && window.KT_DATA && window.KT_DATA.BY_ID ? window.KT_DATA.BY_ID[currentId] : null;
        if (seed && seed.db_id) curDb = seed.db_id;
        var ad = null;
        for (var i = 0; i < rows.length; i++) {
          if (rows[i].creative_url && rows[i].video_id !== curDb) { ad = rows[i]; break; }
        }
        return ad ? { type: "campaign", ad: ad, user: true } : null;
      }).catch(function () { return null; });
    }
    if (!window.KT_ADMIN || !window.KT || !window.KT.isConfigured()) {
      return Promise.resolve(promo());
    }
    return window.KT_ADMIN.getSettings().then(function (st) {
      if (!st.error && st.data && st.data.ads_enabled === false) return { type: "none", disabled: true };
      return window.KT_ADMIN.activeAdsList("preroll").then(function (r) {
        if (!r.error && r.data) {
          var external = r.data.filter(function (a) { return !a.house && !a.tier; });
          if (external.length) return { type: "campaign", ad: external[0] };
        }
        return userCampaign().then(function (u) { return u || promo(); });
      });
    }).catch(promo);
  }

  /* Back-compat resolver: the campaign that would serve for a
     placement, or null. (The player's own path is resolvePreroll.) */
  function fetchAd(placement) {
    function fromSeed() {
      var s = seedAds(placement).filter(function (a) { return !a.house; });
      return { ad: s.length ? s[0] : null, live: false };
    }
    if (!window.KT_ADMIN || !window.KT || !window.KT.isConfigured()) {
      return Promise.resolve(fromSeed());
    }
    return window.KT_ADMIN.activeAdsList(placement).then(function (r) {
      if (r.error || !r.data) return fromSeed();
      var external = r.data.filter(function (a) { return !a.house; });
      return { ad: external.length ? external[0] : null, live: true };
    }).catch(fromSeed);
  }

  /* ---------------- the player ---------------- */

  /* Pre-roll against a watch page's player elements.
     els: { currentId, wrap, adVideo, adImage, skipBtn, labelEl,
            showFeature } — showFeature() reveals the real player.
     If nothing serves, showFeature() runs immediately. */
  function playPreroll(els) {
    return resolvePreroll(els.currentId).then(function (res) {
      if (res.type === "none") { els.showFeature(); return; }
      var isPromo = res.type === "promo";
      var ad = isPromo ? null : res.ad;
      var isUser = !isPromo && !!res.user;
      var video = isPromo ? res.video : null;
      if (!isPromo && (!ad || !ad.creative_url)) { els.showFeature(); return; }
      if (isPromo && (!video || !video.src)) { els.showFeature(); return; }

      els.wrap.hidden = false;
      els.labelEl.textContent = isPromo
        ? "Advertisement · " + video.title
        : label(ad) + " · " + (ad.name || "AI Premieres");
      var clickUrl = isPromo ? ("watch.html?v=" + video.id) : ad.click_url;
      els.wrap.addEventListener("click", function (ev) {
        /* The skip and mute buttons are controls, not click-through. */
        if (ev.target.closest && ev.target.closest("[data-ad-skip],[data-ad-mute]")) return;
        window.open(clickUrl, "_blank", "noopener");
      });

      /* The ad's own mute/unmute button (Neo, Jan 2, 2027): the
         viewer controls the AD's sound without touching the
         feature's volume. Painted from the element's real muted
         state, including after the muted fallback below. */
      function paintAdMute() {
        if (!els.muteBtn) return;
        var m = !!els.adVideo.muted;
        var volIcon = els.muteBtn.querySelector("[data-ad-icon-vol]");
        var muteIcon = els.muteBtn.querySelector("[data-ad-icon-mute]");
        var lbl = els.muteBtn.querySelector("[data-ad-mute-label]");
        if (volIcon) volIcon.hidden = m;
        if (muteIcon) muteIcon.hidden = !m;
        if (lbl) lbl.textContent = m ? "Sound off" : "Sound on";
        els.muteBtn.setAttribute("aria-pressed", m ? "true" : "false");
      }
      if (els.muteBtn) {
        els.muteBtn.addEventListener("click", function (ev) {
          ev.stopPropagation();
          try { els.adVideo.muted = !els.adVideo.muted; } catch (e) {}
          paintAdMute();
        });
        els.adVideo.addEventListener("volumechange", paintAdMute);
      }

      var done = false;
      var timers = [];
      function later(fn, ms) { var t = setTimeout(fn, ms); timers.push(t); return t; }
      function finish() {
        if (done) return; done = true;
        timers.forEach(clearTimeout);
        clearInterval(countdown);
        try { els.adVideo.pause(); } catch (e) {}
        els.wrap.hidden = true;
        els.showFeature();
      }

      /* Skip control: counts down, arms at SKIP_AFTER seconds. */
      var remain = SKIP_AFTER;
      els.skipBtn.disabled = true;
      els.skipBtn.textContent = "Skip in " + remain + "s";
      var countdown = setInterval(function () {
        remain -= 1;
        if (remain <= 0) {
          clearInterval(countdown);
          els.skipBtn.disabled = false;
          els.skipBtn.textContent = "Skip ad »";
        } else {
          els.skipBtn.textContent = "Skip in " + remain + "s";
        }
      }, 1000);
      els.skipBtn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        if (!els.skipBtn.disabled) finish();
      });

      if (!isPromo && ad.creative_type === "image") {
        els.adVideo.hidden = true;
        els.adImage.hidden = false;
        els.adImage.src = ad.creative_url;
        later(finish, 15000); /* image pre-roll: 15s or skip */
        return;
      }

      els.adImage.hidden = true;
      els.adVideo.hidden = false;
      els.adVideo.addEventListener("ended", finish);
      els.adVideo.addEventListener("error", finish);

      if (isUser) {
        /* A member's paid pre-roll: the promoted video's own
           20-second segment from its start, and ONE serve counted
           against the campaign (the RPC re-checks approval +
           payment + window server-side). */
        if (window.KT_PROMOTE) window.KT_PROMOTE.countServe(ad.id);
        els.adVideo.addEventListener("timeupdate", function () {
          if (els.adVideo.currentTime >= PROMO_SECONDS) finish();
        });
        later(finish, (PROMO_SECONDS + 20) * 1000); /* stall safety net */
        els.adVideo.src = ad.creative_url;
      } else if (isPromo) {
        /* The 20-second segment: seek to the strong moment
           (promo_at — the thumbnail's frame timestamp), play
           PROMO_SECONDS of it, then hand over to the feature. */
        var startAt = Math.max(0, video.promo_at || 0);
        var seeked = false;
        els.adVideo.addEventListener("loadedmetadata", function () {
          var dur = els.adVideo.duration;
          if (isFinite(dur) && dur > 0 && startAt + PROMO_SECONDS > dur) {
            startAt = Math.max(0, dur - PROMO_SECONDS);
          }
          try { els.adVideo.currentTime = startAt; seeked = true; } catch (e) {}
        });
        els.adVideo.addEventListener("timeupdate", function () {
          if (!seeked) return;
          if (els.adVideo.currentTime >= startAt + PROMO_SECONDS) finish();
        });
        later(finish, (PROMO_SECONDS + 20) * 1000); /* stall safety net */
        /* Poster first (Jan 2, 2027 fix): the promoted video's own
           thumbnail stands in the frame while the segment loads, so
           the pre-roll never opens on a black void. */
        try { els.adVideo.poster = "assets/thumbs/" + video.id + (video.founding ? ".jpg" : ".svg"); } catch (e) {}
        els.adVideo.src = video.src;
      } else {
        els.adVideo.src = ad.creative_url;
      }
      /* SOUND (doctrine rule 7, as amended Jan 2, 2027): start the
         ad element unmuted at full volume, with native controls
         stripped — the layer's own mute button (wired above) is
         the viewer's sound control during the promo. When the
         browser rejects unmuted play() (no-tap arrivals), fall
         back to muted playback and let the button offer the
         one-tap unmute. */
      els.adVideo.removeAttribute("muted");
      els.adVideo.muted = false;
      els.adVideo.defaultMuted = false;
      try { els.adVideo.volume = 1; } catch (e) {}
      els.adVideo.removeAttribute("controls");
      els.adVideo.controls = false;
      paintAdMute();
      /* Stall guard (Jan 2, 2027 fix): sample the playhead shortly
         after play; if it has not advanced and no frame is ready a
         few seconds later, hand over to the feature — a stalled
         creative must never hold the viewer on a black player. */
      var stallMark = -1;
      later(function () { try { stallMark = els.adVideo.currentTime; } catch (e) {} }, 1500);
      later(function () {
        if (!done && stallMark >= 0 && els.adVideo.readyState < 3
          && els.adVideo.currentTime <= stallMark + 0.05) finish();
      }, 5500);
      var p = els.adVideo.play();
      if (p && p.catch) p.catch(function () {
        els.adVideo.muted = true; /* unmuted play rejected — muted fallback, see note above */
        paintAdMute();
        var p2 = els.adVideo.play();
        if (p2 && p2.catch) p2.catch(function () { /* the skip timer and the safety net carry it */ });
      });
    });
  }

  /* ---------------- between-videos ---------------- */

  /* The between-videos slot: an HTML card string for list surfaces
     (playlists). Same pool, same exclusion logic as the pre-roll:
     the caller hands over the ids already in its list, and the
     card promotes a different video from the tube's own library,
     labeled "Advertisement", linking to that video's watch page.
     An active EXTERNAL 'between' campaign mirrored in the seed
     data would render as a campaign card instead — precedence,
     same as the pre-roll. */
  function betweenCardHTML(excludeIds) {
    var external = seedAds("between").filter(function (a) { return !a.house; });
    if (external.length) {
      var ad = external[0];
      var media = ad.creative_type === "image"
        ? '<img src="' + ad.creative_url + '" alt="" loading="lazy">'
        : '<video src="' + ad.creative_url + '" muted loop autoplay playsinline preload="metadata"></video>';
      return '<article class="vcard ad-card"><a class="thumb" href="' + ad.click_url + '" target="_blank" rel="noopener sponsored">'
        + media + '<span class="badge ad-badge">' + label(ad) + "</span></a>"
        + '<div class="vmeta"><div><h3><a href="' + ad.click_url + '" target="_blank" rel="noopener sponsored">'
        + window.KT_ESC(ad.name) + '</a></h3><p class="sub-meta">Advertising on AI Premieres.</p></div></div></article>';
    }
    var v = pickPromo(excludeIds || []);
    if (!v) return "";
    var at = Math.max(0, v.promo_at || 0);
    return '<article class="vcard ad-card"><a class="thumb" href="watch.html?v=' + v.id + '">'
      + '<video src="' + v.src + "#t=" + at + '" muted loop autoplay playsinline preload="metadata" poster="assets/thumbs/' + v.id + '.jpg"></video>'
      + '<span class="badge ad-badge">Advertisement</span></a>'
      + '<div class="vmeta"><div><h3><a href="watch.html?v=' + v.id + '">'
      + window.KT_ESC(v.title) + '</a></h3><p class="sub-meta">More premieres from the tube&rsquo;s own library — tap to watch.</p></div></div></article>';
  }

  /* ---------------- promoted feed cards (Promote) --------------
     Sponsored cards in the home / category feeds, drawn from the
     same approved + paid set as the pre-roll (all three tiers
     place cards; Spotlight is cards-only). Every card is labeled
     "Promoted" — no exceptions. A serve is counted once per
     campaign per page when the card actually comes into view.
     While migration 0023 is unapplied the query resolves empty
     and the rails simply stay hidden — the house library carries
     the feeds, exactly as before. */

  function feedCardHTML(ad) {
    var title = String(ad.name || "Promoted video").replace(/ — Promote$/, "");
    var media = ad.creative_type === "image"
      ? '<img src="' + ad.creative_url + '" alt="" loading="lazy">'
      : '<video src="' + ad.creative_url + '" muted loop autoplay playsinline preload="metadata"></video>';
    return '<article class="vcard ad-card promoted-card"><a class="thumb" href="' + ad.click_url + '" rel="sponsored">'
      + media + '<span class="badge ad-badge">Promoted</span></a>'
      + '<div class="vmeta"><div><h3><a href="' + ad.click_url + '" rel="sponsored">'
      + window.KT_ESC(title) + '</a></h3><p class="sub-meta">Promoted by a member of the tube.</p></div></div></article>';
  }

  var feedCounted = {};
  function countFeedServe(ad) {
    if (!ad || feedCounted[ad.id]) return;
    feedCounted[ad.id] = true;
    if (window.KT_PROMOTE) window.KT_PROMOTE.countServe(ad.id);
  }

  function fillPromotedRails() {
    var rails = document.querySelectorAll("[data-promoted-rail]");
    if (!rails.length || !window.KT_PROMOTE) return;
    window.KT_PROMOTE.servableCampaigns("feed").then(function (rows) {
      if (!rows || !rows.length) return;
      rails.forEach(function (rail) {
        rail.innerHTML = rows.map(feedCardHTML).join("");
        rail.hidden = false;
        var cards = rail.querySelectorAll(".promoted-card");
        if ("IntersectionObserver" in window) {
          var io = new IntersectionObserver(function (entries) {
            entries.forEach(function (en) {
              if (en.isIntersecting) {
                countFeedServe(rows[Array.prototype.indexOf.call(cards, en.target)]);
                io.unobserve(en.target);
              }
            });
          }, { threshold: 0.4 });
          cards.forEach(function (card) { io.observe(card); });
        } else {
          rows.forEach(countFeedServe);
        }
      });
    }).catch(function () { /* rails stay hidden — honest fallback */ });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fillPromotedRails);
  else fillPromotedRails();

  window.KT_ADS = {
    fetchAd: fetchAd,
    playPreroll: playPreroll,
    betweenCardHTML: betweenCardHTML,
    feedCardHTML: feedCardHTML,
    fillPromotedRails: fillPromotedRails,
    seedAds: seedAds,
    pickPromo: pickPromo,
    promoPool: promoPool,
    PROMO_SECONDS: PROMO_SECONDS,
    SKIP_AFTER: SKIP_AFTER
  };
})();
