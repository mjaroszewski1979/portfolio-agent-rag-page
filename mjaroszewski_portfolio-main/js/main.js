/* ==========================================================================
   Portfolio 2.0 — site interactions
   --------------------------------------------------------------------------
   - AOS scroll reveals (disabled for prefers-reduced-motion)
   - typed.js rotating hero line
   - sticky header with shrink state on scroll
   - mobile off-canvas menu (clones the desktop nav)
   - smooth scrolling with sticky-header offset + history.pushState
   - scrollspy sync between desktop and cloned mobile navigation
   - dynamic footer year
   ========================================================================== */

(function ($) {
  "use strict";

  if (!$) {
    return;
  }

  var MOBILE_BREAKPOINT = 992;
  var NAV_OFFSET_EXTRA = 14;

  function prefersReducedMotion() {
    return !!(
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }

  $(function () {
    var $window = $(window);
    var $body = $("body");
    var $header = $(".js-sticky-header");
    var $mobileMenu = $(".site-mobile-menu");
    var $mobileMenuBody = $(".site-mobile-menu-body");

    /* ----------------------------------------------------------------------
       AOS
       ---------------------------------------------------------------------- */
    if (window.AOS) {
      window.AOS.init({
        duration: 800,
        easing: "slide",
        once: true,
        offset: 60,
        disable: prefersReducedMotion()
      });
      $window.on("load", function () {
        if (typeof window.AOS.refresh === "function") {
          window.AOS.refresh();
        }
      });
    }

    /* ----------------------------------------------------------------------
       Typed.js — rotating hero line
       ---------------------------------------------------------------------- */
    var typedEl = document.querySelector(".typed-words");
    if (typedEl) {
      var typedStrings = [
        "test things.",
        "automate workflows.",
        "evaluate AI agents.",
        "build useful tools."
      ];
      if (prefersReducedMotion() || typeof window.Typed !== "function") {
        typedEl.textContent = typedStrings
          .join(" ")
          .replace(/\.\s/g, ", ")
          .replace(/\.$/, ".");
      } else {
        new window.Typed(typedEl, {
          strings: typedStrings,
          typeSpeed: 65,
          backSpeed: 32,
          backDelay: 1700,
          startDelay: 350,
          loop: true,
          smartBackspace: true,
          cursorChar: "|"
        });
      }
    }

    /* ----------------------------------------------------------------------
       Sticky header + shrink state
       ---------------------------------------------------------------------- */
    if ($.fn.sticky) {
      $header.sticky({ topSpacing: 0 });
    }

    var scrollTicking = false;

    function onScrollFrame() {
      $header.toggleClass("shrink", $window.scrollTop() > 100);
      scrollTicking = false;
    }

    $window.on("scroll", function () {
      if (scrollTicking) {
        return;
      }
      scrollTicking = true;
      if (window.requestAnimationFrame) {
        window.requestAnimationFrame(onScrollFrame);
      } else {
        onScrollFrame();
      }
    });
    onScrollFrame();

    /* ----------------------------------------------------------------------
       Mobile off-canvas menu
       ---------------------------------------------------------------------- */
    var $menuToggle = $(".site-menu-toggle");

    // Clone the desktop navigation into the off-canvas panel.
    $(".js-clone-nav").each(function () {
      var $clone = $(this).clone();
      $clone.attr("class", "site-nav-wrap");
      $clone.removeAttr("id");
      $clone.find("[id]").removeAttr("id");
      $clone.find(".active").removeClass("active");
      $clone.find("[aria-current]").removeAttr("aria-current");
      if ($mobileMenuBody.length) {
        $clone.appendTo($mobileMenuBody);
      }
    });

    function setMenuState(open) {
      $body.toggleClass("offcanvas-menu", open);
      $menuToggle.each(function () {
        var $toggle = $(this);
        if ($toggle.closest(".site-mobile-menu").length) {
          return;
        }
        $toggle
          .toggleClass("active", open)
          .attr("aria-expanded", open ? "true" : "false")
          .attr("aria-label", open ? "Close menu" : "Open menu");
      });
    }

    setMenuState(false);

    $(".js-menu-toggle").on("click", function (event) {
      event.preventDefault();
      var $toggle = $(this);
      var isOpen = $body.hasClass("offcanvas-menu");

      // The close button inside the panel always closes; the header button toggles.
      if ($toggle.closest(".site-mobile-menu").length) {
        setMenuState(false);
      } else {
        setMenuState(!isOpen);
        if (!isOpen && $mobileMenu.length) {
          // Move focus into the panel without painting a focus ring on a full-width link.
          var $closeBtn = $mobileMenu.find(".site-mobile-menu-close-btn").first();
          if ($closeBtn.length) {
            $closeBtn.trigger("focus");
          }
        }
      }
    });

    $mobileMenu.on("click", "a", function () {
      setMenuState(false);
    });

    $(document).on("mouseup", function (event) {
      if (!$body.hasClass("offcanvas-menu")) {
        return;
      }
      var $target = $(event.target);
      if (
        $target.closest(".site-mobile-menu").length ||
        $target.closest(".site-menu-toggle").length
      ) {
        return;
      }
      setMenuState(false);
    });

    $(document).on("keydown", function (event) {
      if (
        (event.key === "Escape" || event.keyCode === 27) &&
        $body.hasClass("offcanvas-menu")
      ) {
        setMenuState(false);
        $(".site-navbar .site-menu-toggle").trigger("focus");
      }
    });

    $window.on("resize", function () {
      if (
        $window.width() >= MOBILE_BREAKPOINT &&
        $body.hasClass("offcanvas-menu")
      ) {
        setMenuState(false);
      }
    });

    /* ----------------------------------------------------------------------
       Smooth scrolling (offset by sticky header height)
       ---------------------------------------------------------------------- */
    function getHeaderOffset() {
      return ($header.outerHeight() || 0) + NAV_OFFSET_EXTRA;
    }

    function updateHash(hash) {
      if (window.history && typeof window.history.pushState === "function") {
        try {
          window.history.pushState(null, "", hash);
        } catch (error) {
          /* file:// or sandboxed contexts may block pushState — scrolling still works */
        }
      }
    }

    function scrollToTarget($target, smooth) {
      var top = Math.max(0, $target.offset().top - getHeaderOffset());
      var $scroller = $("html, body");

      if (!smooth) {
        $scroller.scrollTop(top);
        return;
      }

      var easing =
        $.easing && typeof $.easing.easeInOutCirc === "function"
          ? "easeInOutCirc"
          : "swing";
      $scroller.stop(true).animate({ scrollTop: top }, 650, easing);
    }

    $(document).on("click", 'a[href^="#"]', function (event) {
      var href = $(this).attr("href");
      if (!href || href.length < 2) {
        return;
      }

      var id = href.slice(1);
      var node = document.getElementById(id);
      if (!node) {
        try {
          node = $(href)[0];
        } catch (error) {
          node = null;
        }
      }
      if (!node) {
        return;
      }

      event.preventDefault();
      if ($body.hasClass("offcanvas-menu")) {
        setMenuState(false);
      }

      scrollToTarget($(node), !prefersReducedMotion());
      updateHash(href);
    });

    // If the page opens with a hash (e.g. /#chat), respect the header offset.
    if (window.location.hash && window.location.hash.length > 1) {
      var initialNode = document.getElementById(window.location.hash.slice(1));
      if (initialNode) {
        window.setTimeout(function () {
          scrollToTarget($(initialNode), false);
        }, 0);
      }
    }

    /* ----------------------------------------------------------------------
       Scrollspy sync — mirror active section into the cloned mobile menu
       ---------------------------------------------------------------------- */
    function syncNavActive(hash) {
      var $desktopLinks = $(".site-navbar-target .site-menu a[href^='#']");
      var $mobileLinks = $(".site-mobile-menu .site-nav-wrap a[href^='#']");

      $desktopLinks.add($mobileLinks).removeClass("active").removeAttr("aria-current");
      if (!hash) {
        return;
      }
      $desktopLinks
        .filter(function () {
          return $(this).attr("href") === hash;
        })
        .addClass("active")
        .attr("aria-current", "true");
      $mobileLinks
        .filter(function () {
          return $(this).attr("href") === hash;
        })
        .addClass("active")
        .attr("aria-current", "true");
    }

    // Bootstrap 4 triggers the event on the scroll element, which is `window`
    // when the spy lives on <body>. Bind to both for version safety.
    function onScrollspyActivate(event, target) {
      var hash = target && target.relatedTarget ? String(target.relatedTarget) : "";
      syncNavActive(hash);
    }
    $body.on("activate.bs.scrollspy", onScrollspyActivate);
    $window.on("activate.bs.scrollspy", onScrollspyActivate);

    // Fallback in case Bootstrap's scrollspy did not initialise (e.g. missing data-api).
    if ($.fn.scrollspy && $body.data("bs.scrollspy") === undefined) {
      $body.scrollspy({ target: ".site-navbar-target", offset: 150 });
    }
    // Refresh offsets once everything (fonts, images, AOS) has settled.
    $window.on("load", function () {
      var spy = $body.data("bs.scrollspy") || $window.data("bs.scrollspy");
      if (spy && typeof spy.refresh === "function") {
        spy.refresh();
      }
    });

    /* ----------------------------------------------------------------------
       Footer year
       ---------------------------------------------------------------------- */
    var yearEl = document.getElementById("footer-year");
    if (yearEl) {
      yearEl.textContent = String(new Date().getFullYear());
    }
  });
})(window.jQuery);
