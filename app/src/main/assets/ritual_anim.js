/* =========================================================
   LUMIÈRE V13 — 3D VIDEO RITUAL ENGINE
   - Shows the paused FIRST FRAME of each step's own video before Slide to Apply
   - Loops ALL 4 steps (Cleanser, Serum, Moisturizer, Sunscreen) continuously
     until the countdown timer ends, with seamless dual-deck crossfade + fallback
   ========================================================= */
(function () {
  'use strict';

  const RITUAL_VIDEOS = {
    pump:    'animations/cleanser.mp4',
    dropper: 'animations/serum.mp4',
    jar:     'animations/moisturizer.mp4',
    tube:    'animations/sunscreen.mp4'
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

  function waitFirstFrame(v) {
    return new Promise(resolve => {
      if (v.readyState >= 2) { resolve(); return; }
      const done = () => {
        v.removeEventListener('loadeddata', done);
        v.removeEventListener('canplay', done);
        resolve();
      };
      v.addEventListener('loadeddata', done);
      v.addEventListener('canplay', done);
      setTimeout(resolve, 2000);
    });
  }

  async function preloadStep(shape) {
    resetDecks();
    const token = ++requestToken;
    currentShape = shape || 'pump';
    currentReady = false;
    pendingPlay = false;

    const videoPath = RITUAL_VIDEOS[currentShape] || RITUAL_VIDEOS.pump;
    const vidA = document.getElementById('ritualArtVideoA');
    const vidB = document.getElementById('ritualArtVideoB');
    if (!vidA || !vidB) return;

    try {
      let blobUrl = blobCache[videoPath];
      if (!blobUrl) {
        const resp = await fetch(videoPath);
        if (!resp.ok) return;
        const blob = await resp.blob();
        if (!blob || blob.size < 1024) return;
        blobUrl = URL.createObjectURL(blob);
        blobCache[videoPath] = blobUrl;
      }
      if (token !== requestToken) return;

      [vidA, vidB].forEach(v => {
        v.muted = true;
        v.loop = false;
        v.playsInline = true;
        v.src = blobUrl;
        v.load();
      });

      await Promise.all([waitFirstFrame(vidA), waitFirstFrame(vidB)]);
      if (token !== requestToken) return;

      // Seek to first visible frame and display vidA paused as the step's preview
      try { vidA.currentTime = 0.04; } catch (e) {}
      try { vidB.currentTime = 0.04; } catch (e) {}

      vidA.className = 'ritual-art-video over';
      vidB.className = 'ritual-art-video hidden-deck';

      currentReady = true;
      if (pendingPlay) {
        beginLoopPlayback(token);
      }
    } catch (e) {
      // Keep clean mint stage if clip cannot be loaded
    }
  }

  function beginLoopPlayback(token) {
    if (token !== requestToken) return;
    const vidA = document.getElementById('ritualArtVideoA');
    const vidB = document.getElementById('ritualArtVideoB');
    if (!vidA || !vidB) return;

    clearTimers();

    const dur = (vidA.duration && isFinite(vidA.duration) && vidA.duration > 1.0) ? vidA.duration : 8.0;
    const fadeDur = Math.min(0.36, Math.max(0.20, dur * 0.06));
    const loopStart = 0.04;

    try { vidA.currentTime = 0; } catch (e) {}
    try { vidB.currentTime = loopStart; } catch (e) {}

    vidA.className = 'ritual-art-video over';
    vidB.className = 'ritual-art-video hidden-deck';

    // Safety fallback: if a deck ever hits ended before crossfade triggers, immediately replay
    const attachEndedFallback = (v) => {
      v.onended = () => {
        if (token !== requestToken) return;
        try { v.currentTime = 0; } catch (e) {}
        v.play().catch(() => {});
      };
    };
    attachEndedFallback(vidA);
    attachEndedFallback(vidB);

    vidA.play().catch(() => {});

    let active = vidA;
    let standby = vidB;
    let swapping = false;

    function monitorLoop() {
      if (token !== requestToken) return;
      const d = (active.duration && isFinite(active.duration) && active.duration > 1.0) ? active.duration : dur;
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
          }, 340);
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
        beginLoopPlayback(requestToken);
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
