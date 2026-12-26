(() => {
  // The static page and contact path do not depend on the animation runtime.
  const { gsap, ScrollTrigger, Lenis } = window;
  if (!gsap || !ScrollTrigger) return;

  const FRAME_DIR = "frames/";
  // Full ping-pong on disk — every frame for micro-step scrub
  const SOURCE_FRAMES = 383;
  // Spread animation across nearly entire scroll (no early jump-to-end)
  const FRAME_SCROLL_END = 0.92;
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const mobileMQ = window.matchMedia("(max-width: 768px)");
  const isMobile = () => mobileMQ.matches;

  const loader = document.getElementById("loader");
  const loaderBar = document.getElementById("loader-bar");
  const loaderPercent = document.getElementById("loader-percent");
  const canvas = document.getElementById("canvas");
  const canvasWrap = document.getElementById("canvas-wrap");
  const scrollContainer = document.getElementById("scroll-container");
  const heroSection = document.querySelector(".hero-standalone");
  const overlay = document.getElementById("dark-overlay");
  const ctx = canvas?.getContext("2d", { alpha: false, desynchronized: true });
  if (!ctx || !scrollContainer || !heroSection || !canvasWrap || !overlay) return;

  let frames = [];
  let currentFrame = -1;
  let paintedFrame = -1;
  let bgColor = "#07060b";
  let sectionDrivers = [];

  // Smooth float scrub — prevents sudden frame jumps
  let targetFrameF = 0;
  let smoothFrameF = 0;
  let scrubRaf = 0;

  // Soft Lenis: each wheel tick moves less distance → finer frames
  let lenis = null;
  let lenisTick = null;
  let motionContext = null;
  let stopLoading = false;

  function initLenis() {
    if (prefersReducedMotion || typeof Lenis !== "function") return;
    try {
      lenis = new Lenis({
        duration: 1.35,
        easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
        smoothWheel: true,
        wheelMultiplier: isMobile() ? 0.55 : 0.42,
        touchMultiplier: 0.85,
        syncTouch: true,
        syncTouchLerp: 0.08,
        lerp: 0.075,
      });
      lenis.on("scroll", ScrollTrigger.update);
      lenisTick = (time) => lenis.raf(time * 1000);
      gsap.ticker.add(lenisTick);
      gsap.ticker.lagSmoothing(0);
    } catch (error) {
      if (lenisTick) gsap.ticker.remove(lenisTick);
      lenis?.destroy();
      lenis = null;
      lenisTick = null;
    }
  }

  function setProgress(loaded, total) {
    const p = Math.round((loaded / total) * 100);
    if (loaderBar) loaderBar.style.width = `${p}%`;
    if (loaderPercent) loaderPercent.textContent = `${p}%`;
  }

  function sampleBgColor(img) {
    const c = document.createElement("canvas");
    c.width = c.height = 4;
    const cx = c.getContext("2d");
    if (!cx) return bgColor;
    cx.drawImage(img, 0, 0, 4, 4);
    const d = cx.getImageData(1, 1, 1, 1).data;
    return `rgb(${d[0]},${d[1]},${d[2]})`;
  }

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, isMobile() ? 1.25 : 1.75);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (currentFrame >= 0) drawFrame(currentFrame);
  }

  function nearestLoadedFrame(index) {
    if (frames[index]) return index;
    for (let d = 1; d < frames.length; d++) {
      if (index - d >= 0 && frames[index - d]) return index - d;
      if (index + d < frames.length && frames[index + d]) return index + d;
    }
    return -1;
  }

  function drawFrame(index) {
    const resolved = frames[index] ? index : nearestLoadedFrame(index);
    if (resolved < 0) return;
    const img = frames[resolved];
    if (!img) return;
    paintedFrame = resolved;
    const cw = window.innerWidth;
    const ch = window.innerHeight;
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    const pad = isMobile() ? 0.96 : 0.9;
    const scale = Math.max(cw / iw, ch / ih) * pad;
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = (cw - dw) / 2;
    const dy = (ch - dh) / 2;

    if (resolved % 16 === 0) bgColor = sampleBgColor(img);
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(img, dx, dy, dw, dh);

    const g = ctx.createRadialGradient(
      cw * 0.5,
      ch * 0.5,
      Math.min(cw, ch) * 0.28,
      cw * 0.5,
      ch * 0.5,
      Math.max(cw, ch) * 0.72
    );
    g.addColorStop(0, "rgba(7,6,11,0)");
    g.addColorStop(0.75, "rgba(7,6,11,0.06)");
    g.addColorStop(1, "rgba(7,6,11,0.35)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, cw, ch);
  }

  function scrubLoop() {
    scrubRaf = 0;
    const ease = isMobile() ? 0.22 : 0.16;
    smoothFrameF += (targetFrameF - smoothFrameF) * ease;

    if (Math.abs(targetFrameF - smoothFrameF) < 0.02) {
      smoothFrameF = targetFrameF;
    }

    const idx = Math.max(
      0,
      Math.min(frames.length - 1, Math.round(smoothFrameF))
    );
    if (idx !== currentFrame) {
      currentFrame = idx;
      drawFrame(idx);
    }

    if (smoothFrameF !== targetFrameF) {
      scrubRaf = requestAnimationFrame(scrubLoop);
    }
  }

  function setFrameTarget(index) {
    targetFrameF = index;
    if (!scrubRaf) scrubRaf = requestAnimationFrame(scrubLoop);
  }

  function loadImage(src) {
    return new Promise((resolve) => {
      const img = new Image();
      img.decoding = "async";
      const finish = (result) => {
        clearTimeout(timeout);
        img.onload = img.onerror = null;
        resolve(result);
      };
      const timeout = setTimeout(() => {
        finish(null);
        img.removeAttribute("src");
      }, 15000);
      img.onload = () => finish(img);
      img.onerror = () => finish(null);
      img.src = src;
    });
  }

  async function preloadFrames() {
    frames = new Array(SOURCE_FRAMES).fill(null);
    // Start near the hero, then sample the entire scroll story so changing
    // scroll position early doesn't leave the car stuck on the first pose.
    const initial = [0, 1, 2, 3, 4, 5, 6, 7, 48, 96, 144, 192, 240, 288, 336, SOURCE_FRAMES - 1];
    const initialSet = new Set(initial);
    let loaded = 0;
    let settled = 0;
    let softExpired = false;
    let unlocked = false;
    let resolveReady;
    const ready = new Promise((resolve) => { resolveReady = resolve; });
    const softTimeout = setTimeout(() => {
      softExpired = true;
      // Make contact and static content usable while slow images continue.
      document.body.classList.remove("motion-loading");
      if (loaded > 0) resolveReady(true);
    }, 4000);

    const loadOne = async (i, isInitial = false) => {
      const path = `${FRAME_DIR}frame_${String(i + 1).padStart(4, "0")}.webp`;
      const img = await loadImage(path);
      if (stopLoading) return;
      frames[i] = img;
      if (img) {
        if (isInitial) loaded += 1;
        // If a better frame arrives after scrolling has settled, redraw it.
        if (document.body.classList.contains("motion-ready") && currentFrame >= 0 &&
            (paintedFrame < 0 || Math.abs(i - currentFrame) < Math.abs(paintedFrame - currentFrame))) {
          drawFrame(currentFrame);
        }
      }
      if (isInitial && !unlocked) {
        settled += 1;
        setProgress(settled, initial.length);
        if (loaded > 0 && (softExpired || (loaded >= 4 && frames.slice(0, 8).some(Boolean)))) {
          resolveReady(true);
        }
      }
    };

    const pending = Promise.all(initial.map((i) => loadOne(i, true)));
    pending.then(() => resolveReady(loaded > 0), () => resolveReady(loaded > 0));
    const ok = await ready;
    clearTimeout(softTimeout);
    if (!ok) return false;
    unlocked = true;
    drawFrame(0);
    currentFrame = 0;
    smoothFrameF = 0;
    targetFrameF = 0;
    setProgress(SOURCE_FRAMES, SOURCE_FRAMES);

    const continueLoad = async () => {
      await pending;
      const batch = isMobile() ? 6 : 12;
      const remaining = Array.from({ length: SOURCE_FRAMES }, (_, i) => i)
        .filter((i) => !initialSet.has(i) || !frames[i]);
      while (remaining.length && !stopLoading) {
        // Prioritize the visitor's current scroll position, not just frame 1.
        remaining.sort((a, b) => Math.abs(a - targetFrameF) - Math.abs(b - targetFrameF));
        await Promise.all(remaining.splice(0, batch).map((i) => loadOne(i)));
      }
    };
    continueLoad().catch(() => {});
    return true;
  }

  function positionSections() {
    const totalH = scrollContainer.offsetHeight;
    document.querySelectorAll(".scroll-section").forEach((section) => {
      const enter = parseFloat(section.dataset.enter) / 100;
      const leave = parseFloat(section.dataset.leave) / 100;
      section.style.top = `${((enter + leave) / 2) * totalH}px`;
    });
  }

  function setupSectionDrivers() {
    sectionDrivers = [];
    document.querySelectorAll(".scroll-section").forEach((section) => {
      const type = section.dataset.animation;
      const persist = section.dataset.persist === "true";
      const enter = parseFloat(section.dataset.enter) / 100;
      const leave = parseFloat(section.dataset.leave) / 100;
      const children = section.querySelectorAll(
        ".section-heading, .section-body, .service-list li, .cta-button, .nebula-cta, .stat, .cta-row"
      );

      gsap.set(children, { clearProps: "all" });
      const tl = gsap.timeline({ paused: true });
      const from =
        type === "slide-left"
          ? { x: -48, opacity: 0 }
          : type === "slide-right"
            ? { x: 48, opacity: 0 }
            : type === "scale-up"
              ? { scale: 0.92, opacity: 0 }
              : { y: 32, opacity: 0 };

      tl.fromTo(
        children,
        { ...from },
        {
          x: 0,
          y: 0,
          scale: 1,
          opacity: 1,
          stagger: 0.07,
          duration: 0.55,
          ease: "power2.out",
        }
      );

      sectionDrivers.push({ enter, leave, persist, tl, maxSeen: 0 });
    });
  }

  function syncSections(p) {
    sectionDrivers.forEach((d) => {
      const span = Math.max(d.leave - d.enter, 0.001);
      let local = (p - d.enter) / span;
      if (local < 0) local = 0;
      if (local > 1) local = 1;

      if (d.persist) {
        d.maxSeen = Math.max(d.maxSeen, local);
        d.tl.progress(d.maxSeen);
      } else if (p >= d.enter && p <= d.leave) {
        d.tl.progress(Math.min(1, local * 1.35));
      } else if (p < d.enter) {
        d.tl.progress(0);
      } else {
        d.tl.progress(Math.max(0, 1 - (p - d.leave) / 0.06));
      }
    });
  }

  function syncHero(p) {
    // Glass hero stays over car; fades out softly as you scroll
    const heroFade = Math.max(0, 1 - p * 7);
    heroSection.style.opacity = String(heroFade);
    heroSection.style.pointerEvents = p > 0.14 ? "none" : "auto";
    canvasWrap.style.opacity = "1";
    canvasWrap.style.clipPath = "none";
  }

  function syncOverlay() {
    // Keep page brightness steady — no scroll darkening
    overlay.style.opacity = "0";
  }

  function syncMarquee(p) {
    document.querySelectorAll(".marquee-wrap").forEach((el) => {
      const enter = parseFloat(el.dataset.enter || "0") / 100;
      const leave = parseFloat(el.dataset.leave || "100") / 100;
      const speed = parseFloat(el.dataset.scrollSpeed) || -25;
      const text = el.querySelector(".marquee-text");
      let opacity = 0;
      if (p >= enter && p <= leave) opacity = 1;
      else if (p > enter - 0.04 && p < enter) opacity = (p - (enter - 0.04)) / 0.04;
      else if (p > leave && p < leave + 0.04) opacity = 1 - (p - leave) / 0.04;
      el.style.opacity = String(opacity);
      if (text) text.style.transform = `translate3d(${p * speed}%,0,0)`;
    });
  }

  function syncFrame(p) {
    // Linear map across almost full scroll — tiny steps per wheel tick
    const t = Math.min(1, Math.max(0, p / FRAME_SCROLL_END));
    const index = t * (frames.length - 1);
    setFrameTarget(index);
  }

  function initMasterScroll() {
    ScrollTrigger.create({
      trigger: scrollContainer,
      start: "top top",
      end: "bottom bottom",
      scrub: true,
      onUpdate: (self) => {
        const p = self.progress;
        syncFrame(p);
        syncHero(p);
        syncOverlay(p);
        syncMarquee(p);
        syncSections(p);
      },
    });
  }

  function initNavScroll() {
    document.querySelectorAll('a[href^="#"]').forEach((link) => {
      link.addEventListener("click", (e) => {
        const id = link.getAttribute("href").slice(1);
        if (!id || id === "contact") return;
        e.preventDefault();

        if (id === "top") {
          if (lenis) lenis.scrollTo(0, { duration: 1.15 });
          else window.scrollTo({ top: 0, behavior: "smooth" });
          return;
        }

        const target = document.getElementById(id);
        if (!target) return;

        const enter = parseFloat(target.dataset.enter || "0") / 100;
        const leave = parseFloat(target.dataset.leave || "100") / 100;
        const p = enter + (leave - enter) * 0.28;
        const maxScroll =
          document.documentElement.scrollHeight - window.innerHeight;
        const y = Math.max(0, Math.min(maxScroll, p * maxScroll));

        if (lenis) lenis.scrollTo(y, { duration: 1.2 });
        else window.scrollTo({ top: y, behavior: "smooth" });
      });
    });
  }

  function initCounters() {
    document.querySelectorAll(".stat-number").forEach((el) => {
      const target = parseFloat(el.dataset.value);
      const decimals = parseInt(el.dataset.decimals || "0", 10);
      const obj = { val: 0 };
      el.textContent = "0";
      gsap.to(obj, {
        val: target,
        duration: prefersReducedMotion ? 0.01 : 1.6,
        ease: "power1.out",
        snap: { val: decimals === 0 ? 1 : 0.01 },
        scrollTrigger: {
          trigger: el.closest(".scroll-section"),
          start: "top 75%",
          toggleActions: "play none none reverse",
        },
        onUpdate: () => {
          el.textContent =
            decimals === 0 ? String(Math.round(obj.val)) : obj.val.toFixed(decimals);
        },
      });
    });
  }

  function useStaticPage() {
    document.body.classList.remove("motion-loading", "motion-ready");
    stopLoading = true;
    if (scrubRaf) cancelAnimationFrame(scrubRaf);
    try { motionContext?.revert(); } catch (_) { /* keep static content visible */ }
    if (lenisTick) gsap.ticker.remove(lenisTick);
    try { lenis?.destroy(); } catch (_) { /* use native scrolling */ }
    for (const el of [heroSection, canvasWrap, overlay, ...document.querySelectorAll(".scroll-section, .marquee-wrap, .marquee-text")]) {
      el.removeAttribute("style");
    }
    document.querySelectorAll(".stat-number").forEach((el) => {
      el.textContent = el.dataset.value;
    });
  }

  async function init() {
    // Early scrolling or an open contact modal must not permanently disable motion.
    if (window.scrollY === 0 && document.getElementById("project-modal")?.hidden) {
      document.body.classList.add("motion-loading");
    }
    try {
      gsap.registerPlugin(ScrollTrigger);
      resizeCanvas();
      if (!(await preloadFrames())) {
        useStaticPage();
        return;
      }
      const priorY = window.scrollY;
      const visibleSection = [...document.querySelectorAll(".scroll-section")].find((section) => {
        const rect = section.getBoundingClientRect();
        return rect.top <= innerHeight / 2 && rect.bottom >= innerHeight / 2;
      });
      document.body.classList.add("motion-ready");
      let scrollY = priorY;
      if (visibleSection) {
        const enter = Number(visibleSection.dataset.enter) / 100;
        const leave = Number(visibleSection.dataset.leave) / 100;
        scrollY = scrollContainer.offsetTop + (enter + (leave - enter) * 0.3) * Math.max(0, scrollContainer.offsetHeight - innerHeight);
      }
      initLenis();
      window.scrollTo(0, scrollY);
      if (lenis) lenis.scrollTo(scrollY, { immediate: true });

      motionContext = gsap.context(() => {});
      motionContext.add(() => {
        positionSections();
        setupSectionDrivers();
        initCounters();
        initMasterScroll();
        ScrollTrigger.refresh();
      });
      initNavScroll();
      window.addEventListener("resize", () => {
        resizeCanvas();
        positionSections();
        ScrollTrigger.refresh();
      });
      document.body.classList.remove("motion-loading");
    } catch (error) {
      useStaticPage();
    }
  }

  init();
})();
