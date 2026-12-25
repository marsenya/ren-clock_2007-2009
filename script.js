(() => {
  const $ = id => document.getElementById(id);
  const video = $('video'), bg = $('bg').getContext('2d');
  // Положение внутри текущей минуты (0…60 с) по часам устройства
  const now = () => (Date.now() % 60000) / 1000;
  const wrap = d => ((d + 90) % 60) - 30; // кратчайшая разница по кругу
  const pad = n => String(n).padStart(2, '0');

  let ctx, buffer, source, startedAt, startOffset, soundOn = false, busy = false;
  let fallback; // <audio>, если страницу открыли прямо из файла

  function syncVideo() {
    if (video.readyState < 2 || video.seeking) return;
    const diff = wrap(video.currentTime - now());
    if (Math.abs(diff) > 0.3) video.currentTime = now();
    else video.playbackRate = Math.min(1.08, Math.max(0.92, 1 - diff));
    if (video.paused) video.play().catch(() => {});
  }

  function startSource() {
    if (source) { source.stop(); source.disconnect(); }
    source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = 0;
    source.loopEnd = 60;               // ровно одна минута
    source.connect(ctx.destination);
    startOffset = (now() + (ctx.outputLatency || 0)) % 60;
    startedAt = ctx.currentTime;
    source.start(startedAt, startOffset);
  }

  function syncAudio() {
    if (!soundOn) return;
    if (fallback) {
      if (Math.abs(wrap(fallback.currentTime - now())) > 0.15) fallback.currentTime = now();
      return;
    }
    if (ctx.state !== 'running' || !source) return;
    const pos = startOffset + ctx.currentTime - startedAt;
    if (Math.abs(wrap(pos - now() - (ctx.outputLatency || 0))) > 0.08) startSource();
  }

  async function toggleSound() {
    if (busy) return;
    busy = true;
    const button = $('sound');
    try {
      if (soundOn) {
        soundOn = false;
        if (fallback) fallback.pause();
        else { source.stop(); source.disconnect(); source = null; }
      } else {
        if (location.protocol === 'file:') {
          fallback = fallback || Object.assign(new Audio('assets/music.wav'), { loop: true });
          fallback.currentTime = now();
          await fallback.play();
        } else {
          ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
          await ctx.resume();
          if (!buffer) {
            button.textContent = 'Загрузка…';
            const res = await fetch('assets/music.wav');
            if (!res.ok) throw new Error(res.status);
            buffer = await ctx.decodeAudioData(await res.arrayBuffer());
          }
          startSource();
        }
        soundOn = true;
      }
      button.textContent = soundOn ? '🔇 Выключить звук' : '🔊 Включить звук';
    } catch (e) {
      button.textContent = 'Ошибка звука — нажмите ещё раз';
    }
    busy = false;
  }

  $('sound').addEventListener('click', toggleSound);
  const full = $('full'), root = document.documentElement;
  if (!root.requestFullscreen) full.remove();
  else full.addEventListener('click', () =>
    document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen());

  let idle;
  const wake = () => {
    document.body.classList.remove('idle');
    clearTimeout(idle);
    idle = setTimeout(() => soundOn && document.body.classList.add('idle'), 4000);
  };
  ['pointermove', 'pointerdown', 'keydown'].forEach(e => addEventListener(e, wake));

  function frame() {
    const d = new Date();
    $('hm').textContent = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    $('ss').textContent = `:${pad(d.getSeconds())}`;
    if (video.readyState >= 2) bg.drawImage(video, 0, 0, 48, 36);
    requestAnimationFrame(frame);
  }
  frame();
  setInterval(() => { syncVideo(); syncAudio(); }, 250);
})();
