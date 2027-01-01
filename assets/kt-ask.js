/* =====================================================================
   AI PREMIERES — Ask AI (watch-experience pass, Jan 1, 2027).

   Neo's direction: an Ask button in the video's action row opens
   a panel under the video — "Ask about this video" — with
   ready-made questions and a free question box, answered by an
   AI built into the tube.

   THE HONESTY CONTRACT, which is the whole design: the panel
   answers ONLY from the video's own materials — its title, its
   channel, its description, its duration and category, and its
   caption track (the narration/dialogue, fetched as WebVTT and
   read as text). Answers QUOTE those materials and say where the
   words came from. When nothing in the materials covers a
   question, the panel says so plainly — it never invents a fact
   about a video.

   ARCHITECTURE: every answer flows through ONE function,
   answer(video, channel, question) -> Promise<{text, basis}>.
   The extractive engine below is the implementation today; a
   hosted LLM edge function can take over that single function
   later — fed the same materials, bound by the same contract —
   without the panel's UI changing at all.
   ===================================================================== */
(function () {
  "use strict";

  var PRESETS = [
    "What is this video about?",
    "Who is in it?",
    "What happens in it?",
    "How long is it?",
    "Who made it?"
  ];

  var STOP = {};
  ("a an the is it its it's in on of to and or for with this that i you he she they we " +
   "what who whom whose when where why how do does did can could would should is are was were " +
   "tell me about please video film show give get got happen happens happening long run runs running " +
   "make made makes maker creator created upload uploaded channel name named called any anything something")
    .split(/\s+/).forEach(function (w) { STOP[w] = true; });

  function fmtTime(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    sec = Math.floor(sec);
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ":" + (s < 10 ? "0" : "") + s;
  }

  /* ---------- WebVTT ---------- */
  function parseStamp(stamp) {
    var parts = stamp.trim().split(":").map(function (p) { return parseFloat(p); });
    if (parts.some(isNaN)) return 0;
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    return parts[0] || 0;
  }
  /* Cues: {start (seconds), label ("0:42"), text, speakers[]}.
     Voice tags (<v Name>) are captured as speakers and stripped
     from the quoted text. */
  function parseVtt(text) {
    var cues = [];
    var blocks = String(text || "").replace(/\r\n?/g, "\n").split(/\n\s*\n/);
    blocks.forEach(function (block) {
      var lines = block.split("\n").filter(function (l) { return l.trim() !== ""; });
      var arrow = -1;
      for (var i = 0; i < lines.length; i++) {
        if (lines[i].indexOf("-->") !== -1) { arrow = i; break; }
      }
      if (arrow === -1) return;
      var start = parseStamp(lines[arrow].split("-->")[0]);
      var raw = lines.slice(arrow + 1).join(" ");
      var speakers = [];
      raw = raw.replace(/<v(?:\s[^>]*)?>\s*/g, function () { return ""; });
      var voiceNames = [];
      var vm = block.match(/<v\s+([^>]+)>/g) || [];
      vm.forEach(function (tag) {
        var name = tag.replace(/<v\s+/, "").replace(/>$/, "").trim();
        if (name && voiceNames.indexOf(name) === -1) voiceNames.push(name);
      });
      speakers = voiceNames;
      var clean = raw.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
      if (clean) cues.push({ start: start, label: fmtTime(start), text: clean, speakers: speakers });
    });
    return cues;
  }

  /* ---------- materials ---------- */
  var materialsCache = {};
  function loadMaterials(video) {
    if (materialsCache[video.id]) return materialsCache[video.id];
    var mats = {
      title: video.title || "",
      blurb: video.blurb || "",
      duration: video.duration || "",
      category: (window.KT_DATA && window.KT_DATA.CATNAME[video.category]) || video.category || "",
      cues: null,
      speakers: []
    };
    var caps = video.captions || [];
    if (!caps.length || typeof fetch === "undefined") {
      mats.cues = null;
      materialsCache[video.id] = Promise.resolve(mats);
      return materialsCache[video.id];
    }
    materialsCache[video.id] = fetch(caps[0].src).then(function (r) {
      return r && r.ok ? r.text() : null;
    }).then(function (text) {
      if (text) {
        mats.cues = parseVtt(text);
        var seen = {};
        mats.cues.forEach(function (cue) {
          cue.speakers.forEach(function (s) { seen[s] = true; });
        });
        mats.speakers = Object.keys(seen);
      }
      return mats;
    }, function () { return mats; });
    return materialsCache[video.id];
  }

  /* ---------- the extractive engine ---------- */
  /* Names as the materials themselves write them: runs of two or
     more capitalized words (allowing inner capitals, e.g.
     "KinRealm"), minus the house names that are never a cast. */
  var NAME_EXCLUDE = {};
  ["Ledger of Visions", "Official Teaser", "AI Premieres", "Chapter"].forEach(function (n) { NAME_EXCLUDE[n] = true; });
  function findNames(text) {
    var out = [];
    var re = /\b([A-Z][\w'’-]*(?:\s+(?:of|the|de)\s+|\s+)(?:[A-Z][\w'’-]*\s+)*[A-Z][\w'’-]*)\b/g;
    var m;
    while ((m = re.exec(text || "")) !== null) {
      var name = m[1].replace(/\s+/g, " ").trim();
      if (name.split(" ").length < 2) continue;
      if (NAME_EXCLUDE[name]) continue;
      if (out.indexOf(name) === -1) out.push(name);
    }
    return out;
  }

  function quoteCue(cue) { return cue.label + ' — "' + cue.text + '"'; }

  function answerAbout(v, ch, mats) {
    var parts = ['"' + v.title + '" is a ' + mats.category + " premiere from " + ch.name + "."];
    if (mats.blurb) parts.push("From its own description: " + mats.blurb);
    return { text: parts.join(" "), basis: "description" };
  }
  function answerMaker(v, ch) {
    var line = "This premiere comes from " + ch.name + " (" + ch.handle + ") — "
      + (ch.founding ? "a founding channel of AI Premieres" : "a channel on AI Premieres") + ".";
    if (ch.about) line += " In the channel's own words: " + ch.about;
    return { text: line, basis: "channel record" };
  }
  function answerDuration(v) {
    return { text: '"' + v.title + '" runs ' + v.duration + " — the length on its record, end to end.", basis: "video record" };
  }
  function answerHappens(v, ch, mats) {
    if (mats.cues && mats.cues.length) {
      var cues = mats.cues;
      var picks = [cues[0]];
      var mid = cues[Math.floor(cues.length / 2)];
      var last = cues[cues.length - 1];
      if (mid !== cues[0] && mid !== last) picks.push(mid);
      if (last !== cues[0]) picks.push(last);
      var labels = ["It opens", "Then", "It closes"];
      var lines = picks.map(function (cue, i) {
        var lead = picks.length === 1 ? "Its narration runs" : labels[Math.min(i, labels.length - 1)] + (i === labels.length - 1 && picks.length > 2 ? "" : "");
        return (i === 0 ? "From its captions — the narration, word for word. " : "") + lead + " at " + quoteCue(cue) + ".";
      });
      return { text: lines.join(" "), basis: "captions" };
    }
    var t = "This video carries no caption track to read, so here is what its own description says happens: ";
    return { text: t + (mats.blurb || "— the description is empty."), basis: "description (no caption track)" };
  }
  function answerWho(v, ch, mats) {
    if (mats.speakers && mats.speakers.length) {
      return {
        text: "Its captions credit these voices: " + mats.speakers.join(" · ") + ". The words they speak are in the caption track — ask what happens in it and the panel will quote them.",
        basis: "captions"
      };
    }
    var names = findNames(mats.blurb);
    var cueNames = [];
    if (mats.cues) {
      mats.cues.forEach(function (cue) {
        findNames(cue.text).forEach(function (n) {
          if (names.indexOf(n) === -1 && cueNames.indexOf(n) === -1) cueNames.push(n);
        });
      });
    }
    /* The channel's own name and the title's words are never cast. */
    var house = {};
    house[ch.name] = true;
    (v.title || "").split(/[^A-Za-z'’-]+/).forEach(function (w) { if (w) house[w] = true; });
    var all = names.concat(cueNames).filter(function (n) {
      return !house[n] && n !== ch.name;
    });
    if (all.length && mats.cues) {
      var quoted = [];
      all.slice(0, 2).forEach(function (n) {
        for (var i = 0; i < mats.cues.length; i++) {
          if (mats.cues[i].text.indexOf(n) !== -1) { quoted.push(quoteCue(mats.cues[i])); break; }
        }
      });
      if (quoted.length) {
        return {
          text: "Names its own materials use: " + all.slice(0, 2).join(" · ") + ". From its captions — " + quoted.join(" · ") + ".",
          basis: "captions"
        };
      }
    }
    if (all.length) {
      return { text: "Its description names: " + all.join(" · ") + ". From the description itself: " + mats.blurb, basis: "description" };
    }
    return {
      text: "Its description and captions don't name who is in it — the materials name the work, not a cast. What the description does say: " + (mats.blurb || "— the description is empty."),
      basis: "description"
    };
  }

  function tokenize(q) {
    var seen = {}, out = [];
    String(q || "").toLowerCase().replace(/[^a-z0-9' ]/g, " ").split(/\s+/).forEach(function (w) {
      if (w.length > 2 && !STOP[w] && !seen[w]) { seen[w] = true; out.push(w); }
    });
    return out;
  }
  function keywordAnswer(v, mats, tokens) {
    if (!tokens.length) return null;
    var scored = [];
    if (mats.cues) {
      mats.cues.forEach(function (cue) {
        var low = cue.text.toLowerCase(), score = 0;
        tokens.forEach(function (t) { if (low.indexOf(t) !== -1) score++; });
        if (score) scored.push({ score: score, cue: cue });
      });
    }
    if (!scored.length && mats.blurb) {
      var lowB = mats.blurb.toLowerCase(), bScore = 0;
      tokens.forEach(function (t) { if (lowB.indexOf(t) !== -1) bScore++; });
      if (bScore) {
        return { text: "From its own description: " + mats.blurb, basis: "description" };
      }
      return null;
    }
    if (!scored.length) return null;
    scored.sort(function (a, b) { return b.score - a.score || a.cue.start - b.cue.start; });
    var top = scored.slice(0, 3).sort(function (a, b) { return a.cue.start - b.cue.start; });
    return {
      text: "From its captions — " + top.map(function (s) { return quoteCue(s.cue); }).join(" · ") + ".",
      basis: "captions"
    };
  }

  var DECLINE = "This video's materials don't cover that. I answer only from what travels with the video — its description, its captions and its channel record. Try asking what it is about, who made it, how long it runs, or about a word its narration uses.";

  function engineAnswer(v, ch, question, mats) {
    var q = String(question || "").trim();
    var low = q.toLowerCase();
    if (!q) return { text: DECLINE, basis: "none" };
    if (/\bhow long\b|\bduration\b|\bruntime\b|\blength\b/.test(low)) return answerDuration(v, mats);
    if (/\bwho (made|created|uploaded|produced)\b|\bwhose\b|\bwhat channel\b|\bdirector\b/.test(low)) return answerMaker(v, ch);
    if (/\bwho (is|are) (in|on)\b|\bwho stars\b|\bcast\b|\bcharacters?\b (in|are)|\bwho (is|are) (it|this) about\b/.test(low)) return answerWho(v, ch, mats);
    if (/\bwhat happens\b|\bwhat goes on\b|\bplot\b|\bstory\b/.test(low)) return answerHappens(v, ch, mats);
    if (/\bwhat is (this|it|the video) about\b|\bwhat's it about\b|\bsummar/.test(low) || q === PRESETS[0]) return answerAbout(v, ch, mats);
    var kw = keywordAnswer(v, mats, tokenize(q));
    if (kw) return kw;
    return { text: DECLINE, basis: "none" };
  }

  /* THE interface: one function between the panel and whatever
     engine answers. Swap this implementation for a hosted LLM
     edge-function call — same inputs, same {text, basis} shape,
     same materials, same contract — and the UI never changes. */
  function answer(video, channel, question) {
    return loadMaterials(video).then(function (mats) {
      return engineAnswer(video, channel, question, mats);
    });
  }

  /* ---------- the panel ---------- */
  function wirePanel(els, video, channel) {
    if (!els || !els.toggle || !els.panel) return;
    var log = els.log;
    els.toggle.addEventListener("click", function () {
      var open = els.panel.hidden;
      els.panel.hidden = !open;
      els.toggle.setAttribute("aria-expanded", open ? "true" : "false");
      if (open && els.input) els.input.focus();
    });
    function ask(question) {
      var q = String(question || "").trim();
      if (!q || !log) return;
      var qa = document.createElement("div");
      qa.className = "ask-qa";
      var qEl = document.createElement("p");
      qEl.className = "q";
      qEl.textContent = q;
      var aEl = document.createElement("p");
      aEl.className = "a";
      aEl.textContent = "Reading this video's own materials…";
      qa.appendChild(qEl);
      qa.appendChild(aEl);
      log.appendChild(qa);
      answer(video, channel, q).then(function (res) {
        aEl.textContent = res.text;
      }, function () {
        aEl.textContent = "The panel could not read this video's materials just now — nothing was invented in their place.";
      });
    }
    if (els.chips) {
      els.chips.querySelectorAll("[data-ask-q]").forEach(function (chip) {
        chip.addEventListener("click", function () { ask(chip.getAttribute("data-ask-q")); });
      });
    }
    if (els.form && els.input) {
      els.form.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var q = els.input.value;
        els.input.value = "";
        ask(q);
      });
    }
  }

  window.KT_ASK = {
    answer: answer,
    wirePanel: wirePanel,
    parseVtt: parseVtt,
    PRESETS: PRESETS,
    DECLINE: DECLINE
  };
})();
