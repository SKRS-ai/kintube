/* =====================================================================
   AI PREMIERES — the watch player's own control bar (player pass,
   Jan 1, 2027; Neo's directive, 1:54 AM: "they should be able to
   slow it down, speed it up — they should also have closed caption
   selectable options").

   The FEATURE player on the watch page runs this custom bar —
   play/pause, seek, time, volume, a SPEED menu (0.25 / 0.5 / 0.75 /
   Normal / 1.25 / 1.5 / 1.75 / 2, applied through playbackRate) and
   a CC menu (Off + the video's caption tracks, switched live
   through the text tracks) — in the site's black/crimson styling,
   replacing the native controls on the main player only.

   The chosen speed persists for the session (sessionStorage), so
   the next video in the same visit starts at the viewer's rate.

   WATCH-EXPERIENCE additions (Jan 1, 2027, Neo's directive,
   2:10 AM): an AUTOPLAY toggle in the bar (default ON, persisted
   in localStorage — when the feature ends with autoplay on, the
   player rolls the watch page's top suggestion by navigating to
   its watch page, where the standard pre-roll treatment runs
   before it, per the ads doctrine); a THEATER toggle widening
   the watch layout (persisted per session); and CAPTION SETTINGS
   inside the CC menu — text size (Small / Medium / Large) and
   background (On / Off), applied through the --kt-cue-size /
   --kt-cue-bg CSS variables the stylesheet's ::cue rules read,
   and persisted in localStorage.

   The PRE-ROLL promo element is a different element, owned by
   kt-ads.js, and is never touched here: it keeps its no-controls,
   sound-on, skip-at-5s rule exactly as built.
   ===================================================================== */
(function () {
  "use strict";

  var RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  var RATE_KEY = "kt_playback_rate";
  var AUTOPLAY_KEY = "kt_autoplay";
  var THEATER_KEY = "kt_theater";
  var CC_SIZE_KEY = "kt_cc_size";
  var CC_BG_KEY = "kt_cc_bg";
  var CC_SIZES = [["s", "Small"], ["m", "Medium"], ["l", "Large"]];
  var CC_SIZE_VAL = { s: "72%", m: "100%", l: "145%" };

  /* Autoplay defaults ON (Neo's watch-experience directive); the
     toggle's word is kept in localStorage across visits. */
  function autoplayOn() {
    try {
      var v = window.localStorage.getItem(AUTOPLAY_KEY);
      return v === null ? true : v === "1";
    } catch (e) { return true; }
  }
  function setAutoplay(on) {
    try { window.localStorage.setItem(AUTOPLAY_KEY, on ? "1" : "0"); } catch (e) {}
  }
  function theaterOn() {
    try { return window.sessionStorage.getItem(THEATER_KEY) === "1"; } catch (e) { return false; }
  }
  function ccSize() {
    try {
      var v = window.localStorage.getItem(CC_SIZE_KEY);
      return CC_SIZE_VAL[v] ? v : "m";
    } catch (e) { return "m"; }
  }
  function ccBgOn() {
    try { return window.localStorage.getItem(CC_BG_KEY) !== "0"; } catch (e) { return true; }
  }

  function storedRate() {
    try {
      var r = parseFloat(window.sessionStorage.getItem(RATE_KEY));
      return RATES.indexOf(r) !== -1 ? r : 1;
    } catch (e) { return 1; }
  }
  function storeRate(r) {
    try { window.sessionStorage.setItem(RATE_KEY, String(r)); } catch (e) {}
  }
  function fmt(t) {
    if (!isFinite(t) || t < 0) t = 0;
    t = Math.floor(t);
    var m = Math.floor(t / 60), s = t % 60;
    return m + ":" + (s < 10 ? "0" : "") + s;
  }
  function rateLabel(r) { return r === 1 ? "Normal" : String(r) + "×"; }

  /* attach(video, bar, wrap, opts): wire one watch page's feature
     player. opts.nextUrl is the autoplay target — the watch
     page's top playable suggestion — or null. Idempotent — a
     second call for the same element is a no-op. */
  function attach(video, bar, wrap, opts) {
    if (!video || !bar || video.__ktPlayer) return;
    video.__ktPlayer = true;
    wrap = wrap || bar.parentElement;
    opts = opts || {};

    var q = function (sel) { return bar.querySelector(sel); };
    var playBtn = q("[data-play]"), iconPlay = q("[data-icon-play]"), iconPause = q("[data-icon-pause]");
    var seek = q("[data-seek]"), cur = q("[data-time-cur]"), durEl = q("[data-time-dur]");
    var muteBtn = q("[data-mute]"), iconVol = q("[data-icon-vol]"), iconMute = q("[data-icon-mute]");
    var vol = q("[data-volume]");
    var speedBtn = q("[data-speed-btn]"), speedMenu = q("[data-speed-menu]");
    var ccBtn = q("[data-cc-btn]"), ccMenu = q("[data-cc-menu]");
    var autoplayBtn = q("[data-autoplay-btn]");
    var theaterBtn = q("[data-theater-btn]");
    var fsBtn = q("[data-fs]");

    /* ---- speed: apply the session's rate up front ---- */
    var rate = storedRate();
    try { video.playbackRate = rate; } catch (e) {}
    speedBtn.textContent = rate === 1 ? "Speed" : "Speed · " + rateLabel(rate);

    function closeMenus(except) {
      [speedMenu, ccMenu].forEach(function (m) { if (m && m !== except) m.hidden = true; });
      speedBtn.setAttribute("aria-expanded", speedMenu && !speedMenu.hidden ? "true" : "false");
      ccBtn.setAttribute("aria-expanded", ccMenu && !ccMenu.hidden ? "true" : "false");
    }
    function menuItem(label, on, fn, keepOpen) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "pc-menu-item" + (on ? " on" : "");
      b.setAttribute("role", "menuitem");
      b.textContent = label;
      b.addEventListener("click", function (ev) {
        ev.stopPropagation();
        fn();
        if (!keepOpen) closeMenus(null);
      });
      return b;
    }
    function menuNote(text) {
      var s = document.createElement("span");
      s.className = "pc-menu-note pc-menu-sep";
      s.textContent = text;
      return s;
    }

    /* ---- speed menu ---- */
    function buildSpeedMenu() {
      speedMenu.innerHTML = "";
      RATES.forEach(function (r) {
        speedMenu.appendChild(menuItem(rateLabel(r), r === rate, function () {
          rate = r;
          try { video.playbackRate = r; } catch (e) {}
          storeRate(r);
          speedBtn.textContent = r === 1 ? "Speed" : "Speed · " + rateLabel(r);
          buildSpeedMenu();
        }));
      });
    }
    buildSpeedMenu();
    speedBtn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      var open = speedMenu.hidden;
      closeMenus(null);
      speedMenu.hidden = !open;
      speedBtn.setAttribute("aria-expanded", open ? "true" : "false");
    });

    /* ---- CC menu: Off + the element's caption tracks ---- */
    function tracks() {
      var out = [];
      var tt = video.textTracks || [];
      for (var i = 0; i < tt.length; i++) {
        if (tt[i].kind === "captions" || tt[i].kind === "subtitles") out.push(tt[i]);
      }
      return out;
    }
    function activeTrack() {
      var ts = tracks();
      for (var i = 0; i < ts.length; i++) if (ts[i].mode === "showing") return ts[i];
      return null;
    }
    /* ---- caption settings: size + background, via ::cue vars ---- */
    function applyCcSettings() {
      try {
        video.style.setProperty("--kt-cue-size", CC_SIZE_VAL[ccSize()]);
        video.style.setProperty("--kt-cue-bg", ccBgOn() ? "rgba(0,0,0,0.75)" : "rgba(0,0,0,0)");
      } catch (e) { /* a browser without custom properties keeps its default cue look */ }
    }
    applyCcSettings();

    function buildCcMenu() {
      var ts = tracks();
      ccMenu.innerHTML = "";
      ccMenu.appendChild(menuItem("Off", !activeTrack(), function () {
        ts.forEach(function (t) { t.mode = "disabled"; });
        ccBtn.classList.remove("on");
        buildCcMenu();
      }));
      ts.forEach(function (t) {
        ccMenu.appendChild(menuItem(t.label || t.language || "Captions", t.mode === "showing", function () {
          ts.forEach(function (x) { x.mode = x === t ? "showing" : "disabled"; });
          ccBtn.classList.add("on");
          buildCcMenu();
        }));
      });
      if (!ts.length) {
        var none = document.createElement("span");
        none.className = "pc-menu-note";
        none.textContent = "No caption track on this video";
        ccMenu.appendChild(none);
      }
      /* Caption settings (watch-experience pass): the look of the
         captions themselves — kept in the CC menu where a viewer
         looks for them, applied live, and remembered. */
      ccMenu.appendChild(menuNote("Caption settings"));
      CC_SIZES.forEach(function (pair) {
        ccMenu.appendChild(menuItem("Text size · " + pair[1], ccSize() === pair[0], function () {
          try { window.localStorage.setItem(CC_SIZE_KEY, pair[0]); } catch (e) {}
          applyCcSettings();
          buildCcMenu();
        }, true));
      });
      ccMenu.appendChild(menuItem("Background · On", ccBgOn(), function () {
        try { window.localStorage.setItem(CC_BG_KEY, "1"); } catch (e) {}
        applyCcSettings();
        buildCcMenu();
      }, true));
      ccMenu.appendChild(menuItem("Background · Off", !ccBgOn(), function () {
        try { window.localStorage.setItem(CC_BG_KEY, "0"); } catch (e) {}
        applyCcSettings();
        buildCcMenu();
      }, true));
    }
    buildCcMenu();
    /* Tracks can register a beat after attach; refresh the menu
       when the element's track list changes. */
    if (video.textTracks && video.textTracks.addEventListener) {
      video.textTracks.addEventListener("addtrack", buildCcMenu);
      video.textTracks.addEventListener("change", buildCcMenu);
    }
    ccBtn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      buildCcMenu();
      var open = ccMenu.hidden;
      closeMenus(null);
      ccMenu.hidden = !open;
      ccBtn.setAttribute("aria-expanded", open ? "true" : "false");
    });
    document.addEventListener("click", function () { closeMenus(null); });

    /* ---- transport ---- */
    function syncPlayIcon() {
      var playing = !video.paused && !video.ended;
      if (iconPlay) iconPlay.hidden = playing;
      if (iconPause) iconPause.hidden = !playing;
    }
    function toggle() {
      if (video.paused || video.ended) { var p = video.play(); if (p && p.catch) p.catch(function () {}); }
      else video.pause();
    }
    playBtn.addEventListener("click", toggle);
    video.addEventListener("click", toggle);
    video.addEventListener("play", syncPlayIcon);
    video.addEventListener("pause", syncPlayIcon);
    video.addEventListener("ended", syncPlayIcon);
    syncPlayIcon();

    /* ---- seek + time ---- */
    var scrubbing = false;
    function syncTime() {
      if (cur) cur.textContent = fmt(video.currentTime);
      if (durEl) durEl.textContent = fmt(video.duration);
      if (seek && !scrubbing && isFinite(video.duration) && video.duration > 0) {
        seek.value = Math.round((video.currentTime / video.duration) * 1000);
      }
    }
    video.addEventListener("timeupdate", syncTime);
    video.addEventListener("loadedmetadata", function () {
      try { video.playbackRate = rate; } catch (e) {}
      syncTime();
    });
    video.addEventListener("durationchange", syncTime);
    if (seek) {
      seek.addEventListener("input", function () {
        scrubbing = true;
        if (isFinite(video.duration) && video.duration > 0 && cur) {
          cur.textContent = fmt((seek.value / 1000) * video.duration);
        }
      });
      seek.addEventListener("change", function () {
        if (isFinite(video.duration) && video.duration > 0) {
          try { video.currentTime = (seek.value / 1000) * video.duration; } catch (e) {}
        }
        scrubbing = false;
        syncTime();
      });
    }

    /* ---- volume ---- */
    function syncVol() {
      if (iconVol) iconVol.hidden = video.muted || video.volume === 0;
      if (iconMute) iconMute.hidden = !(video.muted || video.volume === 0);
      if (vol && document.activeElement !== vol) vol.value = video.muted ? 0 : video.volume;
    }
    if (vol) vol.addEventListener("input", function () {
      try { video.volume = parseFloat(vol.value); video.muted = video.volume === 0; } catch (e) {}
      syncVol();
    });
    if (muteBtn) muteBtn.addEventListener("click", function () {
      try { video.muted = !video.muted; } catch (e) {}
      syncVol();
    });
    video.addEventListener("volumechange", syncVol);
    syncVol();

    /* ---- fullscreen: the whole player frame, controls included ---- */
    if (fsBtn) fsBtn.addEventListener("click", function () {
      var el = wrap;
      if (!el) return;
      if (document.fullscreenElement) { document.exitFullscreen(); return; }
      if (el.requestFullscreen) el.requestFullscreen();
      else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
    });

    /* ---- autoplay next (watch-experience pass): the toggle
       lives in the bar; when the feature ends with autoplay on,
       the player rolls the watch page's top suggestion by going
       to its watch page — where the standard pre-roll promo
       treatment runs before it, exactly as for any arrival. ---- */
    function paintAutoplay() {
      if (!autoplayBtn) return;
      var on = autoplayOn();
      autoplayBtn.classList.toggle("on", on);
      autoplayBtn.setAttribute("aria-pressed", on ? "true" : "false");
      autoplayBtn.textContent = on ? "Autoplay · On" : "Autoplay";
    }
    if (autoplayBtn) autoplayBtn.addEventListener("click", function () {
      setAutoplay(!autoplayOn());
      paintAutoplay();
    });
    paintAutoplay();
    var navTimer = null;
    video.addEventListener("ended", function () {
      if (!autoplayOn() || !opts.nextUrl) return;
      if (navTimer) clearTimeout(navTimer);
      navTimer = setTimeout(function () { window.location.href = opts.nextUrl; }, 900);
    });
    video.addEventListener("play", function () {
      /* A viewer who restarts the feature inside the beat cancels
         the roll — their choice outranks the queue. */
      if (navTimer) { clearTimeout(navTimer); navTimer = null; }
    });

    /* ---- theater mode: the wide frame, YouTube-style ---- */
    function theaterRoot() {
      var root = null;
      try { root = document.querySelector("[data-watch-root]"); } catch (e) {}
      if (!root && wrap && wrap.closest) {
        try { root = wrap.closest(".watch-wrap"); } catch (e) {}
      }
      return root;
    }
    function applyTheater() {
      var on = theaterOn();
      var root = theaterRoot();
      if (root) root.classList.toggle("theater", on);
      if (theaterBtn) {
        theaterBtn.classList.toggle("on", on);
        theaterBtn.setAttribute("aria-pressed", on ? "true" : "false");
      }
    }
    if (theaterBtn) theaterBtn.addEventListener("click", function () {
      try { window.sessionStorage.setItem(THEATER_KEY, theaterOn() ? "0" : "1"); } catch (e) {}
      applyTheater();
    });
    applyTheater();

    /* ---- idle fade: the bar rests out of the way while playing ---- */
    var idleTimer = null;
    function wake() {
      bar.classList.remove("idle");
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(function () {
        if (!video.paused) bar.classList.add("idle");
      }, 2600);
    }
    if (wrap) {
      wrap.addEventListener("mousemove", wake);
      wrap.addEventListener("touchstart", wake, { passive: true });
    }
    video.addEventListener("pause", function () {
      bar.classList.remove("idle");
      if (idleTimer) clearTimeout(idleTimer);
    });
    video.addEventListener("play", wake);
    wake();
  }

  window.KT_PLAYER = { attach: attach, RATES: RATES, autoplayOn: autoplayOn };
})();
