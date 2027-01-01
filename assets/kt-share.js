/* =====================================================================
   AI PREMIERES — the share system (sharing pass, Jan 1, 2027; Neo's
   directive, 2:43 AM: "users should be able to share the video with
   whatever platform they want").

   One sheet for every surface: the watch page's Share pill and the
   share button on every video card open the same panel —

     * "Share via…" — the device share sheet (navigator.share),
       offered only where the browser actually has one;
     * the platform intents — X, Facebook, WhatsApp, Telegram,
       Reddit, LinkedIn and Email — plain links built from the
       video's canonical watch URL and title;
     * Copy link, and Copy link at the current time (the timed URL
       carries ?t=<seconds>; the watch page seeks there on load);
     * Copy embed — an <iframe> snippet pointing at the watch URL
       with embed=1; in embed mode the watch page renders a clean
       chromeless player (no header, footer, comments or chrome)
       and the pre-roll promo does NOT run in embeds.

   NO SHARE COUNTS: nothing here counts, stores or displays a share
   number — no table backs one, so the sheet carries none. When a
   real table lands, a count can join the sheet then.

   The AI disclosure travels with every share: the share text names
   the video as AI-generated, and the embed renders the tube's
   disclosure line under the player.

   Requires: assets/kt-data.js (window.KT_ESC / KT_DATA) at click
   time; nothing at load time beyond the DOM.
   ===================================================================== */
(function () {
  "use strict";

  function esc(s) {
    return window.KT_ESC ? window.KT_ESC(s == null ? "" : String(s)) : String(s == null ? "" : s);
  }
  function enc(s) { return encodeURIComponent(s == null ? "" : String(s)); }

  /* The canonical watch URL for a seed video, built from the page
     the viewer is on so any mirror of the site shares its own
     address; ?t=<seconds> rides along when a start time is given. */
  function watchUrl(video, seconds) {
    var base = "https://aipremieres.com/watch.html";
    try {
      var u = new URL("watch.html", window.location.href);
      if (u && u.href) base = u.href.split("?")[0].split("#")[0];
    } catch (e) { /* keep the canonical base */ }
    var out = base + "?v=" + enc(video.id);
    if (seconds && seconds > 0) out += "&t=" + Math.floor(seconds);
    return out;
  }
  function shareText(video) {
    return video.title + " — an AI-generated video on AI Premieres";
  }
  function embedCode(video) {
    var src = watchUrl(video) + "&embed=1";
    return '<iframe src="' + src + '" width="560" height="315" style="border:0" ' +
      'allow="autoplay; fullscreen; picture-in-picture" allowfullscreen ' +
      'title="' + esc(video.title) + ' — AI Premieres"></iframe>';
  }

  /* The share targets for a video — pure construction, no DOM, so
     the harness can hold every URL to account. */
  function targets(video, seconds) {
    var url = watchUrl(video);
    var timed = watchUrl(video, seconds);
    var text = shareText(video);
    return {
      pageUrl: url,
      timedUrl: timed,
      embedCode: embedCode(video),
      list: [
        { key: "x", label: "X", glyph: "X",
          href: "https://twitter.com/intent/tweet?text=" + enc(text) + "&url=" + enc(url) },
        { key: "facebook", label: "Facebook", glyph: "f",
          href: "https://www.facebook.com/sharer/sharer.php?u=" + enc(url) },
        { key: "whatsapp", label: "WhatsApp", glyph: "WA",
          href: "https://wa.me/?text=" + enc(text + " " + url) },
        { key: "telegram", label: "Telegram", glyph: "TG",
          href: "https://t.me/share/url?url=" + enc(url) + "&text=" + enc(text) },
        { key: "reddit", label: "Reddit", glyph: "r/",
          href: "https://www.reddit.com/submit?url=" + enc(url) + "&title=" + enc(text) },
        { key: "linkedin", label: "LinkedIn", glyph: "in",
          href: "https://www.linkedin.com/sharing/share-offsite/?url=" + enc(url) },
        { key: "email", label: "Email", glyph: "✉",
          href: "mailto:?subject=" + enc(video.title + " — AI Premieres") +
                "&body=" + enc(text + "\n\nWatch it here: " + url) }
      ]
    };
  }

  function fmtTime(t) {
    if (!isFinite(t) || t < 0) t = 0;
    t = Math.floor(t);
    var m = Math.floor(t / 60), s = t % 60;
    return m + ":" + (s < 10 ? "0" : "") + s;
  }

  function copyText(text, inputEl) {
    if (window.navigator && navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return fallback(); });
    }
    return Promise.resolve(fallback());
    function fallback() {
      try {
        if (inputEl) { inputEl.focus(); inputEl.select(); }
        return !!document.execCommand("copy");
      } catch (e) { return false; }
    }
  }

  var openSheet = null;
  function close() {
    if (!openSheet) return;
    document.removeEventListener("keydown", onKey, true);
    if (openSheet.parentNode) openSheet.parentNode.removeChild(openSheet);
    openSheet = null;
  }
  function onKey(ev) {
    if (ev.key === "Escape") { ev.stopPropagation(); close(); }
  }

  /* open(video, opts): opts.anchor positions the panel on desktop;
     opts.getTime supplies the feature's current second (watch page
     only — cards have no clock, so no timed row). */
  function open(video, opts) {
    opts = opts || {};
    close();
    var seconds = 0;
    try { seconds = opts.getTime ? Number(opts.getTime()) || 0 : 0; } catch (e) { seconds = 0; }
    var t = targets(video, seconds);

    var overlay = document.createElement("div");
    overlay.className = "share-overlay";
    overlay.setAttribute("data-share-overlay", "");
    var tiles = "";
    if (window.navigator && typeof navigator.share === "function") {
      tiles += '<button class="share-tile" type="button" data-share-native>' +
        '<span class="share-glyph">↗</span><span>Share via…</span></button>';
    }
    tiles += t.list.map(function (x) {
      return '<a class="share-tile" href="' + esc(x.href) + '" target="_blank" rel="noopener" data-share-target="' + x.key + '">' +
        '<span class="share-glyph">' + esc(x.glyph) + "</span><span>" + esc(x.label) + "</span></a>";
    }).join("");
    var timedRow = seconds > 0
      ? '<div class="share-row"><input type="text" readonly value="' + esc(t.timedUrl) + '" data-share-timed aria-label="Link at the current time">' +
        '<button class="btn small" type="button" data-share-copy-timed>Copy at ' + fmtTime(seconds) + "</button></div>"
      : "";
    overlay.innerHTML =
      '<div class="share-panel" role="dialog" aria-modal="true" aria-label="Share this video">' +
        '<div class="share-head"><h2>Share</h2>' +
          '<button class="icon-btn" type="button" data-share-close aria-label="Close share panel">✕</button></div>' +
        '<p class="share-title">' + esc(video.title) + "</p>" +
        '<div class="share-grid">' + tiles + "</div>" +
        '<div class="share-row"><input type="text" readonly value="' + esc(t.pageUrl) + '" data-share-link aria-label="Video link">' +
          '<button class="btn small gold" type="button" data-share-copy>Copy link</button></div>' +
        timedRow +
        '<span class="share-embed-label">Embed this video</span>' +
        '<div class="share-row"><textarea readonly rows="3" data-share-embed aria-label="Embed code">' + esc(t.embedCode) + "</textarea>" +
          '<button class="btn small" type="button" data-share-copy-embed>Copy embed</button></div>' +
        '<p class="share-note" data-share-note></p>' +
      "</div>";
    document.body.appendChild(overlay);
    openSheet = overlay;

    var panel = overlay.querySelector(".share-panel");
    /* Desktop: sit the panel under the button that opened it when
       it fits; otherwise the centered modal (the stylesheet turns
       it into a bottom sheet on small screens). */
    if (opts.anchor && opts.anchor.getBoundingClientRect && window.innerWidth > 760) {
      var r = opts.anchor.getBoundingClientRect();
      var pw = 430, ph = 480;
      var left = Math.min(Math.max(8, r.right - pw), window.innerWidth - pw - 8);
      var top = r.bottom + 8;
      if (top + ph > window.innerHeight) top = Math.max(8, r.top - ph - 8);
      panel.classList.add("anchored");
      panel.style.left = left + "px";
      panel.style.top = top + "px";
    }
    var note = overlay.querySelector("[data-share-note]");
    function say(msg) { if (note) note.textContent = msg; }
    function wireCopy(sel, inputSel, text, okMsg) {
      var b = overlay.querySelector(sel);
      if (!b) return;
      b.addEventListener("click", function () {
        copyText(text, overlay.querySelector(inputSel)).then(function (ok) {
          say(ok ? okMsg : "Copy did not go through — select the text and copy it by hand.");
        });
      });
    }
    wireCopy("[data-share-copy]", "[data-share-link]", t.pageUrl, "Link copied — share it anywhere. The AI disclosure travels with the video.");
    wireCopy("[data-share-copy-timed]", "[data-share-timed]", t.timedUrl, "Link copied at " + fmtTime(seconds) + " — it opens right at this moment.");
    wireCopy("[data-share-copy-embed]", "[data-share-embed]", t.embedCode, "Embed code copied — the player carries its AI disclosure with it.");
    var nativeBtn = overlay.querySelector("[data-share-native]");
    if (nativeBtn) nativeBtn.addEventListener("click", function () {
      navigator.share({ title: video.title, text: shareText(video), url: t.pageUrl })
        .then(function () { close(); }, function () { /* dismissed — the sheet stays */ });
    });
    overlay.querySelector("[data-share-close]").addEventListener("click", close);
    overlay.addEventListener("click", function (ev) { if (ev.target === overlay) close(); });
    document.addEventListener("keydown", onKey, true);
    var closeBtn = overlay.querySelector("[data-share-close]");
    if (closeBtn && closeBtn.focus) closeBtn.focus();
    return overlay;
  }

  function wireButton(btn, video, opts) {
    if (!btn || !video) return;
    btn.addEventListener("click", function (ev) {
      ev.preventDefault();
      open(video, { anchor: btn, getTime: opts && opts.getTime });
    });
  }

  /* Video cards: one delegated handler for every [data-card-share]
     the KT_CARD renderer emits — the same pattern as the card save
     delegation in kt-social.js. */
  document.addEventListener("click", function (ev) {
    var t = ev.target;
    var b = t && t.closest ? t.closest("[data-card-share]") : null;
    if (!b) return;
    ev.preventDefault();
    ev.stopPropagation();
    var v = window.KT_DATA && window.KT_DATA.BY_ID[b.getAttribute("data-card-share")];
    if (v) open(v, { anchor: b });
  });

  window.KT_SHARE = {
    open: open,
    close: close,
    wireButton: wireButton,
    targets: targets,
    watchUrl: watchUrl,
    embedCode: embedCode,
    fmtTime: fmtTime
  };
})();
