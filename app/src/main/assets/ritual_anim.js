/* =========================================================
   LUMIÈRE V9 — PRECISION 60 FPS SKINCARE ANIMATION ENGINE
   - Still bare-face open-eyes portrait until user slides to apply
   - Full hands + forearms extending cleanly past bottom edge
   - Clean non-blinking closed eyelids once eyes close
   - Exact step choreography for Cleanser, Serum, Moisturizer & Sunscreen
   ========================================================= */
(function () {
  'use strict';

  const SPRITE_SOURCES = {
    face: 'illustrations/cleanser_clean.jpg',
    eyesClosed: 'sprites/eyes_closed.png',
    armHand: 'sprites/arm_hand.png',
    armDropper: 'sprites/arm_dropper.png'
  };

  const sprites = {};

  function preloadSprites() {
    Object.keys(SPRITE_SOURCES).forEach(k => {
      const img = new Image();
      img.src = SPRITE_SOURCES[k];
      sprites[k] = img;
    });
  }
  preloadSprites();

  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function smoothstep(e0, e1, x) {
    const t = clamp01((x - e0) / (e1 - e0));
    return t * t * (3 - 2 * t);
  }
  function easeOutCubic(t) { t = clamp01(t); return 1 - Math.pow(1 - t, 3); }
  function easeInOutSine(t) { t = clamp01(t); return -(Math.cos(Math.PI * t) - 1) / 2; }
  function lerp(a, b, t) { return a + (b - a) * t; }

  let rafId = null;
  let activeMode = 'pump'; // 'pump' | 'dropper' | 'jar' | 'tube'
  let startTime = 0;
  let isApplying = false;

  // Foam puffs for Cleanser (spawn dynamically as hands rub each zone!)
  let cleanserFoam = [];

  // Serum droplets (spawn dynamically from dropper tip over left cheek, right cheek, forehead)
  let serumDrops = [];

  // Spots for Moisturizer & Sunscreen (appear when fingertips tap each spot; fade as hands spread)
  let applySpots = [];

  function initPools(mode) {
    cleanserFoam = [
      // Cheeks (born around t = 3.2..4.6s when hands rub cheeks first)
      { x: 0.382, y: 0.542, r: 0.024, ph: 0.1, born: 3.1 },
      { x: 0.406, y: 0.562, r: 0.028, ph: 1.2, born: 3.3 },
      { x: 0.372, y: 0.576, r: 0.022, ph: 2.3, born: 3.5 },
      { x: 0.414, y: 0.530, r: 0.019, ph: 3.1, born: 3.7 },
      { x: 0.618, y: 0.542, r: 0.024, ph: 0.6, born: 3.1 },
      { x: 0.594, y: 0.562, r: 0.028, ph: 1.7, born: 3.3 },
      { x: 0.628, y: 0.576, r: 0.022, ph: 2.8, born: 3.5 },
      { x: 0.586, y: 0.530, r: 0.019, ph: 3.6, born: 3.7 },
      // Forehead (born around t = 5.4..6.4s when hands shift to forehead)
      { x: 0.455, y: 0.305, r: 0.021, ph: 0.8, born: 5.3 },
      { x: 0.500, y: 0.292, r: 0.024, ph: 1.9, born: 5.5 },
      { x: 0.545, y: 0.305, r: 0.021, ph: 2.9, born: 5.7 },
      // Nose & Chin (born around t = 7.0..7.8s when hands rub nose & chin)
      { x: 0.500, y: 0.500, r: 0.014, ph: 1.4, born: 6.9 },
      { x: 0.500, y: 0.692, r: 0.019, ph: 2.5, born: 7.3 }
    ];

    serumDrops = [
      { spawnT: 2.25, x: 0.395, y0: 0.495, y1: 0.558, spread: 0 },
      { spawnT: 3.10, x: 0.382, y0: 0.512, y1: 0.582, spread: 0 },
      { spawnT: 4.35, x: 0.605, y0: 0.495, y1: 0.558, spread: 0 },
      { spawnT: 5.20, x: 0.618, y0: 0.512, y1: 0.582, spread: 0 },
      { spawnT: 6.45, x: 0.500, y0: 0.255, y1: 0.305, spread: 0 }
    ];

    // Spots tapped onto face & neck during Moisturizer (jar) and Sunscreen (tube)
    const isSpf = mode === 'tube';
    applySpots = [
      { x: 0.450, y: 0.292, tapT: 2.45, rx: isSpf ? 0.013 : 0.022, ry: isSpf ? 0.011 : 0.015, rot: 0.0 },
      { x: 0.550, y: 0.292, tapT: 2.95, rx: isSpf ? 0.013 : 0.022, ry: isSpf ? 0.011 : 0.015, rot: 0.0 },
      { x: 0.392, y: 0.552, tapT: 3.55, rx: isSpf ? 0.014 : 0.028, ry: isSpf ? 0.012 : 0.017, rot: -0.35 },
      { x: 0.608, y: 0.552, tapT: 4.10, rx: isSpf ? 0.014 : 0.028, ry: isSpf ? 0.012 : 0.017, rot: 0.35 },
      { x: 0.500, y: 0.502, tapT: 4.65, rx: isSpf ? 0.011 : 0.013, ry: isSpf ? 0.014 : 0.018, rot: 0.0 },
      { x: 0.500, y: 0.692, tapT: 5.15, rx: isSpf ? 0.012 : 0.020, ry: isSpf ? 0.010 : 0.013, rot: 0.0 },
      { x: 0.470, y: 0.825, tapT: 5.60, rx: isSpf ? 0.012 : 0.022, ry: isSpf ? 0.010 : 0.013, rot: -0.25 },
      { x: 0.530, y: 0.825, tapT: 5.95, rx: isSpf ? 0.012 : 0.022, ry: isSpf ? 0.010 : 0.013, rot: 0.25 }
    ];
  }

  function getPortraitRect(cw, ch) {
    const img = sprites.face;
    const iw = (img && img.naturalWidth) ? img.naturalWidth : 920;
    const ih = (img && img.naturalHeight) ? img.naturalHeight : 755;
    const scale = Math.max(cw / iw, ch / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = (cw - dw) * 0.5;
    const dy = (ch - dh) * 0.36;
    return { dx, dy, dw, dh };
  }

  /* =========================================================
     FULL HAND + FOREARM DRAWER (EXTENDS TO BOTTOM OF SCREEN)
     arm_hand.png is a right hand + forearm with fingertips near
     top-left (x ~ 0.24, y ~ 0.03) and forearm bottom near y ~ 0.99.
     ========================================================= */
  function drawForearmHand(ctx, rect, ch, nx, ny, opts) {
    const img = sprites.armHand;
    if (!img || !img.complete || !img.naturalWidth) return;
    const side = opts.side || 'right'; // 'right' = viewer's right, 'left' = viewer's left (mirrored)
    const scale = (opts.scale || 0.54) * rect.dh / img.naturalHeight;
    const rot = opts.rot || 0;
    const alpha = opts.alpha !== undefined ? opts.alpha : 1;
    if (alpha <= 0.01) return;

    const tipX = rect.dx + nx * rect.dw;
    const tipY = rect.dy + ny * rect.dh;
    const drawW = img.naturalWidth * scale;
    const drawH = img.naturalHeight * scale;

    // Fingertip contact point in local sprite coords (top-left area of fingers)
    const tipLocalX = drawW * 0.24;
    const tipLocalY = drawH * 0.04;

    ctx.save();
    ctx.globalAlpha = clamp01(alpha);
    ctx.translate(tipX, tipY);
    if (side === 'left') ctx.scale(-1, 1);
    ctx.rotate(rot);

    ctx.shadowColor = 'rgba(138, 92, 68, 0.14)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetX = side === 'left' ? -2 : 2;
    ctx.shadowOffsetY = 4;

    ctx.drawImage(img, -tipLocalX, -tipLocalY, drawW, drawH);
    ctx.restore();
  }

  /* =========================================================
     FULL HAND + FOREARM HOLDING DROPPER DRAWER
     arm_dropper.png has glass dropper tip near bottom-right (x ~ 0.90, y ~ 0.52)
     and forearm extending down toward bottom-left.
     ========================================================= */
  function drawDropperArm(ctx, rect, nx, ny, opts) {
    const img = sprites.armDropper;
    if (!img || !img.complete || !img.naturalWidth) return;
    const mirror = Boolean(opts.mirror);
    const scale = (opts.scale || 0.54) * rect.dh / img.naturalHeight;
    const rot = opts.rot || 0;
    const alpha = opts.alpha !== undefined ? opts.alpha : 1;
    if (alpha <= 0.01) return;

    const tipX = rect.dx + nx * rect.dw;
    const tipY = rect.dy + ny * rect.dh;
    const drawW = img.naturalWidth * scale;
    const drawH = img.naturalHeight * scale;

    // Anchor at the serum dropper glass nozzle tip
    const nozzleLocalX = drawW * 0.90;
    const nozzleLocalY = drawH * 0.52;

    ctx.save();
    ctx.globalAlpha = clamp01(alpha);
    ctx.translate(tipX, tipY);
    if (mirror) ctx.scale(-1, 1);
    ctx.rotate(rot);

    ctx.shadowColor = 'rgba(15, 23, 42, 0.14)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 5;

    ctx.drawImage(img, -nozzleLocalX, -nozzleLocalY, drawW, drawH);
    ctx.restore();
  }

  /* =========================================================
     CLOSED EYELIDS OVERLAY (LOCKED SOLID ONCE CLOSED — NO BLINK BLEED)
     ========================================================= */
  function drawClosedEyes(ctx, rect, closedAlpha) {
    const img = sprites.eyesClosed;
    if (!img || !img.complete || closedAlpha <= 0.01) return;
    const a = clamp01(closedAlpha);
    ctx.save();
    // Draw twice at full opacity once closed so open eyes underneath are completely covered
    const passes = a > 0.85 ? 2 : 1;
    for (let i = 0; i < passes; i++) {
      ctx.globalAlpha = a;
      ctx.drawImage(
        img,
        rect.dx + 0.3391 * rect.dw,
        rect.dy + 0.3695 * rect.dh,
        0.3207 * rect.dw,
        0.0993 * rect.dh
      );
    }
    ctx.restore();
  }

  function drawFoamLayers(ctx, rect, t) {
    ctx.save();
    cleanserFoam.forEach(p => {
      if (t < p.born) return;
      const grow = easeOutCubic(smoothstep(p.born, p.born + 0.75, t));
      if (grow <= 0.01) return;

      const cx = rect.dx + (p.x + Math.sin(t * 2.0 + p.ph) * 0.003 * grow) * rect.dw;
      const cy = rect.dy + (p.y + Math.cos(t * 1.8 + p.ph) * 0.003 * grow) * rect.dh;
      const rad = p.r * rect.dw * (0.25 + 0.80 * grow);

      const g = ctx.createRadialGradient(cx - rad * 0.2, cy - rad * 0.2, rad * 0.08, cx, cy, rad);
      g.addColorStop(0, `rgba(255, 255, 255, ${(0.95 * grow).toFixed(3)})`);
      g.addColorStop(0.65, `rgba(245, 251, 254, ${(0.78 * grow).toFixed(3)})`);
      g.addColorStop(1, 'rgba(232, 245, 250, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  }

  /* =========================================================
     STEP 1: CLEANSER ('pump')
     0.0 - 1.2s : Hands enter from bottom toward cheeks
     1.2 - 4.8s : Rubs cheeks -> creamy foam builds on cheeks & eyes close
     4.8 - 6.8s : Shifts hands to forehead -> rubs & foam builds on forehead
     6.8 - 8.4s : Shifts hands to nose & chin -> rubs & foam builds
     8.4s - 60s : Continuous smooth loop: Cheeks -> Nose -> Forehead -> Chin -> Cheeks
     ========================================================= */
  function renderCleanser(ctx, rect, ch, t) {
    // Eyes close smoothly during cheek cleansing and stay closed (no open-eye blink!)
    const closedEyes = smoothstep(2.4, 3.5, t);
    drawClosedEyes(ctx, rect, closedEyes);
    drawFoamLayers(ctx, rect, t);

    let lx = 0.22, ly = 1.16, rx = 0.78, ry = 1.16, rot = 0, handAlpha = 0;

    if (t < 1.2) {
      // Approaching face from bottom
      const p = easeOutCubic(t / 1.2);
      lx = lerp(0.22, 0.395, p);
      ly = lerp(1.16, 0.565, p);
      rx = lerp(0.78, 0.605, p);
      ry = lerp(1.16, 0.565, p);
      rot = lerp(0.10, -0.05, p);
      handAlpha = smoothstep(0.0, 0.35, t);
    } else if (t < 4.8) {
      // Rubbing cheeks with circular motion as foam appears
      const u = t - 1.2;
      const rubX = Math.sin(u * 4.4) * 0.022;
      const rubY = Math.cos(u * 4.4) * 0.018;
      lx = 0.395 + rubX;
      ly = 0.565 + rubY;
      rx = 0.605 - rubX;
      ry = 0.565 + rubY;
      rot = -0.05 + rubX * 2.2;
      handAlpha = 1;
    } else if (t < 6.8) {
      // Shift smoothly to forehead and rub to build forehead foam
      const moveP = easeInOutSine(smoothstep(4.8, 5.4, t));
      const u = Math.max(0, t - 5.4);
      const rubX = Math.sin(u * 4.6) * 0.024;
      const rubY = Math.cos(u * 4.6) * 0.012;
      lx = lerp(0.395, 0.455, moveP) + rubX * moveP;
      ly = lerp(0.565, 0.315, moveP) + rubY * moveP;
      rx = lerp(0.605, 0.545, moveP) - rubX * moveP;
      ry = lerp(0.565, 0.315, moveP) + rubY * moveP;
      rot = -0.06 + rubX * 1.8;
      handAlpha = 1;
    } else if (t < 8.4) {
      // Rub nose & chin area cleanly
      const u = t - 6.8;
      const sweep = Math.sin(u * 3.8);
      lx = lerp(0.455, 0.455, 1) + sweep * 0.025;
      ly = lerp(0.315, 0.555, easeInOutSine(smoothstep(6.8, 7.5, t))) + Math.abs(Math.cos(u * 3.8)) * 0.02;
      rx = lerp(0.545, 0.545, 1) - sweep * 0.025;
      ry = lerp(0.315, 0.555, easeInOutSine(smoothstep(6.8, 7.5, t))) + Math.abs(Math.cos(u * 3.8)) * 0.02;
      rot = -0.05 + sweep * 0.08;
      handAlpha = 1;
    } else {
      // Continuous cycle: Cheeks -> Nose -> Forehead -> Chin -> Cheeks (repeats until timer ends)
      const loopDur = 8.0;
      const p = ((t - 8.4) % loopDur) / loopDur;
      let baseX = 0.095, baseY = 0.565;

      if (p < 0.25) {
        // 1. Cheeks
        const k = p / 0.25;
        baseX = lerp(0.092, 0.112, Math.sin(k * Math.PI));
        baseY = lerp(0.565, 0.545, Math.sin(k * Math.PI));
      } else if (p < 0.50) {
        // 2. Cheeks -> Nose
        const k = easeInOutSine((p - 0.25) / 0.25);
        baseX = lerp(0.100, 0.048, k);
        baseY = lerp(0.555, 0.495, k);
      } else if (p < 0.75) {
        // 3. Nose -> Forehead
        const k = easeInOutSine((p - 0.50) / 0.25);
        baseX = lerp(0.048, 0.058, k);
        baseY = lerp(0.495, 0.310, k);
      } else {
        // 4. Forehead -> Chin -> back to Cheeks
        const k = easeInOutSine((p - 0.75) / 0.25);
        const chinDip = Math.sin(k * Math.PI) * 0.13;
        baseX = lerp(0.058, 0.100, k);
        baseY = lerp(0.310, 0.555, k) + chinDip;
      }

      const rubA = Math.sin(t * 5.2) * 0.015;
      const rubB = Math.cos(t * 5.2) * 0.013;
      lx = 0.50 - baseX + rubA;
      ly = baseY + rubB;
      rx = 0.50 + baseX - rubA;
      ry = baseY + rubB;
      rot = -0.05 + rubA * 2.5;
      handAlpha = 1;
    }

    drawForearmHand(ctx, rect, ch, lx, ly, { side: 'left', scale: 0.53, rot, alpha: handAlpha });
    drawForearmHand(ctx, rect, ch, rx, ry, { side: 'right', scale: 0.53, rot, alpha: handAlpha });
  }

  /* =========================================================
     STEP 2: SERUM ('dropper')
     0.0 - 7.4s : One hand + forearm holding dropper enters, puts serum
     on left cheek, right cheek, and forehead, then exits frame
     7.4s - 60s : Both hands + forearms enter & gently PAT fingertips
     across cheeks, nose, chin & forehead (not rubbing) until timer ends
     ========================================================= */
  function renderSerum(ctx, rect, ch, t) {
    // Eyes stay open during dropper & gentle patting; no blink bleed
    const patStart = 7.6;
    const patActive = t >= patStart;

    // Subtle luminous glow builds as serum is patted in
    if (patActive) {
      const gAmt = smoothstep(patStart, patStart + 8.0, t) * 0.35;
      ctx.save();
      [
        { x: 0.39, y: 0.55, r: 0.075 },
        { x: 0.61, y: 0.55, r: 0.075 },
        { x: 0.50, y: 0.31, r: 0.075 }
      ].forEach(z => {
        const cx = rect.dx + z.x * rect.dw;
        const cy = rect.dy + z.y * rect.dh;
        const rad = z.r * rect.dw;
        const gr = ctx.createRadialGradient(cx, cy, rad * 0.05, cx, cy, rad);
        gr.addColorStop(0, `rgba(255, 244, 210, ${gAmt.toFixed(3)})`);
        gr.addColorStop(1, 'rgba(255, 244, 210, 0)');
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    }

    // Phase 1: Single hand holding dropper applies drops to cheeks & forehead, then exits
    if (t < 7.8) {
      let dx = 0.25, dy = 1.18, drot = 0.12, dAlpha = 0;
      if (t < 1.1) {
        const p = easeOutCubic(t / 1.1);
        dx = lerp(0.25, 0.395, p);
        dy = lerp(1.18, 0.495, p);
        drot = lerp(0.18, 0.02, p);
        dAlpha = smoothstep(0.0, 0.3, t);
      } else if (t < 3.65) {
        // Left cheek drops
        const pulse = Math.sin((t - 1.1) * Math.PI * 1.6) * 0.008;
        dx = 0.392;
        dy = 0.495 + pulse;
        drot = 0.02 + pulse * 3;
        dAlpha = 1;
      } else if (t < 5.75) {
        // Glide to right cheek & drop
        const p = easeInOutSine(smoothstep(3.65, 4.25, t));
        const pulse = t >= 4.25 ? Math.sin((t - 4.25) * Math.PI * 1.8) * 0.008 : 0;
        dx = lerp(0.392, 0.610, p);
        dy = lerp(0.495, 0.495, p) + pulse;
        drot = lerp(0.02, 0.05, p) + pulse * 3;
        dAlpha = 1;
      } else if (t < 6.85) {
        // Glide to forehead & drop
        const p = easeInOutSine(smoothstep(5.75, 6.25, t));
        dx = lerp(0.610, 0.500, p);
        dy = lerp(0.495, 0.255, p);
        drot = lerp(0.05, -0.05, p);
        dAlpha = 1;
      } else {
        // Move dropper hand out of frame cleanly
        const p = easeInOutSine((t - 6.85) / 0.95);
        dx = lerp(0.500, 0.22, p);
        dy = lerp(0.255, 1.18, p);
        drot = lerp(-0.05, 0.20, p);
        dAlpha = 1 - p;
      }
      drawDropperArm(ctx, rect, dx, dy, { scale: 0.53, rot: drot, alpha: dAlpha, mirror: false });
    }

    // Draw falling & gently settling golden serum drops
    ctx.save();
    serumDrops.forEach(d => {
      if (t < d.spawnT) return;
      const dt = t - d.spawnT;
      const fallDur = 0.5;
      const fadeOut = 1 - smoothstep(patStart + 1.0, patStart + 6.0, t);
      if (fadeOut <= 0.01) return;

      if (dt < fallDur) {
        const p = dt / fallDur;
        const y = lerp(d.y0, d.y1, p * p);
        const cx = rect.dx + d.x * rect.dw;
        const cy = rect.dy + y * rect.dh;
        const r = 0.0085 * rect.dw;
        const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, 1, cx, cy, r * 1.4);
        g.addColorStop(0, 'rgba(255, 250, 220, 0.96)');
        g.addColorStop(0.6, 'rgba(242, 202, 112, 0.90)');
        g.addColorStop(1, 'rgba(214, 158, 56, 0.75)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const settle = Math.min(2.2, 1 + (dt - fallDur) * 0.25);
        const cx = rect.dx + d.x * rect.dw;
        const cy = rect.dy + d.y1 * rect.dh;
        const r = 0.010 * rect.dw * settle;
        const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, r);
        g.addColorStop(0, `rgba(255, 248, 215, ${(0.85 * fadeOut).toFixed(3)})`);
        g.addColorStop(1, 'rgba(242, 202, 112, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    ctx.restore();

    // Phase 2: Both hands + forearms enter & gently PAT fingertips across cheeks, nose, chin & forehead
    if (t >= 7.1) {
      const enter = smoothstep(7.1, 8.2, t);
      const pt = Math.max(0, t - 8.0);

      // Cycle patting zones across cheeks -> forehead -> nose & chin (9.6s cycle)
      const zonePhase = ((pt % 9.6) / 9.6);
      let zoneX = 0.105, zoneY = 0.560;
      if (zonePhase < 0.35) {
        // Cheeks
        zoneX = 0.105;
        zoneY = 0.560;
      } else if (zonePhase < 0.65) {
        // Forehead
        const k = easeInOutSine(Math.sin(((zonePhase - 0.35) / 0.30) * Math.PI));
        zoneX = lerp(0.105, 0.055, k);
        zoneY = lerp(0.560, 0.310, k);
      } else {
        // Nose & Chin area
        const k = easeInOutSine(Math.sin(((zonePhase - 0.65) / 0.35) * Math.PI));
        zoneX = lerp(0.105, 0.048, k);
        zoneY = lerp(0.560, 0.665, k);
      }

      // Crisp, gentle fingertip tap rhythm (quick downward tap + soft lift, distinct from rubbing)
      const tapWave = Math.pow(Math.abs(Math.sin(pt * 4.2)), 2.2);
      const tapLift = (1 - tapWave) * 0.016; // lifts slightly between taps, taps onto skin
      const lx = lerp(0.20, 0.50 - zoneX, enter);
      const ly = lerp(1.16, zoneY - tapLift, enter);
      const rx = lerp(0.80, 0.50 + zoneX, enter);
      const ry = lerp(1.16, zoneY - tapLift, enter);
      const patRot = -0.05 - (1 - tapWave) * 0.05;

      drawForearmHand(ctx, rect, ch, lx, ly, { side: 'left', scale: 0.52, rot: patRot, alpha: enter });
      drawForearmHand(ctx, rect, ch, rx, ry, { side: 'right', scale: 0.52, rot: patRot, alpha: enter });
    }
  }

  /* =========================================================
     STEP 3 & 4: MOISTURIZER ('jar') & SUNSCREEN ('tube')
     0.0 - 1.3s : Hand + forearm enters with product on fingertips
     1.3 - 6.3s : Taps spots on forehead, cheeks, nose & chin;
                  each spot appears naturally when tapped
     6.3s - 60s : Both hands spread along Cheeks -> Nose -> Forehead ->
                  Chin -> Cheeks (no foam!), spots fade as spread
     ========================================================= */
  function renderSpotThenSpread(ctx, rect, ch, t, isSpf) {
    const spreadStart = 6.3;
    const isSpreading = t >= spreadStart;
    const spreadProgress = smoothstep(spreadStart, spreadStart + 8.0, t);

    // Eyes close softly once spreading begins; stay solid (no blink bleed)
    const closedEyes = isSpreading ? smoothstep(spreadStart, spreadStart + 1.1, t) * 0.95 : 0;
    drawClosedEyes(ctx, rect, closedEyes);

    // Subtle hydrated / UV-protected radiance as product spreads
    if (spreadProgress > 0.01) {
      const tint = isSpf ? '255, 249, 232' : '255, 255, 255';
      ctx.save();
      [
        { x: 0.39, y: 0.55, r: 0.08 },
        { x: 0.61, y: 0.55, r: 0.08 },
        { x: 0.50, y: 0.30, r: 0.085 },
        { x: 0.50, y: 0.82, r: 0.075 }
      ].forEach(z => {
        const cx = rect.dx + z.x * rect.dw;
        const cy = rect.dy + z.y * rect.dh;
        const rad = z.r * rect.dw;
        const gr = ctx.createRadialGradient(cx, cy, rad * 0.05, cx, cy, rad);
        gr.addColorStop(0, `rgba(${tint}, ${(0.34 * spreadProgress).toFixed(3)})`);
        gr.addColorStop(1, `rgba(${tint}, 0)`);
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    }

    // Draw product spots on face & neck (appear at tapT, fade smoothly as spreadProgress increases)
    ctx.save();
    applySpots.forEach(s => {
      if (t < s.tapT) return;
      const popIn = easeOutCubic(smoothstep(s.tapT, s.tapT + 0.25, t));
      const fadeOut = 1 - spreadProgress * 0.88;
      const alpha = popIn * fadeOut;
      if (alpha <= 0.01) return;

      const expand = 1 + spreadProgress * 1.4;
      const cx = rect.dx + s.x * rect.dw;
      const cy = rect.dy + s.y * rect.dh;
      const rx = s.rx * rect.dw * expand;
      const ry = s.ry * rect.dh * expand;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(s.rot);
      const gr = ctx.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx);
      gr.addColorStop(0, `rgba(255, 255, 255, ${(0.92 * alpha).toFixed(3)})`);
      gr.addColorStop(0.65, `rgba(250, 252, 255, ${(0.62 * alpha).toFixed(3)})`);
      gr.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
    ctx.restore();

    if (!isSpreading) {
      // Tapping phase (0..6.3s): Right hand + forearm taps each spot cleanly
      let hx = 0.78, hy = 1.16, hRot = 0.08, hAlpha = 0;
      if (t < 1.2) {
        const p = easeOutCubic(t / 1.2);
        const first = applySpots[0];
        hx = lerp(0.78, first.x, p);
        hy = lerp(1.16, first.y, p);
        hRot = lerp(0.12, -0.05, p);
        hAlpha = smoothstep(0.0, 0.3, t);
      } else {
        // Interpolate smoothly across tapped spots
        const segDur = (spreadStart - 1.2) / applySpots.length;
        const idx = Math.min(applySpots.length - 1, Math.floor((t - 1.2) / segDur));
        const nextIdx = Math.min(applySpots.length - 1, idx + 1);
        const localT = ((t - 1.2) % segDur) / segDur;
        const movePart = easeInOutSine(smoothstep(0.0, 0.55, localT));
        const tapPart = Math.sin(smoothstep(0.50, 0.90, localT) * Math.PI);

        const a = applySpots[idx];
        const b = applySpots[nextIdx];
        hx = lerp(a.x, b.x, movePart);
        hy = lerp(a.y, b.y, movePart) + tapPart * 0.008;
        hRot = -0.06 + tapPart * 0.04;
        hAlpha = 1;
      }

      drawForearmHand(ctx, rect, ch, hx, hy, { side: 'right', scale: 0.53, rot: hRot, alpha: hAlpha });
    } else {
      // Spreading phase (6.3s..60s+): Both hands + forearms glide along Cheeks -> Nose -> Forehead -> Chin -> Cheeks
      const enter = smoothstep(spreadStart, spreadStart + 1.1, t);
      const loopDur = 8.0;
      const p = ((t - spreadStart) % loopDur) / loopDur;
      let baseX = 0.10, baseY = 0.56;

      if (p < 0.25) {
        const k = p / 0.25;
        baseX = lerp(0.095, 0.112, Math.sin(k * Math.PI));
        baseY = lerp(0.560, 0.540, Math.sin(k * Math.PI));
      } else if (p < 0.50) {
        const k = easeInOutSine((p - 0.25) / 0.25);
        baseX = lerp(0.102, 0.048, k);
        baseY = lerp(0.550, 0.495, k);
      } else if (p < 0.75) {
        const k = easeInOutSine((p - 0.50) / 0.25);
        baseX = lerp(0.048, 0.058, k);
        baseY = lerp(0.495, 0.305, k);
      } else {
        const k = easeInOutSine((p - 0.75) / 0.25);
        const chinDip = Math.sin(k * Math.PI) * 0.13;
        baseX = lerp(0.058, 0.102, k);
        baseY = lerp(0.305, 0.550, k) + chinDip;
      }

      const rubA = Math.sin(t * 4.6) * 0.016;
      const rubB = Math.cos(t * 4.6) * 0.012;
      const lx = lerp(0.22, 0.50 - baseX + rubA, enter);
      const ly = lerp(1.16, baseY + rubB, enter);
      const rx = lerp(0.78, 0.50 + baseX - rubA, enter);
      const ry = lerp(1.16, baseY + rubB, enter);
      const rot = -0.05 + rubA * 2.2;

      drawForearmHand(ctx, rect, ch, lx, ly, { side: 'left', scale: 0.53, rot, alpha: 1 });
      drawForearmHand(ctx, rect, ch, rx, ry, { side: 'right', scale: 0.53, rot, alpha: 1 });
    }
  }

  /* =========================================================
     MAIN RENDERER (STILL OPEN-EYES PORTRAIT UNTIL SLIDE-TO-APPLY)
     ========================================================= */
  function drawFrame(now) {
    const canvas = document.getElementById('ritualAnimCanvas');
    if (!canvas) { rafId = null; return; }

    const stage = canvas.parentElement;
    const cw = stage ? stage.clientWidth : 340;
    const ch = stage ? stage.clientHeight : 308;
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

    ctx.fillStyle = '#EFF9F6';
    ctx.fillRect(0, 0, cw, ch);

    const rect = getPortraitRect(cw, ch);

    // Always draw the crisp, still bare-face portrait first
    if (sprites.face && sprites.face.complete && sprites.face.naturalWidth) {
      ctx.drawImage(sprites.face, rect.dx, rect.dy, rect.dw, rect.dh);
    }

    // Do NOT animate anything until the user slides to apply!
    if (!isApplying) {
      ctx.restore();
      rafId = requestAnimationFrame(drawFrame);
      return;
    }

    if (!startTime) startTime = now;
    const t = Math.max(0, (now - startTime) / 1000);

    if (activeMode === 'pump') renderCleanser(ctx, rect, ch, t);
    else if (activeMode === 'dropper') renderSerum(ctx, rect, ch, t);
    else if (activeMode === 'jar') renderSpotThenSpread(ctx, rect, ch, t, false);
    else renderSpotThenSpread(ctx, rect, ch, t, true);

    ctx.restore();
    rafId = requestAnimationFrame(drawFrame);
  }

  window.RitualAnimator = {
    start(shape) {
      this.stop();
      activeMode = shape || 'pump';
      startTime = 0;
      isApplying = false;
      initPools(activeMode);
      rafId = requestAnimationFrame(drawFrame);
    },
    setApplying(flag) {
      const next = Boolean(flag);
      if (next && !isApplying) {
        startTime = performance.now();
        initPools(activeMode);
      }
      isApplying = next;
    },
    stop() {
      isApplying = false;
      startTime = 0;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    }
  };
})();
