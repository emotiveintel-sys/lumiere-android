/* =========================================================
   LUMIÈRE V13 — 3D VIDEO RITUAL ENGINE
   - Shows the actual first frame of each step's video before Slide to Apply
   - Cleanser (pump), Moisturizer (jar), Sunscreen (tube): seamless loop until timer ends
   - Serum (dropper): plays once (~57s) and freezes cleanly on the final frame
   ========================================================= */
(function () {
  'use strict';

  const RITUAL_VIDEOS = {
    pump:    { video: 'animations/cleanser.mp4',    poster: 'illustrations/cleanser_clean.jpg', mode: 'loop' },
    dropper: { video: 'animations/serum.mp4',       poster: 'illustrations/cleanser_clean.jpg', mode: 'once' },
    jar:     { video: 'animations/moisturizer.mp4', poster: 'illustrations/cleanser_clean.jpg', mode: 'loop' },
    tube:    { video: 'animations/sunscreen.mp4',   poster: 'illustrations/cleanser_clean.jpg', mode: 'loop' }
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
    if (imgEl) { imgEl.classList.add('hidden-poster'); imgEl.style.display = 'none'; }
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
      const done = () => {
        v.removeEventListener('loadeddata', done);
        v.removeEventListener('canplay', done);
        resolve();
      };
      v.addEventListener('loadeddata', done);
      v.addEventListener('canplay', done);
      setTimeout(resolve, 2200);
    });
  }

  function seekTo(v, timeSec) {
    return new Promise(resolve => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        v.removeEventListener('seeked', done);
        resolve();
      };
      v.addEventListener('seeked', done);
      try { v.currentTime = timeSec; } catch (e) { done(); }
      setTimeout(done, 450);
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

    if (imgEl) { imgEl.classList.add('hidden-poster'); imgEl.style.display = 'none'; }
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

      // Seek to very first frame so the video's own opening frame is shown before Slide to Apply
      await seekTo(vidA, 0.04);
      if (token !== requestToken) return;
      if (media.mode === 'loop') {
        try { vidB.currentTime = 0.04; } catch (e) {}
      }

      // Display the paused first frame of this step's video immediately
      vidA.className = 'ritual-art-video over';
      if (imgEl) imgEl.classList.add('hidden-poster');

      currentReady = true;
      if (pendingPlay) {
        beginPlayback(token);
      }
    } catch (e) {
      // Falls back gracefully to poster if clip is missing
    }
  }

  function beginPlayback(token) {
    if (token !== requestToken) return;
    const media = RITUAL_VIDEOS[currentShape] || RITUAL_VIDEOS.pump;
    const vidA = document.getElementById('ritualArtVideoA');
    const vidB = document.getElementById('ritualArtVideoB');
    const imgEl = document.getElementById('ritualArtImg');
    if (!vidA || !vidB) return;

    try { vidA.currentTime = 0; } catch (e) {}
    vidA.className = 'ritual-art-video over';
    vidB.className = 'ritual-art-video hidden-deck';
    if (imgEl) imgEl.classList.add('hidden-poster');

    if (media.mode === 'once') {
      // Serum (~57s): play once cleanly and freeze on the final frame
      vidA.loop = false;
      vidA.onended = () => {
        if (token !== requestToken) return;
        try { vidA.pause(); } catch (e) {}
        vidA.className = 'ritual-art-video over';
      };
      vidA.play().catch(() => {});
      return;
    }

    // Cleanser, Moisturizer, Sunscreen: seamless dual-deck crossfade loop until timer ends
    const dur = (vidA.duration && isFinite(vidA.duration) && vidA.duration > 1.2) ? vidA.duration : 8.0;
    const fadeDur = Math.min(0.42, Math.max(0.24, dur * 0.08));
    const loopStart = 0.06;

    try { vidB.currentTime = loopStart; } catch (e) {}
    vidA.play().catch(() => {});

    let active = vidA;
    let standby = vidB;
    let swapping = false;

    // Fallback safety in case a deck reaches ended before crossfade triggers
    function attachEndedFallback(deck) {
      deck.onended = () => {
        if (token !== requestToken) return;
        try {
          deck.currentTime = loopStart;
          deck.play().catch(() => {});
        } catch (e) {}
      };
    }
    attachEndedFallback(vidA);
    attachEndedFallback(vidB);

    function monitorLoop() {
      if (token !== requestToken) return;
      const d = (active.duration && isFinite(active.duration) && active.duration > 1.0) ? active.duration : dur;
      if (!swapping && active.currentTime >= (d - fadeDur - 0.08)) {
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
