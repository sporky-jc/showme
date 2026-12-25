// The tiny script vite.config.ts puts in index.html: on a fresh load it
// starts what the page at this address needs before the app's code has even
// downloaded. Kept here, not in vite.config.ts, so it can be tested
// (earlyStart.test.ts).

// What the tiny script starts for one address: <link> tags (as their
// attributes) and API requests
export interface PageStart {
  links: Record<string, string>[];
  requests?: string[];
  // Only when this browser remembers a login that isn't a grown-up's (a
  // student's own pages): requests for that student's own things. The app
  // uses each one only for the student whose login started it
  // (window.earlyRequestsFor), and drops it when they sign out, so another
  // student who signs in later on the same page never gets it.
  studentRequests?: string[];
  // Only for someone who isn't signed in (this browser remembers no login):
  // a signed-in student gets another page at this address, without these
  visitorsOnly?: boolean;
}

// The tiny script. `byAddress` lists, for each address, the <link> tags to add
// (as their attributes) and the API requests to start; the app finds those
// requests in window.earlyRequests. A tag with a `media` rule is only added on
// screens that match it, so even a browser that ignored the rule wouldn't
// download both photos.
// ("<" written as \u003c, so nothing in the list can end the <script>)
export const pageScript = (byAddress: Record<string, PageStart>) => `(function () {
      var page = ${JSON.stringify(byAddress).replace(/</g, "\\u003c")}[location.pathname.toLowerCase().replace(/\\/+$/, "") || "/"];
      if (!page) return;
      var user = {};
      try {
        var saved = JSON.parse(localStorage.getItem("persist:root") || "{}");
        user = JSON.parse(saved.user || "{}") || {};
      } catch (e) {} // nothing remembered, or unreadable: a visitor
      if (page.visitorsOnly && Object.keys(user).length) return;
      (page.links || []).forEach(function (attributes) {
        if (attributes.media && !matchMedia(attributes.media).matches) return;
        var link = document.createElement("link");
        for (var name in attributes) link.setAttribute(name, attributes[name]);
        document.head.appendChild(link);
      });
      function start(path, options) {
        var request = fetch("/api" + path, options);
        request.catch(function () {}); // the app deals with failures
        (window.earlyRequests = window.earlyRequests || {})[path] = request;
      }
      (page.requests || []).forEach(function (path) { start(path); });
      if (typeof user.id === "string" && user.id && user.role !== "grownUp") {
        (page.studentRequests || []).forEach(function (path) {
          start(path, { headers: { "X-Page-Of": user.id } }); // see pageOf in api/index.ts
          (window.earlyRequestsFor = window.earlyRequestsFor || {})[path] = user.id;
        });
      }
    })();`;
