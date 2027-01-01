/* =====================================================================
   AI PREMIERES — HOVER PREVIEWS (card-meta pass, Jan 1, 2027;
   Neo's addition, minutes after the meta-line order)
   ---------------------------------------------------------------------
   On hover-capable devices only — matchMedia("(hover: hover)
   and (pointer: fine)") — when a pointer RESTS on a video
   card's thumbnail for ~500ms, the thumbnail swaps to a muted,
   looping, inline preview of the actual video: it starts at
   the video's promo_at timestamp where the record carries one
   (else 0), plays a ~12-second segment, and loops that segment.
   On pointer-leave the preview pauses, unloads, and the
   thumbnail is restored (the <img> is never touched — the
   preview is an overlay that comes and goes).

   HARD RULES, by the owner's order and the platform's law:
     * A preview NEVER counts as a view. This module reads no
       stats and writes none — it never calls kt_count_view or
       any KT_STATS writer; the element it plays is its own,
       not the watch page's feature element (the only element
       whose 'play' the analytics layer listens to).
     * The pre-roll promo NEVER runs inside a preview: the ad
       layer (kt-ads.js) serves only the watch page's own ad
       element, which a card never carries.
     * Only videos with a REAL stream preview: seed entries
       with a stream, and catalog member uploads (whose rail
       rows stamp their bucket stream on the thumb). Sample
       listings have no stream on record — no preview.
     * Streams load LAZILY: the preview element ships with
       preload="none" and its src is set only at the moment the
       preview actually starts — an idle page pulls no video
       bytes.
     * Only ONE preview plays at a time, site-wide: starting
       one stops any other.
     * NO controls and NO sound affordance: the element is
       muted (attribute + property), playsinline, control-less,
       and pointer-events:none, so a click still lands on the
       card's link and navigates as always. Touch devices get
       no hover preview at all (the matchMedia gate) — a tap
       navigates, as today.

   Requires: assets/kt-data.js (window.KT_DATA) for seed
   records. Loaded after kt-queue.js on every page.
   ===================================================================== */
(function () {
  "use strict";

  var HOVER_DELAY_MS = 500;   /* the pointer must REST ~500ms */
  var SEGMENT_SECONDS = 12;   /* the looping segment's length */

  /* Hover-capable devices only: a fine pointer that can hover.
     Anything else — touch laptops' touch layer, phones, pens
     without hover — leaves this module inert. */
  if (!window.matchMedia || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;

  var active = null;   /* { card, video } — the ONE preview playing */
  var pending = null;  /* { card, timer } — a card inside its rest delay */

  function cardOf(el) {
    return el && el.closest ? el.closest(".vcard, .short-card, .rail-item") : null;
  }

  /* The stream + start point for a card, or null when the card's
     video has no stream on record (samples). A stamped stream
     wins — catalog rail rows carry their bucket URL on the
     thumb element; otherwise the card's own watch link names a
     seed video and the seed record carries the stream and the
     promo_at start point. */
  function streamFor(card) {
    var railThumb = card.querySelector(".rail-thumb");
    if (railThumb && railThumb.getAttribute("data-preview-src")) {
      return { src: railThumb.getAttribute("data-preview-src"),
               at: parseFloat(railThumb.getAttribute("data-preview-at")) || 0 };
    }
    var a = card.tagName === "A" ? card : card.querySelector("a[href*='watch.html']");
    var href = a ? (a.getAttribute("href") || "") : "";
    var m = /[?&]v=([^&]+)/.exec(href);
    var v = m && window.KT_DATA && window.KT_DATA.BY_ID[m[1]];
    if (!v || !v.src) return null;
    return { src: v.src, at: v.promo_at != null ? v.promo_at : 0 };
  }

  /* The visual host the preview overlays: the grid card's thumb
     anchor, the rail row's thumb, or the short card itself. */
  function hostFor(card) {
    return card.querySelector("a.thumb") || card.querySelector(".rail-thumb") || card;
  }

  function cancelPending() {
    if (!pending) return;
    clearTimeout(pending.timer);
    pending = null;
  }

  /* Pause, unload, remove: the thumbnail underneath was never
     touched, so removing the overlay restores it exactly. */
  function stopActive() {
    if (!active) return;
    var video = active.video;
    active = null;
    try { video.pause(); } catch (e) { /* already gone */ }
    video.removeAttribute("src");
    try { video.load(); } catch (e) { /* unload is best-effort */ }
    if (video.parentNode) video.parentNode.removeChild(video);
  }

  function start(card) {
    var info = streamFor(card);
    if (!info) return;
    stopActive();   /* one preview at a time, site-wide */
    var host = hostFor(card);
    var video = document.createElement("video");
    video.className = "hover-preview";
    video.muted = true;
    video.setAttribute("muted", "");
    video.playsInline = true;
    video.setAttribute("playsinline", "");
    video.preload = "none";
    video.setAttribute("aria-hidden", "true");
    video.tabIndex = -1;
    /* Deliberately NO controls attribute and no unmute path:
       a preview is a moving thumbnail, nothing more. */
    var startAt = info.at || 0;
    video.addEventListener("loadedmetadata", function () {
      /* A promo point past the end of a short video starts at
         the top instead — the segment is what matters. */
      if (video.duration && startAt >= video.duration) startAt = 0;
      try { video.currentTime = startAt; } catch (e) { /* seek is best-effort */ }
      var p = video.play();
      if (p && p.catch) p.catch(function () { /* a refused play leaves the thumbnail */ });
    });
    /* The segment loop: at startAt + ~12s (or at the stream's
       own end, whichever comes first) the playhead returns to
       startAt and plays on. */
    function loopBack() {
      try { video.currentTime = startAt; } catch (e) { /* best-effort */ }
      var p = video.play();
      if (p && p.catch) p.catch(function () {});
    }
    video.addEventListener("timeupdate", function () {
      if (video.currentTime >= startAt + SEGMENT_SECONDS) loopBack();
    });
    video.addEventListener("ended", loopBack);
    host.appendChild(video);
    active = { card: card, video: video };
    /* The src is set ONLY now — the moment the preview actually
       starts. Until this line, the element (and the idle page)
       has pulled no video bytes. */
    video.src = info.src;
  }

  document.addEventListener("pointerover", function (e) {
    if (e.pointerType && e.pointerType !== "mouse" && e.pointerType !== "pen") return;
    var card = cardOf(e.target);
    if (!card) return;
    if (active && active.card === card) return;
    if (pending && pending.card === card) return;
    cancelPending();
    var c = card;
    pending = { card: c, timer: setTimeout(function () {
      pending = null;
      start(c);
    }, HOVER_DELAY_MS) };
  });

  document.addEventListener("pointerout", function (e) {
    var card = cardOf(e.target);
    if (!card) return;
    if (e.relatedTarget && card.contains(e.relatedTarget)) return;  /* still inside the card */
    if (pending && pending.card === card) cancelPending();
    if (active && active.card === card) stopActive();
  });

  /* A hidden tab holds no previews: stop and unload. */
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) { cancelPending(); stopActive(); }
  });

  /* Harness surface: the pure pieces + lifecycle, exercised
     directly by the card-meta harness. */
  window.KT_PREVIEW = {
    _test: {
      streamFor: streamFor,
      start: start,
      stopActive: stopActive,
      isActive: function () { return !!active; },
      HOVER_DELAY_MS: HOVER_DELAY_MS,
      SEGMENT_SECONDS: SEGMENT_SECONDS
    }
  };
})();
