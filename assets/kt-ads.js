/* =====================================================================
   AI PREMIERES — the ad layer (player pre-roll + between-videos)
   ---------------------------------------------------------------------
   Neo's directive (Jan 1, 2027): advertising is built into the tube
   front and back, because on a tube site that is where the revenue
   is. Campaigns live in public.kt_ads (migration 0019, Amendment B)
   and are managed from the God Mode Ad Manager. The player reads
   ACTIVE campaigns through KT_ADMIN.activeAds — real platform
   reads, RLS-public for active rows.

   FALLBACK, stated plainly: until migration 0019 is applied, the
   platform cannot answer, so the player falls back to the SEEDED
   house campaigns in kt-data.js (window.KT_DATA.ADS — the same two
   house campaigns the migration seeds, creatives = founding
   streams). The fallback is house advertising only — AI Premieres
   promoting AI Premieres — never an invented third-party advertiser.

   Placements:
   * preroll — plays (video creative) or renders (image creative)
     before the feature on watch pages, with a skip control that
     arms after 5 seconds, a click-through, and an honest label
     ("House ad" for house campaigns, "Advertisement" otherwise).
   * between — a labeled ad card the playlist surfaces render
     between items (channel playlists today; the same component
     serves any list the tube grows).
   The ads_enabled site setting (kt_site_settings) turns the whole
   layer off; the seed default is on.
   ===================================================================== */
(function () {
  "use strict";

  function seedAds(placement) {
    var all = (window.KT_DATA && window.KT_DATA.ADS) || [];
    return all.filter(function (a) { return a.active && (!placement || a.placement === placement); });
  }

  /* Resolve the campaign to serve: live platform first, seeded
     house campaigns while the platform cannot answer. Resolves
     { ad, live } — live=false means the seed fallback served. */
  function fetchAd(placement) {
    function fromSeed() {
      var s = seedAds(placement);
      return { ad: s.length ? s[0] : null, live: false };
    }
    if (!window.KT_ADMIN || !window.KT || !window.KT.isConfigured()) {
      return Promise.resolve(fromSeed());
    }
    return window.KT_ADMIN.getSettings().then(function (st) {
      if (!st.error && st.data && st.data.ads_enabled === false) return { ad: null, live: true, disabled: true };
      return window.KT_ADMIN.activeAds(placement).then(function (r) {
        if (r.error || !r.data || !r.data.length) return fromSeed();
        return { ad: r.data[0], live: true };
      });
    }).catch(fromSeed);
  }

  function label(ad) { return ad && ad.house ? "House ad" : "Advertisement"; }

  /* Pre-roll against a watch page's player elements.
     els: { wrap, adVideo, adImage, skipBtn, labelEl, noteEl,
            showFeature } — showFeature() reveals the real player.
     If no campaign serves, showFeature() runs immediately. */
  function playPreroll(els) {
    return fetchAd("preroll").then(function (res) {
      var ad = res.ad;
      if (!ad || !ad.creative_url) { els.showFeature(); return; }
      els.wrap.hidden = false;
      els.labelEl.textContent = label(ad) + " · " + (ad.name || "AI Premieres");
      var click = function () { window.open(ad.click_url, "_blank", "noopener"); };
      els.wrap.addEventListener("click", function (ev) {
        if (ev.target !== els.skipBtn) click();
      });
      var done = false;
      function finish() {
        if (done) return; done = true;
        try { els.adVideo.pause(); } catch (e) {}
        els.wrap.hidden = true;
        els.showFeature();
      }
      var remain = 5;
      els.skipBtn.disabled = true;
      els.skipBtn.textContent = "Skip in " + remain + "s";
      var timer = setInterval(function () {
        remain -= 1;
        if (remain <= 0) {
          clearInterval(timer);
          els.skipBtn.disabled = false;
          els.skipBtn.textContent = "Skip ad »";
        } else {
          els.skipBtn.textContent = "Skip in " + remain + "s";
        }
      }, 1000);
      els.skipBtn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        if (!els.skipBtn.disabled) { clearInterval(timer); finish(); }
      });
      if (ad.creative_type === "image") {
        els.adVideo.hidden = true;
        els.adImage.hidden = false;
        els.adImage.src = ad.creative_url;
        setTimeout(function () { if (!els.skipBtn.disabled) return; }, 0);
        setTimeout(finish, 15000); /* image pre-roll: 15s or skip */
      } else {
        els.adImage.hidden = true;
        els.adVideo.hidden = false;
        els.adVideo.src = ad.creative_url;
        els.adVideo.addEventListener("ended", finish);
        els.adVideo.addEventListener("error", finish);
        var p = els.adVideo.play();
        if (p && p.catch) p.catch(function () { /* muted-autoplay rules: let the skip timer carry it */ });
      }
    });
  }

  /* The between-videos slot: an HTML card string for list surfaces
     (playlists). Renders from the seed synchronously (lists render
     synchronously from kt-data); when the platform answers, the
     live 'between' campaign replaces the seed on the next load —
     same component, same label rule. */
  function betweenCardHTML() {
    var s = seedAds("between");
    if (!s.length) return "";
    var ad = s[0];
    var media = ad.creative_type === "image"
      ? '<img src="' + ad.creative_url + '" alt="" loading="lazy">'
      : '<video src="' + ad.creative_url + '" muted loop autoplay playsinline preload="metadata"></video>';
    return '<article class="vcard ad-card"><a class="thumb" href="' + ad.click_url + '" target="_blank" rel="noopener sponsored">'
      + media + '<span class="badge ad-badge">' + label(ad) + "</span></a>"
      + '<div class="vmeta"><div><h3><a href="' + ad.click_url + '" target="_blank" rel="noopener sponsored">'
      + window.KT_ESC(ad.name) + '</a></h3><p class="sub-meta">Advertising on AI Premieres — the house supports the tube.</p></div></div></article>';
  }

  window.KT_ADS = {
    fetchAd: fetchAd,
    playPreroll: playPreroll,
    betweenCardHTML: betweenCardHTML,
    seedAds: seedAds
  };
})();
