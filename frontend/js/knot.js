// Both halves of the film follow the same two pieces of rope. The second
// half runs backwards, which lets an interrupted knot open at its actual pose.
export function bindKnot(video, motionOK, setTension) {
  let tied = false;
  let restingPose = 0;
  let traveling = false;
  let generation = 0;
  let frame = 0;
  const tension = pose => {
    // Both strands cross long before the loose loop pulls tight.
    const u = Math.max(0,Math.min(1,(pose-.12)/.81));
    setTension(u*u*(3-2*u));
  };
  const poster = () => tied ? 'assets/knot-tied.webp' : 'assets/knot-loose.webp';

  return function show(next, animate) {
    const token = ++generation;
    const half = video.duration / 2;
    let pose = restingPose;
    if (traveling && half > 0) pose = 1 - Math.abs(video.currentTime / half - 1);
    restingPose = pose;
    video.onloadedmetadata = null;
    video.onerror = null;
    cancelAnimationFrame(frame);
    video.pause();
    tied = next;
    traveling = false;

    function still() {
      if (token !== generation) return;
      cancelAnimationFrame(frame);
      video.onloadedmetadata = null;
      video.onerror = null;
      video.pause();
      traveling = false;
      restingPose = tied ? 1 : 0;
      tension(restingPose);
      video.poster = poster();
      video.preload = 'none';
      video.load();
    }
    if (!animate || !motionOK() || pose === Number(tied)) { still(); return; }

    function play() {
      if (token !== generation) return;
      const turn = video.duration / 2;
      if (!Number.isFinite(turn) || turn <= 0) { still(); return; }
      const stop = tied ? turn : video.duration;
      // Both directions use the same knot. Match the end frames even when
      // reversing before the two strands have finished passing one another.
      video.playbackRate = 4;
      video.currentTime = (tied ? pose : 2 - pose) * turn;
      if (video.currentTime >= stop - .015) { still(); return; }
      traveling = true;
      video.play().catch(still);
      function follow() {
        if (token !== generation) return;
        if (!video.isConnected || !motionOK() || video.ended || video.currentTime >= stop - .015) still();
        else {
          tension(1 - Math.abs(video.currentTime / turn - 1));
          frame = requestAnimationFrame(follow);
        }
      }
      frame = requestAnimationFrame(follow);
    }
    video.onerror = still;
    if (video.readyState >= 1) play();
    else {
      video.onloadedmetadata = () => { video.onloadedmetadata = null; play(); };
      video.preload = 'auto';
      video.load();
    }
  };
}
