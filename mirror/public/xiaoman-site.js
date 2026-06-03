(() => {
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  for (const video of document.querySelectorAll("video[data-xm-video]")) {
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    if (!prefersReducedMotion) video.play?.().catch(() => {});
  }

  if (!prefersReducedMotion) {
    window.addEventListener("pointermove", (event) => {
      const x = event.clientX / Math.max(window.innerWidth, 1) - 0.5;
      const y = event.clientY / Math.max(window.innerHeight, 1) - 0.5;
      document.documentElement.style.setProperty("--xm-pointer-x", x.toFixed(3));
      document.documentElement.style.setProperty("--xm-pointer-y", y.toFixed(3));
    });
  }
})();
