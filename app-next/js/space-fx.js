export function initSpaceFx(canvas) {
  const ctx = canvas.getContext('2d', { alpha: true });
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(pointer:fine)').matches;
  const lightColors = ['#0f9f8f', '#2474c6', '#7650c5', '#d28a12', '#d84c68'];
  const darkColors = ['#64e6d2', '#6dbdf8', '#bfa4ff', '#ffd166', '#ff8ba3'];
  let width = 0, height = 0, particles = [], dust = [], frame = 0;
  const pointer = { x: 0, y: 0, nx: 0, ny: 0, active: false };

  function orbitPosition(particle, time) {
    const centerX = width * .54 + pointer.nx * 34;
    const centerY = height * .47 + pointer.ny * 25;
    const outerX = Math.min(width * .44, 700);
    const outerY = Math.min(height * .29, 270);
    const radiusX = outerX * (particle.band ? .66 : 1);
    const radiusY = outerY * (particle.band ? .66 : 1);
    const angle = particle.angle + time * particle.speed;
    const tilt = -.28 + (particle.band ? .15 : 0);
    const px = Math.cos(angle) * radiusX;
    const py = Math.sin(angle) * radiusY;
    return {
      x: centerX + px * Math.cos(tilt) - py * Math.sin(tilt),
      y: centerY + px * Math.sin(tilt) + py * Math.cos(tilt)
    };
  }

  function build() {
    const count = width < 700 ? 70 : Math.min(170, Math.max(110, Math.floor(width * height / 10000)));
    particles = Array.from({ length: count }, (_, index) => {
      const band = index % 3 === 0 ? 1 : 0;
      const particle = {
        angle: index / count * Math.PI * 2 + (Math.random() - .5) * .16,
        speed: (Math.random() * .00009 + .000035) * (band ? -1 : 1),
        band,
        size: Math.random() * 1.15 + .45,
        alpha: Math.random() * .4 + .35,
        color: index % 5,
        x: 0, y: 0
      };
      const point = orbitPosition(particle, 0);
      particle.x = point.x;
      particle.y = point.y;
      return particle;
    });
    dust = Array.from({ length: width < 700 ? 16 : 36 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      size: Math.random() * .8 + .3,
      alpha: Math.random() * .25 + .08
    }));
    canvas.dataset.particles = String(count);
    canvas.dataset.renderer = 'orbital-particles';
  }

  function draw(time) {
    const light = document.documentElement.dataset.theme === 'light';
    const colors = light ? lightColors : darkColors;
    ctx.clearRect(0, 0, width, height);
    for (const star of dust) {
      ctx.globalAlpha = star.alpha * (light ? .55 : 1);
      ctx.fillStyle = light ? '#5d6d98' : '#dce8ff';
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.size, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const particle of particles) {
      const target = orbitPosition(particle, time);
      particle.x += (target.x - particle.x) * .04;
      particle.y += (target.y - particle.y) * .04;
      if (pointer.active) {
        const dx = particle.x - pointer.x;
        const dy = particle.y - pointer.y;
        const distance = Math.hypot(dx, dy);
        if (distance > 0 && distance < 110) {
          const force = (1 - distance / 110) * .85;
          particle.x += dx / distance * force;
          particle.y += dy / distance * force;
        }
      }
      ctx.globalAlpha = particle.alpha * (light ? .85 : 1);
      ctx.fillStyle = colors[particle.color];
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function resize() {
    width = innerWidth;
    height = innerHeight;
    const ratio = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.floor(width * ratio);
    canvas.height = Math.floor(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    build();
    draw(performance.now());
  }

  function loop(time) {
    draw(time);
    frame = requestAnimationFrame(loop);
  }

  resize();
  if (reduced) return;
  if (finePointer) {
    addEventListener('pointermove', (event) => {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      pointer.nx = (event.clientX / width - .5) * 2;
      pointer.ny = (event.clientY / height - .5) * 2;
      pointer.active = true;
    }, { passive: true });
    document.addEventListener('mouseleave', () => {
      pointer.active = false;
      pointer.nx = 0;
      pointer.ny = 0;
    });
  }
  addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      cancelAnimationFrame(frame);
      frame = 0;
    } else if (!frame) {
      frame = requestAnimationFrame(loop);
    }
  });
  frame = requestAnimationFrame(loop);
}