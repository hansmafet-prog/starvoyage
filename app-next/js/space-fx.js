export function initSpaceFx(canvas) {
  const ctx = canvas.getContext('2d', { alpha: true });
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(pointer:fine)').matches;
  let width = 0, height = 0, particles = [], dust = [], frame = 0;
  const pointer = { x: 0, y: 0, nx: 0, ny: 0, active: false };

  function orbitPosition(particle, time) {
    const centerX = width * .54 + pointer.nx * 36;
    const centerY = height * .47 + pointer.ny * 26;
    const outerX = Math.min(width * .43, 680);
    const outerY = Math.min(height * .27, 250);
    const radiusX = outerX * (particle.band ? .66 : 1);
    const radiusY = outerY * (particle.band ? .66 : 1);
    const angle = particle.angle + time * particle.speed;
    const tilt = -.32 + (particle.band ? .18 : 0);
    const px = Math.cos(angle) * radiusX;
    const py = Math.sin(angle) * radiusY;
    return {
      x: centerX + px * Math.cos(tilt) - py * Math.sin(tilt),
      y: centerY + px * Math.sin(tilt) + py * Math.cos(tilt)
    };
  }

  function build() {
    const count = width < 700 ? 180 : Math.min(460, Math.max(280, Math.floor(width * height / 3600)));
    particles = Array.from({ length: count }, (_, index) => {
      const band = index % 3 === 0 ? 1 : 0;
      const particle = {
        angle: index / count * Math.PI * 2 + (Math.random() - .5) * .1,
        speed: (Math.random() * .00016 + .00008) * (band ? -1 : 1),
        band,
        size: Math.random() * 1.35 + .55,
        alpha: Math.random() * .45 + .45,
        x: 0, y: 0
      };
      const point = orbitPosition(particle, 0);
      particle.x = point.x;
      particle.y = point.y;
      return particle;
    });
    dust = Array.from({ length: width < 700 ? 28 : 72 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      size: Math.random() * 1.1 + .35,
      alpha: Math.random() * .35 + .12
    }));
    canvas.dataset.particles = String(count);
    canvas.dataset.renderer = 'orbital-particles';
  }

  function draw(time) {
    const light = document.documentElement.dataset.theme === 'light';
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
      particle.x += (target.x - particle.x) * .045;
      particle.y += (target.y - particle.y) * .045;
      if (pointer.active) {
        const dx = particle.x - pointer.x;
        const dy = particle.y - pointer.y;
        const distance = Math.hypot(dx, dy);
        if (distance > 0 && distance < 145) {
          const force = (1 - distance / 145) * 2.2;
          particle.x += dx / distance * force;
          particle.y += dy / distance * force;
        }
      }
    }

    for (let index = 0; index < particles.length - 1; index += 1) {
      const a = particles[index];
      const b = particles[index + 1];
      if (a.band !== b.band) continue;
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      if (distance > 78) continue;
      ctx.globalAlpha = (1 - distance / 78) * (light ? .12 : .2);
      ctx.strokeStyle = a.band ? '#8b5cf6' : '#2dd4bf';
      ctx.lineWidth = .55;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    for (const particle of particles) {
      ctx.globalAlpha = particle.alpha * (light ? .65 : 1);
      ctx.fillStyle = particle.band ? (light ? '#7355b8' : '#cdbbff') : (light ? '#167d70' : '#a7f3e5');
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
      ctx.fill();
    }

    if (pointer.active) {
      ctx.globalAlpha = light ? .2 : .32;
      ctx.strokeStyle = '#2dd4bf';
      ctx.lineWidth = .8;
      ctx.beginPath();
      ctx.arc(pointer.x, pointer.y, 46, 0, Math.PI * 2);
      ctx.stroke();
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