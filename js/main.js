/**
 * Dikshya Giri — Portfolio interactions
 */

(function () {
  "use strict";

  document.documentElement.classList.add("js");

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---- Hero: static content, no intro animation ---- */
  const hero = document.querySelector(".hero");
  if (hero) {
    hero.classList.remove("is-intro");
    hero.classList.add("is-ready");
  }

  /* ---- Scroll reveal ---- */
  const sections = document.querySelectorAll(".section:not(#gallery)");

  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const el = entry.target;
            el.classList.add("is-visible");
            /* drop the sketch mask once the sweep is done */
            setTimeout(() => el.classList.add("is-inked"), 1000);
            observer.unobserve(el);
          }
        });
      },
      { threshold: 0.05, rootMargin: "0px 0px -40px 0px" }
    );

    sections.forEach((section) => {
      section.classList.add("reveal");
      observer.observe(section);
    });
  }

  /* ---- Mobile nav toggle ---- */
  const toggle = document.querySelector(".site-nav__toggle");
  const menu = document.querySelector(".site-nav__menu");

  if (toggle && menu) {
    const setMenuOpen = (open) => {
      menu.classList.toggle("is-open", open);
      toggle.setAttribute("aria-expanded", String(open));
      document.body.classList.toggle("nav-open", open);
    };

    toggle.addEventListener("click", () => {
      setMenuOpen(!menu.classList.contains("is-open"));
    });

    menu.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => {
        setMenuOpen(false);
      });
    });

    window.addEventListener("resize", () => {
      if (window.innerWidth > 1023) setMenuOpen(false);
    });
  }

  /* ---- Experiences: sketchbook scraps unfolding on scroll ---- */
  const scraps = document.querySelectorAll(".exp-scrap");

  if (scraps.length) {
    const hasGsap = typeof window.gsap !== "undefined" && typeof window.ScrollTrigger !== "undefined";

    if (hasGsap && !reduceMotion) {
      const gsap = window.gsap;
      gsap.registerPlugin(window.ScrollTrigger);

      scraps.forEach((scrap) => {
        const finalRot = parseFloat(scrap.dataset.rotate || "0");
        const fromLeft = scrap.classList.contains("exp-scrap--left");

        gsap.set(scrap, { transformOrigin: fromLeft ? "12% 0%" : "88% 0%" });

        gsap.fromTo(
          scrap,
          {
            opacity: 0,
            y: 70,
            rotation: finalRot,
            rotationX: -30,
            transformPerspective: 1000,
          },
          {
            opacity: 1,
            y: 0,
            rotation: finalRot,
            rotationX: 0,
            duration: 1.15,
            ease: "power3.out",
            scrollTrigger: {
              trigger: scrap,
              start: "top 88%",
              toggleActions: "play none none none",
            },
          }
        );
      });
    } else {
      /* Fallback: just settle the resting rotation, fully visible */
      scraps.forEach((scrap) => {
        const finalRot = parseFloat(scrap.dataset.rotate || "0");
        scrap.style.transform = `rotate(${finalRot}deg)`;
      });
    }
  }

  /* ---- Experiences: a dotted trail is slowly drawn beside the dates as you scroll ---- */
  const expRows = Array.from(document.querySelectorAll(".exp-row"));

  if (expRows.length) {
    const SVG_NS = "http://www.w3.org/2000/svg";
    const STEM_CX = 12;
    const DRAW_SPEED = 300; /* px per second the pen draws at, at most */
    const ERASE_SPEED = 520; /* px per second it fades back at, at most */
    const EASE_MS = 380; /* how softly the pen starts and settles */
    const stillOnly = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    /* small seeded random, so each row keeps its own shape across resizes */
    const seeded = (seed) => () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    /* the trail runs mostly straight, with an irregular wobble here and there:
       a handful of soft bumps of random place, side, size and length */
    const makeBumps = (index) => {
      const rnd = seeded(977 + index * 7919);
      const bumps = [];
      let y = 20 + rnd() * 50;
      while (y < 3000) {
        bumps.push({
          y,
          amp: (rnd() < 0.5 ? -1 : 1) * (3 + rnd() * 6.5),
          spread: 14 + rnd() * 24
        });
        y += 45 + rnd() * 130;
      }
      return bumps;
    };

    const trails = expRows.map((row, index) => {
      const svg = document.createElementNS(SVG_NS, "svg");
      svg.setAttribute("class", "exp-row__stem");
      svg.setAttribute("aria-hidden", "true");
      svg.appendChild(document.createElementNS(SVG_NS, "path"));
      row.appendChild(svg);
      return { row, svg, bumps: makeBumps(index), drawn: 0, target: 0, height: 0, mid: 0 };
    });

    const offsetAt = (trail, y) =>
      trail.bumps.reduce((x, b) => {
        const d = (y - b.y) / b.spread;
        return d > -3 && d < 3 ? x + b.amp * Math.exp(-d * d) : x;
      }, 0);

    const drawTrail = (trail) => {
      const box = trail.svg.getBoundingClientRect();
      if (!box.height) return;
      const row = trail.row.getBoundingClientRect();
      let d = "";
      for (let y = 0; y <= box.height; y += 2) {
        d += (y ? "L" : "M") + (STEM_CX + offsetAt(trail, y)).toFixed(2) + " " + y;
      }
      trail.svg.firstChild.setAttribute("d", d);
      trail.height = box.height;
      /* the row's marker sits on the trail, wherever the trail is at that height */
      trail.mid = row.top + row.height / 2 - box.top;
      trail.row.style.setProperty("--exp-dot-dx", offsetAt(trail, trail.mid).toFixed(2) + "px");
    };

    const byElement = new Map(trails.map((trail) => [trail.svg, trail]));
    if ("ResizeObserver" in window) {
      const watch = new ResizeObserver((entries) => entries.forEach((e) => drawTrail(byElement.get(e.target))));
      trails.forEach((trail) => watch.observe(trail.svg));
    } else {
      window.addEventListener("resize", () => trails.forEach(drawTrail));
    }
    trails.forEach(drawTrail);

    const paint = (trail) => {
      trail.row.style.setProperty("--exp-fill", trail.drawn.toFixed(4));
      trail.row.classList.toggle("is-reached", trail.drawn * trail.height >= trail.mid && trail.drawn > 0);
    };

    /* where the scroll says each trail should end (the "pen" sits a little below mid-screen) */
    const readTargets = () => {
      const pen = window.innerHeight * 0.6;
      trails.forEach((trail) => {
        const box = trail.svg.getBoundingClientRect();
        trail.target = Math.min(1, Math.max(0, (pen - box.top) / Math.max(1, box.height)));
      });
    };

    let running = false;
    let last = 0;

    /* the pen follows the scroll at its own unhurried pace, one row after another */
    const step = (now) => {
      const dt = Math.min(64, now - last);
      last = now;
      let busy = false;

      trails.forEach((trail, i) => {
        let goal = trail.target;
        const before = trails[i - 1];
        const after = trails[i + 1];
        if (before && before.drawn < 0.999) goal = Math.min(goal, 0); /* wait for the row above */
        if (after && after.drawn > 0.001) goal = Math.max(goal, 1); /* the row below fades first */

        const gap = (goal - trail.drawn) * trail.height;
        if (Math.abs(gap) < 0.4) {
          if (trail.drawn !== goal) {
            trail.drawn = goal;
            paint(trail);
          }
          if (goal !== trail.target) busy = true;
          return;
        }
        const limit = ((gap > 0 ? DRAW_SPEED : ERASE_SPEED) * dt) / 1000;
        const eased = gap * (1 - Math.exp(-dt / EASE_MS));
        const move = Math.sign(gap) * Math.min(Math.max(Math.abs(eased), limit * 0.45), limit, Math.abs(gap));
        trail.drawn += move / Math.max(1, trail.height);
        paint(trail);
        busy = true;
      });

      if (busy) requestAnimationFrame(step);
      else running = false;
    };

    const follow = () => {
      readTargets();
      if (stillOnly) {
        trails.forEach((trail) => {
          trail.drawn = trail.target;
          paint(trail);
        });
        return;
      }
      if (running) return;
      running = true;
      last = performance.now();
      requestAnimationFrame(step);
    };

    window.addEventListener("scroll", follow, { passive: true });
    window.addEventListener("resize", follow);
    follow();
  }

  /* ---- Projects: pinned cards discovered while scrolling ---- */
  const pins = document.querySelectorAll(".proj-pin");

  if (pins.length) {
    const hasGsap = typeof window.gsap !== "undefined" && typeof window.ScrollTrigger !== "undefined";
    const restRot = (el) => parseFloat(el.dataset.rotate || "0");

    if (hasGsap && !reduceMotion) {
      const gsap = window.gsap;
      gsap.registerPlugin(window.ScrollTrigger);

      /* hidden, folded + over-rotated starting state */
      gsap.set(pins, {
        opacity: 0,
        y: 60,
        rotationX: -22,
        transformPerspective: 900,
        transformOrigin: "center top",
        rotation: (i, el) => restRot(el),
      });

      window.ScrollTrigger.batch(pins, {
        start: "top 90%",
        onEnter: (batch) =>
          gsap.to(batch, {
            opacity: 1,
            y: 0,
            rotationX: 0,
            rotation: (i, el) => restRot(el),
            duration: 1.2,
            ease: "power3.out",
            stagger: 0.14,
            overwrite: true,
          }),
      });
    } else {
      pins.forEach((pin) => {
        pin.style.transform = `rotate(${restRot(pin)}deg)`;
      });
    }
  }

  /* ---- Skills as torn washi-tape labels ---- */
  const techLists = document.querySelectorAll(".proj-pin__tech");
  techLists.forEach((list) => {
    list.classList.add("is-taped");
    Array.from(list.querySelectorAll("li")).forEach((li, i) => {
      /* alternating hand-placed tilt so each strip sits differently */
      li.style.setProperty("--tilt", (((i * 53) % 7) - 3) + "deg");
    });
  });

  /* ---- Archive: typewriter notes revealed on hover/focus ---- */
  const artifacts = document.querySelectorAll(".artifact");
  if (artifacts.length) {
    const noHover = window.matchMedia("(hover: none), (max-width: 760px)").matches;

    artifacts.forEach((art) => {
      const note = art.querySelector(".artifact__note");
      if (!note) return;
      const text = note.getAttribute("data-note") || "";

      /* on touch / small screens: show the full note immediately, no typing */
      if (noHover || reduceMotion) {
        note.textContent = text;
        return;
      }

      let timer = null;
      const type = () => {
        clearInterval(timer);
        note.textContent = "";
        note.classList.add("is-typing");
        let i = 0;
        timer = setInterval(() => {
          note.textContent = text.slice(0, (i += 1));
          if (i >= text.length) {
            clearInterval(timer);
            note.classList.remove("is-typing");
          }
        }, 28);
      };
      const clear = () => {
        clearInterval(timer);
        note.classList.remove("is-typing");
        note.textContent = "";
      };

      art.addEventListener("mouseenter", type);
      art.addEventListener("focus", type);
      art.addEventListener("mouseleave", clear);
      art.addEventListener("blur", clear);
    });
  }

  /* ---- Hero portrait: pencil-sketch reveal ---- */
  const sketchpad = document.getElementById("sketchpad");
  let sketchDraw = null;

  if (sketchpad && !reduceMotion) {
    const NS = "http://www.w3.org/2000/svg";

    /* deterministic pseudo-random so every redraw looks hand-done but identical */
    const rand = (n) => {
      const s = Math.sin(n * 127.1) * 43758.5453;
      return s - Math.floor(s);
    };

    /* fill a reveal mask with hand-length shading strokes: each row is broken
       into 2-3 overlapping back-and-forth segments with uneven width and tilt */
    const buildHatch = (maskSel, strokeW, dur, stagger, delay) => {
      const mask = sketchpad.querySelector(maskSel);
      if (!mask) return;
      mask.querySelectorAll(".hatch-fallback, .hatch-g").forEach((n) => n.remove());

      const g = document.createElementNS(NS, "g");
      g.setAttribute("class", "hatch-g");
      g.setAttribute("transform", "rotate(-24 363 456)");

      /* just large enough to cover the rotated 726x912 image, no more */
      const span = 1100;
      const x0 = 363 - span / 2;
      const step = strokeW * 0.85;
      const rows = Math.ceil(1200 / step);
      const yTop = 456 - 600;

      for (let i = 0; i < rows; i++) {
        const y = yTop + step * i + step / 2;
        const parts = 2 + Math.floor(rand(i) * 2);
        const cuts = [0];
        for (let p = 1; p < parts; p++) {
          cuts.push((p + (rand(i * 7 + p) - 0.5) * 0.5) / parts);
        }
        cuts.push(1);

        const rowDelay = delay + i * stagger;
        let acc = 0;

        for (let p = 0; p < parts; p++) {
          const a = x0 + span * cuts[p] - (p > 0 ? 40 : 0);
          const b = x0 + span * cuts[p + 1] + (p < parts - 1 ? 40 : 0);
          const rev = (i + p) % 2 === 1;
          const segDur = dur * (cuts[p + 1] - cuts[p]) + 0.06;

          const line = document.createElementNS(NS, "line");
          line.setAttribute("x1", rev ? b : a);
          line.setAttribute("x2", rev ? a : b);
          line.setAttribute("y1", (y + (rand(i * 13 + p) - 0.5) * strokeW * 0.1).toFixed(1));
          line.setAttribute("y2", (y + (rand(i * 29 + p) - 0.5) * strokeW * 0.16).toFixed(1));
          line.setAttribute("stroke", "#fff");
          line.setAttribute("stroke-width", (strokeW * (1.12 + rand(i * 3 + p) * 0.14)).toFixed(1));
          line.setAttribute("stroke-linecap", "round");
          line.setAttribute("pathLength", "1");
          line.setAttribute("class", "hatch-line");
          line.style.setProperty("--hd", (rowDelay + acc).toFixed(2) + "s");
          line.style.setProperty("--hdur", segDur.toFixed(2) + "s");
          acc += segDur * 0.85;
          g.appendChild(line);
        }
      }

      mask.appendChild(g);
    };

    /* fill a reveal mask with soft particles that bloom in one by one,
       dissolving the finished portrait into view */
    const buildParticles = (maskSel, delayStart, delaySpan) => {
      const mask = sketchpad.querySelector(maskSel);
      if (!mask) return;
      mask.querySelectorAll(".hatch-fallback, .hatch-g, .dissolve-g").forEach((n) => n.remove());

      const g = document.createElementNS(NS, "g");
      g.setAttribute("class", "dissolve-g");

      const cols = 15;
      const rows = 19;
      const cw = 726 / cols;
      const ch = 912 / rows;
      let n = 0;

      for (let i = 0; i < cols; i++) {
        for (let j = 0; j < rows; j++) {
          n++;
          const x = i * cw + cw / 2 + (rand(n * 3.7) - 0.5) * cw * 1.2;
          const y = j * ch + ch / 2 + (rand(n * 7.3) - 0.5) * ch * 1.2;
          const r = 42 + rand(n * 11.1) * 34;

          const dot = document.createElementNS(NS, "circle");
          dot.setAttribute("cx", x.toFixed(1));
          dot.setAttribute("cy", y.toFixed(1));
          dot.setAttribute("r", r.toFixed(1));
          dot.setAttribute("fill", "url(#dissolve-grad)");
          dot.setAttribute("class", "dissolve-dot");
          dot.style.setProperty("--dd", (delayStart + rand(n * 13.9) * delaySpan).toFixed(2) + "s");
          g.appendChild(dot);
        }
      }

      /* opaque cap fades in last so the mask ends fully white — no gaps */
      const cap = document.createElementNS(NS, "rect");
      cap.setAttribute("class", "dissolve-cap");
      cap.setAttribute("x", "-250");
      cap.setAttribute("y", "-250");
      cap.setAttribute("width", "1250");
      cap.setAttribute("height", "1450");
      cap.setAttribute("fill", "#fff");
      g.appendChild(cap);

      mask.appendChild(g);
    };

    const motion = sketchpad.querySelector(".sketchpad__motion");
    let drawTimer = null;

    sketchDraw = () => {
      sketchpad.classList.remove("is-drawing");
      void sketchpad.offsetWidth; /* restart CSS animations */
      sketchpad.classList.add("is-drawing");
      if (motion && typeof motion.beginElement === "function") {
        try { motion.beginElement(); } catch (e) { /* SMIL unavailable */ }
      }
      /* let go of the class once the 4.2s draw finishes, so the
         hover reveal of the illustrated portrait can kick in */
      clearTimeout(drawTimer);
      drawTimer = setTimeout(() => sketchpad.classList.remove("is-drawing"), 4600);
    };

    buildHatch("#hatch-sketch", 200, 0.35, 0.1, 0.4);
    buildParticles("#hatch-final", 1.2, 2.1);
    sketchDraw(); /* the portrait sketches itself on every visit */
  }

  /* ---- Pencil effects: click dust & paper ripple ---- */
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  if (finePointer && !reduceMotion) {
    const canvas = document.createElement("canvas");
    canvas.className = "pencil-fx";
    canvas.setAttribute("aria-hidden", "true");
    document.body.appendChild(canvas);

    const ctx = canvas.getContext("2d");
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w = 0;
    let h = 0;

    const resize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const dust = [];
    const rings = [];
    let raf = null;
    let lastFrame = 0;

    const kick = () => {
      if (!raf) {
        lastFrame = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };

    const tick = () => {
      const now = performance.now();
      const dt = Math.min(now - lastFrame, 48);
      lastFrame = now;
      ctx.clearRect(0, 0, w, h);
      ctx.lineCap = "round";

      /* graphite dust */
      for (let i = dust.length - 1; i >= 0; i--) {
        const p = dust[i];
        p.l += dt;
        if (p.l >= p.L) { dust.splice(i, 1); continue; }
        p.vy += 0.05 * (dt / 16);
        p.x += p.vx * (dt / 16);
        p.y += p.vy * (dt / 16);
        ctx.fillStyle = "rgba(33, 28, 20, " + (0.45 * (1 - p.l / p.L)).toFixed(3) + ")";
        ctx.fillRect(p.x, p.y, p.s, p.s);
      }

      /* paper indentation ripple */
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i];
        r.l += dt;
        if (r.l >= 450) { rings.splice(i, 1); continue; }
        const t = r.l / 450;
        const rad = 3 + t * 24;
        ctx.lineWidth = 1;
        ctx.strokeStyle = "rgba(33, 28, 20, " + (0.12 * (1 - t)).toFixed(3) + ")";
        ctx.beginPath();
        ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = "rgba(255, 253, 248, " + (0.22 * (1 - t)).toFixed(3) + ")";
        ctx.beginPath();
        ctx.arc(r.x + 0.8, r.y + 0.8, rad, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (dust.length || rings.length) {
        raf = requestAnimationFrame(tick);
      } else {
        raf = null;
        ctx.clearRect(0, 0, w, h);
      }
    };

    /* white spotlight that follows the cursor across the page */
    const light = document.createElement("div");
    light.className = "cursor-light";
    light.setAttribute("aria-hidden", "true");
    document.body.appendChild(light);
    let lightRaf = null;

    let lx = 0;
    let ly = 0;

    document.addEventListener("pointermove", (e) => {
      lx = e.clientX;
      ly = e.clientY;
      if (lightRaf) return;
      lightRaf = requestAnimationFrame(() => {
        lightRaf = null;
        light.style.transform = "translate3d(" + lx + "px, " + ly + "px, 0)";
        light.classList.add("is-on");
      });
    }, { passive: true });

    document.documentElement.addEventListener("pointerleave", () => {
      light.classList.remove("is-on");
    });

    document.addEventListener("pointerdown", (e) => {
      for (let i = 0; i < 9; i++) {
        dust.push({
          x: e.clientX,
          y: e.clientY,
          vx: (Math.random() - 0.5) * 2.4,
          vy: -Math.random() * 1.8 - 0.3,
          s: 0.7 + Math.random() * 0.9,
          l: 0,
          L: 380 + Math.random() * 180,
        });
      }
      rings.push({ x: e.clientX, y: e.clientY, l: 0 });
      kick();
    }, { passive: true });
  }

  /* ---- Project cards: pencil outline drawn on hover ---- */
  if (finePointer) {
    const SVGNS = "http://www.w3.org/2000/svg";
    document.querySelectorAll(".proj-pin__card").forEach((card) => {
      const svg = document.createElementNS(SVGNS, "svg");
      svg.setAttribute("class", "proj-pin__ink");
      svg.setAttribute("viewBox", "0 0 100 100");
      svg.setAttribute("preserveAspectRatio", "none");
      svg.setAttribute("aria-hidden", "true");
      const rect = document.createElementNS(SVGNS, "rect");
      rect.setAttribute("x", "1.2");
      rect.setAttribute("y", "1.2");
      rect.setAttribute("width", "97.6");
      rect.setAttribute("height", "97.6");
      rect.setAttribute("rx", "1.5");
      rect.setAttribute("pathLength", "1");
      svg.appendChild(rect);
      card.appendChild(svg);
    });
  }

  /* ---- Portrait proximity: strokes wake up near the cursor ---- */
  if (sketchpad && finePointer && !reduceMotion) {
    const artSvg = sketchpad.querySelector(".sketchpad__art");
    const spot = sketchpad.querySelector(".sketchpad__spot");
    const hoverLines = sketchpad.querySelector(".sketchpad__hover-lines");

    if (artSvg && spot && hoverLines) {
      let queued = false;
      let lastX = 0;
      let lastY = 0;

      sketchpad.addEventListener("pointermove", (e) => {
        lastX = e.clientX;
        lastY = e.clientY;
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => {
          queued = false;
          const m = artSvg.getScreenCTM();
          if (!m) return;
          const inv = m.inverse();
          const x = inv.a * lastX + inv.c * lastY + inv.e;
          const y = inv.b * lastX + inv.d * lastY + inv.f;
          spot.setAttribute("cx", x.toFixed(1));
          spot.setAttribute("cy", y.toFixed(1));
          sketchpad.classList.add("is-alive");
        });
      }, { passive: true });

      sketchpad.addEventListener("pointerleave", () => {
        sketchpad.classList.remove("is-alive");
      });
    }
  }

  /* ---- Clothesline: wind gust ripples through the hanging art ---- */
  const line = document.querySelector(".archive--line");
  if (line && !reduceMotion) {
    const arts = Array.from(line.querySelectorAll(".artifact"));
    let gusting = false;

    const gust = (origin) => {
      if (gusting || !arts.length) return;
      gusting = true;
      let maxDelay = 0;
      arts.forEach((art, i) => {
        const d = Math.abs(i - origin) * 0.18;
        maxDelay = Math.max(maxDelay, d);
        art.style.setProperty("--gd", d.toFixed(2) + "s");
      });
      line.classList.add("is-gust");
      setTimeout(() => {
        line.classList.remove("is-gust");
        gusting = false;
      }, 3050 + maxDelay * 1000);
    };

    arts.forEach((art, i) => {
      art.addEventListener("pointerenter", () => gust(i));
    });

    /* brushing the rope itself also stirs the whole line */
    line.addEventListener("pointermove", (e) => {
      const box = line.getBoundingClientRect();
      if (e.clientY - box.top < 150) {
        const frac = (e.clientX - box.left) / box.width;
        gust(Math.round(frac * (arts.length - 1)));
      }
    }, { passive: true });
  }

  /* ---- Active nav link ---- */
  const navLinks = document.querySelectorAll(".site-nav__menu a");
  const ids = ["home", "experiences", "projects", "gallery", "contact"];

  if ("IntersectionObserver" in window && navLinks.length) {
    const navObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const id = entry.target.id;
            navLinks.forEach((link) => {
              link.classList.toggle("is-active", link.getAttribute("href") === `#${id}`);
            });
          }
        });
      },
      { threshold: 0.3, rootMargin: "-30% 0px -55% 0px" }
    );

    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el) navObserver.observe(el);
    });
  }
})();
