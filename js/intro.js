/**
 * Intro — illustrated figure holding a laptop.
 *  - Depth: her head and the laptop each drift toward the cursor by their own
 *    amount, the body stays put, and her long hair is blown by a breeze that
 *    follows the cursor's movement (WebGL warp of the artwork).
 *  - Scrolling zooms into the laptop, whose screen holds a live copy of the
 *    first page (nav + hero). The visitor drives it: about three scrolls, each
 *    worth at most a third of the way; pinching zooms it directly; a click, a
 *    tap or Enter plays it through; and after three seconds of nothing it
 *    plays through by itself.
 *    When the zoom lands, the intro is removed for good and the visitor is left
 *    on the real first page.
 */

(function () {
  "use strict";

  const root = document.documentElement;
  const intro = document.getElementById("intro");
  if (!intro) return;

  const figure = intro.querySelector(".intro__figure");
  const img = intro.querySelector(".intro__img");
  const canvas = intro.querySelector(".intro__canvas");
  const page = intro.querySelector(".intro__page");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* Artwork coordinates (image is 1199 × 1312) */
  const ART_W = 1199;
  const ART_H = 1312;
  const SCREEN = { x: 309, y: 792, w: 636, h: 360 }; /* laptop display */
  const HEAD = {
    centre: [590, 300],   /* middle of the head + hair mass */
    inner: 190,           /* the whole head moves as one inside this radius… */
    outer: 400,           /* …fading to still by here (shoulders & laptop stay put) */
    pivot: [640, 560],    /* base of the neck */
    face: [585, 345],     /* middle of the face */
    faceSpread: 95,
    tilt: 0,              /* sideways lean, radians — off: the head glides, it doesn't tip */
    shift: [11, 5],       /* max travel of the whole head, artwork px */
    turn: 12,             /* extra sideways slide of the face (reads as turning) */
    nod: 7,               /* extra up/down slide of the face */
  };

  /* Depth layers: how far each one drifts toward the cursor, artwork px */
  const LAPTOP = {
    shift: [9, 4],        /* the laptop (nearest the viewer) travels with the cursor */
    box: [285, 975, 770, 1232], /* left, right, top, bottom of laptop + hands */
    feather: 80,          /* how softly that movement fades into the arms and body */
  };

  /* Hair — where and how strongly it may move is painted in a mask. Moving the
     cursor makes a breeze in that direction: the hair is carried sideways (the
     tips following a beat after the roots), lifts a little, and flutters in
     waves that run from the roots out to the tips. When the cursor stops, the
     breeze dies away and the hair settles back. */
  const HAIR = {
    mask: "assets/intro-hair.png?v=1",
    carry: 13,            /* how far a full breeze carries the tips sideways, artwork px */
    flutter: 4.5,         /* size of the waves running down the strands, artwork px */
    lift: 0.2,            /* how much the carried hair rises, as a share of the carry */
    roots: [110, 520],    /* ms for hair near the roots to pick up / lose the breeze */
    tips: [380, 1300],    /* ms for the tips to pick up / lose it — they trail behind */
  };

  const STEPS = 3;        /* scrolls needed to reach the first page */
  const STEP_WHEEL = 170; /* wheel distance that uses up one scroll's share */
  const STEP_TOUCH = 140; /* finger travel that uses up one swipe's share */
  const PINCH_WHEEL = 110; /* trackpad pinch distance for the whole zoom */
  const PINCH_TOUCH = 260; /* px two fingers must spread for the whole zoom */

  let done = false;

  /* ================= Copy of the first page inside the laptop ================= */
  const cloneInto = (target, selector) => {
    const src = document.querySelector(selector);
    if (!src) return;
    const copy = src.cloneNode(true);
    /* ids must stay unique; url(#…) references still resolve to the originals */
    copy.removeAttribute("id");
    copy.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
    target.appendChild(copy);
  };

  const paper = document.querySelector("body > .paper-bg");
  let backdrop = null;
  if (paper) {
    intro.insertBefore(paper.cloneNode(true), intro.firstChild);
    page.appendChild(paper.cloneNode(true));
    backdrop = document.createElement("div");
    backdrop.className = "intro__backdrop";
    backdrop.appendChild(paper.cloneNode(true));
    page.parentNode.insertBefore(backdrop, page);
  }
  cloneInto(page, "body > .site-nav");
  cloneInto(page, "main > .hero");
  page.setAttribute("inert", "");

  /* ================= Geometry ================= */
  let vw = 0, vh = 0;
  let zoomEnd = 1;            /* figure scale at which the laptop screen covers the viewport */
  let shiftX = 0, shiftY = 0; /* how far the screen centre travels to reach the viewport centre */

  function measure() {
    vw = root.clientWidth;
    vh = intro.clientHeight;

    const f = figure.offsetWidth / ART_W;
    const sw = SCREEN.w * f;
    const sh = SCREEN.h * f;
    const cx = figure.offsetLeft + (SCREEN.x + SCREEN.w / 2) * f;
    const cy = figure.offsetTop + (SCREEN.y + SCREEN.h / 2) * f;

    zoomEnd = Math.max(vw / sw, vh / sh);
    shiftX = vw / 2 - cx;
    shiftY = vh / 2 - cy;

    /* the copy is laid out at full viewport size, then shrunk to fit the screen,
       so at the end of the zoom it is exactly 1:1 with the real page */
    const fit = "translate(-50%, -50%) scale(" + 1 / zoomEnd + ")";
    page.style.width = vw + "px";
    page.style.height = vh + "px";
    page.style.transform = fit;

    /* paper behind the copy, covering whatever part of the screen it doesn't */
    if (backdrop) {
      backdrop.style.width = Math.ceil(sw * zoomEnd) + 2 + "px";
      backdrop.style.height = Math.ceil(sh * zoomEnd) + 2 + "px";
      backdrop.style.transform = fit;
    }

    sizeCanvas();
  }

  /* ================= Scroll → zoom ================= */
  /* While the intro is up the page itself stays at the top; wheel, swipe and
     keys move the zoom instead. Each scroll gesture can add at most 1/STEPS. */
  let targetP = 0;   /* where the visitor has scrolled the zoom to */
  let shownP = 0;    /* where the zoom currently is, easing toward targetP */

  const clamp01 = (v) => Math.min(1, Math.max(0, v));

  let gestureFrom = 0;    /* targetP when the current gesture began */
  let lastWheelAt = 0;
  let lastWheelSize = 0;

  function advance(delta) {
    const cap = 1 / STEPS;
    const moved = Math.max(-cap, Math.min(cap, targetP + delta - gestureFrom));
    targetP = clamp01(gestureFrom + moved);
  }

  /* pinching is direct: the zoom follows the fingers, with no per-gesture cap */
  function advanceFree(delta) {
    targetP = clamp01(targetP + delta);
    gestureFrom = targetP;
  }

  /* a click, a tap or the Enter key: the zoom plays through on its own */
  let autoplay = false;
  function enter() {
    if (done) return;
    autoplay = true;
    targetP = 1;
  }

  function onWheel(e) {
    e.preventDefault();
    const now = performance.now();
    const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? vh : 1;
    const dy = e.deltaY * unit;

    /* trackpad pinch (and ctrl + wheel) arrives as a wheel event with ctrlKey:
       pinching out zooms into the laptop, pinching in backs out */
    touched();
    if (e.ctrlKey) {
      autoplay = false;
      advanceFree(-dy / PINCH_WHEEL);
      return;
    }
    autoplay = false;
    const size = Math.abs(dy);

    /* a new gesture: a pause, or a fresh push arriving in the middle of the
       previous swipe's fading momentum */
    if (now - lastWheelAt > 240 || (size > 24 && size > lastWheelSize * 2.2)) {
      gestureFrom = targetP;
    }
    lastWheelAt = now;
    lastWheelSize = size;

    advance(dy / (STEP_WHEEL * STEPS));
  }

  let touchY = null;
  let pinchGap = null; /* distance between two fingers */
  const fingerGap = (e) =>
    Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);

  function onTouchStart(e) {
    touchY = e.touches[0].clientY;
    pinchGap = e.touches.length > 1 ? fingerGap(e) : null;
    gestureFrom = targetP;
  }
  function onTouchMove(e) {
    if (e.cancelable) e.preventDefault();
    autoplay = false;
    touched();
    if (e.touches.length > 1) {
      /* two fingers spreading apart zoom in */
      const gap = fingerGap(e);
      if (pinchGap !== null) advanceFree((gap - pinchGap) / PINCH_TOUCH);
      pinchGap = gap;
      touchY = null;
      return;
    }
    pinchGap = null;
    if (touchY === null) {
      touchY = e.touches[0].clientY;
      return;
    }
    const y = e.touches[0].clientY;
    advance((touchY - y) / (STEP_TOUCH * STEPS));
    touchY = y;
  }

  /* Safari reports a trackpad pinch through its own gesture events */
  let gestureScale = 1;
  function onGestureStart(e) {
    e.preventDefault();
    gestureScale = 1;
  }
  function onGestureChange(e) {
    e.preventDefault();
    autoplay = false;
    advanceFree((e.scale - gestureScale) * 0.9);
    gestureScale = e.scale;
  }

  function onKey(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return; /* leave browser shortcuts alone */
    if (e.key === "Enter") {
      e.preventDefault();
      enter();
      return;
    }
    const forward = ["ArrowDown", "PageDown", " ", "+", "="].includes(e.key);
    const back = ["ArrowUp", "PageUp", "-"].includes(e.key);
    if (!forward && !back) return;
    e.preventDefault();
    autoplay = false;
    touched();
    gestureFrom = targetP;
    advance((forward ? 1 : -1) / STEPS);
  }

  /* anything else that moves the page (scrollbar drag, find-in-page) is undone */
  function pinToTop() {
    if (!done && window.scrollY !== 0) window.scrollTo({ top: 0, behavior: "instant" });
  }

  function drawZoom(p) {
    const scale = Math.pow(zoomEnd, p);          /* even-feeling zoom */
    const t = (scale - 1) / (zoomEnd - 1 || 1);  /* glide toward the screen as it grows */
    figure.style.transform =
      "translate(" + shiftX * t + "px, " + shiftY * t + "px) scale(" + scale + ")";
  }

  /* ================= Opening by itself ================= */
  /* Whatever the visitor does, they get in: scrolling, pinching, a click or a
     tap all work, and if they do nothing for a few seconds the zoom simply
     plays through on its own. */
  const AUTO_AFTER = 3000;    /* ms without scrolling before it opens by itself */
  let restSince = 0;          /* when the visitor last scrolled / pinched / pressed a key */

  const touched = () => { restSince = performance.now(); };

  function stepAuto(now) {
    if (!restSince) restSince = now;
    if (!autoplay && now - restSince > AUTO_AFTER) enter();
  }

  /* The zoom has landed on the real page: drop the intro for good, so the
     portfolio now starts at the top and scrolling up never brings it back. */
  function finish() {
    if (done) return;
    done = true;

    root.classList.add("intro-over");
    window.scrollTo({ top: 0, behavior: "instant" });

    window.removeEventListener("wheel", onWheel);
    window.removeEventListener("touchstart", onTouchStart);
    window.removeEventListener("touchmove", onTouchMove);
    window.removeEventListener("keydown", onKey);
    window.removeEventListener("gesturestart", onGestureStart);
    window.removeEventListener("gesturechange", onGestureChange);
    intro.removeEventListener("click", enter);
    window.removeEventListener("scroll", pinToTop);
    window.removeEventListener("resize", relayout);
    window.removeEventListener("load", relayout);
    window.removeEventListener("pointermove", onPointer);
    window.removeEventListener("pointerdown", onPointer);

    holdStill();
  }

  /* Keep the first page perfectly still until the scroll gesture that drove
     the zoom (and its momentum) has run out; the next scroll moves on. */
  function holdStill() {
    const started = performance.now();
    let last = started;
    const block = (e) => {
      last = performance.now();
      e.preventDefault();
    };
    window.addEventListener("wheel", block, { passive: false });
    window.addEventListener("touchmove", block, { passive: false });

    const check = () => {
      const now = performance.now();
      const quiet = now - last > 110;
      if ((now - started > 220 && quiet) || now - started > 900) {
        window.removeEventListener("wheel", block);
        window.removeEventListener("touchmove", block);
        return;
      }
      if (window.scrollY !== 0) window.scrollTo({ top: 0, behavior: "instant" });
      requestAnimationFrame(check);
    };
    requestAnimationFrame(check);
  }

  function relayout() {
    if (done) return;
    measure();
    drawZoom(shownP);
  }

  /* ================= Head follows the cursor (WebGL) ================= */
  let gl = null, uniforms = null;
  let pointer = null;        /* last known cursor position */
  let pointerAt = 0;
  const look = { x: 0, y: 0 }; /* eased, each in −1…1 */
  let hairReady = false;
  const canHover = window.matchMedia("(hover: hover)").matches;
  const screenEl = intro.querySelector(".intro__screen");

  function onPointer(e) {
    if (e.pointerType === "touch") return; /* touch = scrolling; let the idle sway run */
    pointer = { x: e.clientX, y: e.clientY };
    pointerAt = performance.now();
  }

  function sizeCanvas() {
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.min(ART_W, Math.round(figure.offsetWidth * dpr)));
    const h = Math.round((w * ART_H) / ART_W);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      if (gl) gl.viewport(0, 0, w, h);
    }
  }

  function initHead() {
    if (!canvas || !img || gl) return;
    try {
      gl = canvas.getContext("webgl", { premultipliedAlpha: true, antialias: false });
      if (!gl) return;

      const compile = (type, source) => {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
          throw new Error(gl.getShaderInfoLog(shader));
        }
        return shader;
      };

      const program = gl.createProgram();
      gl.attachShader(program, compile(gl.VERTEX_SHADER,
        "attribute vec2 a;varying vec2 v;" +
        "void main(){v=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(a,0.,1.);}"));
      gl.attachShader(program, compile(gl.FRAGMENT_SHADER,
        "precision highp float;" +
        "varying vec2 v;uniform sampler2D tex;uniform sampler2D hairTex;uniform vec2 size;" +
        "uniform vec2 centre;uniform vec2 radii;uniform vec2 pivot;" +
        "uniform vec2 face;uniform float spread;uniform float tilt;uniform vec2 shift;uniform vec2 slide;" +
        "uniform vec4 lapBox;uniform float lapFeather;uniform vec2 lapShift;" +
        "uniform float time;uniform float ripple;uniform vec2 swing;uniform float lift;" +
        "void main(){" +
        "  vec2 q=v*size;" +
        /* head layer: glides (and may lean about the neck), fading out through
           the hair into the still shoulders */
        "  float w=1.-smoothstep(radii.x,radii.y,distance(q,centre));" +
        "  float a=-tilt*w;float c=cos(a),s=sin(a);" +
        "  vec2 d=q-pivot;" +
        "  vec2 p=pivot+vec2(d.x*c-d.y*s,d.x*s+d.y*c)-shift*w;" +
        /* the face slides further than the outline: reads as a turn / nod */
        "  vec2 f=q-face;" +
        "  p-=slide*exp(-dot(f,f)/(2.*spread*spread));" +
        /* laptop layer: moves as one piece, feathered into the arms; pinned at the bottom edge */
        "  float wl=smoothstep(lapBox.x-lapFeather,lapBox.x,q.x)*(1.-smoothstep(lapBox.y,lapBox.y+lapFeather,q.x))" +
        "    *smoothstep(lapBox.z-lapFeather,lapBox.z,q.y)*(1.-smoothstep(lapBox.w,size.y,q.y));" +
        "  p-=lapShift*wl;" +
        /* hair in a breeze: carried sideways (tips trail the roots), lifted a
           little, with gusty waves travelling outward along the strands; each
           strand rides the waves at its own phase */
        "  float h=texture2D(hairTex,v).r*(1.-wl);" +
        "  float r=distance(q,centre);" +
        "  float strand=.5+.5*sin(q.x*.05+1.7*sin(q.y*.004+q.x*.011));" +
        "  float carry=mix(swing.x,swing.y,h);" +
        "  float gust=.62+.38*sin(time*1.3+strand*4.)*sin(time*.77+q.y*.003);" +
        "  float wave=sin(r*.034-time*5.2+strand*5.)+.5*sin(r*.071-time*8.1+strand*9.+q.x*.02);" +
        "  p.x-=h*(carry+ripple*gust*wave);" +
        "  p.y+=h*(abs(carry)*lift-.35*ripple*gust*sin(r*.05-time*6.3+strand*7.));" +
        "  gl_FragColor=texture2D(tex,p/size);" +
        "}"));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(program));
      }
      gl.useProgram(program);

      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(program, "a");
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      const u = (name) => gl.getUniformLocation(program, name);
      gl.uniform1i(u("tex"), 0);
      gl.uniform1i(u("hairTex"), 1);
      gl.uniform2f(u("size"), ART_W, ART_H);
      gl.uniform2f(u("centre"), HEAD.centre[0], HEAD.centre[1]);
      gl.uniform2f(u("radii"), HEAD.inner, HEAD.outer);
      gl.uniform2f(u("pivot"), HEAD.pivot[0], HEAD.pivot[1]);
      gl.uniform2f(u("face"), HEAD.face[0], HEAD.face[1]);
      gl.uniform1f(u("spread"), HEAD.faceSpread);
      gl.uniform4f(u("lapBox"), LAPTOP.box[0], LAPTOP.box[1], LAPTOP.box[2], LAPTOP.box[3]);
      gl.uniform1f(u("lapFeather"), LAPTOP.feather);
      gl.uniform1f(u("lift"), HAIR.lift);
      uniforms = {
        tilt: u("tilt"), shift: u("shift"), slide: u("slide"), lapShift: u("lapShift"),
        time: u("time"), ripple: u("ripple"), swing: u("swing"),
      };

      /* hair mask on texture unit 1: black (no movement) until the real one arrives */
      const hairTexture = gl.createTexture();
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, hairTexture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
      const hairImg = new Image();
      hairImg.onload = () => {
        if (!gl || done) return;
        try {
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, hairTexture);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, hairImg);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          hairReady = true;
        } catch (err) { /* hair simply stays still */ }
      };
      hairImg.src = HAIR.mask;

      gl.viewport(0, 0, canvas.width, canvas.height);
      drawHead(0, 1);
      figure.classList.add("has-gl"); /* canvas takes over from the still image */
    } catch (err) {
      /* no WebGL (or the image can't be used as a texture): the still image stays */
      gl = null;
    }
  }

  /* calm: 1 at rest, easing to 0 as the zoom gets going, so everything settles
     into place and the laptop screen sits exactly where the zoom expects it */
  function drawHead(now, calm) {
    if (!gl) return;
    const x = look.x * calm, y = look.y * calm;
    const lapX = x * LAPTOP.shift[0], lapY = y * LAPTOP.shift[1];

    gl.uniform1f(uniforms.tilt, x * HEAD.tilt);
    gl.uniform2f(uniforms.shift, x * HEAD.shift[0], y * HEAD.shift[1]);
    gl.uniform2f(uniforms.slide, x * HEAD.turn, y * HEAD.nod);
    gl.uniform2f(uniforms.lapShift, lapX, lapY);
    gl.uniform1f(uniforms.time, now / 1000);
    const hairOn = hairReady && !reduceMotion ? calm : 0;
    const breeze = Math.max(Math.abs(windRoots), Math.abs(windTips));
    gl.uniform1f(uniforms.ripple, HAIR.flutter * breeze * hairOn);
    gl.uniform2f(uniforms.swing, HAIR.carry * windRoots * hairOn, HAIR.carry * windTips * hairOn);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    /* the live page on the laptop screen rides with the laptop */
    if (screenEl) {
      const unit = figure.offsetWidth / ART_W;
      screenEl.style.transform =
        "translate(" + (lapX * unit).toFixed(2) + "px, " + (lapY * unit).toFixed(2) + "px)";
    }
  }

  /* the breeze: blows the way the cursor is travelling, as hard as it is moving */
  let windRoots = 0, windTips = 0; /* −1…1, felt at the roots and (later) at the tips */
  let lastPointerX = null;

  function stepHair(dt) {
    let speed = 0; /* screen-widths per second, signed */
    if (pointer) {
      if (lastPointerX !== null && dt > 0) speed = ((pointer.x - lastPointerX) / vw / dt) * 1000;
      lastPointerX = pointer.x;
    }
    const wind = Math.max(-1, Math.min(1, speed * 0.85));

    /* picks up quickly, dies away slowly */
    const follow = (now, times) => {
      const rising = Math.abs(wind) > Math.abs(now) && wind * now >= 0;
      return now + (wind - now) * glide(dt, rising ? times[0] : times[1]);
    };
    windRoots = follow(windRoots, HAIR.roots);
    windTips = follow(windTips, HAIR.tips);
  }

  function stepHead(now, dt, zoomP) {
    if (!gl) return;
    stepHair(dt);
    let tx = 0, ty = 0;

    if (pointer && (canHover || now - pointerAt < 4000)) {
      const r = figure.getBoundingClientRect();
      const unit = r.width / ART_W;
      const hx = r.left + HEAD.face[0] * unit;
      const hy = r.top + HEAD.face[1] * unit;
      tx = Math.max(-1, Math.min(1, (pointer.x - hx) / (vw * 0.4)));
      ty = Math.max(-1, Math.min(1, (pointer.y - hy) / (vh * 0.5)));
    } else if (!reduceMotion && !canHover) {
      /* touch screens have no cursor: a slow, small idle drift of the head */
      tx = Math.sin(now / 1900) * 0.32;
      ty = Math.sin(now / 2700) * 0.22;
    }

    const k = glide(dt, 230);
    look.x += (tx - look.x) * k;
    look.y += (ty - look.y) * k;

    const t = Math.min(1, zoomP / 0.3);
    drawHead(now, 1 - t * t * (3 - 2 * t));
  }

  /* ================= Frame loop ================= */
  /* easing that takes the same time whatever the frame rate */
  const glide = (dt, ms) => 1 - Math.exp(-dt / ms);
  let lastFrame = 0;

  function frame(now) {
    if (done) return;
    const dt = Math.min(100, lastFrame ? now - lastFrame : 16);
    lastFrame = now;

    /* ease toward where the visitor scrolled; the last stretch into the page
       runs faster so the landing is prompt */
    shownP += (targetP - shownP) * glide(dt, autoplay ? 230 : targetP >= 1 ? 60 : 85);
    if (Math.abs(targetP - shownP) < 0.0004) shownP = targetP;

    if (targetP >= 1 && shownP > 0.996) {
      finish();
      return;
    }

    stepAuto(now);
    drawZoom(shownP);
    stepHead(now, dt, shownP);
    requestAnimationFrame(frame);
  }

  /* ================= Start ================= */
  /* arriving mid-page (a #section link, or a reload that restores the scroll
     position): skip the intro and leave the visitor where they are */
  const deepLink = location.hash && location.hash !== "#home";
  if (deepLink || window.scrollY > 40) {
    done = true;
    root.classList.add("intro-over");
    return;
  }

  window.addEventListener("wheel", onWheel, { passive: false });
  window.addEventListener("touchstart", onTouchStart, { passive: true });
  window.addEventListener("touchmove", onTouchMove, { passive: false });
  window.addEventListener("keydown", onKey);
  window.addEventListener("gesturestart", onGestureStart, { passive: false });
  window.addEventListener("gesturechange", onGestureChange, { passive: false });
  intro.addEventListener("click", enter);
  window.addEventListener("scroll", pinToTop, { passive: true });
  window.addEventListener("resize", relayout);
  window.addEventListener("load", relayout);
  window.addEventListener("pointermove", onPointer, { passive: true });
  window.addEventListener("pointerdown", onPointer, { passive: true });

  relayout();

  if (img && img.complete && img.naturalWidth) initHead();
  else if (img) img.addEventListener("load", initHead, { once: true });

  requestAnimationFrame(frame);
})();
