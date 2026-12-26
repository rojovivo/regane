// La página se entiende sin este archivo: solo ordena la instalación y acompaña los vídeos.
(() => {
  const ua = navigator.userAgent;
  const isIphone = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const mine = isIphone ? 'iphone' : /Android/.test(ua) ? 'android' : null;
  const card = mine && document.querySelector(`[data-movil="${mine}"]`);
  if (card) card.parentElement.prepend(card);

  const videos = [...document.querySelectorAll('.clip video')];
  for (const video of videos) {
    const clip = video.closest('.clip');
    const steps = [...clip.querySelectorAll('.pasos li')];
    const times = window.TIEMPOS?.[clip.dataset.clip] ?? [];

    const mark = () => {
      const started = !video.ended && (video.currentTime > 0 || !video.paused);
      const current = started ? times.filter((time) => time <= video.currentTime + 0.05).length - 1 : -1;
      steps.forEach((step, i) => step.classList.toggle('actual', i === current));
    };

    // Un botón claro en vez de los controles del navegador, que oscurecen la imagen hasta empezar
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'reproducir';
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
    button.setAttribute('aria-label', `Ver el vídeo: ${clip.querySelector('h3').textContent}`);
    button.addEventListener('click', () => {
      video.controls = true;
      video.focus();
      video.play().catch(() => {});
    });
    video.controls = false;
    video.addEventListener('play', () => button.remove());
    video.after(button);

    video.addEventListener('timeupdate', mark);
    video.addEventListener('ended', mark);
    video.addEventListener('play', () => {
      for (const other of videos) if (other !== video) other.pause();
      mark();
    });
  }
})();
