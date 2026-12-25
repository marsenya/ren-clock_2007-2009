(() => {
  const $ = id => document.getElementById(id);
  const plain = $('plain'), snowy = $('snowy'), bg = $('bg').getContext('2d');
  // Положение внутри текущей минуты (0…60 с) по часам устройства
  const now = () => (Date.now() % 60000) / 1000;
  const wrap = d => ((d + 90) % 60) - 30; // кратчайшая разница по кругу
  const pad = n => String(n).padStart(2, '0');

  let ctx, buffer, source, startedAt, startOffset, soundOn = false, busy = false;
  let fallback; // <audio>, если страницу открыли прямо из файла

  const snowOn = () => document.body.classList.contains('snow');

  // Оба ролика идут всегда: переключение снега не требует загрузки и не сбивает ход
  function syncVideo(video) {
    if (video.readyState < 2 || video.seeking) return;
    const diff = wrap(video.currentTime - now());
    if (Math.abs(diff) > 0.3) video.currentTime = now();
    else video.playbackRate = Math.min(1.08, Math.max(0.92, 1 - diff));
    if (video.paused) video.play().catch(() => {});
  }

  async function load(video, url) {
    try {
      if (location.protocol !== 'file:') {
        const res = await fetch(url);
        if (!res.ok) throw new Error(res.status);
        url = URL.createObjectURL(await res.blob()); // файл целиком в памяти
      }
    } catch (e) { /* играем напрямую */ }
    video.src = url;
    video.play().catch(() => {});
  }
  snowy.addEventListener('canplay', () => {
    $('snow').disabled = false;
    $('snow').textContent = snowOn() ? '❄ Убрать снег' : '❄ Снег';
  });
  load(plain, 'assets/clock.mp4?v=2');
  load(snowy, 'assets/snow.mp4?v=2');

  $('snow').addEventListener('click', () => {
    syncVideo(snowy);
    document.body.classList.toggle('snow');
    $('snow').textContent = snowOn() ? '❄ Убрать снег' : '❄ Снег';
  });

  // Снег вокруг циферблата для вертикального экрана
  const canvas = $('flakes'), fx = canvas.getContext('2d');
  const flakes = Array.from({ length: 160 }, () => ({
    x: Math.random(), y: Math.random(), r: .5 + Math.random() ** 3 * 2.5, v: .02 + Math.random() * .05 }));
  function drawFlakes(t) {
    if (!snowOn() || innerWidth > innerHeight) return;
    if (canvas.width !== innerWidth || canvas.height !== innerHeight) {
      canvas.width = innerWidth; canvas.height = innerHeight;
    }
    fx.clearRect(0, 0, canvas.width, canvas.height);
    fx.fillStyle = '#ffe9d6';
    for (const f of flakes) {
      fx.globalAlpha = .25 + f.r / 4;
      fx.beginPath();
      fx.arc((f.x + Math.sin(t / 2000 + f.y * 9) * .01) * canvas.width,
             ((f.y + t / 1000 * f.v) % 1) * canvas.height, f.r, 0, 7);
      fx.fill();
    }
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
      button.textContent = soundOn ? '🔇 Без звука' : '🔊 Звук';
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

  // Кнопки и дисклеймер исчезают через 5 секунд; касание возвращает их
  let idle;
  const wake = () => {
    document.body.classList.remove('idle');
    clearTimeout(idle);
    idle = setTimeout(() => document.body.classList.add('idle'), 5000);
  };
  ['pointermove', 'pointerdown', 'keydown'].forEach(e => addEventListener(e, wake));
  wake();

  const write = (cls, text) => document.querySelectorAll(cls).forEach(el => {
    if (el.textContent !== text) el.textContent = text;
  });
  function frame(t) {
    const d = new Date(), h = d.getHours(), m = d.getMinutes();
    write('.hm', `${pad(h)}:${pad(m)}`);
    write('.ss', `:${pad(d.getSeconds())}`);
    // Как в оригинале: стрелки переставляются раз в час и раз в минуту
    $('hour').setAttribute('transform', `translate(488 376) rotate(${(h % 12) * 30})`);
    $('minute').setAttribute('transform', `translate(488 376) rotate(${m * 6})`);
    const active = snowOn() ? snowy : plain;
    if (active.readyState >= 2) bg.drawImage(active, 0, 0, 48, 36);
    drawFlakes(t || 0);
    requestAnimationFrame(frame);
  }
  frame();
  setInterval(() => { syncVideo(plain); syncVideo(snowy); syncAudio(); }, 250);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { syncVideo(plain); syncVideo(snowy); syncAudio(); }
  });
})();
