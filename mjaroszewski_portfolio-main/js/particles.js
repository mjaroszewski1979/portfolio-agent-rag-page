/* ==========================================================================
   Hero constellation — lightweight canvas particle field
   --------------------------------------------------------------------------
   Replacement for the legacy WebGL ParticleHead (which fetched a remote .obj
   from an S3 bucket that now returns 403). Pure canvas 2D, zero dependencies.
   - respects prefers-reduced-motion (renders a single static frame)
   - pauses when the hero is off-screen or the tab is hidden
   - caps device pixel ratio at 2 for performance
   ========================================================================== */

(function () {
  "use strict";

  var canvas = document.getElementById("hero-particles");
  if (!canvas || !canvas.getContext) {
    return;
  }

  var ctx = canvas.getContext("2d");
  var hero = canvas.parentElement || canvas;
  var motionQuery =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");
  var reduceMotion = !!(motionQuery && motionQuery.matches);

  var NAVY = "33, 50, 94";
  var WHITE = "255, 255, 255";
  var LINK_DISTANCE = 128;
  var MAX_SPEED = 0.16;

  var width = 1;
  var height = 1;
  var particles = [];
  var rafId = null;
  var isVisible = true;
  var isPaused = false;

  function rand(min, max) {
    return Math.random() * (max - min) + min;
  }

  function desiredCount() {
    return Math.max(16, Math.min(58, Math.round((width * height) / 28000)));
  }

  function createParticle() {
    return {
      x: Math.random() * width,
      y: Math.random() * height,
      vx: rand(-MAX_SPEED, MAX_SPEED),
      vy: rand(-MAX_SPEED, MAX_SPEED),
      r: rand(0.9, 2.3),
      alpha: rand(0.2, 0.55),
      light: Math.random() > 0.72
    };
  }

  function syncParticles() {
    var target = desiredCount();
    while (particles.length < target) {
      particles.push(createParticle());
    }
    if (particles.length > target) {
      particles.length = target;
    }
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      if (p.x > width) p.x = Math.random() * width;
      if (p.y > height) p.y = Math.random() * height;
    }
  }

  function resize() {
    var rect = hero.getBoundingClientRect();
    width = Math.max(1, Math.round(rect.width));
    height = Math.max(1, Math.round(rect.height));

    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    syncParticles();
    draw();
  }

  function step() {
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      p.x += p.vx;
      p.y += p.vy;

      if (p.x < -12) p.x = width + 12;
      if (p.x > width + 12) p.x = -12;
      if (p.y < -12) p.y = height + 12;
      if (p.y > height + 12) p.y = -12;
    }
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);

    // Soft links between nearby nodes
    for (var i = 0; i < particles.length; i++) {
      var a = particles[i];
      for (var j = i + 1; j < particles.length; j++) {
        var b = particles[j];
        var dx = a.x - b.x;
        var dy = a.y - b.y;
        var dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < LINK_DISTANCE) {
          var fade = 1 - dist / LINK_DISTANCE;
          ctx.beginPath();
          ctx.strokeStyle = "rgba(" + NAVY + ", " + (fade * 0.16).toFixed(3) + ")";
          ctx.lineWidth = 1;
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
    }

    // Nodes
    for (var k = 0; k < particles.length; k++) {
      var p = particles[k];
      ctx.beginPath();
      ctx.fillStyle = p.light
        ? "rgba(" + WHITE + ", " + (p.alpha * 1.35).toFixed(3) + ")"
        : "rgba(" + NAVY + ", " + p.alpha.toFixed(3) + ")";
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function frame() {
    rafId = null;
    if (isPaused || !isVisible || reduceMotion) {
      return;
    }
    step();
    draw();
    rafId = window.requestAnimationFrame(frame);
  }

  function start() {
    if (reduceMotion || rafId !== null) {
      return;
    }
    rafId = window.requestAnimationFrame(frame);
  }

  function stop() {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function refresh() {
    isPaused = document.hidden;
    if (isPaused || !isVisible) {
      stop();
    } else {
      start();
    }
  }

  // Debounced resize
  var resizeTimer = null;
  window.addEventListener("resize", function () {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(function () {
      resize();
      draw();
    }, 120);
  });

  // Pause when hero scrolls out of view
  if ("IntersectionObserver" in window) {
    var observer = new IntersectionObserver(
      function (entries) {
        isVisible = entries[0].isIntersecting;
        refresh();
      },
      { threshold: 0 }
    );
    observer.observe(hero);
  }

  document.addEventListener("visibilitychange", refresh);

  if (motionQuery) {
    var onMotionChange = function (event) {
      reduceMotion = event.matches;
      if (reduceMotion) {
        stop();
        draw();
      } else {
        refresh();
      }
    };
    if (motionQuery.addEventListener) {
      motionQuery.addEventListener("change", onMotionChange);
    } else if (motionQuery.addListener) {
      motionQuery.addListener(onMotionChange);
    }
  }

  resize();
  refresh();
})();
