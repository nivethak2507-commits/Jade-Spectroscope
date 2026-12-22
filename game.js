(() => {
  'use strict';

  const STATE = {
    MENU: 'menu',
    PLAYING: 'playing',
    PAUSED: 'paused',
    GAMEOVER: 'gameover',
  };

  const CONFIG = {
    colors: {
      bgTop: '#081b18',
      bgBottom: '#040e0d',
      jade: '#4ef2b8',
      jadeSoft: 'rgba(78, 242, 184, 0.22)',
      amber: '#f7c96e',
      hazard: '#ff6b7a',
      grid: 'rgba(78, 242, 184, 0.06)',
    },
    player: {
      radius: 26,
      speed: 440,
      smoothing: 14,
    },
    spawn: {
      baseInterval: 0.95,
      minInterval: 0.34,
      ambientCount: 42,
    },
    maxIntegrity: 3,
    maxDeltaTime: 0.05,
  };

  class InputManager {
    constructor(canvas) {
      this.canvas = canvas;
      this.keys = new Set();
      this.pointerActive = false;
      this.pointerX = 0;
      this.pointerY = 0;

      this.onKeyDown = this.handleKeyDown.bind(this);
      this.onKeyUp = this.handleKeyUp.bind(this);
      this.onPointerMove = this.handlePointerMove.bind(this);
      this.onPointerDown = this.handlePointerDown.bind(this);
    }

    attach() {
      window.addEventListener('keydown', this.onKeyDown);
      window.addEventListener('keyup', this.onKeyUp);
      this.canvas.addEventListener('pointermove', this.onPointerMove);
      this.canvas.addEventListener('pointerdown', this.onPointerDown);
    }

    detach() {
      window.removeEventListener('keydown', this.onKeyDown);
      window.removeEventListener('keyup', this.onKeyUp);
      this.canvas.removeEventListener('pointermove', this.onPointerMove);
      this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    }

    handleKeyDown(event) {
      const key = event.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) {
        event.preventDefault();
      }
      this.keys.add(key);

      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(key)) {
        this.pointerActive = false;
      }
    }

    handleKeyUp(event) {
      this.keys.delete(event.key.toLowerCase());
    }

    updatePointer(event) {
      const rect = this.canvas.getBoundingClientRect();
      this.pointerX = event.clientX - rect.left;
      this.pointerY = event.clientY - rect.top;
      this.pointerActive = true;
    }

    handlePointerMove(event) {
      this.updatePointer(event);
    }

    handlePointerDown(event) {
      this.updatePointer(event);
    }

    getMovementAxis() {
      let x = 0;
      let y = 0;
      if (this.keys.has('arrowleft') || this.keys.has('a')) x -= 1;
      if (this.keys.has('arrowright') || this.keys.has('d')) x += 1;
      if (this.keys.has('arrowup') || this.keys.has('w')) y -= 1;
      if (this.keys.has('arrowdown') || this.keys.has('s')) y += 1;

      const length = Math.hypot(x, y);
      if (length > 1) {
        x /= length;
        y /= length;
      }
      return { x, y };
    }
  }

  class JadeSpectroscopeGame {
    constructor() {
      this.canvas = document.getElementById('game-canvas');
      this.ctx = this.canvas.getContext('2d');

      this.ui = {
        hud: document.getElementById('hud'),
        score: document.getElementById('score-value'),
        combo: document.getElementById('combo-value'),
        integrity: document.getElementById('integrity-value'),
        finalScore: document.getElementById('final-score'),
        titleOverlay: document.getElementById('title-overlay'),
        pauseOverlay: document.getElementById('pause-overlay'),
        gameoverOverlay: document.getElementById('gameover-overlay'),
        startBtn: document.getElementById('start-btn'),
        resumeBtn: document.getElementById('resume-btn'),
        restartPauseBtn: document.getElementById('restart-pause-btn'),
        restartBtn: document.getElementById('restart-btn'),
      };

      this.input = new InputManager(this.canvas);
      this.state = STATE.MENU;
      this.width = 0;
      this.height = 0;
      this.dpr = 1;

      this.rafId = null;
      this.lastTime = 0;
      this.elapsed = 0;

      this.score = 0;
      this.combo = 1;
      this.integrity = CONFIG.maxIntegrity;
      this.spawnTimer = 0;

      this.player = {
        x: 0,
        y: 0,
        radius: CONFIG.player.radius,
        angle: 0,
        pulse: 0,
      };

      this.motes = [];
      this.bursts = [];
      this.ambientStars = [];

      this.onResize = this.handleResize.bind(this);
      this.onGlobalKeyDown = this.handleGlobalKeyDown.bind(this);
      this.loop = this.loop.bind(this);
    }

    init() {
      this.handleResize();
      this.seedAmbientStars();
      this.centerPlayer();
      this.bindEvents();
      this.updateUI();

      this.lastTime = performance.now();
      this.rafId = requestAnimationFrame(this.loop);
    }

    bindEvents() {
      this.input.attach();
      window.addEventListener('resize', this.onResize);
      window.addEventListener('keydown', this.onGlobalKeyDown);

      this.ui.startBtn.addEventListener('click', () => this.start());
      this.ui.resumeBtn.addEventListener('click', () => this.togglePause());
      this.ui.restartPauseBtn.addEventListener('click', () => this.start());
      this.ui.restartBtn.addEventListener('click', () => this.start());
    }

    handleGlobalKeyDown(event) {
      if (event.code === 'Space' || event.key.toLowerCase() === 'p') {
        if (this.state === STATE.PLAYING || this.state === STATE.PAUSED) {
          event.preventDefault();
          this.togglePause();
        }
      } else if (event.key === 'Enter' && (this.state === STATE.MENU || this.state === STATE.GAMEOVER)) {
        event.preventDefault();
        this.start();
      }
    }

    handleResize() {
      const rect = this.canvas.parentElement.getBoundingClientRect();
      this.width = Math.max(320, Math.floor(rect.width));
      this.height = Math.max(240, Math.floor(rect.height));
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);

      this.canvas.width = Math.floor(this.width * this.dpr);
      this.canvas.height = Math.floor(this.height * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      if (this.player.x === 0 && this.player.y === 0) {
        this.centerPlayer();
      } else {
        this.player.x = Math.min(Math.max(this.player.x, this.player.radius), this.width - this.player.radius);
        this.player.y = Math.min(Math.max(this.player.y, this.player.radius), this.height - this.player.radius);
      }
    }

    seedAmbientStars() {
      this.ambientStars = Array.from({ length: CONFIG.spawn.ambientCount }, () => ({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        r: 0.8 + Math.random() * 1.8,
        speed: 8 + Math.random() * 18,
        alpha: 0.18 + Math.random() * 0.45,
        phase: Math.random() * Math.PI * 2,
      }));
    }

    centerPlayer() {
      this.player.x = this.width / 2;
      this.player.y = this.height * 0.72;
    }

    start() {
      this.state = STATE.PLAYING;
      this.score = 0;
      this.combo = 1;
      this.integrity = CONFIG.maxIntegrity;
      this.spawnTimer = 0.2;
      this.motes = [];
      this.bursts = [];
      this.centerPlayer();
      this.updateUI();
    }

    togglePause() {
      if (this.state === STATE.PLAYING) {
        this.state = STATE.PAUSED;
      } else if (this.state === STATE.PAUSED) {
        this.state = STATE.PLAYING;
        this.lastTime = performance.now();
      }
      this.updateUI();
    }

    endGame() {
      this.state = STATE.GAMEOVER;
      this.ui.finalScore.textContent = String(this.score);
      this.updateUI();
    }

    updateUI() {
      this.ui.score.textContent = String(this.score);
      this.ui.combo.textContent = `x${this.combo}`;
      this.ui.integrity.textContent = String(this.integrity);

      this.ui.hud.classList.toggle('hidden', this.state === STATE.MENU);
      this.ui.titleOverlay.classList.toggle('hidden', this.state !== STATE.MENU);
      this.ui.pauseOverlay.classList.toggle('hidden', this.state !== STATE.PAUSED);
      this.ui.gameoverOverlay.classList.toggle('hidden', this.state !== STATE.GAMEOVER);
    }

    spawnMote() {
      const margin = 36;
      const roll = Math.random();
      let kind = 'jade';
      if (roll > 0.78) {
        kind = 'hazard';
      } else if (roll > 0.56) {
        kind = 'amber';
      }

      const speedBase = 105 + Math.min(this.score * 0.9, 190);
      this.motes.push({
        x: margin + Math.random() * Math.max(40, this.width - margin * 2),
        y: -24,
        r: kind === 'hazard' ? 13 : kind === 'amber' ? 11 : 10,
        vy: speedBase + Math.random() * 55,
        vx: (Math.random() - 0.5) * 32,
        kind,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 3,
      });
    }

    emitBurst(x, y, color, count = 12) {
      for (let i = 0; i < count; i += 1) {
        const angle = (Math.PI * 2 * i) / count + Math.random() * 0.35;
        const speed = 55 + Math.random() * 145;
        this.bursts.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 0.45 + Math.random() * 0.25,
          maxLife: 0.7,
          r: 2 + Math.random() * 2.6,
          color,
        });
      }
    }

    update(dt) {
      this.elapsed += dt;

      // Ambient particles always drift gently for a live canvas
      for (const star of this.ambientStars) {
        star.y += star.speed * dt;
        if (star.y > this.height + 6) {
          star.y = -6;
          star.x = Math.random() * this.width;
        }
      }

      this.player.angle += dt * (this.state === STATE.PLAYING ? 1.15 : 0.45);
      this.player.pulse = Math.max(0, this.player.pulse - dt * 3);

      if (this.state !== STATE.PLAYING) {
        this.updateBursts(dt);
        return;
      }

      // Player movement
      const axis = this.input.getMovementAxis();
      if (axis.x !== 0 || axis.y !== 0) {
        this.player.x += axis.x * CONFIG.player.speed * dt;
        this.player.y += axis.y * CONFIG.player.speed * dt;
      } else if (this.input.pointerActive) {
        const lerp = 1 - Math.exp(-CONFIG.player.smoothing * dt);
        this.player.x += (this.input.pointerX - this.player.x) * lerp;
        this.player.y += (this.input.pointerY - this.player.y) * lerp;
      }

      this.player.x = Math.min(Math.max(this.player.x, this.player.radius), this.width - this.player.radius);
      this.player.y = Math.min(Math.max(this.player.y, this.player.radius), this.height - this.player.radius);

      // Spawning
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnMote();
        const ramp = Math.min(this.score * 0.004, CONFIG.spawn.baseInterval - CONFIG.spawn.minInterval);
        this.spawnTimer = CONFIG.spawn.baseInterval - ramp;
      }

      // Motes & collisions
      for (let i = this.motes.length - 1; i >= 0; i -= 1) {
        const mote = this.motes[i];
        mote.x += mote.vx * dt;
        mote.y += mote.vy * dt;
        mote.angle += mote.spin * dt;

        const dist = Math.hypot(mote.x - this.player.x, mote.y - this.player.y);
        if (dist <= this.player.radius + mote.r) {
          if (mote.kind === 'hazard') {
            this.integrity -= 1;
            this.combo = 1;
            this.player.pulse = 1;
            this.emitBurst(mote.x, mote.y, CONFIG.colors.hazard, 16);
            this.motes.splice(i, 1);
            this.updateUI();

            if (this.integrity <= 0) {
              this.endGame();
              return;
            }
            continue;
          }

          const points = mote.kind === 'amber' ? 20 : 10;
          this.score += points * this.combo;
          this.combo = Math.min(8, this.combo + 1);
          this.player.pulse = 0.7;
          this.emitBurst(
            mote.x,
            mote.y,
            mote.kind === 'amber' ? CONFIG.colors.amber : CONFIG.colors.jade,
            12
          );
          this.motes.splice(i, 1);
          this.updateUI();
          continue;
        }

        if (mote.y > this.height + 30) {
          if (mote.kind !== 'hazard' && this.combo > 1) {
            this.combo = Math.max(1, this.combo - 1);
            this.updateUI();
          }
          this.motes.splice(i, 1);
        }
      }

      this.updateBursts(dt);
    }

    updateBursts(dt) {
      for (let i = this.bursts.length - 1; i >= 0; i -= 1) {
        const p = this.bursts[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.96;
        p.vy *= 0.96;
        p.life -= dt;
        if (p.life <= 0) {
          this.bursts.splice(i, 1);
        }
      }
    }

    renderBackground() {
      const { ctx, width, height } = this;
      const grad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.35,
        Math.min(width, height) * 0.08,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.85
      );
      grad.addColorStop(0, '#0f302a');
      grad.addColorStop(0.55, CONFIG.colors.bgTop);
      grad.addColorStop(1, CONFIG.colors.bgBottom);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // Subtle spectroscope reticle rings
      ctx.save();
      ctx.translate(width / 2, height / 2);
      ctx.strokeStyle = CONFIG.colors.grid;
      ctx.lineWidth = 1;
      const maxR = Math.min(width, height) * 0.45;
      for (let i = 1; i <= 3; i += 1) {
        ctx.beginPath();
        ctx.arc(0, 0, (maxR * i) / 3, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      // Ambient drifting motes
      for (const star of this.ambientStars) {
        const twinkle = 0.65 + 0.35 * Math.sin(this.elapsed * 2 + star.phase);
        ctx.fillStyle = `rgba(78, 242, 184, ${(star.alpha * twinkle).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    renderPlayer() {
      const { ctx, player } = this;
      const r = player.radius + player.pulse * 7;

      ctx.save();
      ctx.translate(player.x, player.y);

      // Soft outer halo
      const halo = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 2.1);
      halo.addColorStop(0, 'rgba(78, 242, 184, 0.35)');
      halo.addColorStop(1, 'rgba(78, 242, 184, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, r * 2.1, 0, Math.PI * 2);
      ctx.fill();

      // Rotating outer brass/jade ring
      ctx.rotate(player.angle);
      ctx.strokeStyle = CONFIG.colors.jade;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();

      // Inner triangular prism
      ctx.beginPath();
      for (let i = 0; i < 3; i += 1) {
        const a = (Math.PI * 2 * i) / 3;
        const px = Math.cos(a) * (r * 0.62);
        const py = Math.sin(a) * (r * 0.62);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(78, 242, 184, 0.25)';
      ctx.fill();
      ctx.strokeStyle = CONFIG.colors.amber;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.restore();
    }

    renderMotes() {
      const { ctx } = this;
      for (const mote of this.motes) {
        ctx.save();
        ctx.translate(mote.x, mote.y);
        ctx.rotate(mote.angle);

        if (mote.kind === 'hazard') {
          ctx.fillStyle = CONFIG.colors.hazard;
          ctx.shadowColor = CONFIG.colors.hazard;
          ctx.shadowBlur = 14;
          ctx.beginPath();
          for (let i = 0; i < 4; i += 1) {
            const a = (Math.PI / 2) * i;
            ctx.lineTo(Math.cos(a) * mote.r, Math.sin(a) * mote.r);
            const b = a + Math.PI / 4;
            ctx.lineTo(Math.cos(b) * (mote.r * 0.45), Math.sin(b) * (mote.r * 0.45));
          }
          ctx.closePath();
          ctx.fill();
        } else {
          const color = mote.kind === 'amber' ? CONFIG.colors.amber : CONFIG.colors.jade;
          ctx.fillStyle = color;
          ctx.shadowColor = color;
          ctx.shadowBlur = 14;
          ctx.beginPath();
          ctx.moveTo(0, -mote.r);
          ctx.lineTo(mote.r * 0.85, 0);
          ctx.lineTo(0, mote.r);
          ctx.lineTo(-mote.r * 0.85, 0);
          ctx.closePath();
          ctx.fill();
        }

        ctx.restore();
      }
    }

    renderBursts() {
      const { ctx } = this;
      for (const p of this.bursts) {
        const alpha = Math.max(0, p.life / p.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    render() {
      this.renderBackground();
      this.renderMotes();
      this.renderPlayer();
      this.renderBursts();
    }

    loop(timestamp) {
      const rawDt = (timestamp - this.lastTime) / 1000;
      this.lastTime = timestamp;
      const dt = Math.min(Math.max(rawDt, 0), CONFIG.maxDeltaTime);

      this.update(dt);
      this.render();

      this.rafId = requestAnimationFrame(this.loop);
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const game = new JadeSpectroscopeGame();
    game.init();
  });
})();
