/* AI Premieres shared chrome: mobile nav + session-aware account button.
   The account is ONE across the whole Solomon Kin network (platform
   migration 0009) — the header simply reflects the shared session.
   Identical on every page of this site (header/nav consistency,
   Neo's network directive, Dec 31, 2026). */
(function () {
  "use strict";

  var toggle = document.querySelector("[data-nav-toggle]");
  var nav = document.querySelector("[data-nav]");
  if (toggle && nav) {
    toggle.addEventListener("click", function () {
      var open = nav.classList.toggle("open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
  }

  var year = document.querySelector("[data-year]");
  if (year) year.textContent = String(new Date().getFullYear());

  /* Highlight the current page in the nav. */
  var here = window.location.pathname.replace(/\/+$/, "").split("/").pop() || "index.html";
  document.querySelectorAll("[data-nav] a[href]").forEach(function (a) {
    var href = a.getAttribute("href");
    if (href === here || (here === "" && href === "index.html")) {
      a.setAttribute("aria-current", "page");
    }
  });

  /* Session-aware account button: "Sign in" when signed out, "Studio"
     when the shared session is live. The gated pages themselves
     enforce the session — this button is presentation only. */
  var btn = document.querySelector("[data-account-btn]");
  if (btn && window.KT && window.KT.isConfigured()) {
    window.KT.getSession().then(function (session) {
      if (session) {
        btn.textContent = "Studio";
        btn.setAttribute("href", "studio.html");
      }
    }).catch(function () { /* stay on the default label */ });
    window.KT.onAuthChange(function (session) {
      if (session) {
        btn.textContent = "Studio";
        btn.setAttribute("href", "studio.html");
      } else {
        btn.textContent = "Sign in";
        btn.setAttribute("href", "login.html");
      }
    });
  }

  /* Dashboard entry (God Mode) — back-end only, never advertised
     (Admin 1 pass, Neo, Jan 1, 2027): the header carries the link
     hidden on every page, beside the account button. It is
     revealed ONLY when the signed-in session's own channel
     carries an admin/owner role — the same fact the platform's
     public.kt_is_admin() enforces in RLS, read through
     KT_ADMIN.myRole (the God Mode page's own gate). Signed-out
     and non-admin sessions never see it anywhere, and any
     platform failure leaves it hidden. */
  var dashLinks = document.querySelectorAll("[data-dashboard-link]");
  if (dashLinks.length && window.KT && window.KT.isConfigured() && window.KT_ADMIN) {
    var setDash = function (show) {
      dashLinks.forEach(function (el) {
        el.hidden = !show;
        el.style.display = show ? "" : "none";
      });
    };
    var checkDash = function (session) {
      if (!session) { setDash(false); return; }
      window.KT_ADMIN.myRole().then(function (r) {
        setDash(!r.error && window.KT_ADMIN.isAdminRole(r.role));
      }).catch(function () { setDash(false); });
    };
    window.KT.getSession().then(checkDash).catch(function () { setDash(false); });
    window.KT.onAuthChange(checkDash);
  }
})();
