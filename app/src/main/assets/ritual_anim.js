/* =========================================================
   LUMIÈRE V8 — 60 FPS CODED SKINCARE ANIMATION ENGINE
   Pure JavaScript + HTML5 Canvas (Zero MP4 video files)
   ========================================================= */
(function () {
  'use strict';

  const SPRITE_SOURCES = {
    face: 'illustrations/cleanser_clean.jpg',
    eyesClosed: 'sprites/eyes_closed.png',
    hand: 'sprites/hand_clean.png',
    dropper: 'sprites/dropper.png',
    handSpf: 'sprites/hand_spf.png'
  };

  const sprites = {};
  let spritesReady = false;

  function preloadSprites() {
    let loaded = 0;
    const keys = Object.keys(SPRITE_SOURCES);
    keys.forEach(k => {
      const img = new Image();
      img.onload = () => {
        loaded++;
        if (loaded === keys.length) spritesReady = true;
      };
      img.src = SPRITE_SOURCES[k];
      sprites[k] = img;
    });
  }
  preloadSprites();

  // Smooth easing utilities
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function smoothstep(edge0, edge1, x) {
    const t = clamp01((x - edge0) / (edge1 - edge0));
    return t * t * (3 - 2 * t);
  }
  function easeOutCubic(t) { t = clamp01(t); return 1 - Math.pow(1 - t, 3); }
  function easeInOutSine(t) { t = clamp01(t); return -(Math.cos(Math.PI * t) - 1) / 2; }
  function lerp(a, b, t) { return a + (b - a) * t; }

  // Active engine state
  let rafId = null;
  let activeMode = 'pump'; // 'pump' | 'dropper' | 'jar' | 'tube'
  let startTime = 0;
  let lastTime = 0;
  let isApplying = false;

  // Dynamic particle pools
  let foamPuffs = [];
  let serumDrops = [];
  let creamMarks = [];
  let spfDots = [];
  let shimmerParticles = [];

  function resetPools() {
    foamPuffs = [];
    serumDrops = [];
    creamMarks = [];
    spfDots = [];
    shimmerParticles = [];

    // Pre-seed organic foam puff locations on cheeks, nose bridge, forehead, chin
    const cheekSeeds = [
      // Left cheek cluster
      { x: 0.382, y: 0.540, r: 0.026, ph: 0.0, delay: 0.0 },
      { x: 0.405, y: 0.562, r: 0.030, ph: 1.1, delay: 0.12 },
      { x: 0.372, y: 0.576, r: 0.024, ph: 2.3, delay: 0.22 },
      { x: 0.415, y: 0.530, r: 0.021, ph: 3.4, delay: 0.32 },
      { x: 0.390, y: 0.592, r: 0.022, ph: 4.2, delay: 0.44 },
      { x: 0.365, y: 0.550, r: 0.018, ph: 5.0, delay: 0.52 },
      // Right cheek cluster
      { x: 0.618, y: 0.540, r: 0.026, ph: 0.4, delay: 0.0 },
      { x: 0.595, y: 0.562, r: 0.030, ph: 1.7, delay: 0.12 },
      { x: 0.628, y: 0.576, r: 0.024, ph: 2.8, delay: 0.22 },
      { x: 0.585, y: 0.530, r: 0.021, ph: 3.9, delay: 0.32 },
      { x: 0.610, y: 0.592, r: 0.022, ph: 4.8, delay: 0.44 },
      { x: 0.635, y: 0.550, r: 0.018, ph: 5.5, delay: 0.52 },
      // Forehead & chin subtle foam
      { x: 0.465, y: 0.305, r: 0.020, ph: 0.9, delay: 0.65 },
      { x: 0.535, y: 0.305, r: 0.020, ph: 2.1, delay: 0.70 },
      { x: 0.500, y: 0.292, r: 0.023, ph: 3.2, delay: 0.78 },
      { x: 0.500, y: 0.695, r: 0.020, ph: 1.5, delay: 0.60 }
    ];
    foamPuffs = cheekSeeds;

    // Pre-seed moisturizer silky cream streaks
    creamMarks = [
      { x: 0.392, y: 0.552, rx: 0.036, ry: 0.016, rot: -0.45, born: 2.1 },
      { x: 0.608, y: 0.552, rx: 0.036, ry: 0.016, rot: 0.45, born: 2.1 },
      { x: 0.500, y: 0.295, rx: 0.042, ry: 0.014, rot: 0.0, born: 2.6 },
      { x: 0.500, y: 0.505, rx: 0.012, ry: 0.022, rot: 0.0, born: 2.9 },
      { x: 0.500, y: 0.700, rx: 0.024, ry: 0.012, rot: 0.0, born: 3.1 },
      { x: 0.465, y: 0.835, rx: 0.028, ry: 0.013, rot: -0.3, born: 3.3 },
      { x: 0.535, y: 0.835, rx: 0.028, ry: 0.013, rot: 0.3, born: 3.3 }
    ];

    // Pre-seed sunscreen neat dots across face & neck
    spfDots = [
      { x: 0.445, y: 0.290, r: 0.011, born: 3.6 },
      { x: 0.500, y: 0.278, r: 0.012, born: 3.7 },
      { x: 0.555, y: 0.290, r: 0.011, born: 3.8 },
      { x: 0.500, y: 0.495, r: 0.010, born: 3.9 },
      { x: 0.388, y: 0.545, r: 0.013, born: 4.0 },
      { x: 0.422, y: 0.585, r: 0.011, born: 4.1 },
      { x: 0.612, y: 0.545, r: 0.013, born: 4.0 },
      { x: 0.578, y: 0.585, r: 0.011, born: 4.1 },
      { x: 0.500, y: 0.695, r: 0.011, born: 4.2 },
      { x: 0.465, y: 0.820, r: 0.012, born: 4.3 },
      { x: 0.535, y: 0.820, r: 0.012, born: 4.3 }
    ];

    // Serum droplets scheduled during dropper pass
    serumDrops = [
      { spawnT: 2.45, x: 0.398, y0: 0.505, y1: 0.562, landed: false, spread: 0 },
      { spawnT: 3.25, x: 0.386, y0: 0.515, y1: 0.585, landed: false, spread: 0 },
      { spawnT: 4.45, x: 0.505, y0: 0.265, y1: 0.312, landed: false, spread: 0 },
      { spawnT: 5.55, x: 0.602, y0: 0.505, y1: 0.565, landed: false, spread: 0 }
    ];
  }

  // Compute cover-fit transform for the 920x755 portrait inside canvas (w x h)
  function getPortraitRect(cw, ch) {
    const img = sprites.face;
    const iw = (img && img.naturalWidth) ? img.naturalWidth : 920;
    const ih = (img && img.naturalHeight) ? img.naturalHeight : 755;
    const scale = Math.max(cw / iw, ch / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = (cw - dw) * 0.5;
    // Focus slightly above center (0.36) so headband, full face, and neck stay framed cleanly
    const dy = (ch - dh) * 0.36;
    return { dx, dy, dw, dh };
  }

  // Helper: Draw clean hand anchored at fingertips (0.21, 0.09)
  // side = 'right' (viewer's right, unflipped) or 'left' (viewer's left, mirrored)
  function drawHand(ctx, rect, nx, ny, opts) {
    const img = sprites.hand;
    if (!img || !img.complete || !img.naturalWidth) return;
    const side = opts.side || 'right';
    const scale = (opts.scale || 0.39) * rect.dh / img.naturalHeight;
    const rot = opts.rot || 0;
    const alpha = opts.alpha !== undefined ? opts.alpha : 1;
    if (alpha <= 0.01) return;

    const px = rect.dx + nx * rect.dw;
    const py = rect.dy + ny * rect.dh;
    const drawW = img.naturalWidth * scale;
    const drawH = img.naturalHeight * scale;
    const anchorX = drawW * 0.22;
    const anchorY = drawH * 0.11;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(px, py);
    if (side === 'left') ctx.scale(-1, 1);
    ctx.rotate(rot);

    // Soft warm skin-contact drop shadow
    ctx.shadowColor = 'rgba(138, 92, 68, 0.16)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetX = side === 'left' ? -3 : 3;
    ctx.shadowOffsetY = 6;

    ctx.drawImage(img, -anchorX, -anchorY, drawW, drawH);
    ctx.restore();
  }

  // Helper: Draw glass serum dropper anchored at glass tip (0.93, 0.95)
  function drawDropper(ctx, rect, nx, ny, opts) {
    const img = sprites.dropper;
    if (!img || !img.complete || !img.naturalWidth) return;
    const mirror = Boolean(opts.mirror);
    const scale = (opts.scale || 0.36) * rect.dh / img.naturalHeight;
    const rot = opts.rot || 0;
    const alpha = opts.alpha !== undefined ? opts.alpha : 1;
    if (alpha <= 0.01) return;

    const px = rect.dx + nx * rect.dw;
    const py = rect.dy + ny * rect.dh;
    const drawW = img.naturalWidth * scale;
    const drawH = img.naturalHeight * scale;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(px, py);
    if (mirror) ctx.scale(-1, 1);
    ctx.rotate(rot);

    ctx.shadowColor = 'rgba(15, 23, 42, 0.14)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 5;

    ctx.drawImage(img, -drawW * 0.92, -drawH * 0.94, drawW, drawH);
    ctx.restore();
  }

  // Helper: Draw two-finger sunscreen hand anchored near wrist/bottom-center
  function drawSpfHand(ctx, rect, nx, ny, opts) {
    const img = sprites.handSpf;
    if (!img || !img.complete || !img.naturalWidth) return;
    const scale = (opts.scale || 0.44) * rect.dh / img.naturalHeight;
    const rot = opts.rot || 0;
    const alpha = opts.alpha !== undefined ? opts.alpha : 1;
    if (alpha <= 0.01) return;

    const px = rect.dx + nx * rect.dw;
    const py = rect.dy + ny * rect.dh;
    const drawW = img.naturalWidth * scale;
    const drawH = img.naturalHeight * scale;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(px, py);
    ctx.rotate(rot);

    ctx.shadowColor = 'rgba(138, 92, 68, 0.18)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 6;

    ctx.drawImage(img, -drawW * 0.5, -drawH * 0.55, drawW, drawH);
    ctx.restore();
  }

  // Draw eyes closed layer (exact pixel alignment over bare portrait)
  function drawEyesClosed(ctx, rect, opacity) {
    const img = sprites.eyesClosed;
    if (!img || !img.complete || opacity <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = clamp01(opacity);
    ctx.drawImage(
      img,
      rect.dx + 0.3391 * rect.dw,
      rect.dy + 0.3695 * rect.dh,
      0.3207 * rect.dw,
      0.0993 * rect.dh
    );
    ctx.restore();
  }

  // Subtle natural blink factor (0 = open, 1 = closed)
  function getNaturalBlink(t) {
    const period = 4.6;
    const m = t % period;
    if (m > 4.28 && m < 4.48) {
      const p = (m - 4.28) / 0.20;
      return Math.sin(p * Math.PI);
    }
    return 0;
  }

  // Soft radiant hydrated sheen over face & neck
  function drawDewyGlow(ctx, rect, intensity, tintRgb) {
    if (intensity <= 0.01) return;
    const rgb = tintRgb || '255, 250, 235';
    const spots = [
      { x: 0.39, y: 0.54, r: 0.085 },
      { x: 0.61, y: 0.54, r: 0.085 },
      { x: 0.50, y: 0.30, r: 0.090 },
      { x: 0.50, y: 0.51, r: 0.042 },
      { x: 0.50, y: 0.83, r: 0.080 }
    ];
    ctx.save();
    spots.forEach(s => {
      const cx = rect.dx + s.x * rect.dw;
      const cy = rect.dy + s.y * rect.dh;
      const rad = s.r * rect.dw;
      const g = ctx.createRadialGradient(cx, cy, rad * 0.05, cx, cy, rad);
      g.addColorStop(0, `rgba(${rgb}, ${(0.42 * intensity).toFixed(3)})`);
      g.addColorStop(0.6, `rgba(${rgb}, ${(0.16 * intensity).toFixed(3)})`);
      g.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  }

  /* =========================================================
     CHOREOGRAPHY 1: CLEANSER (pump)
     0-1.6s: Bare face -> 1.6-3.8s: Hands rise & eyes close ->
     3.8-5.5s: Airy white foam blooms -> 5.5s-60s+: Seamless rhythmic
     upward circular massage across cheeks, T-zone & jawline
     ========================================================= */
  function renderCleanser(ctx, rect, t) {
    const approach = smoothstep(1.4, 3.6, t);
    const foamGrow = smoothstep(3.2, 5.4, t);
    const eyesFade = smoothstep(2.2, 3.4, t);
    drawEyesClosed(ctx, rect, Math.max(eyesFade, getNaturalBlink(t)));

    // Continuous rhythmic massage phase (smooth forever!)
    const massagePhase = Math.max(0, t - 3.2);
    // Slow macro-cycle (14s): cheeks (0..8s) -> gentle upper cheeks/forehead (8..11s) -> jawline/cheeks (11..14s)
    const macro = (massagePhase % 14.0) / 14.0;
    const focusY = macro < 0.58 ? 0.560
      : macro < 0.78 ? lerp(0.560, 0.335, Math.sin(((macro - 0.58) / 0.20) * Math.PI))
      : lerp(0.560, 0.655, Math.sin(((macro - 0.78) / 0.22) * Math.PI));
    const focusSpread = macro < 0.58 ? 0.105
      : macro < 0.78 ? lerp(0.105, 0.058, Math.sin(((macro - 0.58) / 0.20) * Math.PI))
      : lerp(0.105, 0.072, Math.sin(((macro - 0.78) / 0.22) * Math.PI));

    // Smooth upward circular motion (omega = 2.6 rad/s ~ 1 full soothing circle every 2.4s)
    const ang = massagePhase * 2.6;
    const radiusX = 0.022 * smoothstep(3.0, 4.4, t);
    const radiusY = 0.025 * smoothstep(3.0, 4.4, t);

    // Left hand (viewer's left) circles counter-clockwise upward/outward; right mirrors clockwise
    const lx = lerp(0.24, 0.50 - focusSpread, approach) + Math.cos(ang) * radiusX;
    const ly = lerp(1.06, focusY, approach) + Math.sin(ang) * radiusY;
    const rx = lerp(0.76, 0.50 + focusSpread, approach) - Math.cos(ang) * radiusX;
    const ry = lerp(1.06, focusY, approach) + Math.sin(ang) * radiusY;

    // Draw rich creamy white cleanser foam on skin (underneath hands)
    if (foamGrow > 0.01) {
      ctx.save();
      foamPuffs.forEach(p => {
        const localGrow = smoothstep(p.delay * 0.9, p.delay * 0.9 + 1.0, foamGrow * 1.7);
        if (localGrow <= 0.01) return;
        const wobbleX = Math.sin(t * 2.1 + p.ph) * 0.004 * localGrow;
        const wobbleY = Math.cos(t * 1.9 + p.ph) * 0.004 * localGrow;
        const cx = rect.dx + (p.x + wobbleX) * rect.dw;
        const cy = rect.dy + (p.y + wobbleY) * rect.dh;
        const rad = p.r * rect.dw * (0.72 + 0.32 * localGrow);

        const g = ctx.createRadialGradient(cx - rad * 0.22, cy - rad * 0.22, rad * 0.1, cx, cy, rad);
        g.addColorStop(0, `rgba(255, 255, 255, ${(0.95 * localGrow).toFixed(3)})`);
        g.addColorStop(0.68, `rgba(244, 250, 252, ${(0.80 * localGrow).toFixed(3)})`);
        g.addColorStop(1, 'rgba(230, 244, 248, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.fill();

        // Crisp airy micro-bubble rim highlight
        ctx.strokeStyle = `rgba(215, 234, 242, ${(0.45 * localGrow).toFixed(3)})`;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(cx + rad * 0.28, cy - rad * 0.2, rad * 0.26, 0, Math.PI * 2);
        ctx.stroke();
      });

      // Dynamic foam trail right under both fingertips
      [
        { x: lx, y: ly },
        { x: rx, y: ry }
      ].forEach(pt => {
        const cx = rect.dx + pt.x * rect.dw;
        const cy = rect.dy + pt.y * rect.dh;
        const r = 0.036 * rect.dw * foamGrow;
        const g = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
        g.addColorStop(0, `rgba(255, 255, 255, ${(0.9 * foamGrow).toFixed(3)})`);
        g.addColorStop(0.65, `rgba(246, 252, 255, ${(0.55 * foamGrow).toFixed(3)})`);
        g.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    }

    // Draw both hands gliding smoothly in circular motion
    const tilt = Math.sin(ang) * 0.075;
    drawHand(ctx, rect, lx, ly, { side: 'left', scale: 0.39, rot: -0.06 + tilt, alpha: smoothstep(1.3, 2.0, t) });
    drawHand(ctx, rect, rx, ry, { side: 'right', scale: 0.39, rot: -0.06 + tilt, alpha: smoothstep(1.3, 2.0, t) });
  }

  /* =========================================================
     CHOREOGRAPHY 2: SERUM (dropper)
     0-1.2s: Bare face -> 1.2-6.5s: Glass dropper glides in, releases
     glistening golden droplets onto cheeks & forehead -> 6.5s-60s+:
     Both hands glide in to gently press & pat serum into luminous glow
     ========================================================= */
  function renderSerum(ctx, rect, t) {
    const glowStrength = smoothstep(6.0, 12.0, t);
    const eyesAmt = Math.max(getNaturalBlink(t), smoothstep(7.2, 8.8, t) * 0.85);
    drawEyesClosed(ctx, rect, eyesAmt);
    drawDewyGlow(ctx, rect, glowStrength * 0.95, '255, 240, 200');

    // Phase A (1.2s - 6.6s): Glass dropper hovering cleanly & dropping serum
    if (t >= 1.0 && t <= 7.0) {
      let dx = 0.15, dy = 0.45, drot = 0.0, dAlpha = 0, mirror = false;
      if (t < 2.2) {
        const p = easeOutCubic((t - 1.0) / 1.2);
        dx = lerp(0.12, 0.398, p);
        dy = lerp(0.36, 0.505, p);
        drot = lerp(-0.18, 0.04, p);
        dAlpha = smoothstep(1.0, 1.5, t);
      } else if (t < 3.6) {
        // Hold over left cheek releasing 2 drops with tiny squeeze pulse
        const squeeze = Math.sin((t - 2.2) * Math.PI * 2.2) * 0.008;
        dx = 0.395 - squeeze * 0.5;
        dy = 0.505 + squeeze;
        drot = 0.04 + squeeze * 3;
        dAlpha = 1;
      } else if (t < 4.9) {
        // Glide smoothly up to forehead
        const p = easeInOutSine((t - 3.6) / 0.85);
        dx = lerp(0.395, 0.505, p);
        dy = lerp(0.505, 0.265, p);
        drot = lerp(0.04, -0.06, p);
        dAlpha = 1;
      } else if (t < 6.0) {
        // Glide across to right cheek
        const p = easeInOutSine((t - 4.9) / 0.75);
        dx = lerp(0.505, 0.602, p);
        dy = lerp(0.265, 0.505, p);
        drot = lerp(-0.06, 0.08, p);
        dAlpha = 1;
      } else {
        // Exit smoothly to left
        const p = easeInOutSine((t - 6.0) / 0.9);
        dx = lerp(0.602, 0.08, p);
        dy = lerp(0.505, 0.34, p);
        drot = lerp(0.08, -0.25, p);
        dAlpha = 1 - p;
      }
      drawDropper(ctx, rect, dx, dy, { scale: 0.34, rot: drot, alpha: dAlpha, mirror });
    }

    // Animate golden serum droplets falling & gently absorbing on skin
    ctx.save();
    serumDrops.forEach(d => {
      if (t < d.spawnT) return;
      const dt = t - d.spawnT;
      const fallDur = 0.55;
      const absorbFade = 1 - smoothstep(7.5, 13.5, t);
      if (absorbFade <= 0.01) return;

      if (dt < fallDur) {
        const p = dt / fallDur;
        const y = lerp(d.y0, d.y1, p * p);
        const cx = rect.dx + d.x * rect.dw;
        const cy = rect.dy + y * rect.dh;
        const rx = 0.0075 * rect.dw;
        const ry = 0.013 * rect.dw;

        ctx.beginPath();
        ctx.moveTo(cx, cy - ry * 1.45);
        ctx.bezierCurveTo(cx + rx * 1.2, cy - ry * 0.2, cx + rx, cy + ry, cx, cy + ry);
        ctx.bezierCurveTo(cx - rx, cy + ry, cx - rx * 1.2, cy - ry * 0.2, cx, cy - ry * 1.45);
        const g = ctx.createRadialGradient(cx - rx * 0.3, cy, 1, cx, cy, ry * 1.3);
        g.addColorStop(0, 'rgba(255, 248, 214, 0.96)');
        g.addColorStop(0.55, 'rgba(245, 208, 120, 0.90)');
        g.addColorStop(1, 'rgba(217, 165, 65, 0.78)');
        ctx.fillStyle = g;
        ctx.fill();
        ctx.strokeStyle = 'rgba(180, 128, 44, 0.55)';
        ctx.lineWidth = 0.9;
        ctx.stroke();
      } else {
        // Resting glistening serum bead slowly spreading as hands pat it in
        const restT = dt - fallDur;
        const spread = 1 + Math.min(2.2, restT * 0.22);
        const cx = rect.dx + d.x * rect.dw;
        const cy = rect.dy + (d.y1 + Math.min(0.018, restT * 0.006)) * rect.dh;
        const rad = 0.011 * rect.dw * spread;
        const g = ctx.createRadialGradient(cx - rad * 0.2, cy - rad * 0.2, 1, cx, cy, rad);
        g.addColorStop(0, `rgba(255, 249, 224, ${(0.88 * absorbFade).toFixed(3)})`);
        g.addColorStop(0.6, `rgba(245, 212, 130, ${(0.52 * absorbFade).toFixed(3)})`);
        g.addColorStop(1, 'rgba(245, 212, 130, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    ctx.restore();

    // Phase B (6.2s+): Both hands glide in to gently press & pat serum into cheeks, forehead & neck
    if (t >= 6.0) {
      const enter = smoothstep(6.0, 7.6, t);
      const pt = Math.max(0, t - 7.4);
      // 12-second smooth zone cycle: cheeks -> forehead -> lower cheeks/neck
      const cycle = (pt % 12.0) / 12.0;
      let targetY = 0.565, spreadX = 0.105;
      if (cycle > 0.48 && cycle < 0.72) {
        const u = Math.sin(((cycle - 0.48) / 0.24) * Math.PI);
        targetY = lerp(0.565, 0.315, u);
        spreadX = lerp(0.105, 0.055, u);
      } else if (cycle >= 0.72) {
        const u = Math.sin(((cycle - 0.72) / 0.28) * Math.PI);
        targetY = lerp(0.565, 0.800, u);
        spreadX = lerp(0.105, 0.068, u);
      }

      // Gentle rhythmic patting bounce (inward press + soft lift)
      const pat = Math.abs(Math.sin(pt * 3.1));
      const patOffset = pat * 0.014;
      const lx = lerp(0.22, 0.50 - spreadX, enter) - patOffset * 0.7;
      const ly = lerp(1.08, targetY, enter) + patOffset;
      const rx = lerp(0.78, 0.50 + spreadX, enter) + patOffset * 0.7;
      const ry = lerp(1.08, targetY, enter) + patOffset;

      drawHand(ctx, rect, lx, ly, { side: 'left', scale: 0.38, rot: -0.05 - pat * 0.04, alpha: enter });
      drawHand(ctx, rect, rx, ry, { side: 'right', scale: 0.38, rot: -0.05 - pat * 0.04, alpha: enter });
    }
  }

  /* =========================================================
     CHOREOGRAPHY 3: MOISTURIZER (jar)
     0-1.4s: Bare face -> 1.4-3.8s: Silky cream dabs appear & hands rise ->
     3.8s-60s+: Slow luxurious upward lifting sweeps along jawline,
     cheeks, forehead & neck, leaving soft porcelain hydration sheen
     ========================================================= */
  function renderMoisturizer(ctx, rect, t) {
    const approach = smoothstep(1.6, 3.6, t);
    const blendProgress = smoothstep(4.2, 12.5, t);
    const eyesFade = smoothstep(2.6, 4.0, t) * 0.92;
    drawEyesClosed(ctx, rect, Math.max(eyesFade, getNaturalBlink(t)));

    // Soft hydrated porcelain sheen grows as cream blends in
    drawDewyGlow(ctx, rect, blendProgress * 0.9, '255, 255, 255');

    // Silky white moisturizing cream dabs that appear then smoothly blend sheer
    ctx.save();
    creamMarks.forEach(m => {
      if (t < m.born) return;
      const appear = smoothstep(m.born, m.born + 0.65, t);
      const melt = 1 - smoothstep(4.6, 13.0, t) * 0.82;
      const alpha = appear * melt;
      if (alpha <= 0.01) return;

      const spread = 1 + smoothstep(4.4, 13.0, t) * 0.95;
      const cx = rect.dx + m.x * rect.dw;
      const cy = rect.dy + m.y * rect.dh;
      const rx = m.rx * rect.dw * spread;
      const ry = m.ry * rect.dh * spread;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(m.rot);
      const g = ctx.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx);
      g.addColorStop(0, `rgba(255, 255, 255, ${(0.90 * alpha).toFixed(3)})`);
      g.addColorStop(0.65, `rgba(252, 250, 248, ${(0.55 * alpha).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
    ctx.restore();

    // Slow sweeping upward-and-outward lifting glides (seamless 12s continuous loop)
    const gt = Math.max(0, t - 3.4);
    const phase = (gt % 12.0) / 12.0; // 0..1 continuous loop
    let targetX = 0.105, targetY = 0.56, rot = -0.05;

    if (phase < 0.45) {
      // Sweeping upward along jawline -> cheeks -> temples
      const u = phase / 0.45;
      const s = easeInOutSine(u < 0.72 ? u / 0.72 : 1 - (u - 0.72) / 0.28);
      targetX = lerp(0.075, 0.145, s);
      targetY = lerp(0.645, 0.495, s);
      rot = lerp(-0.12, 0.06, s);
    } else if (phase < 0.72) {
      // Forehead outward smoothing sweep
      const u = (phase - 0.45) / 0.27;
      const s = Math.sin(u * Math.PI);
      targetX = lerp(0.050, 0.135, u);
      targetY = lerp(0.560, 0.305, s);
      rot = lerp(-0.18, 0.08, u);
    } else {
      // Gentle upward neck barrier glide
      const u = (phase - 0.72) / 0.28;
      const s = Math.sin(u * Math.PI);
      targetX = lerp(0.075, 0.065, s);
      targetY = lerp(0.620, 0.835, s);
      rot = lerp(-0.08, -0.18, s);
    }

    const lx = lerp(0.22, 0.50 - targetX, approach);
    const ly = lerp(1.08, targetY, approach);
    const rx = lerp(0.78, 0.50 + targetX, approach);
    const ry = lerp(1.08, targetY, approach);

    drawHand(ctx, rect, lx, ly, { side: 'left', scale: 0.40, rot, alpha: smoothstep(1.5, 2.2, t) });
    drawHand(ctx, rect, rx, ry, { side: 'right', scale: 0.40, rot, alpha: smoothstep(1.5, 2.2, t) });
  }

  /* =========================================================
     CHOREOGRAPHY 4: SUNSCREEN (tube)
     0-1.1s: Bare face -> 1.1-4.6s: Two-finger SPF hand rises cleanly
     to show exact dose & dots appear across face + neck ->
     4.6s-60s+: Smooth even blending sweeps across cheeks, forehead & neck
     ========================================================= */
  function renderSunscreen(ctx, rect, t) {
    const eyesBlink = getNaturalBlink(t);
    drawEyesClosed(ctx, rect, eyesBlink);

    // Subtle warm sunlit protective sheen once blended
    const shieldGlow = smoothstep(6.0, 14.0, t);
    drawDewyGlow(ctx, rect, shieldGlow * 0.75, '255, 248, 232');

    // Neat white SPF dots appear across forehead, nose, cheeks & neck, then blend smoothly
    ctx.save();
    spfDots.forEach(d => {
      if (t < d.born) return;
      const appear = smoothstep(d.born, d.born + 0.35, t);
      const blendOut = 1 - smoothstep(5.4, 14.0, t) * 0.88;
      const alpha = appear * blendOut;
      if (alpha <= 0.01) return;

      const spread = 1 + smoothstep(5.2, 14.0, t) * 2.4;
      const cx = rect.dx + d.x * rect.dw;
      const cy = rect.dy + d.y * rect.dh;
      const rad = d.r * rect.dw * spread;

      const g = ctx.createRadialGradient(cx, cy, rad * 0.1, cx, cy, rad);
      g.addColorStop(0, `rgba(255, 255, 255, ${(0.95 * alpha).toFixed(3)})`);
      g.addColorStop(0.65, `rgba(255, 253, 248, ${(0.62 * alpha).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();

    // Phase A (1.0s - 4.9s): Dermatologist two-finger SPF hand presentation
    if (t >= 0.9 && t <= 5.0) {
      let sy = 1.15, sx = 0.29, srot = 0.12, salpha = 1;
      if (t < 2.2) {
        const p = easeOutCubic((t - 0.9) / 1.3);
        sy = lerp(1.18, 0.74, p);
        srot = lerp(0.22, 0.14, p);
        salpha = smoothstep(0.9, 1.4, t);
      } else if (t < 3.8) {
        // Gentle floating hold so user clearly sees the two-finger strips
        const bob = Math.sin((t - 2.2) * 3.0) * 0.012;
        sy = 0.74 + bob;
        srot = 0.14 + bob * 1.4;
      } else {
        const p = easeInOutSine((t - 3.8) / 1.1);
        sy = lerp(0.74, 1.22, p);
        srot = lerp(0.14, 0.26, p);
        salpha = 1 - p;
      }
      drawSpfHand(ctx, rect, sx, sy, { scale: 0.47, rot: srot, alpha: salpha });
    }

    // Phase B (4.6s+): Both clean hands sweep smoothly to coat cheeks, forehead, jawline & neck
    if (t >= 4.5) {
      const enter = smoothstep(4.5, 6.0, t);
      const bt = Math.max(0, t - 5.6);
      const cycle = (bt % 12.0) / 12.0;

      let sx = 0.105, sy = 0.56, rot = -0.05;
      if (cycle < 0.36) {
        // Broad even sweeps across cheeks & nose bridge
        const u = cycle / 0.36;
        const w = Math.sin(u * Math.PI * 2);
        sx = 0.098 + w * 0.032;
        sy = 0.555 + Math.cos(u * Math.PI * 2) * 0.024;
        rot = -0.04 + w * 0.08;
      } else if (cycle < 0.68) {
        // Forehead horizontal blend
        const u = (cycle - 0.36) / 0.32;
        const arc = Math.sin(u * Math.PI);
        sx = lerp(0.055, 0.140, u);
        sy = lerp(0.555, 0.295, arc);
        rot = lerp(-0.15, 0.06, u);
      } else {
        // Full jawline & neck UV shield sweep
        const u = (cycle - 0.68) / 0.32;
        const arc = Math.sin(u * Math.PI);
        sx = lerp(0.095, 0.062, arc);
        sy = lerp(0.580, 0.835, arc);
        rot = lerp(-0.06, -0.16, arc);
      }

      const lx = lerp(0.20, 0.50 - sx, enter);
      const ly = lerp(1.08, sy, enter);
      const rx = lerp(0.80, 0.50 + sx, enter);
      const ry = lerp(1.08, sy, enter);

      drawHand(ctx, rect, lx, ly, { side: 'left', scale: 0.39, rot, alpha: enter });
      drawHand(ctx, rect, rx, ry, { side: 'right', scale: 0.39, rot, alpha: enter });
    }
  }

  /* =========================================================
     MAIN 60 FPS RENDER LOOP
     ========================================================= */
  function drawFrame(now) {
    const canvas = document.getElementById('ritualAnimCanvas');
    if (!canvas) { rafId = null; return; }

    if (!startTime) startTime = now;
    const t = (now - startTime) / 1000;
    lastTime = now;

    const stage = canvas.parentElement;
    const cw = stage ? stage.clientWidth : 340;
    const ch = stage ? stage.clientHeight : 300;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const targetW = Math.max(1, Math.round(cw * dpr));
    const targetH = Math.max(1, Math.round(ch * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);

    // Clean pastel mint-white backdrop matching portrait edges
    ctx.fillStyle = '#EFF9F6';
    ctx.fillRect(0, 0, cw, ch);

    const baseRect = getPortraitRect(cw, ch);

    // Subtle living breathing zoom & micro-float (~0.7% organic motion)
    const breath = 1 + Math.sin(t * 1.15) * 0.007;
    const swayY = Math.sin(t * 1.15 - 0.4) * 1.6;
    const rect = {
      dx: cw * 0.5 + (baseRect.dx - cw * 0.5) * breath,
      dy: ch * 0.5 + (baseRect.dy - ch * 0.5) * breath + swayY,
      dw: baseRect.dw * breath,
      dh: baseRect.dh * breath
    };

    // 1. Draw bare-face high-detail portrait base
    if (sprites.face && sprites.face.complete && sprites.face.naturalWidth) {
      ctx.drawImage(sprites.face, rect.dx, rect.dy, rect.dw, rect.dh);
    }

    // 2. Render active product-specific choreography (eyes, product layers, animated hands/tools)
    if (activeMode === 'pump') renderCleanser(ctx, rect, t);
    else if (activeMode === 'dropper') renderSerum(ctx, rect, t);
    else if (activeMode === 'jar') renderMoisturizer(ctx, rect, t);
    else renderSunscreen(ctx, rect, t);

    ctx.restore();
    rafId = requestAnimationFrame(drawFrame);
  }

  window.RitualAnimator = {
    start(shape) {
      this.stop();
      activeMode = shape || 'pump';
      startTime = 0;
      lastTime = 0;
      isApplying = false;
      resetPools();
      rafId = requestAnimationFrame(drawFrame);
    },
    setApplying(flag) {
      isApplying = Boolean(flag);
    },
    stop() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    }
  };
})();
