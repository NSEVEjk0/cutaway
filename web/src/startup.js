// Keep recovery available even when the larger game module cannot load or parse.
// This script is inlined into the built page and uses broadly supported syntax.
(function () {
  var ready = false;
  var recovering = false;
  var timer;
  var panel = document.getElementById("load-error");
  var retry = document.getElementById("retry-loading");
  var reduced = document.getElementById("reduced-graphics");
  var waiting = document.getElementById("keep-waiting");
  var gameScope = new URL("./", location.href).href;

  function fail(kind, message) {
    ready = false;
    clearTimeout(timer);
    document.body.setAttribute("data-ready", "false");
    document.body.setAttribute("data-startup", kind);
    document.getElementById("play-button").disabled = true;
    document.getElementById("play-label").textContent = "Cinema unavailable";
    document.getElementById("startup-title").textContent = kind === "slow" ? "The cinema is taking longer to load." : "The cinema could not open.";
    document.getElementById("load-error-message").textContent = message;
    reduced.classList.toggle("hidden", kind !== "graphics" && kind !== "slow");
    waiting.classList.toggle("hidden", kind !== "slow");
    panel.classList.remove("hidden");
    retry.focus();
  }

  function reload(quality) {
    if (recovering) return;
    if (navigator.onLine === false) {
      document.getElementById("load-error-message").textContent = "Reconnect to the internet, then retry. Your saved progress is still on this device.";
      return;
    }
    recovering = true;
    retry.disabled = true;
    reduced.disabled = true;
    retry.textContent = "Refreshing the game…";
    var navigated = false;
    function navigate() {
      if (navigated) return;
      navigated = true;
      var url = new URL(location.href);
      if (quality) url.searchParams.set("quality", quality);
      url.searchParams.set("reload", String(Date.now()));
      location.replace(url.href);
    }
    // An unavailable browser cache API must not prevent the retry itself.
    setTimeout(navigate, 4000);
    Promise.resolve().then(function () {
      if (!("serviceWorker" in navigator)) return;
      return navigator.serviceWorker.getRegistrations().then(function (registrations) {
        return Promise.all(registrations.filter(function (registration) {
          return registration.scope === gameScope;
        }).map(function (registration) { return registration.unregister(); }));
      });
    }).catch(function () {}).then(function () {
      if (!("caches" in window)) return;
      return caches.keys().then(function (names) {
        return Promise.all(names.filter(function (name) {
          return name.indexOf("cutaway-") === 0;
        }).map(function (name) { return caches.delete(name); }));
      });
    }).catch(function () {}).then(navigate);
  }

  retry.addEventListener("click", function () { reload(); });
  reduced.addEventListener("click", function () { reload("low"); });
  waiting.addEventListener("click", function () {
    panel.classList.add("hidden");
    document.getElementById("play-label").textContent = "Still loading Ward 13…";
    watch();
  });
  panel.addEventListener("keydown", function (event) {
    if (event.key !== "Tab") return;
    var items = Array.prototype.filter.call(panel.querySelectorAll("button,a[href]"), function (item) {
      return !item.disabled && item.getClientRects().length;
    });
    var index = items.indexOf(document.activeElement);
    event.preventDefault();
    event.stopPropagation();
    items[(index + (event.shiftKey ? -1 : 1) + items.length) % items.length].focus();
  });

  function watch() {
    clearTimeout(timer);
    timer = setTimeout(function () {
      if (!ready) fail("slow", "The game has not finished loading. You can keep waiting or retry on a stable connection. On a slower device, try reduced graphics.");
    }, 20000);
  }
  window.CutawayStartup = {
    starting: function () {
      document.body.setAttribute("data-startup", "graphics-loading");
      document.getElementById("play-label").textContent = "Starting the 3D view…";
    },
    ready: function () {
      ready = true;
      clearTimeout(timer);
      document.body.setAttribute("data-ready", "true");
      document.body.setAttribute("data-startup", "ready");
      document.getElementById("play-button").disabled = false;
      var wasVisible = !panel.classList.contains("hidden");
      panel.classList.add("hidden");
      if (wasVisible) document.getElementById("play-button").focus();
    },
    fail: fail
  };
  window.addEventListener("error", function (event) {
    if (event.target && event.target.id === "game-module") {
      fail("download", "The game files did not download. Retry on a stable connection. If this page is inside a chat app, open the link in Chrome or Safari using the app’s menu.");
    } else if (!ready && event.target === window) {
      fail("script", "Your browser could not start the game. Retry, or open the link in an updated Chrome, Edge, Safari or Firefox browser.");
    }
  }, true);
  window.addEventListener("unhandledrejection", function () {
    if (!ready) fail("script", "The game could not finish starting. Retry, or open the link in an updated browser.");
  });
  watch();
}());
