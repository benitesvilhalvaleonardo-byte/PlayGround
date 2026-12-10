(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const $ = (id) => document.getElementById(id);
  const ui = {
    start: $('startOverlay'), pause: $('pauseOverlay'), over: $('gameOverOverlay'),
    startBtn: $('startButton'), pauseBtn: $('pauseButton'), resume: $('resumeButton'), restart: $('restartPause'), retry: $('retryButton'),
    health: $('healthValue'), healthFill: $('healthFill'), healthState: $('healthState'), stamina: $('staminaValue'), staminaFill: $('staminaFill'),
    score: $('scoreValue'), best: $('bestValue'), ammo: $('ammoValue'), reserve: $('reserveValue'), wave: $('waveValue'), enemies: $('enemyValue'),
    waveProgress: $('waveProgress'), clock: $('clock'), objective: $('objectiveText'), killFeed: $('killFeed'), toast: $('pickupToast'),
    finalTime: $('finalTime'), finalKills: $('finalKills'), finalScore: $('finalScore'), joystick: $('joystick'), knob: $('joystickKnob'),
    fireTouch: $('fireTouch'), sprintTouch: $('sprintTouch')
  };
  const W = 3200, H = 2400, TAU = Math.PI * 2;
  let vw = 0, vh = 0, dpr = 1, camera = { x: 0, y: 0 };
  let state = 'menu', lastTime = 0, elapsed = 0, wave = 1, waveTime = 0, score = 0, kills = 0;
  let health = 100, stamina = 100, ammo = 30, reserve = 150, fireCooldown = 0, reloadTimer = 0, damageFlash = 0;
  let spawnTimer = 2, waveSpawnRemaining = 0, waveSpawnTimer = 0, shake = 0, toastTimer = 0, bestScore = 0;
  let player, zombies = [], bullets = [], particles = [], pickups = [], buildings = [], cars = [], decals = [];
  const keys = Object.create(null);
  const pointer = { x: 0, y: 0, down: false, seen: false };
  const joystick = { active: false, id: null, x: 0, y: 0 };
  let fireHeld = false, sprintHeld = false, mobileAim = false;
  try { bestScore = Number(localStorage.getItem('lastSignalBest') || 0); } catch (_) {}
  ui.best.textContent = pad(bestScore);

  function pad(n) { return String(Math.max(0, Math.floor(n))).padStart(6, '0'); }
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    vw = window.innerWidth; vh = window.innerHeight;
    canvas.width = Math.round(vw * dpr); canvas.height = Math.round(vh * dpr);
    canvas.style.width = `${vw}px`; canvas.style.height = `${vh}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize); resize();
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const dist2 = (a, b, x, y) => (a - x) ** 2 + (b - y) ** 2;

  function buildCity() {
    buildings = []; cars = []; decals = [];
    for (let row = 0; row < 5; row++) for (let col = 0; col < 6; col++) {
      const x = 95 + col * 520 + rand(-16, 16), y = 90 + row * 500 + rand(-18, 18);
      const w = rand(292, 342), h = rand(270, 335);
      const kind = Math.floor(rand(0, 4));
      buildings.push({ x, y, w, h, kind, seed: rand(0, 1000), color: ['#303b35', '#39413a', '#333b36', '#3c4038'][kind] });
    }
    for (let i = 0; i < 35; i++) {
      const vertical = Math.random() > .5;
      const lane = Math.floor(rand(0, vertical ? 7 : 6));
      let x = vertical ? 20 + lane * 520 + rand(0, 50) : rand(50, W - 90);
      let y = vertical ? rand(50, H - 80) : 10 + lane * 500 + rand(0, 46);
      if (buildings.some(b => x > b.x - 12 && x < b.x + b.w + 12 && y > b.y - 12 && y < b.y + b.h + 12)) continue;
      cars.push({ x, y, w: rand(28, 42), h: rand(58, 76), angle: vertical ? 0 : Math.PI / 2, color: ['#536157', '#6b5144', '#48575a', '#76694f'][Math.floor(rand(0, 4))] });
    }
    for (let i = 0; i < 80; i++) decals.push({ x: rand(0, W), y: rand(0, H), r: rand(1, 3), a: rand(.04, .13) });
  }
  buildCity();

  function reset() {
    elapsed = 0; wave = 1; waveTime = 0; score = 0; kills = 0; health = 100; stamina = 100;
    ammo = 30; reserve = 150; fireCooldown = 0; reloadTimer = 0; damageFlash = 0; spawnTimer = 2.2;
    waveSpawnRemaining = 0; waveSpawnTimer = 0; shake = 0; zombies = []; bullets = []; particles = []; pickups = [];
    player = { x: W / 2, y: H / 2, r: 13, angle: -Math.PI / 2, walk: 0, hitCooldown: 0, muzzle: 0 };
    camera.x = clamp(player.x - vw / 2, 0, W - vw); camera.y = clamp(player.y - vh / 2, 0, H - vh);
    ui.score.textContent = pad(score); updateHUD();
  }
  reset();
  function startGame() {
    if (state !== 'menu') reset();
    state = 'playing'; lastTime = performance.now(); ui.start.classList.add('hidden'); ui.pause.classList.add('hidden'); ui.over.classList.add('hidden');
    $('statusText').textContent = 'SINAL INSTÁVEL';
  }
  function pauseGame() {
    if (state === 'playing') { state = 'paused'; ui.pause.classList.remove('hidden'); }
    else if (state === 'paused') resumeGame();
  }
  function resumeGame() { state = 'playing'; ui.pause.classList.add('hidden'); lastTime = performance.now(); }
  function endGame() {
    state = 'over'; ui.finalTime.textContent = formatTime(elapsed); ui.finalKills.textContent = kills; ui.finalScore.textContent = pad(score);
    ui.over.classList.remove('hidden'); $('statusText').textContent = 'SINAL PERDIDO';
    if (score > bestScore) { bestScore = score; try { localStorage.setItem('lastSignalBest', bestScore); } catch (_) {} ui.best.textContent = pad(bestScore); }
  }
  function formatTime(s) { const m = Math.floor(s / 60), sec = Math.floor(s % 60); return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`; }
  ui.startBtn.addEventListener('click', startGame); ui.retry.addEventListener('click', startGame);
  ui.pauseBtn.addEventListener('click', pauseGame); ui.resume.addEventListener('click', resumeGame); ui.restart.addEventListener('click', startGame);
  window.addEventListener('keydown', e => {
    const k = e.key.toLowerCase(); keys[k] = true;
    if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
    if (k === 'escape' || k === 'p') pauseGame();
    if (k === 'r' && state === 'playing') reload();
    if ((k === 'enter' || k === ' ') && (state === 'menu' || state === 'over')) startGame();
  });
  window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
  canvas.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { pointer.x = e.clientX; pointer.y = e.clientY; pointer.seen = true; } });
  canvas.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') { pointer.down = true; pointer.x = e.clientX; pointer.y = e.clientY; pointer.seen = true; } });
  window.addEventListener('pointerup', e => { if (e.pointerType === 'mouse') pointer.down = false; });
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  function reload() {
    if (reloadTimer > 0 || ammo >= 30 || reserve <= 0) return;
    reloadTimer = 1.15; ui.objective.textContent = 'RECARREGANDO…';
  }
  function bindHold(el, down, up) {
    el.addEventListener('pointerdown', e => { e.preventDefault(); el.setPointerCapture(e.pointerId); down(); el.classList.add('active'); });
    const release = e => { e.preventDefault(); up(); el.classList.remove('active'); };
    el.addEventListener('pointerup', release); el.addEventListener('pointercancel', release); el.addEventListener('lostpointercapture', release);
  }
  bindHold(ui.fireTouch, () => { fireHeld = true; mobileAim = true; }, () => { fireHeld = false; });
  bindHold(ui.sprintTouch, () => { sprintHeld = true; }, () => { sprintHeld = false; });
  ui.joystick.addEventListener('pointerdown', e => {
    e.preventDefault(); joystick.active = true; joystick.id = e.pointerId; ui.joystick.setPointerCapture(e.pointerId); moveStick(e);
  });
  ui.joystick.addEventListener('pointermove', e => { if (joystick.active && e.pointerId === joystick.id) moveStick(e); });
  function releaseStick(e) {
    if (e.pointerId !== joystick.id) return;
    joystick.active = false; joystick.x = joystick.y = 0; ui.knob.style.transform = 'translate(0px,0px)';
  }
  ui.joystick.addEventListener('pointerup', releaseStick); ui.joystick.addEventListener('pointercancel', releaseStick);
  function moveStick(e) {
    const rect = ui.joystick.getBoundingClientRect(), max = 33;
    let x = e.clientX - (rect.left + rect.width / 2), y = e.clientY - (rect.top + rect.height / 2), len = Math.hypot(x, y);
    if (len > max) { x = x / len * max; y = y / len * max; }
    joystick.x = x / max; joystick.y = y / max; ui.knob.style.transform = `translate(${x}px,${y}px)`;
  }
  function blocked(x, y, radius) {
    for (const b of buildings) {
      const cx = clamp(x, b.x, b.x + b.w), cy = clamp(y, b.y, b.y + b.h);
      if (dist2(x, y, cx, cy) < radius * radius) return true;
    }
    for (const c of cars) {
      const dx = x - c.x, dy = y - c.y;
      const a = c.angle, cs = Math.cos(-a), sn = Math.sin(-a);
      const lx = dx * cs - dy * sn, ly = dx * sn + dy * cs;
      if (Math.abs(lx) < c.w / 2 + radius * .55 && Math.abs(ly) < c.h / 2 + radius * .55) return true;
    }
    return false;
  }
  function moveEntity(entity, dx, dy, radius) {
    let moved = false;
    if (!blocked(entity.x + dx, entity.y, radius)) { entity.x += dx; moved ||= Math.abs(dx) > 0; }
    if (!blocked(entity.x, entity.y + dy, radius)) { entity.y += dy; moved ||= Math.abs(dy) > 0; }
    entity.x = clamp(entity.x, radius + 8, W - radius - 8); entity.y = clamp(entity.y, radius + 8, H - radius - 8);
    return moved;
  }
  function spawnZombie(boss = false) {
    let x, y, tries = 0;
    const radius = boss ? 22 : 12;
    do {
      const a = rand(0, TAU), d = rand(Math.max(vw, vh) * .58, Math.max(vw, vh) * .85);
      x = clamp(player.x + Math.cos(a) * d, 40, W - 40); y = clamp(player.y + Math.sin(a) * d, 40, H - 40); tries++;
    } while (blocked(x, y, radius + 5) && tries < 24);
    const elite = boss || (wave >= 3 && Math.random() < Math.min(.25, .06 + wave * .012));
    const hp = boss ? 10 + wave * 2 : elite ? 3 + Math.floor(wave / 5) : 1 + Math.floor(wave / 8);
    zombies.push({ x, y, r: boss ? 22 : elite ? 14 : 11, hp, maxHp: hp, speed: boss ? 33 + wave * 1.7 : (elite ? 34 : 24) + wave * 2.15 + rand(-4, 5), boss, elite, angle: 0, attack: rand(0, .7), flash: 0, walk: rand(0, 10), stuck: 0, value: boss ? 500 : elite ? 90 : 50 });
    if (boss) showToast('⚠ AMEAÇA PESADA DETECTADA');
  }
  function showToast(text) { ui.toast.textContent = text; ui.toast.classList.add('show'); toastTimer = 1.5; }
  function burst(x, y, color, count = 8, force = 100) {
    for (let i = 0; i < count; i++) { const a = rand(0, TAU), s = rand(force * .25, force); particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(.18, .5), max: .5, size: rand(1, 3), color }); }
  }
  function shoot() {
    if (fireCooldown > 0 || reloadTimer > 0) return;
    if (ammo <= 0) { if (reserve > 0) reload(); else { showToast('SEM MUNIÇÃO — PROCURE SUPRIMENTOS'); fireCooldown = .5; } return; }
    ammo--; fireCooldown = .155; player.muzzle = .075;
    const spread = rand(-.035, .035), angle = player.angle + spread;
    const sx = player.x + Math.cos(angle) * 20, sy = player.y + Math.sin(angle) * 20;
    bullets.push({ x: sx, y: sy, vx: Math.cos(angle) * 780, vy: Math.sin(angle) * 780, life: .85, damage: 1 });
    burst(sx, sy, '#f4d18c', 2, 36);
    updateHUD();
  }
  function updateHUD() {
    ui.health.textContent = Math.ceil(health); ui.healthFill.style.width = `${health}%`;
    ui.healthFill.classList.toggle('critical', health < 36); ui.healthState.textContent = health < 36 ? 'CRÍTICO' : health < 70 ? 'FERIDO' : 'ESTÁVEL';
    ui.healthState.style.color = health < 36 ? '#f07850' : '';
    ui.stamina.textContent = Math.ceil(stamina); ui.staminaFill.style.width = `${stamina}%`;
    ui.score.textContent = pad(score); ui.ammo.textContent = String(ammo).padStart(2, '0'); ui.reserve.textContent = String(reserve).padStart(3, '0');
    ui.wave.textContent = String(wave).padStart(2, '0'); ui.enemies.textContent = zombies.length;
    ui.waveProgress.style.width = `${Math.min(waveTime / 30, 1) * 100}%`;
  }
  function update(dt) {
    elapsed += dt; waveTime += dt; fireCooldown = Math.max(0, fireCooldown - dt); damageFlash = Math.max(0, damageFlash - dt); shake = Math.max(0, shake - dt * 25); player.muzzle = Math.max(0, player.muzzle - dt); player.hitCooldown = Math.max(0, player.hitCooldown - dt);
    if (toastTimer > 0 && (toastTimer -= dt) <= 0) ui.toast.classList.remove('show');
    if (reloadTimer > 0 && (reloadTimer -= dt) <= 0) { const n = Math.min(30 - ammo, reserve); ammo += n; reserve -= n; ui.objective.textContent = 'SOBREVIVA. NÃO DEIXE ELES CHEGAREM.'; updateHUD(); }
    if (waveTime >= 30) {
      waveTime -= 30; wave++; waveSpawnRemaining = Math.min(5 + wave * 2, 34); waveSpawnTimer = .5;
      showToast(`ONDA ${String(wave).padStart(2, '0')} — A HORDA ESTÁ CHEGANDO`);
      ui.objective.textContent = `ONDA ${String(wave).padStart(2, '0')} · ELES ESTÃO MAIS FORTES`;
      if (wave % 5 === 0) { waveSpawnRemaining = Math.max(2, waveSpawnRemaining - 1); spawnZombie(true); }
    }
    waveSpawnTimer -= dt;
    if (waveSpawnRemaining > 0 && waveSpawnTimer <= 0) { spawnZombie(); waveSpawnRemaining--; waveSpawnTimer = Math.max(.38, 1.45 - wave * .035); }
    spawnTimer -= dt;
    if (spawnTimer <= 0 && zombies.length < Math.min(10 + wave * 2, 38)) { spawnZombie(); spawnTimer = Math.max(.55, rand(2.4, 3.7) - wave * .09); }

    let ix = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0) + joystick.x;
    let iy = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0) + joystick.y;
    const length = Math.hypot(ix, iy); if (length > 1) { ix /= length; iy /= length; }
    const sprinting = (keys.shift || sprintHeld) && stamina > 1 && (Math.abs(ix) + Math.abs(iy) > .05);
    const speed = sprinting ? 252 : 158;
    if (sprinting) stamina = Math.max(0, stamina - 32 * dt); else stamina = Math.min(100, stamina + 18 * dt);
    if (Math.abs(ix) + Math.abs(iy) > .03) { moveEntity(player, ix * speed * dt, iy * speed * dt, player.r); player.walk += dt * (sprinting ? 13 : 8); }
    if (pointer.seen && !mobileAim) { const wx = pointer.x + camera.x, wy = pointer.y + camera.y; player.angle = Math.atan2(wy - player.y, wx - player.x); }
    else if (mobileAim && zombies.length) {
      let target = null, nearest = 560 * 560;
      for (const z of zombies) { const d = dist2(player.x, player.y, z.x, z.y); if (d < nearest) { nearest = d; target = z; } }
      if (target) player.angle = Math.atan2(target.y - player.y, target.x - player.x);
    } else if (length > .1 && !pointer.seen) player.angle = Math.atan2(iy, ix);
    if (pointer.down || fireHeld || keys[' ']) shoot();
    camera.x += (clamp(player.x - vw / 2, 0, W - vw) - camera.x) * Math.min(1, dt * 5);
    camera.y += (clamp(player.y - vh / 2, 0, H - vh) - camera.y) * Math.min(1, dt * 5);

    for (const z of zombies) {
      const dx = player.x - z.x, dy = player.y - z.y, d = Math.hypot(dx, dy) || 1;
      z.angle = Math.atan2(dy, dx); z.attack -= dt; z.flash = Math.max(0, z.flash - dt); z.walk += dt * (z.boss ? 5 : 8);
      if (d > z.r + player.r + 2) {
        let vx = dx / d, vy = dy / d;
        if (blocked(z.x + vx * z.speed * dt, z.y + vy * z.speed * dt, z.r)) {
          const sign = Math.sin(z.x * .033 + z.y * .017) > 0 ? 1 : -1;
          const options = [z.angle + sign * .75, z.angle - sign * .75, z.angle + sign * 1.35, z.angle - sign * 1.35];
          for (const a of options) if (!blocked(z.x + Math.cos(a) * 8, z.y + Math.sin(a) * 8, z.r)) { vx = Math.cos(a); vy = Math.sin(a); break; }
        }
        moveEntity(z, vx * z.speed * dt, vy * z.speed * dt, z.r);
      } else if (z.attack <= 0 && player.hitCooldown <= 0) {
        const damage = z.boss ? 18 : z.elite ? 13 : 9;
        health = Math.max(0, health - damage); player.hitCooldown = .65; damageFlash = .35; shake = 5; z.attack = z.boss ? .8 : 1.05;
        burst(player.x, player.y, '#e0785d', 9, 110); updateHUD();
        if (!health) endGame();
      }
    }
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i], ox = b.x, oy = b.y; b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      let hit = b.life <= 0 || blocked(b.x, b.y, 2) || b.x < 0 || b.y < 0 || b.x > W || b.y > H;
      if (!hit) for (let j = zombies.length - 1; j >= 0; j--) {
        const z = zombies[j]; if (dist2(b.x, b.y, z.x, z.y) < (z.r + 3) ** 2) {
          z.hp--; z.flash = .1; burst(b.x, b.y, '#b8cc8d', 4, 50); hit = true;
          if (z.hp <= 0) {
            score += z.value; kills++; burst(z.x, z.y, z.boss ? '#e5a56a' : '#82937a', z.boss ? 26 : 12, z.boss ? 170 : 100);
            if (Math.random() < .16) pickups.push({ x: z.x, y: z.y, type: Math.random() < .68 ? 'ammo' : 'health', bob: rand(0, TAU), life: 15 });
            zombies.splice(j, 1); ui.killFeed.textContent = z.boss ? '▸ AMEAÇA PESADA ELIMINADA   +500' : `▸ HOSTIL ELIMINADO   +${z.value}`;
            ui.killFeed.classList.add('feed-show'); setTimeout(() => ui.killFeed.classList.remove('feed-show'), 1100);
          }
          break;
        }
      }
      if (hit) bullets.splice(i, 1);
    }
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i]; p.bob += dt * 3; p.life -= dt;
      if (dist2(player.x, player.y, p.x, p.y) < 34 ** 2) {
        if (p.type === 'ammo') { reserve = Math.min(300, reserve + 45); showToast('MUNIÇÃO RECOLHIDA  +45'); }
        else { health = Math.min(100, health + 30); showToast('KIT MÉDICO  +30 VIDA'); }
        pickups.splice(i, 1); updateHUD();
      } else if (p.life <= 0) pickups.splice(i, 1);
    }
    for (let i = particles.length - 1; i >= 0; i--) { const p = particles[i]; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .94; p.vy *= .94; p.life -= dt; if (p.life <= 0) particles.splice(i, 1); }
    ui.clock.textContent = formatTime(elapsed); ui.enemies.textContent = zombies.length; ui.waveProgress.style.width = `${waveTime / 30 * 100}%`;
  }

  function drawCity() {
    ctx.fillStyle = '#222c27'; ctx.fillRect(0, 0, W, H);
    // Weathered asphalt: a restrained, repeating grain makes the streets feel lived-in.
    for (const d of decals) {
      if (d.x < camera.x - 20 || d.x > camera.x + vw + 20 || d.y < camera.y - 20 || d.y > camera.y + vh + 20) continue;
      ctx.globalAlpha = d.a; ctx.fillStyle = d.r > 2 ? '#a7a995' : '#080e0b'; ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Streets and broken center lines on the city's grid.
    ctx.lineWidth = 2; ctx.setLineDash([22, 24]); ctx.strokeStyle = 'rgba(190,190,154,.25)';
    for (let x = 0; x <= W; x += 520) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y <= H; y += 500) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.setLineDash([]);
    // Curb cuts, drains and crosswalks anchor the city scale.
    for (let x = 0; x <= W; x += 520) for (let y = 0; y <= H; y += 500) {
      ctx.fillStyle = 'rgba(181,187,164,.17)';
      for (let n = 0; n < 6; n++) { ctx.fillRect(x - 31 + n * 11, y - 28, 6, 2); ctx.fillRect(x - 31 + n * 11, y + 26, 6, 2); }
    }
    for (const b of buildings) {
      if (b.x > camera.x + vw + 80 || b.x + b.w < camera.x - 80 || b.y > camera.y + vh + 80 || b.y + b.h < camera.y - 80) continue;
      // Sidewalk apron and block shadow.
      ctx.fillStyle = '#4a5046'; ctx.fillRect(b.x - 14, b.y - 14, b.w + 28, b.h + 28);
      ctx.fillStyle = '#697064'; ctx.fillRect(b.x - 13, b.y - 13, b.w + 26, b.h + 26);
      ctx.fillStyle = '#343d37'; ctx.fillRect(b.x - 9, b.y - 9, b.w + 18, b.h + 18);
      ctx.fillStyle = 'rgba(0,0,0,.33)'; ctx.fillRect(b.x + 8, b.y + 11, b.w, b.h);
      ctx.fillStyle = b.color; ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = 'rgba(191,198,174,.15)'; ctx.lineWidth = 2; ctx.strokeRect(b.x + 5, b.y + 5, b.w - 10, b.h - 10);
      // Rooftop ledges and modular details.
      ctx.fillStyle = 'rgba(8,14,11,.22)'; ctx.fillRect(b.x + 18, b.y + 20, b.w - 36, b.h - 40);
      ctx.strokeStyle = 'rgba(184,197,174,.11)'; ctx.lineWidth = 1; ctx.strokeRect(b.x + 22, b.y + 24, b.w - 44, b.h - 48);
      const cx = b.x + b.w * .5, cy = b.y + b.h * .48;
      ctx.fillStyle = ['#414a42', '#45483f', '#3e4740', '#484b42'][b.kind];
      ctx.fillRect(cx - 42, cy - 31, 84, 62);
      ctx.fillStyle = '#28312c'; ctx.fillRect(cx - 34, cy - 24, 68, 48);
      // Roof windows and vents.
      for (let i = 0; i < 5; i++) {
        const wx = b.x + 28 + i * ((b.w - 56) / 5);
        ctx.fillStyle = i % 3 === 1 ? 'rgba(224,195,124,.2)' : 'rgba(133,167,143,.2)';
        ctx.fillRect(wx, b.y + 11, 12, 3); ctx.fillRect(wx, b.y + b.h - 14, 12, 3);
      }
      for (let i = 0; i < 3; i++) {
        const vx = b.x + 28 + i * 18, vy = b.y + 36;
        ctx.fillStyle = '#59645a'; ctx.fillRect(vx, vy, 12, 17); ctx.fillStyle = '#29332d';
        for (let k = 0; k < 3; k++) ctx.fillRect(vx + 2, vy + 3 + k * 4, 8, 1);
      }
      ctx.fillStyle = 'rgba(177,190,166,.14)'; ctx.fillRect(b.x + 27, b.y + b.h - 39, b.w - 54, 2);
      ctx.fillStyle = '#475047'; ctx.fillRect(b.x + 26, b.y + b.h - 36, 36, 23);
      ctx.fillStyle = '#75806b'; ctx.fillRect(b.x + 31, b.y + b.h - 31, 24, 1);
      // A broken rooftop antenna.
      ctx.strokeStyle = 'rgba(194,204,182,.3)'; ctx.beginPath(); ctx.moveTo(b.x + b.w - 40, b.y + 39); ctx.lineTo(b.x + b.w - 40, b.y + 19); ctx.lineTo(b.x + b.w - 32, b.y + 25); ctx.stroke();
      ctx.fillStyle = '#b7c58c'; ctx.fillRect(b.x + b.w - 42, b.y + 18, 3, 3);
      // Planters on the pavement corners.
      for (const [px, py] of [[b.x - 10, b.y - 10], [b.x + b.w + 2, b.y + b.h + 2]]) {
        ctx.fillStyle = '#545b4b'; ctx.fillRect(px, py, 9, 9); ctx.fillStyle = '#66785c'; ctx.beginPath(); ctx.arc(px + 4, py + 4, 3, 0, TAU); ctx.fill();
      }
    }
    for (const c of cars) {
      if (c.x < camera.x - 80 || c.x > camera.x + vw + 80 || c.y < camera.y - 80 || c.y > camera.y + vh + 80) continue;
      ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.angle);
      ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(-c.w / 2 + 3, -c.h / 2 + 5, c.w, c.h);
      ctx.fillStyle = '#171d19'; ctx.fillRect(-c.w / 2 - 2, -c.h / 2 + 7, c.w + 4, c.h - 14);
      ctx.fillStyle = c.color; ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
      ctx.fillStyle = '#283730'; ctx.fillRect(-c.w / 2 + 4, -c.h / 2 + 10, c.w - 8, 17);
      ctx.fillStyle = '#35423a'; ctx.fillRect(-c.w / 2 + 4, -c.h / 2 + 31, c.w - 8, 14);
      ctx.fillStyle = 'rgba(220,192,132,.5)'; ctx.fillRect(-c.w / 2 + 3, -c.h / 2 + 2, 5, 2); ctx.fillRect(c.w / 2 - 8, -c.h / 2 + 2, 5, 2);
      ctx.fillStyle = 'rgba(128,26,22,.55)'; ctx.fillRect(-c.w / 2 + 3, c.h / 2 - 4, 5, 2); ctx.fillRect(c.w / 2 - 8, c.h / 2 - 4, 5, 2);
      ctx.restore();
    }
    // Sewer covers and faded lane paint.
    for (let x = 175; x < W; x += 520) for (let y = 210; y < H; y += 500) {
      ctx.strokeStyle = 'rgba(147,157,139,.18)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(x, y, 10, 5, 0, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x - 6, y); ctx.lineTo(x + 6, y); ctx.stroke();
    }
  }
  function drawZombie(z) {
    ctx.save(); ctx.translate(z.x, z.y); ctx.rotate(z.angle + Math.PI / 2);
    const bob = Math.sin(z.walk) * 1.5;
    ctx.fillStyle = 'rgba(4,8,6,.45)'; ctx.beginPath(); ctx.ellipse(2, 9, z.r * .85, z.r * .5, 0, 0, TAU); ctx.fill();
    ctx.translate(0, bob);
    const flesh = z.flash ? '#dce4bc' : z.boss ? '#82715d' : z.elite ? '#81927b' : '#748575';
    ctx.strokeStyle = flesh; ctx.lineWidth = z.boss ? 7 : 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-z.r * .35, 2); ctx.lineTo(-z.r * .75, 8 + Math.sin(z.walk) * 2); ctx.moveTo(z.r * .35, 2); ctx.lineTo(z.r * .75, 8 - Math.sin(z.walk) * 2); ctx.stroke();
    ctx.fillStyle = z.boss ? '#5d5146' : '#59675b'; ctx.beginPath(); ctx.ellipse(0, 1, z.r * .62, z.r * .8, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = flesh; ctx.beginPath(); ctx.ellipse(0, -z.r * .55, z.r * .48, z.r * .49, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#d5bda0'; ctx.fillRect(-z.r * .36, -z.r * .66, 3, 2); ctx.fillRect(z.r * .18, -z.r * .66, 3, 2);
    ctx.fillStyle = '#ea8765'; ctx.fillRect(-z.r * .27, -z.r * .63, 2, 2); ctx.fillRect(z.r * .22, -z.r * .63, 2, 2);
    ctx.fillStyle = '#342e29'; ctx.fillRect(-z.r * .16, -z.r * .34, z.r * .32, 2);
    if (z.elite || z.boss) {
      ctx.strokeStyle = z.boss ? '#d19764' : '#bd9870'; ctx.lineWidth = z.boss ? 3 : 1.5;
      ctx.beginPath(); ctx.arc(0, 0, z.r + (z.boss ? 4 : 2), 0, TAU); ctx.stroke();
      if (z.hp < z.maxHp) { ctx.fillStyle = 'rgba(10,12,10,.8)'; ctx.fillRect(-z.r, -z.r - 9, z.r * 2, 3); ctx.fillStyle = '#d99b69'; ctx.fillRect(-z.r, -z.r - 9, z.r * 2 * z.hp / z.maxHp, 3); }
    }
    ctx.restore();
  }
  function drawPlayer() {
    ctx.save(); ctx.translate(player.x, player.y); ctx.rotate(player.angle);
    const bob = Math.sin(player.walk) * (player.walk ? 1.4 : 0);
    ctx.fillStyle = 'rgba(2,6,4,.55)'; ctx.beginPath(); ctx.ellipse(0, 7, 17, 10, 0, 0, TAU); ctx.fill(); ctx.translate(0, bob);
    // Backpack and compact survivor silhouette.
    ctx.fillStyle = '#554f3c'; ctx.fillRect(-11, -7, 11, 14);
    ctx.fillStyle = '#c9d5a5'; ctx.beginPath(); ctx.ellipse(0, 0, 9, 12, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#556d58'; ctx.fillRect(-6, -8, 12, 12);
    ctx.fillStyle = '#dfd6bd'; ctx.beginPath(); ctx.arc(7, -3, 6, 0, TAU); ctx.fill();
    ctx.fillStyle = '#29362e'; ctx.fillRect(4, -5, 7, 4);
    // Rifle points precisely at the aim vector.
    ctx.fillStyle = '#202722'; ctx.fillRect(7, -3, 19, 5); ctx.fillStyle = '#73806a'; ctx.fillRect(11, -2, 11, 2);
    ctx.fillStyle = '#101511'; ctx.fillRect(17, 2, 3, 5);
    if (player.muzzle > 0) {
      ctx.fillStyle = '#fff0b0'; ctx.beginPath(); ctx.moveTo(26, -1); ctx.lineTo(39, 0); ctx.lineTo(27, 3); ctx.lineTo(31, -5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,195,104,.23)'; ctx.beginPath(); ctx.arc(28, 0, 17, 0, TAU); ctx.fill();
    }
    ctx.restore();
    if (player.hitCooldown > .4) { ctx.strokeStyle = `rgba(240,120,80,${.35 + Math.sin(elapsed * 35) * .2})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(player.x, player.y, 22, 0, TAU); ctx.stroke(); }
  }
  function render() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, vw, vh);
    const sx = shake ? rand(-shake, shake) : 0, sy = shake ? rand(-shake, shake) : 0;
    ctx.save(); ctx.translate(-camera.x + sx, -camera.y + sy);
    drawCity();
    for (const p of pickups) {
      const y = p.y + Math.sin(p.bob) * 3;
      ctx.fillStyle = 'rgba(0,0,0,.32)'; ctx.beginPath(); ctx.ellipse(p.x, p.y + 9, 13, 6, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = p.type === 'ammo' ? '#d8f36a' : '#f07850'; ctx.beginPath(); ctx.arc(p.x, y, 10, 0, TAU); ctx.fill();
      ctx.fillStyle = '#172019';
      if (p.type === 'ammo') { ctx.fillRect(p.x - 1, y - 6, 3, 12); ctx.fillRect(p.x - 4, y - 3, 9, 3); }
      else { ctx.fillRect(p.x - 2, y - 6, 4, 12); ctx.fillRect(p.x - 6, y - 2, 12, 4); }
      ctx.strokeStyle = p.type === 'ammo' ? 'rgba(216,243,106,.25)' : 'rgba(240,120,80,.25)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, y, 15, 0, TAU); ctx.stroke();
    }
    for (const z of zombies) drawZombie(z);
    drawPlayer();
    for (const b of bullets) {
      ctx.strokeStyle = 'rgba(245,224,162,.95)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(b.x - b.vx * .022, b.y - b.vy * .022); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    for (const p of particles) { ctx.globalAlpha = Math.max(0, p.life / p.max); ctx.fillStyle = p.color; ctx.fillRect(p.x, p.y, p.size, p.size); }
    ctx.globalAlpha = 1; ctx.restore();
    // A soft edge treatment, almost like a night-vision camera.
    const g = ctx.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * .22, vw / 2, vh / 2, Math.max(vw, vh) * .72);
    g.addColorStop(0, 'rgba(3,8,6,0)'); g.addColorStop(1, 'rgba(3,8,6,.3)'); ctx.fillStyle = g; ctx.fillRect(0, 0, vw, vh);
    if (damageFlash > 0) { ctx.fillStyle = `rgba(195,48,30,${damageFlash * .17})`; ctx.fillRect(0, 0, vw, vh); }
  }
  function frame(now) {
    const dt = Math.min(.035, (now - (lastTime || now)) / 1000); lastTime = now;
    if (state === 'playing') update(dt);
    render(); requestAnimationFrame(frame);
  }
  // Quiet silhouettes make the briefing screen feel like a living game world.
  zombies.push({ x: player.x + 340, y: player.y - 110, r: 12, hp: 1, maxHp: 1, speed: 0, boss: false, elite: false, angle: Math.PI, attack: 0, flash: 0, walk: 1, stuck: 0, value: 50 });
  zombies.push({ x: player.x - 270, y: player.y + 140, r: 14, hp: 2, maxHp: 2, speed: 0, boss: false, elite: true, angle: 0, attack: 0, flash: 0, walk: 2, stuck: 0, value: 90 });
  requestAnimationFrame(frame);
})();
