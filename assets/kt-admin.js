/* =====================================================================
   AI PREMIERES — God Mode data layer + member upload writer
   ---------------------------------------------------------------------
   Loaded after assets/kt-auth.js on the pages that need it (the
   SCRIPTS block carries it site-wide, like the other KT modules).

   Everything here is a REAL platform call: the same supabase-js
   client KT uses, against the AI Premieres tables of migration
   0019 (channels, videos, reports, ads, site settings — see
   draft-migration-0019-kintube.sql, finalized Jan 1, 2027 in the
   God Mode pass). Until that migration is applied, the tables do
   not exist and every call answers with the platform's own error;
   callers surface that as the TRUE empty state ("the platform
   cannot answer yet") — this module never invents a member, a
   video, a count, or a campaign. The seed library in kt-data.js
   stays exactly what it is labeled: seed data.

   Authorization is the platform's, not the page's: RLS lets a
   caller read and work the admin surfaces only when their channel
   carries role admin/owner (public.kt_is_admin()). The God Mode
   page additionally checks the caller's own channel role before
   rendering the console — presentation over the same fact.

   Upload writer (KT_ADMIN.publish): the Studio-parity wizard's
   publish step. Uploads the video file to bucket kt-videos and the
   thumbnail to kt-thumbs under the member's auth-uid folder (the
   storage policies' shape), then inserts the kt_videos row with
   the full record the wizard collected — disclosure, rights,
   thumbnail, SEO set, visibility — and the approval state the
   site setting dictates. When the pipeline tables are absent, the
   first call fails and the wizard states the storage hold at the
   publish step, exactly as documented.
   ===================================================================== */
(function () {
  "use strict";

  function db() {
    return window.KT && window.KT.isConfigured() ? window.KT.client() : null;
  }
  function unavailable() {
    return Promise.resolve({ data: null, error: { message: "platform-unconfigured", ktMissing: true } });
  }
  /* True when the platform answered "this relation does not exist" —
     the signature of migration 0019 not being applied yet. */
  function isMissing(err) {
    if (!err) return false;
    if (err.ktMissing) return true;
    var m = (err.message || "") + " " + (err.code || "");
    return /does not exist|schema cache|Could not find the table|42P01|PGRST205/i.test(m);
  }
  function wrap(p) {
    return p.then(function (r) {
      if (r.error) r.missing = isMissing(r.error);
      return r;
    }, function (e) {
      return { data: null, error: e, missing: isMissing(e) };
    });
  }

  /* ---------- who am I on the tube ---------- */
  /* One customer may hold SEVERAL channels (analytics pass,
     Jan 1, 2027: draft migration 0020 relaxes 0019's
     one-channel-per-customer unique so the account holder's two
     studio channels — KinRealm Pictures and Cast AI Stars — live
     on his own account beside Admin 1). myChannel therefore
     resolves the caller's PRIMARY channel deterministically —
     owner first, then admin, then member; oldest first inside a
     rank — instead of maybeSingle(), which would error on the
     second channel. The God Mode gate (myRole / kt_is_admin)
     reads the same primary channel. */
  function myChannel() {
    var c = db(); if (!c) return unavailable();
    return window.KT.getCustomerId().then(function (cid) {
      if (!cid) return { data: null, error: null, missing: false };
      return wrap(c.from("kt_channels").select("*").eq("customer_id", cid)).then(function (r) {
        if (r.error || !r.data) return r;
        var rank = { owner: 0, admin: 1, member: 2 };
        var rows = r.data.slice().sort(function (a, b) {
          var da = rank[a.role] != null ? rank[a.role] : 3;
          var dbRank = rank[b.role] != null ? rank[b.role] : 3;
          if (da !== dbRank) return da - dbRank;
          return String(a.created_at) < String(b.created_at) ? -1 : 1;
        });
        return { data: rows[0] || null, error: null, missing: false };
      });
    });
  }
  function myRole() {
    return myChannel().then(function (r) {
      if (r.error) return { role: null, channel: null, error: r.error, missing: !!r.missing };
      return { role: r.data ? r.data.role : null, channel: r.data, error: null, missing: false };
    });
  }
  function isAdminRole(role) { return role === "admin" || role === "owner"; }

  /* ---------- God Mode: overview ---------- */
  function overview() {
    var c = db(); if (!c) return unavailable();
    return wrap(c.from("kt_admin_overview").select("*").maybeSingle());
  }
  function latestMembers(limit) {
    var c = db(); if (!c) return unavailable();
    return wrap(c.from("kt_admin_members").select("*").order("created_at", { ascending: false }).limit(limit || 8));
  }

  /* ---------- God Mode: approvals ---------- */
  function pendingChannels() {
    var c = db(); if (!c) return unavailable();
    return wrap(c.from("kt_channels").select("*").eq("approval_status", "pending").order("created_at", { ascending: true }));
  }
  function pendingVideos() {
    var c = db(); if (!c) return unavailable();
    return wrap(c.from("kt_admin_content").select("*").eq("approval_status", "pending").order("created_at", { ascending: true }));
  }
  function setChannelApproval(id, status) {
    var c = db(); if (!c) return unavailable();
    return wrap(c.from("kt_channels").update({ approval_status: status }).eq("id", id));
  }
  function setVideoApproval(id, status) {
    var c = db(); if (!c) return unavailable();
    /* Approving a video that is otherwise ready also takes it live —
       the schema CHECK still has the last word (disclosure, rights,
       thumbnail must all be present). */
    var patch = { approval_status: status };
    return wrap(c.from("kt_videos").update(patch).eq("id", id));
  }
  function publishVideo(id) {
    var c = db(); if (!c) return unavailable();
    return wrap(c.from("kt_videos").update({ status: "live" }).eq("id", id));
  }
  function removeVideo(id) {
    var c = db(); if (!c) return unavailable();
    return wrap(c.from("kt_videos").update({ status: "removed" }).eq("id", id));
  }

  /* ---------- God Mode: members ---------- */
  function allMembers(limit) {
    var c = db(); if (!c) return unavailable();
    return wrap(c.from("kt_admin_members").select("*").order("created_at", { ascending: false }).limit(limit || 200));
  }
  function setMemberVerified(id, verified) {
    var c = db(); if (!c) return unavailable();
    var patch = { verified: !!verified, verified_at: verified ? new Date().toISOString() : null };
    return wrap(c.from("kt_channels").update(patch).eq("id", id));
  }
  function setMemberStatus(id, status) {
    var c = db(); if (!c) return unavailable();
    return wrap(c.from("kt_channels").update({ status: status }).eq("id", id));
  }
  function removeMember(id) {
    var c = db(); if (!c) return unavailable();
    return wrap(c.from("kt_channels").delete().eq("id", id));
  }

  /* ---------- God Mode: content ---------- */
  function allContent(limit) {
    var c = db(); if (!c) return unavailable();
    return wrap(c.from("kt_admin_content").select("*").order("created_at", { ascending: false }).limit(limit || 200));
  }
  function setVideoFeatured(id, featured) {
    var c = db(); if (!c) return unavailable();
    return wrap(c.from("kt_videos").update({ featured: !!featured }).eq("id", id));
  }
  function setVideoCategory(id, category) {
    var c = db(); if (!c) return unavailable();
    return wrap(c.from("kt_videos").update({ category: category }).eq("id", id));
  }

  /* ---------- God Mode: reports ---------- */
  function openReports() {
    var c = db(); if (!c) return unavailable();
    return wrap(c.from("kt_admin_reports").select("*").eq("status", "open").order("created_at", { ascending: true }));
  }
  function resolveReport(id, status, byCustomerId) {
    var c = db(); if (!c) return unavailable();
    var patch = { status: status, resolved_at: new Date().toISOString() };
    if (byCustomerId) patch.resolved_by = byCustomerId;
    return wrap(c.from("kt_reports").update(patch).eq("id", id));
  }
  function removeComment(id) {
    var c = db(); if (!c) return unavailable();
    return wrap(c.from("kt_comments").update({ status: "removed" }).eq("id", id));
  }
  function fileReport(rec) {
    var c = db(); if (!c) return unavailable();
    return window.KT.getCustomerId().then(function (cid) {
      rec.reporter_customer_id = cid;
      return wrap(c.from("kt_reports").insert(rec));
    });
  }

  /* ---------- God Mode: ads ---------- */
  function allAds() {
    var c = db(); if (!c) return unavailable();
    return wrap(c.from("kt_ads").select("*").order("sort", { ascending: true }).order("created_at", { ascending: true }));
  }
  function activeAds(placement) {
    var c = db(); if (!c) return unavailable();
    var q = c.from("kt_ads").select("*").eq("active", true).order("sort", { ascending: true }).limit(1);
    if (placement) q = q.eq("placement", placement);
    return wrap(q);
  }
  /* Every active campaign for a placement, in Ad Manager order.
     The ad layer (kt-ads.js) reads the full list so it can apply
     the cross-promotion precedence: an active EXTERNAL campaign
     outranks the house rows no matter where the house seed sits in
     the sort order (cross-promotion pass, Jan 1, 2027). */
  function activeAdsList(placement) {
    var c = db(); if (!c) return unavailable();
    var q = c.from("kt_ads").select("*").eq("active", true).order("sort", { ascending: true }).limit(50);
    if (placement) q = q.eq("placement", placement);
    return wrap(q);
  }
  function createAd(rec) {
    var c = db(); if (!c) return unavailable();
    return window.KT.getCustomerId().then(function (cid) {
      rec.created_by = cid;
      return wrap(c.from("kt_ads").insert(rec).select().maybeSingle());
    });
  }
  function updateAd(id, patch) {
    var c = db(); if (!c) return unavailable();
    patch.updated_at = new Date().toISOString();
    return wrap(c.from("kt_ads").update(patch).eq("id", id));
  }
  function deleteAd(id) {
    var c = db(); if (!c) return unavailable();
    return wrap(c.from("kt_ads").delete().eq("id", id));
  }

  /* ---------- God Mode: settings ---------- */
  function getSettings() {
    var c = db(); if (!c) return unavailable();
    return wrap(c.from("kt_site_settings").select("*")).then(function (r) {
      if (r.error) return r;
      var out = {};
      (r.data || []).forEach(function (row) { out[row.key] = row.value; });
      return { data: out, error: null, missing: false };
    });
  }
  function setSetting(key, value) {
    var c = db(); if (!c) return unavailable();
    return window.KT.getCustomerId().then(function (cid) {
      return wrap(c.from("kt_site_settings").upsert({
        key: key, value: value, updated_at: new Date().toISOString(), updated_by: cid
      }));
    });
  }

  /* ---------- member upload writer (the wizard's publish step) ----
     rec: { file, thumbFile|null, thumbFrameBlob|null, title,
            description, category, language, tags[], aiTools,
            visibility, captionFile|null, captionLang|null }
     Steps: resolve my channel (must exist + be verified — the same
     rules the RLS insert policy enforces) → upload video to
     kt-videos/<uid>/<ts>-<name> → upload the optional caption track
     beside it (kt-videos/<uid>/<ts>-captions-<lang>.vtt — the same
     stamp as the video, so the watch player's CC menu can derive
     it; migration 0019's kt_videos has no caption column, so the
     track rides in storage next to its video and no unknown key is
     ever sent to the row) → upload thumbnail to kt-thumbs/<uid>/...
     → insert the kt_videos row. Approval: when the
     uploads_require_approval setting is on (the default), the
     row lands 'pending' in draft; when off, 'approved' + live.
     Any platform error aborts with the error attached — the wizard
     states the storage hold and keeps the member's full record. */
  function publish(rec) {
    var c = db();
    if (!c) return Promise.resolve({ ok: false, missing: true, error: { message: "platform-unconfigured" } });
    return window.KT.getSession().then(function (session) {
      if (!session) return { ok: false, error: { message: "no-session" } };
      var uid = session.user.id;
      return myChannel().then(function (ch) {
        if (ch.error) return { ok: false, missing: !!ch.missing, error: ch.error };
        if (!ch.data) return { ok: false, error: { message: "no-channel" } };
        if (!ch.data.verified) return { ok: false, error: { message: "not-verified" } };
        var channel = ch.data;
        return getSettings().then(function (st) {
          var needApproval = !st.error && st.data && st.data.uploads_require_approval === false ? false : true;
          var stamp = Date.now();
          var safe = function (n) { return String(n || "video").replace(/[^A-Za-z0-9._-]+/g, "-").slice(0, 80); };
          var videoPath = uid + "/" + stamp + "-" + safe(rec.file && rec.file.name);
          return c.storage.from("kt-videos").upload(videoPath, rec.file, { upsert: false }).then(function (up) {
            if (up.error) return { ok: false, missing: isMissing(up.error), error: up.error };
            var captionStep = Promise.resolve(null);
            if (rec.captionFile) {
              var captionPath = uid + "/" + stamp + "-captions-" + String(rec.captionLang || "en").replace(/[^A-Za-z0-9_-]+/g, "-") + ".vtt";
              captionStep = c.storage.from("kt-videos").upload(captionPath, rec.captionFile, { upsert: false, contentType: "text/vtt" });
            }
            return captionStep.then(function (cu) {
            if (cu && cu.error) return { ok: false, missing: isMissing(cu.error), error: cu.error };
            var thumbBlob = rec.thumbFile || rec.thumbFrameBlob || null;
            var thumbPath = "";
            var thumbStep = Promise.resolve(null);
            if (thumbBlob) {
              thumbPath = uid + "/" + stamp + "-thumb.jpg";
              thumbStep = c.storage.from("kt-thumbs").upload(thumbPath, thumbBlob, { upsert: false, contentType: "image/jpeg" });
            }
            return thumbStep.then(function (tu) {
              if (tu && tu.error) return { ok: false, missing: isMissing(tu.error), error: tu.error };
              var row = {
                customer_id: channel.customer_id,
                channel_id: channel.id,
                storage_path: videoPath,
                thumb_path: thumbPath,
                title: rec.title,
                description: rec.description || "",
                category: rec.category,
                language: rec.language || "en",
                tags: rec.tags || [],
                duration_seconds: rec.durationSeconds || null,
                ai_generated: true,
                ai_tools: rec.aiTools,
                rights_confirmed: true,
                visibility: rec.visibility || "public",
                approval_status: needApproval ? "pending" : "approved",
                status: needApproval ? "draft" : "live"
              };
              return c.from("kt_videos").insert(row).select().maybeSingle().then(function (ins) {
                if (ins.error) return { ok: false, missing: isMissing(ins.error), error: ins.error };
                return { ok: true, video: ins.data, approval: row.approval_status };
              });
            });
            });
          });
        });
      });
    }).catch(function (e) {
      return { ok: false, missing: isMissing(e), error: e };
    });
  }

  window.KT_ADMIN = {
    isMissing: isMissing,
    myChannel: myChannel,
    myRole: myRole,
    isAdminRole: isAdminRole,
    overview: overview,
    latestMembers: latestMembers,
    pendingChannels: pendingChannels,
    pendingVideos: pendingVideos,
    setChannelApproval: setChannelApproval,
    setVideoApproval: setVideoApproval,
    publishVideo: publishVideo,
    removeVideo: removeVideo,
    allMembers: allMembers,
    setMemberVerified: setMemberVerified,
    setMemberStatus: setMemberStatus,
    removeMember: removeMember,
    allContent: allContent,
    setVideoFeatured: setVideoFeatured,
    setVideoCategory: setVideoCategory,
    openReports: openReports,
    resolveReport: resolveReport,
    removeComment: removeComment,
    fileReport: fileReport,
    allAds: allAds,
    activeAds: activeAds,
    activeAdsList: activeAdsList,
    createAd: createAd,
    updateAd: updateAd,
    deleteAd: deleteAd,
    getSettings: getSettings,
    setSetting: setSetting,
    publish: publish
  };
})();
