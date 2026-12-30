// HASIN Measure v1.0.2 — Canvas Pan / Pinch-Zoom / Drag Gestures
// ============================================================
// Canvas Pan / Pinch-Zoom / Double-Tap Fit
// ============================================================
function bindCanvasGestures() {
  const stage = $('canvasStage');

  stage.addEventListener('pointerdown', (e) => {
    if (stage.setPointerCapture) {
      try { stage.setPointerCapture(e.pointerId); } catch (_) {}
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      dragMoved = false;
      dragStartPt = { x: e.clientX, y: e.clientY };
      dragDirPreview = null;
      const now = Date.now();
      if (now - lastTapTime < 280) {
        fitCamera(computeGeometry());
        renderFloorSvg(computeGeometry());
        showToast('화면 맞춤');
      }
      lastTapTime = now;
    } else if (pointers.size === 2) {
      dragDirPreview = null;
      dragStartPt = null;
      const pts = Array.from(pointers.values());
      lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      lastPinchMid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
    }
  });

  stage.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    const prev = pointers.get(e.pointerId);
    const cur = { x: e.clientX, y: e.clientY };

    if (pointers.size === 1) {
      const geo = computeGeometry();
      if (isContinuousOpen(geo) && dragStartPt) {
        if (state.extraWallMode && !state.extraWallStartPt) {
          state.extraWallStartPt = snapExtraWallStartPoint(dragStartPt.x, dragStartPt.y, geo);
        }
        const totalDx = cur.x - dragStartPt.x;
        const totalDy = cur.y - dragStartPt.y;
        const dist = Math.hypot(totalDx, totalDy);
        // Hysteresis threshold (~24px) so taps don't accidentally pick a direction
        if (dist >= 24) {
          dragMoved = true;
          const deg = snap8WayDeg(totalDx, totalDy);
          const orthoMap = { 0: 'R', 90: 'D', 180: 'L', 270: 'U' };
          dragDirPreview = { dir: orthoMap[deg] || 'A', deg, distPx: dist };
          renderFloorSvg(geo);
        }
      } else {
        const dx = cur.x - prev.x;
        const dy = cur.y - prev.y;
        if (Math.hypot(dx, dy) > 2) {
          dragMoved = true;
          cam.userMoved = true;
          cam.tx += dx;
          cam.ty += dy;
          renderFloorSvg(geo);
        }
      }
    } else if (pointers.size === 2) {
      pointers.set(e.pointerId, cur);
      const pts = Array.from(pointers.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      if (lastPinchDist > 10 && dist > 10 && lastPinchMid) {
        dragMoved = true;
        cam.userMoved = true;
        const factor = dist / lastPinchDist;
        const newScale = Math.max(0.012, Math.min(0.85, cam.scale * factor));
        cam.tx = mid.x - (lastPinchMid.x - cam.tx) * (newScale / cam.scale);
        cam.ty = mid.y - (lastPinchMid.y - cam.ty) * (newScale / cam.scale);
        cam.scale = newScale;
        renderFloorSvg(computeGeometry());
      }
      lastPinchDist = dist;
      lastPinchMid = mid;
      return;
    }
    pointers.set(e.pointerId, cur);
  });

  const cancelGesture = (e) => {
    if (e && e.pointerId !== undefined) {
      pointers.delete(e.pointerId);
      if (stage.releasePointerCapture) {
        try { stage.releasePointerCapture(e.pointerId); } catch (_) {}
      }
    } else {
      pointers.clear();
    }
    if (pointers.size === 0) {
      dragStartPt = null;
      dragDirPreview = null;
      dragMoved = false;
    }
    if (pointers.size < 2) {
      lastPinchDist = 0;
      lastPinchMid = null;
    }
    renderFloorSvg(computeGeometry());
  };

  const endPtr = (e) => {
    if (e && e.pointerId !== undefined && stage.releasePointerCapture) {
      try { stage.releasePointerCapture(e.pointerId); } catch (_) {}
    }
    pointers.delete(e.pointerId);
    if (pointers.size === 0 && dragDirPreview) {
      const committedDir = dragDirPreview.dir;
      const committedDeg = dragDirPreview.deg;
      dragDirPreview = null;
      dragStartPt = null;
      dragMoved = false;
      lastDirDragEndAt = Date.now();
      state.nextDir = committedDir;
      state.nextAngleDeg = committedDeg;
      playDirTick();
      saveState();
      renderAll();
      openSheet('measureSheetBackdrop');
      showToast(`다음 방향: ${angleToSymbol(committedDeg)} ${committedDeg}°`);
    } else if (pointers.size === 0) {
      dragStartPt = null;
      dragDirPreview = null;
    }
    if (pointers.size < 2) {
      lastPinchDist = 0;
      lastPinchMid = null;
    }
  };
  stage.addEventListener('pointerup', endPtr);
  stage.addEventListener('pointercancel', cancelGesture);
  stage.addEventListener('lostpointercapture', cancelGesture);
  window.addEventListener('blur', () => resetGestureState());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) resetGestureState();
  });

  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const newScale = Math.max(0.012, Math.min(0.85, cam.scale * factor));
    cam.tx = e.clientX - (e.clientX - cam.tx) * (newScale / cam.scale);
    cam.ty = e.clientY - (e.clientY - cam.ty) * (newScale / cam.scale);
    cam.scale = newScale;
    cam.userMoved = true;
    renderFloorSvg(computeGeometry());
  }, { passive: false });

  let lastVw = window.innerWidth || 884;
  let lastVh = window.innerHeight || 1104;
  const handleViewportChange = () => {
    const nw = window.innerWidth || 884;
    const nh = window.innerHeight || 1104;
    const majorChange = Math.abs(nw - lastVw) > 120 || Math.abs(nh - lastVh) > 120;
    lastVw = nw;
    lastVh = nh;
    if (!cam.userMoved || majorChange) {
      fitCamera(computeGeometry());
    }
    renderFloorSvg(computeGeometry());
  };
  window.addEventListener('resize', handleViewportChange);
  window.addEventListener('orientationchange', () => setTimeout(handleViewportChange, 120));
}

// ============================================================
// Events
// ============================================================
