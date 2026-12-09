/* =========================================================
   LUMIÈRE V10 — 3D VIDEO RITUAL ENGINE
   - Opens on still bare-face portrait (zero motion until Slide to Apply)
   - Pre-caches MP4 via Blob URL for instant WebView playback
   - Cleanser (pump): seamless 60s dual-deck crossfade loop
   - Serum / Moisturizer / Sunscreen: plays once and holds final still frame
   ========================================================= */
(function () {
  'use strict';

  const RITUAL_VIDEOS = {
    pump:    { video: 'animations/cleanser.mp4',    poster: 'illustrations/cleanser_clean.jpg', mode: 'loop' },
    dropper: { video: 'animations/serum.mp4',       poster: 'illustrations/cleanser_clean.jpg', mode: 'once' },
    jar:     { video: 'animations/moisturizer.mp4', poster: 'illustrations/cleanser_clean.jpg', mode: 'once' },
    tube:    { video: 'animations/sunscreen.mp4',   poster: 'illustrations/cleanser_clean.jpg', mode: 'once' }
  };

  const blobCache = {};
  let requestToken = 0;
  let loopRafId = null;
  let swapTimeout = null;
  let currentShape = 'pump';
  let currentReady = false;
  let pendingPlay = false;

  function clearTimers() {
    if (loopRafId) { cancelAnimationFrame(loopRafId); loopRafId = null; }
    if (swapTimeout) { clearTimeout(swapTimeout); swapTimeout = null; }
  }

  function resetDecks() {
    clearTimers();
    const imgEl = document.getElementById('ritualArtImg');
    if (imgEl) imgEl.classList.remove('hidden-poster');
    ['ritualArtVideoA', 'ritualArtVideoB'].forEach(id => {
      const v = document.getElementById(id);
      if (v) {
        try { v.pause(); } catch (e) {}
        v.onended = null;
        v.className = 'ritual-art-video hidden-deck';
        v.style.zIndex = '';
      }
    });
  }

  function waitCanPlay(v) {
    return new Promise(resolve => {
      if (v.readyState >= 2) { resolve(); return; }
      const done = () => { v.removeEventListener('canplay', done); resolve(); };
      v.addEventListener('canplay', done);
      setTimeout(resolve, 1800);
    });
  }

  async function preloadStep(shape) {
    resetDecks();
    const token = ++requestToken;
    currentShape = shape || 'pump';
    currentReady = false;
    pendingPlay = false;

    const media = RITUAL_VIDEOS[currentShape] || RITUAL_VIDEOS.pump;
    const imgEl = document.getElementById('ritualArtImg');
    const vidA = document.getElementById('ritualArtVideoA');
    const vidB = document.getElementById('ritualArtVideoB');

    if (imgEl) imgEl.src = media.poster;
    if (!vidA || !vidB) return;

    try {
      let blobUrl = blobCache[media.video];
      if (!blobUrl) {
        const resp = await fetch(media.video);
        if (!resp.ok) return;
        const blob = await resp.blob();
        if (!blob || blob.size < 1024) return;
        blobUrl = URL.createObjectURL(blob);
        blobCache[media.video] = blobUrl;
      }
      if (token !== requestToken) return;

      const decks = media.mode === 'loop' ? [vidA, vidB] : [vidA];
      decks.forEach(v => {
        v.muted = true;
        v.loop = false;
        v.playsInline = true;
        v.src = blobUrl;
        v.load();
      });

      await Promise.all(decks.map(waitCanPlay));
      if (token !== requestToken) return;

      decks.forEach(v => {
        try { v.currentTime = 0; } catch (e) {}
      });

      currentReady = true;
      if (pendingPlay) {
        beginPlayback(token);
      }
    } catch (e) {
      // Keeps still bare portrait visible gracefully if clip is missing
    }
  }

  function beginPlayback(token) {
    if (token !== requestToken) return;
    const media = RITUAL_VIDEOS[currentShape] || RITUAL_VIDEOS.pump;
    const vidA = document.getElementById('ritualArtVideoA');
    const vidB = document.getElementById('ritualArtVideoB');
    if (!vidA || !vidB) return;

    try { vidA.currentTime = 0; } catch (e) {}
    vidA.className = 'ritual-art-video over';
    vidB.className = 'ritual-art-video hidden-deck';

    if (media.mode === 'once') {
      // Serum, Moisturizer, Sunscreen: play once cleanly, hold final still frame when finished
      vidA.loop = false;
      vidA.onended = () => {
        if (token !== requestToken) return;
        try { vidA.pause(); } catch (e) {}
        vidA.className = 'ritual-art-video over';
      };
      vidA.play().then(() => {
        if (token !== requestToken) return;
        const imgEl = document.getElementById('ritualArtImg');
        if (imgEl) imgEl.classList.add('hidden-poster');
      }).catch(() => {});
      return;
    }

    // Cleanser: 60s continuous dual-deck optical crossfade loop
    const dur = (vidA.duration && isFinite(vidA.duration) && vidA.duration > 1.2) ? vidA.duration : 8.0;
    const fadeDur = Math.min(0.42, Math.max(0.24, dur * 0.08));
    const loopStart = 0.08;

    try { vidB.currentTime = loopStart; } catch (e) {}
    vidA.play().then(() => {
      if (token !== requestToken) return;
      const imgEl = document.getElementById('ritualArtImg');
      if (imgEl) imgEl.classList.add('hidden-poster');
    }).catch(() => {});

    let active = vidA;
    let standby = vidB;
    let swapping = false;

    function monitorLoop() {
      if (token !== requestToken) return;
      const d = (active.duration && isFinite(active.duration)) ? active.duration : dur;
      if (!swapping && active.currentTime >= (d - fadeDur - 0.06)) {
        swapping = true;
        if (Math.abs(standby.currentTime - loopStart) > 0.15) {
          try { standby.currentTime = loopStart; } catch (e) {}
        }
        active.className = 'ritual-art-video under';
        standby.className = 'ritual-art-video';
        standby.style.zIndex = '3';
        standby.play().then(() => {
          if (token !== requestToken) return;
          requestAnimationFrame(() => {
            standby.className = 'ritual-art-video over';
          });
          swapTimeout = setTimeout(() => {
            if (token !== requestToken) return;
            try { active.pause(); } catch (e) {}
            active.className = 'ritual-art-video hidden-deck';
            active.style.zIndex = '';
            standby.style.zIndex = '';
            try { active.currentTime = loopStart; } catch (e) {}
            const prev = active;
            active = standby;
            standby = prev;
            swapping = false;
          }, 400);
        }).catch(() => {
          swapping = false;
        });
      }
      loopRafId = requestAnimationFrame(monitorLoop);
    }

    loopRafId = requestAnimationFrame(monitorLoop);
  }

  window.RitualAnimator = {
    start(shape) {
      preloadStep(shape || 'pump');
    },
    setApplying(flag) {
      if (!flag) return;
      pendingPlay = true;
      if (currentReady) {
        beginPlayback(requestToken);
      }
    },
    stop() {
      requestToken++;
      currentReady = false;
      pendingPlay = false;
      resetDecks();
    }
  };
})();
