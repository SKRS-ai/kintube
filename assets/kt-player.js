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

   SHARING-PASS additions (Jan 1, 2027, Neo's directive, 2:43 AM —
   the standard platform capabilities a viewer expects, added with
   the share system): a PICTURE-IN-PICTURE button (shown only where
   the browser supports PiP on the element); KEYBOARD SHORTCUTS
   while the player is hovered or holds focus (Space/K play-pause,
   J/L ∓10s, arrows seek/volume, M mute, F full screen, C captions)
   with the list printed in the CC menu; and DOUBLE-TAP side seeks
   on touch (left side back 10s, right side forward 10s) — the tap
   logic lives on the feature element only, so the promo element's
   isolation is untouched.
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
    var pipBtn = q("[data-pip]");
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
      /* Keyboard shortcuts hint (sharing pass): the keys wired
         below, printed where a viewer looks for player settings. */
      ccMenu.appendChild(menuNote("Keyboard shortcuts"));
      var hint = document.createElement("span");
      hint.className = "pc-menu-note";
      hint.textContent = "Space / K — play · pause · J / L — back / forward 10s · ← → — seek 5s · ↑ ↓ — volume · M — mute · F — full screen · C — captions";
      ccMenu.appendChild(hint);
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
    /* Clicking the feature toggles play — except the click that
       follows a touch tap, which the double-tap logic below owns
       (it swallows that click and decides for itself). */
    var suppressClick = false;
    video.addEventListener("click", function () {
      if (suppressClick) { suppressClick = false; return; }
      toggle();
    });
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
    function toggleFullscreen() {
      var el = wrap;
      if (!el) return;
      if (document.fullscreenElement) { document.exitFullscreen(); return; }
      if (el.requestFullscreen) el.requestFullscreen();
      else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
    }
    if (fsBtn) fsBtn.addEventListener("click", toggleFullscreen);

    /* ---- seek helper (keyboard + double-tap ride it) ---- */
    function seekBy(delta) {
      if (!isFinite(video.duration) || video.duration <= 0) return;
      try { video.currentTime = Math.min(Math.max(0, video.currentTime + delta), video.duration); } catch (e) {}
      syncTime();
      wake();
    }
    function bumpVolume(d) {
      try {
        video.volume = Math.min(1, Math.max(0, (video.muted ? 0 : video.volume) + d));
        video.muted = video.volume === 0;
      } catch (e) {}
      syncVol();
    }
    function cycleCaptions() {
      var ts = tracks();
      if (!ts.length) return;
      var cur = activeTrack();
      ts.forEach(function (t) { t.mode = "disabled"; });
      if (cur) ccBtn.classList.remove("on");
      else { ts[0].mode = "showing"; ccBtn.classList.add("on"); }
      buildCcMenu();
    }

    /* ---- picture-in-picture (sharing pass): offered only where
       the browser supports it on this element; the button ships
       hidden in the markup and is revealed here, or stays hidden
       forever — never a dead button. ---- */
    var pipSupported = !!(document.pictureInPictureEnabled && video.requestPictureInPicture);
    function paintPip() {
      if (pipBtn) pipBtn.classList.toggle("on", document.pictureInPictureElement === video);
    }
    if (pipBtn) {
      if (pipSupported) {
        pipBtn.hidden = false;
        pipBtn.addEventListener("click", function () {
          try {
            if (document.pictureInPictureElement) document.exitPictureInPicture();
            else { var pp = video.requestPictureInPicture(); if (pp && pp.catch) pp.catch(function () {}); }
          } catch (e) {}
        });
        video.addEventListener("enterpictureinpicture", paintPip);
        video.addEventListener("leavepictureinpicture", paintPip);
      } else {
        pipBtn.hidden = true;
      }
    }

    /* ---- keyboard shortcuts (sharing pass): live while the
       player is hovered or holds focus; form fields and the bar's
       own buttons keep their native keys. ---- */
    var hovering = false, focusIn = false;
    if (wrap) {
      wrap.addEventListener("mouseenter", function () { hovering = true; });
      wrap.addEventListener("mouseleave", function () { hovering = false; });
      wrap.addEventListener("focusin", function () { focusIn = true; });
      wrap.addEventListener("focusout", function () { focusIn = false; });
    }
    document.addEventListener("keydown", function (e) {
      if (!hovering && !focusIn) return;
      var t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      var k = e.key;
      if (k === " " && t && t.tagName === "BUTTON") return;
      switch (k) {
        case " ": case "k": e.preventDefault(); toggle(); break;
        case "j": seekBy(-10); break;
        case "l": seekBy(10); break;
        case "ArrowLeft": e.preventDefault(); seekBy(-5); break;
        case "ArrowRight": e.preventDefault(); seekBy(5); break;
        case "ArrowUp": e.preventDefault(); bumpVolume(0.05); break;
        case "ArrowDown": e.preventDefault(); bumpVolume(-0.05); break;
        case "m": try { video.muted = !video.muted; } catch (err) {} syncVol(); break;
        case "f": toggleFullscreen(); break;
        case "c": cycleCaptions(); break;
        default: return;
      }
      wake();
    });

    /* ---- double-tap side seeks (sharing pass, touch only): a
       second tap on the same side within the beat seeks 10s
       instead of toggling; a lone tap toggles after the beat, so
       a double-tap never pauses the feature on its way through.
       The promo element is a different element and never hears
       any of this. ---- */
    var lastTapAt = 0, lastTapSide = 0, tapTimer = null;
    video.addEventListener("touchend", function (e) {
      suppressClick = true;
      setTimeout(function () { suppressClick = false; }, 600);
      var touch = e.changedTouches && e.changedTouches[0];
      if (!touch || !video.getBoundingClientRect) return;
      var rect = video.getBoundingClientRect();
      var x = rect.width > 0 ? (touch.clientX - rect.left) / rect.width : 0.5;
      var side = x < 0.4 ? -1 : (x > 0.6 ? 1 : 0);
      var now = Date.now();
      if (side !== 0 && side === lastTapSide && now - lastTapAt < 320) {
        if (tapTimer) { clearTimeout(tapTimer); tapTimer = null; }
        lastTapAt = 0; lastTapSide = 0;
        seekBy(side * 10);
        return;
      }
      lastTapAt = now; lastTapSide = side;
      if (tapTimer) clearTimeout(tapTimer);
      tapTimer = setTimeout(function () { tapTimer = null; toggle(); }, 280);
    }, { passive: true });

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
