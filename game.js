(() => {
  'use strict';

  const STATE = {
    MENU: 'menu',
    STORY: 'story',
    LEVELS: 'levels',
    INSTRUCTIONS: 'instructions',
    EXIT: 'exit',
    PLAYING: 'playing',
    PAUSED: 'paused',
    COMPLETE: 'complete',
    GAMEOVER: 'gameover',
  };

  const ELEMENTS = [
    { name: 'Jade', glyph: '玉', lines: [0.16, 0.74] },
    { name: 'Amber', glyph: '琥', lines: [0.44, 0.86] },
    { name: 'Mist', glyph: '雾', lines: [0.24, 0.62] },
    { name: 'Iron', glyph: '铁', lines: [0.12, 0.56] },
    { name: 'Lotus', glyph: '莲', lines: [0.18, 0.51, 0.75] },
    { name: 'Storm', glyph: '雷', lines: [0.28, 0.43, 0.68, 0.86] },
  ];

  const STORAGE_KEY = 'jade_spectroscope_level1_done';
  const CHALLENGE_BEST_KEY = 'jade_spectroscope_challenge_best';

  const LEVELS = [
    {
      label: '1',
      name: 'Beginner Spectroscope',
      integrity: 3,
      baseInterval: 0.92,
      minInterval: 0.42,
      speedBonus: 0,
      hazardRate: 0.18,
      targetScore: 150,
    },
    {
      label: '2',
      name: 'Advanced Spectroscope',
      integrity: 3,
      baseInterval: 0.64,
      minInterval: 0.28,
      speedBonus: 65,
      hazardRate: 0.28,
      targetScore: null,
    },
  ];

  class SoundManager {
    constructor() {
      this.enabled = true;
      this.ctx = null;
      this.bgmTimer = null;
      this.bgmStep = 0;
    }

    ensureContext() {
      if (!this.enabled) return null;
      if (!this.ctx && (window.AudioContext || window.webkitAudioContext)) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      this.startMusic();
      return this.ctx;
    }

    startMusic() {
      if (!this.enabled || this.bgmTimer) return;
      // Gentle pentatonic imperial garden melody (D4, E4, G4, A4, B4, D5)
      const scale = [293.66, 329.63, 392.0, 440.0, 493.88, 587.33];
      const pattern = [0, 2, 3, 4, 3, 2, 1, 2, 5, 4, 3, 1];
      this.bgmTimer = window.setInterval(() => {
        if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
        const note = scale[pattern[this.bgmStep % pattern.length]];
        this.bgmStep += 1;
        this.playRawTone(note, 1.4, 'sine', 0.018);
      }, 1100);
    }

    stopMusic() {
      if (this.bgmTimer) {
        window.clearInterval(this.bgmTimer);
        this.bgmTimer = null;
      }
    }

    toggle() {
      this.enabled = !this.enabled;
      if (this.enabled) {
        this.playTone(587.33, 0.08, 'sine', 0.06);
        this.startMusic();
      } else {
        this.stopMusic();
      }
      return this.enabled;
    }

    playRawTone(freq, duration = 0.1, type = 'sine', volume = 0.05) {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    }

    playTone(freq, duration = 0.1, type = 'sine', volume = 0.05) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.playRawTone(freq, duration, type, volume);
    }

    playClick() {
      this.playTone(523.25, 0.06, 'triangle', 0.04);
    }

    playActivate() {
      this.playTone(440, 0.14, 'sine', 0.045);
      window.setTimeout(() => this.playTone(659.25, 0.18, 'sine', 0.04), 70);
    }

    playCatch(isAmber) {
      this.playTone(isAmber ? 783.99 : 659.25, 0.14, 'sine', 0.055);
      if (isAmber) {
        window.setTimeout(() => this.playTone(1046.5, 0.2, 'sine', 0.045), 65);
      }
    }

    playHit() {
      this.playTone(196, 0.18, 'sawtooth', 0.045);
    }
  }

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

  class GardenScene {
    constructor() {
      this.width = 0;
      this.height = 0;
      this.bambooBack = [];
      this.bambooFront = [];
      this.lanterns = [];
      this.clouds = [];
      this.fireflies = [];
    }

    resize(width, height) {
      this.width = width;
      this.height = height;
      this.buildScene();
    }

    buildScene() {
      const { width: w, height: h } = this;

      // Distant mist clouds
      this.clouds = Array.from({ length: 5 }, (_, i) => ({
        x: (w * i) / 4 + Math.random() * 80,
        y: h * (0.14 + (i % 3) * 0.08),
        scale: 0.75 + Math.random() * 0.7,
        speed: 4 + Math.random() * 7,
        alpha: 0.07 + Math.random() * 0.06,
      }));

      // Bamboo stalks framing both sides (back & front layers)
      this.bambooBack = [];
      this.bambooFront = [];
      const addCluster = (target, side, count, minX, maxX, baseColor, leafColor, thickness) => {
        for (let i = 0; i < count; i += 1) {
          const t = count > 1 ? i / (count - 1) : 0.5;
          const x = side === 'left'
            ? minX + t * (maxX - minX)
            : w - (minX + t * (maxX - minX));
          const tilt = (side === 'left' ? 1 : -1) * (0.04 + Math.random() * 0.08);
          target.push({
            x,
            baseY: h + 12,
            height: h * (0.58 + Math.random() * 0.42),
            segments: 6 + Math.floor(Math.random() * 4),
            thickness: thickness * (0.78 + Math.random() * 0.42),
            tilt,
            swayPhase: Math.random() * Math.PI * 2,
            swaySpeed: 0.8 + Math.random() * 0.6,
            baseColor,
            leafColor,
            side,
          });
        }
      };

      const sideSpread = Math.min(w * 0.2, 220);
      addCluster(this.bambooBack, 'left', 4, 8, sideSpread * 0.95, '#133831', '#1b4f44', 9);
      addCluster(this.bambooBack, 'right', 4, 8, sideSpread * 0.95, '#133831', '#1b4f44', 9);
      addCluster(this.bambooFront, 'left', 3, 2, sideSpread * 0.6, '#0b2621', '#195446', 14);
      addCluster(this.bambooFront, 'right', 3, 2, sideSpread * 0.6, '#0b2621', '#195446', 14);

      // Hanging imperial lanterns (pavilion eaves + terrace posts)
      const cx = w * 0.5;
      const pavW = Math.min(w * 0.48, 420);
      const terraceY = h * 0.64;
      this.lanterns = [
        { x: cx - pavW * 0.44, y: terraceY - pavW * 0.34, scale: 0.85, phase: 0.2, rope: 18 },
        { x: cx + pavW * 0.44, y: terraceY - pavW * 0.34, scale: 0.85, phase: 1.7, rope: 18 },
        { x: cx - pavW * 0.26, y: terraceY - pavW * 0.16, scale: 0.72, phase: 2.9, rope: 14 },
        { x: cx + pavW * 0.26, y: terraceY - pavW * 0.16, scale: 0.72, phase: 4.1, rope: 14 },
        { x: w * 0.16, y: terraceY - 22, scale: 1.0, phase: 0.9, rope: 10 },
        { x: w * 0.84, y: terraceY - 22, scale: 1.0, phase: 3.4, rope: 10 },
      ];

      // Magical jade & gold fireflies
      this.fireflies = Array.from({ length: 28 }, () => ({
        x: Math.random() * w,
        y: h * (0.18 + Math.random() * 0.76),
        r: 1.2 + Math.random() * 2.1,
        vx: (Math.random() - 0.5) * 14,
        vy: -5 - Math.random() * 11,
        phase: Math.random() * Math.PI * 2,
        isGold: Math.random() > 0.55,
      }));
    }

    update(dt) {
      const { width: w, height: h } = this;
      for (const cloud of this.clouds) {
        cloud.x += cloud.speed * dt;
        if (cloud.x > w + 180) cloud.x = -180;
      }

      for (const f of this.fireflies) {
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        if (f.y < h * 0.12) {
          f.y = h * 0.96;
          f.x = Math.random() * w;
        }
        if (f.x < -10) f.x = w + 10;
        if (f.x > w + 10) f.x = -10;
      }
    }

    render(ctx, elapsed) {
      const { width: w, height: h } = this;
      const horizonY = h * 0.64;

      this.drawSkyAndMoon(ctx, w, h, elapsed);
      this.drawClouds(ctx);
      this.drawMountains(ctx, w, h, horizonY);
      this.drawBambooLayer(ctx, this.bambooBack, elapsed);
      this.drawImperialPavilion(ctx, w * 0.5, horizonY, Math.min(w * 0.48, 420));
      this.drawTerraceAndPathway(ctx, w, h, horizonY);
      this.drawBalustrade(ctx, w, horizonY);
      this.drawBambooLayer(ctx, this.bambooFront, elapsed);
      this.drawLanterns(ctx, elapsed);
      this.drawFireflies(ctx, elapsed);
    }

    drawSkyAndMoon(ctx, w, h, elapsed) {
      const sky = ctx.createLinearGradient(0, 0, 0, h * 0.72);
      sky.addColorStop(0, '#051116');
      sky.addColorStop(0.38, '#0b2528');
      sky.addColorStop(0.75, '#123a35');
      sky.addColorStop(1, '#18473e');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // Luminous moon with jade-gold aura
      const mx = w * 0.5;
      const my = h * 0.22;
      const mr = Math.min(w, h) * 0.085;
      const pulse = 1 + Math.sin(elapsed * 0.6) * 0.03;

      const halo = ctx.createRadialGradient(mx, my, mr * 0.5, mx, my, mr * 3.8 * pulse);
      halo.addColorStop(0, 'rgba(247, 232, 185, 0.34)');
      halo.addColorStop(0.35, 'rgba(110, 235, 192, 0.14)');
      halo.addColorStop(1, 'rgba(10, 35, 32, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(mx, my, mr * 3.8 * pulse, 0, Math.PI * 2);
      ctx.fill();

      const disc = ctx.createRadialGradient(mx - mr * 0.2, my - mr * 0.2, mr * 0.1, mx, my, mr);
      disc.addColorStop(0, '#fff9e6');
      disc.addColorStop(0.8, '#f0dc9e');
      disc.addColorStop(1, '#c9b47a');
      ctx.fillStyle = disc;
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, Math.PI * 2);
      ctx.fill();
    }

    drawClouds(ctx) {
      for (const c of this.clouds) {
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.scale(c.scale, c.scale);
        ctx.fillStyle = `rgba(170, 230, 210, ${c.alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, 110, 16, 0, 0, Math.PI * 2);
        ctx.ellipse(-42, -8, 52, 14, 0, 0, Math.PI * 2);
        ctx.ellipse(46, -6, 60, 12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    drawMountains(ctx, w, h, horizonY) {
      const drawRidge = (color, baseOffset, peaks) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(0, h);
        ctx.lineTo(0, horizonY - baseOffset);
        peaks.forEach(([px, py]) => {
          ctx.lineTo(px * w, horizonY - py * h);
        });
        ctx.lineTo(w, horizonY - baseOffset);
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fill();
      };

      drawRidge('rgba(12, 42, 39, 0.72)', 65, [
        [0.12, 0.24], [0.26, 0.14], [0.38, 0.27], [0.5, 0.18],
        [0.64, 0.29], [0.78, 0.16], [0.9, 0.23],
      ]);
      drawRidge('rgba(8, 30, 28, 0.88)', 35, [
        [0.08, 0.16], [0.22, 0.09], [0.34, 0.18], [0.46, 0.08],
        [0.58, 0.14], [0.72, 0.19], [0.86, 0.1],
      ]);
    }

    drawCurvedRoof(ctx, cx, y, width, height, fill, trim) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(cx - width * 0.56, y + height * 0.12);
      ctx.quadraticCurveTo(cx - width * 0.3, y - height * 0.08, cx, y - height);
      ctx.quadraticCurveTo(cx + width * 0.3, y - height * 0.08, cx + width * 0.56, y + height * 0.12);
      ctx.quadraticCurveTo(cx + width * 0.42, y + height * 0.32, cx, y + height * 0.26);
      ctx.quadraticCurveTo(cx - width * 0.42, y + height * 0.32, cx - width * 0.56, y + height * 0.12);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();

      // Jade/gold ridge trim
      ctx.strokeStyle = trim;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Center jade finial
      ctx.fillStyle = '#4ef2b8';
      ctx.beginPath();
      ctx.arc(cx, y - height - 5, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawImperialPavilion(ctx, cx, baseY, pavW) {
      const lowerH = pavW * 0.26;
      const upperW = pavW * 0.64;
      const upperH = pavW * 0.18;

      // Soft warm sanctuary glow behind pillars
      const glow = ctx.createRadialGradient(cx, baseY - lowerH * 0.45, 10, cx, baseY - lowerH * 0.45, pavW * 0.48);
      glow.addColorStop(0, 'rgba(247, 201, 110, 0.28)');
      glow.addColorStop(1, 'rgba(247, 201, 110, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, baseY - lowerH * 0.45, pavW * 0.48, 0, Math.PI * 2);
      ctx.fill();

      // Lower hall interior
      ctx.fillStyle = '#1b1614';
      ctx.fillRect(cx - pavW * 0.32, baseY - lowerH, pavW * 0.64, lowerH);

      // Glowing lattice doorway
      const doorW = pavW * 0.18;
      const doorH = lowerH * 0.72;
      const doorGrad = ctx.createLinearGradient(0, baseY - doorH, 0, baseY);
      doorGrad.addColorStop(0, '#f7c96e');
      doorGrad.addColorStop(1, '#b8682b');
      ctx.fillStyle = doorGrad;
      ctx.globalAlpha = 0.72;
      ctx.fillRect(cx - doorW / 2, baseY - doorH, doorW, doorH);
      ctx.globalAlpha = 1;

      // Vermilion pillars
      ctx.fillStyle = '#7a2824';
      [-0.31, -0.14, 0.14, 0.31].forEach((offset) => {
        ctx.fillRect(cx + pavW * offset - 4, baseY - lowerH, 8, lowerH);
      });

      // Lower upturned roof
      this.drawCurvedRoof(ctx, cx, baseY - lowerH - 4, pavW, pavW * 0.16, '#0d3b34', '#4ef2b8');

      // Upper tier walls & glowing windows
      const upperBaseY = baseY - lowerH - pavW * 0.12;
      ctx.fillStyle = '#151f1d';
      ctx.fillRect(cx - upperW * 0.28, upperBaseY - upperH, upperW * 0.56, upperH);
      ctx.fillStyle = 'rgba(247, 201, 110, 0.58)';
      ctx.fillRect(cx - upperW * 0.12, upperBaseY - upperH * 0.72, upperW * 0.24, upperH * 0.48);

      // Upper upturned roof
      this.drawCurvedRoof(ctx, cx, upperBaseY - upperH, upperW, pavW * 0.14, '#0f473e', '#f7c96e');
    }

    drawTerraceAndPathway(ctx, w, h, horizonY) {
      // Terrace ground plane
      const ground = ctx.createLinearGradient(0, horizonY, 0, h);
      ground.addColorStop(0, '#0f2c28');
      ground.addColorStop(0.45, '#0a201e');
      ground.addColorStop(1, '#061412');
      ctx.fillStyle = ground;
      ctx.fillRect(0, horizonY, w, h - horizonY);

      // Perspective stone pathway
      const topHalf = Math.min(w * 0.075, 76);
      const botHalf = Math.min(w * 0.34, 340);
      const cx = w * 0.5;

      const pathGrad = ctx.createLinearGradient(0, horizonY, 0, h);
      pathGrad.addColorStop(0, '#1e423c');
      pathGrad.addColorStop(0.55, '#152e2a');
      pathGrad.addColorStop(1, '#0d1f1d');

      ctx.fillStyle = pathGrad;
      ctx.beginPath();
      ctx.moveTo(cx - topHalf, horizonY);
      ctx.lineTo(cx + topHalf, horizonY);
      ctx.lineTo(cx + botHalf, h);
      ctx.lineTo(cx - botHalf, h);
      ctx.closePath();
      ctx.fill();

      // Jade-inlaid border edges
      ctx.strokeStyle = 'rgba(78, 242, 184, 0.28)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - topHalf, horizonY);
      ctx.lineTo(cx - botHalf, h);
      ctx.moveTo(cx + topHalf, horizonY);
      ctx.lineTo(cx + botHalf, h);
      ctx.stroke();

      // Perspective flagstone seams
      const rows = 8;
      ctx.strokeStyle = 'rgba(78, 242, 184, 0.14)';
      ctx.lineWidth = 1.2;
      for (let i = 1; i < rows; i += 1) {
        const t = (i / rows) ** 1.45;
        const y = horizonY + (h - horizonY) * t;
        const half = topHalf + (botHalf - topHalf) * t;
        ctx.beginPath();
        ctx.moveTo(cx - half, y);
        ctx.lineTo(cx + half, y);
        ctx.stroke();
      }

      // Subtle jade medallion inlay at the center of the courtyard
      const medY = horizonY + (h - horizonY) * 0.42;
      ctx.save();
      ctx.translate(cx, medY);
      ctx.scale(1, 0.34);
      ctx.strokeStyle = 'rgba(78, 242, 184, 0.3)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, Math.min(w * 0.11, 90), 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(247, 201, 110, 0.24)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, Math.min(w * 0.075, 62), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    drawBalustrade(ctx, w, horizonY) {
      const railH = 26;
      const railY = horizonY - railH;
      const gapHalf = Math.min(w * 0.082, 82);
      const cx = w * 0.5;

      const drawSide = (x0, x1) => {
        ctx.fillStyle = '#173832';
        ctx.fillRect(x0, railY, x1 - x0, 6);
        ctx.fillStyle = '#102925';
        ctx.fillRect(x0, horizonY - 6, x1 - x0, 6);

        const span = x1 - x0;
        const posts = Math.max(2, Math.floor(span / 88));
        for (let i = 0; i <= posts; i += 1) {
          const px = x0 + (span * i) / posts;
          ctx.fillStyle = '#1c443c';
          ctx.fillRect(px - 5, railY - 6, 10, railH + 6);
          // Carved glowing jade orb finial
          ctx.fillStyle = '#4ef2b8';
          ctx.beginPath();
          ctx.arc(px, railY - 9, 3.6, 0, Math.PI * 2);
          ctx.fill();
        }
      };

      drawSide(0, cx - gapHalf);
      drawSide(cx + gapHalf, w);
    }

    drawBambooLayer(ctx, stalks, elapsed) {
      for (const s of stalks) {
        const sway = Math.sin(elapsed * s.swaySpeed + s.swayPhase) * 0.032;
        const segH = s.height / s.segments;
        let x = s.x;
        let y = s.baseY;
        let angle = s.tilt + sway;

        ctx.save();
        for (let i = 0; i < s.segments; i += 1) {
          const nx = x + Math.sin(angle) * segH;
          const ny = y - Math.cos(angle) * segH;
          const thick = s.thickness * (1 - i * 0.06);

          ctx.strokeStyle = s.baseColor;
          ctx.lineWidth = thick;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(nx, ny);
          ctx.stroke();

          // Bamboo node highlight
          ctx.strokeStyle = 'rgba(78, 242, 184, 0.22)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(nx - thick * 0.55, ny);
          ctx.lineTo(nx + thick * 0.55, ny);
          ctx.stroke();

          // Leaf clusters on upper segments
          if (i >= 2) {
            const dir = (i % 2 === 0 ? 1 : -1) * (s.side === 'left' ? 1 : -1);
            this.drawBambooLeaves(ctx, nx, ny, dir, s.leafColor, 18 + (i % 3) * 7);
          }

          x = nx;
          y = ny;
          angle += sway * 0.45;
        }
        ctx.restore();
      }
    }

    drawBambooLeaves(ctx, x, y, dir, color, len) {
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = color;
      [-0.45, -0.05, 0.38].forEach((a) => {
        ctx.save();
        ctx.rotate(dir > 0 ? a : Math.PI - a);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(len * 0.5, -5, len, 0);
        ctx.quadraticCurveTo(len * 0.5, 5, 0, 0);
        ctx.fill();
        ctx.restore();
      });
      ctx.restore();
    }

    drawLanterns(ctx, elapsed) {
      for (const l of this.lanterns) {
        const sway = Math.sin(elapsed * 1.15 + l.phase) * 0.08;
        ctx.save();
        ctx.translate(l.x, l.y);
        ctx.rotate(sway);
        ctx.scale(l.scale, l.scale);

        // Cord
        ctx.strokeStyle = '#d9b56c';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, -l.rope);
        ctx.lineTo(0, 0);
        ctx.stroke();

        // Warm ambient light pool
        const pulse = 0.92 + Math.sin(elapsed * 2.8 + l.phase) * 0.08;
        const glow = ctx.createRadialGradient(0, 12, 4, 0, 12, 58 * pulse);
        glow.addColorStop(0, 'rgba(255, 200, 105, 0.42)');
        glow.addColorStop(0.5, 'rgba(235, 110, 62, 0.16)');
        glow.addColorStop(1, 'rgba(235, 110, 62, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 12, 58 * pulse, 0, Math.PI * 2);
        ctx.fill();

        // Lantern body
        const body = ctx.createRadialGradient(0, 11, 2, 0, 12, 16);
        body.addColorStop(0, '#fff2b8');
        body.addColorStop(0.55, '#f07b3a');
        body.addColorStop(1, '#9e281e');
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.ellipse(0, 12, 11, 13, 0, 0, Math.PI * 2);
        ctx.fill();

        // Gold caps & tassel
        ctx.fillStyle = '#d9a74a';
        ctx.fillRect(-6, -1, 12, 3);
        ctx.fillRect(-6, 23, 12, 3);
        ctx.strokeStyle = '#d94d3b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, 26);
        ctx.lineTo(0, 35);
        ctx.stroke();

        ctx.restore();
      }
    }

    drawFireflies(ctx, elapsed) {
      for (const f of this.fireflies) {
        const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(elapsed * 2.1 + f.phase));
        const color = f.isGold
          ? `rgba(247, 201, 110, ${twinkle.toFixed(3)})`
          : `rgba(78, 242, 184, ${twinkle.toFixed(3)})`;
        ctx.save();
        ctx.fillStyle = color;
        ctx.shadowColor = f.isGold ? '#f7c96e' : '#4ef2b8';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  class JadeSpectroscopeGame {
    constructor() {
      this.canvas = document.getElementById('game-canvas');
      this.ctx = this.canvas.getContext('2d');

      this.ui = {
        hud: document.getElementById('hud'),
        level: document.getElementById('level-value'),
        score: document.getElementById('score-value'),
        timer: document.getElementById('timer-value'),
        objectives: document.getElementById('objectives-value'),
        dangerFill: document.getElementById('hud-danger-fill'),
        hudPauseBtn: document.getElementById('hud-pause-btn'),
        hudRestartBtn: document.getElementById('hud-restart-btn'),
        finalScore: document.getElementById('final-score'),
        titleOverlay: document.getElementById('title-overlay'),
        storyOverlay: document.getElementById('story-overlay'),
        levelsOverlay: document.getElementById('levels-overlay'),
        instructionsOverlay: document.getElementById('instructions-overlay'),
        pauseOverlay: document.getElementById('pause-overlay'),
        completeOverlay: document.getElementById('complete-overlay'),
        completeTitle: document.getElementById('complete-title'),
        completeSubtitle: document.getElementById('complete-subtitle'),
        completeScore: document.getElementById('complete-score'),
        nextLevelBtn: document.getElementById('next-level-btn'),
        completeLevelsBtn: document.getElementById('complete-levels-btn'),
        completeMenuBtn: document.getElementById('complete-menu-btn'),
        gameoverOverlay: document.getElementById('gameover-overlay'),
        exitOverlay: document.getElementById('exit-overlay'),
        level2Card: document.getElementById('level-card-1'),
        level2Status: document.getElementById('level-2-status'),
        playBtn: document.getElementById('play-btn'),
        storySkipBtn: document.getElementById('story-skip-btn'),
        storyContinueBtn: document.getElementById('story-continue-btn'),
        levelsBtn: document.getElementById('levels-btn'),
        challengeBtn: document.getElementById('challenge-btn'),
        instructionsBtn: document.getElementById('instructions-btn'),
        soundBtn: document.getElementById('sound-btn'),
        exitBtn: document.getElementById('exit-btn'),
        levelsBackBtn: document.getElementById('levels-back-btn'),
        instructionsBackBtn: document.getElementById('instructions-back-btn'),
        resumeBtn: document.getElementById('resume-btn'),
        restartPauseBtn: document.getElementById('restart-pause-btn'),
        pauseMenuBtn: document.getElementById('pause-menu-btn'),
        restartBtn: document.getElementById('restart-btn'),
        gameoverMenuBtn: document.getElementById('gameover-menu-btn'),
        exitBackBtn: document.getElementById('exit-back-btn'),
        levelCards: Array.from(document.querySelectorAll('.level-card')),
      };

      this.input = new InputManager(this.canvas);
      this.garden = new GardenScene();
      this.sound = new SoundManager();
      this.currentLevelIndex = 0;
      this.level1Completed = localStorage.getItem(STORAGE_KEY) === 'true';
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

      // Controllable jade block selection & manual drag system
      this.jadeBlocks = [];
      this.selectedBlockIndex = -1;
      this.hoveredBlockIndex = -1;
      this.draggingBlockIndex = -1;
      this.dragOffsetX = 0;
      this.dragOffsetY = 0;
      this.blockPairs = [];

      // Core light dispersion state (0 = idle, 1 = fully dispersed)
      this.spectroscopeActive = false;
      this.dispersion = 0;
      this.dispersionPulse = 0;
      this.spectroscopeBounds = null;

      // Elemental locks state
      this.locks = [];
      this.activeLockIndex = 0;
      this.feedbackText = '';
      this.feedbackColor = '#4ef2b8';
      this.feedbackTimer = 0;

      // Interactive tutorial state (Level 1 only; never auto-solves)
      this.tutorialStep = 0;
      this.tutorialDone = false;

      // Level 2 cracking stone counterweights danger timer
      this.counterweightMaxTime = 60;
      this.counterweightTimer = 60;

      // Challenge Mode state (keeps Level 1 & Level 2 unchanged)
      this.challengeMode = false;
      this.challengeMovesLeft = 12;
      this.challengeWave = 1;
      this.challengeBest = Number(localStorage.getItem(CHALLENGE_BEST_KEY) || 0);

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

    layoutJadeBlocks() {
      const count = this.currentLevelIndex === 1 ? 6 : 4;
      const blockW = Math.min(68, Math.max(48, this.width * 0.068));
      const blockH = blockW * 0.72;
      const gap = Math.min(28, Math.max(14, this.width * 0.025));
      const totalW = count * blockW + (count - 1) * gap;
      const startX = (this.width - totalW) * 0.5;
      const y = this.height * 0.84;

      const glyphs = ['木', '水', '火', '金', '土', '光'];
      const tints = ['#4ef2b8', '#52d6f5', '#f7c96e', '#a7f582', '#d9b56c', '#9ee8ff'];

      this.jadeBlocks = Array.from({ length: count }, (_, i) => ({
        x: startX + i * (blockW + gap),
        y: y - blockH * 0.5,
        w: blockW,
        h: blockH,
        glyph: glyphs[i % glyphs.length],
        color: tints[i % tints.length],
        polarity: i % 2 === 0 ? '+' : '-',
        pulse: 0,
      }));

      if (this.selectedBlockIndex >= count) {
        this.selectedBlockIndex = count - 1;
      }
    }

    getBlockIndexAt(px, py) {
      for (let i = 0; i < this.jadeBlocks.length; i += 1) {
        const b = this.jadeBlocks[i];
        if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) {
          return i;
        }
      }
      return -1;
    }

    selectBlock(index, playFeedback = true) {
      if (index < 0 || index >= this.jadeBlocks.length) return;
      this.selectedBlockIndex = index;
      const b = this.jadeBlocks[index];
      b.pulse = 1;
      if (playFeedback) {
        this.sound.playClick();
        this.emitBurst(b.x + b.w * 0.5, b.y + b.h * 0.5, b.color, 8);
        if (this.currentLevelIndex === 0 && !this.tutorialDone) {
          if (this.tutorialStep === 0) {
            this.tutorialStep = 1;
          }
          const activeLock = this.locks[this.activeLockIndex];
          if (this.tutorialStep === 2 && activeLock && index === activeLock.elementIndex) {
            this.tutorialStep = 3;
          }
        }
      }
    }

    setupLocks() {
      // Level 1: single introductory elemental lock; Level 2: multi-lock challenge
      const lockCount = this.currentLevelIndex === 1 ? 4 : 1;
      const poolSize = this.currentLevelIndex === 1 ? 6 : 4;
      const indices = Array.from({ length: poolSize }, (_, i) => i);
      // Shuffle indices for variety
      for (let i = indices.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [indices[i], indices[j]] = [indices[j], indices[i]];
      }
      this.locks = indices.slice(0, lockCount).map((elementIndex) => ({
        elementIndex,
        unlocked: false,
      }));
      this.activeLockIndex = 0;
      this.feedbackText = '';
      this.feedbackTimer = 0;
    }

    showFeedback(text, color = '#4ef2b8') {
      this.feedbackText = text;
      this.feedbackColor = color;
      this.feedbackTimer = 1.6;
    }

    activateSpectroscope() {
      this.spectroscopeActive = true;
      this.dispersionPulse = 1;

      if (this.state !== STATE.PLAYING || this.locks.length === 0) {
        this.sound.playCatch(true);
        return;
      }

      const activeLock = this.locks[this.activeLockIndex];
      if (!activeLock || activeLock.unlocked) return;

      // Require stable connected (+) and (-) jade bridges before unlocking
      const requiredPairs = this.currentLevelIndex === 1 ? 2 : 1;
      if (this.blockPairs.length < requiredPairs) {
        this.sound.playHit();
        this.showFeedback(
          `Connect ${requiredPairs} stable (+) and (−) Jade Bridge${requiredPairs > 1 ? 's' : ''} first! (${this.blockPairs.length}/${requiredPairs})`,
          '#f7c96e'
        );
        if (this.spectroscopeBounds) {
          this.emitBurst(this.spectroscopeBounds.n1x, this.spectroscopeBounds.cy, '#f7c96e', 10);
        }
        return;
      }

      if (this.challengeMode) {
        this.challengeMovesLeft = Math.max(0, this.challengeMovesLeft - 1);
      }

      const selectedIdx = this.selectedBlockIndex >= 0 ? this.selectedBlockIndex : 0;
      if (selectedIdx === activeLock.elementIndex) {
        activeLock.unlocked = true;
        this.score += (50 + (this.challengeMode ? 25 * this.challengeWave : 0)) * this.combo;
        this.combo = Math.min(8, this.combo + 1);
        this.sound.playCatch(true);
        this.showFeedback('All Objectives Validated — Gate Unlocked!', '#4ef2b8');
        if (this.spectroscopeBounds) {
          this.emitBurst(this.spectroscopeBounds.n2x, this.spectroscopeBounds.cy, '#4ef2b8', 26);
          this.emitBurst(this.width * 0.5, this.height * 0.42, '#f7c96e', 28);
        }
        this.updateUI();

        const nextIdx = this.locks.findIndex((l) => !l.unlocked);
        if (nextIdx === -1) {
          if (this.challengeMode) {
            // Award efficiency bonus for remaining moves and save best score
            this.score += this.challengeMovesLeft * 20;
            if (this.score > this.challengeBest) {
              this.challengeBest = this.score;
              try {
                localStorage.setItem(CHALLENGE_BEST_KEY, String(this.challengeBest));
              } catch (_) {}
            }
          }
          this.tutorialDone = true;
          this.completeLevel();
        } else {
          this.activeLockIndex = nextIdx;
        }
      } else {
        this.sound.playHit();
        this.showFeedback(
          this.challengeMode
            ? `Mismatch! Moves left: ${this.challengeMovesLeft}`
            : 'Pattern Mismatch — Select another jade block',
          '#ff8a96'
        );
        if (this.spectroscopeBounds) {
          this.emitBurst(this.spectroscopeBounds.n2x, this.spectroscopeBounds.cy, '#ff6b7a', 10);
        }
        if (this.challengeMode && this.challengeMovesLeft <= 0) {
          this.endGame();
        }
      }
    }

    isPointOnSpectroscope(px, py) {
      if (!this.spectroscopeBounds) return false;
      const { n1x, n2x, cy, nodeR } = this.spectroscopeBounds;
      const d1 = Math.hypot(px - n1x, py - cy);
      const d2 = Math.hypot(px - n2x, py - cy);
      return d1 <= nodeR * 1.4 || d2 <= nodeR * 1.4;
    }

    bindEvents() {
      this.input.attach();
      window.addEventListener('resize', this.onResize);
      window.addEventListener('keydown', this.onGlobalKeyDown);

      this.canvas.addEventListener('pointermove', (event) => {
        if (this.state !== STATE.PLAYING) {
          this.hoveredBlockIndex = -1;
          return;
        }
        const rect = this.canvas.getBoundingClientRect();
        const px = event.clientX - rect.left;
        const py = event.clientY - rect.top;

        if (this.draggingBlockIndex !== -1) {
          const b = this.jadeBlocks[this.draggingBlockIndex];
          b.x = Math.min(Math.max(px - this.dragOffsetX, 12), this.width - b.w - 12);
          b.y = Math.min(Math.max(py - this.dragOffsetY, 90), this.height - b.h - 12);
          return;
        }

        this.hoveredBlockIndex = this.getBlockIndexAt(px, py);
      });

      this.canvas.addEventListener('pointerdown', (event) => {
        if (this.state !== STATE.PLAYING) return;
        const rect = this.canvas.getBoundingClientRect();
        const px = event.clientX - rect.left;
        const py = event.clientY - rect.top;
        if (this.isPointOnSpectroscope(px, py)) {
          this.activateSpectroscope();
          return;
        }
        const hit = this.getBlockIndexAt(px, py);
        if (hit !== -1) {
          this.selectBlock(hit, true);
          const b = this.jadeBlocks[hit];
          this.draggingBlockIndex = hit;
          this.dragOffsetX = px - b.x;
          this.dragOffsetY = py - b.y;
        }
      });

      window.addEventListener('pointerup', () => {
        if (this.draggingBlockIndex !== -1 && this.state === STATE.PLAYING) {
          this.checkBlockPairing(this.draggingBlockIndex);
        }
        this.draggingBlockIndex = -1;
      });

      this.ui.playBtn.addEventListener('click', () => {
        this.sound.playClick();
        this.setState(STATE.STORY);
      });
      this.ui.storySkipBtn.addEventListener('click', () => {
        this.sound.playClick();
        this.start(this.currentLevelIndex);
      });
      this.ui.storyContinueBtn.addEventListener('click', () => {
        this.sound.playClick();
        this.start(this.currentLevelIndex);
      });
      this.ui.levelsBtn.addEventListener('click', () => {
        this.sound.playClick();
        this.setState(STATE.LEVELS);
      });
      if (this.ui.challengeBtn) {
        this.ui.challengeBtn.addEventListener('click', () => {
          this.sound.playClick();
          this.startChallenge();
        });
      }
      this.ui.instructionsBtn.addEventListener('click', () => {
        this.sound.playClick();
        this.setState(STATE.INSTRUCTIONS);
      });
      this.ui.soundBtn.addEventListener('click', () => {
        const enabled = this.sound.toggle();
        this.ui.soundBtn.textContent = `Sound: ${enabled ? 'On' : 'Off'}`;
        this.ui.soundBtn.setAttribute('aria-pressed', String(enabled));
      });
      this.ui.exitBtn.addEventListener('click', () => {
        this.sound.playClick();
        this.setState(STATE.EXIT);
      });

      this.ui.levelsBackBtn.addEventListener('click', () => {
        this.sound.playClick();
        this.setState(STATE.MENU);
      });
      this.ui.instructionsBackBtn.addEventListener('click', () => {
        this.sound.playClick();
        this.setState(STATE.MENU);
      });
      this.ui.exitBackBtn.addEventListener('click', () => {
        this.sound.playClick();
        this.setState(STATE.MENU);
      });
      this.ui.pauseMenuBtn.addEventListener('click', () => {
        this.sound.playClick();
        this.setState(STATE.MENU);
      });
      this.ui.gameoverMenuBtn.addEventListener('click', () => {
        this.sound.playClick();
        this.setState(STATE.MENU);
      });

      this.ui.resumeBtn.addEventListener('click', () => this.togglePause());
      this.ui.restartPauseBtn.addEventListener('click', () => this.start(this.currentLevelIndex));
      this.ui.restartBtn.addEventListener('click', () => this.start(this.currentLevelIndex));
      if (this.ui.hudPauseBtn) {
        this.ui.hudPauseBtn.addEventListener('click', () => {
          this.sound.playClick();
          this.togglePause();
        });
      }
      if (this.ui.hudRestartBtn) {
        this.ui.hudRestartBtn.addEventListener('click', () => {
          this.sound.playClick();
          this.start(this.currentLevelIndex);
        });
      }

      this.ui.nextLevelBtn.addEventListener('click', () => {
        this.sound.playClick();
        if (this.challengeMode) {
          this.startChallenge();
        } else {
          this.start(1);
        }
      });
      this.ui.completeLevelsBtn.addEventListener('click', () => {
        this.sound.playClick();
        this.setState(STATE.LEVELS);
      });
      this.ui.completeMenuBtn.addEventListener('click', () => {
        this.sound.playClick();
        this.setState(STATE.MENU);
      });

      this.ui.levelCards.forEach((card) => {
        card.addEventListener('click', () => {
          const idx = Number(card.dataset.level) || 0;
          if (idx === 1 && !this.level1Completed) {
            this.sound.playHit();
            return;
          }
          this.sound.playClick();
          this.start(idx);
        });
      });
    }

    setState(nextState) {
      this.state = nextState;
      this.updateUI();
    }

    handleGlobalKeyDown(event) {
      const key = event.key.toLowerCase();
      if (this.state === STATE.PLAYING && this.jadeBlocks.length > 0) {
        if (key === 'arrowleft' || key === 'a') {
          const next = this.selectedBlockIndex <= 0 ? this.jadeBlocks.length - 1 : this.selectedBlockIndex - 1;
          this.selectBlock(next, true);
        } else if (key === 'arrowright' || key === 'd') {
          const next = this.selectedBlockIndex < 0 ? 0 : (this.selectedBlockIndex + 1) % this.jadeBlocks.length;
          this.selectBlock(next, true);
        } else if (key === 'enter' || key === 'e') {
          event.preventDefault();
          if (this.selectedBlockIndex >= 0) {
            this.selectBlock(this.selectedBlockIndex, true);
          }
          this.activateSpectroscope();
        }
      }

      if (event.code === 'Space' || key === 'p') {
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
      this.garden.resize(this.width, this.height);
      this.layoutJadeBlocks();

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

    startChallenge() {
      this.challengeMode = true;
      this.challengeWave = 1;
      this.challengeMovesLeft = 12;
      this.start(1, true);
    }

    start(levelIndex = this.currentLevelIndex, keepChallenge = false) {
      if (!keepChallenge) this.challengeMode = false;
      this.currentLevelIndex = Math.max(0, Math.min(levelIndex, LEVELS.length - 1));
      const level = LEVELS[this.currentLevelIndex];
      this.state = STATE.PLAYING;
      this.score = 0;
      this.combo = 1;
      this.integrity = level.integrity;
      this.spawnTimer = 0.2;
      this.motes = [];
      this.bursts = [];
      this.selectedBlockIndex = 0;
      this.hoveredBlockIndex = -1;
      this.blockPairs = [];
      this.spectroscopeActive = false;
      this.dispersion = 0;
      this.layoutJadeBlocks();
      this.setupLocks();
      this.tutorialStep = 0;
      this.tutorialDone = this.currentLevelIndex !== 0;
      this.levelElapsed = 0;
      this.counterweightTimer = this.counterweightMaxTime;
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

    completeLevel() {
      const isLevel1 = this.currentLevelIndex === 0;
      if (isLevel1 && !this.level1Completed) {
        this.level1Completed = true;
        try {
          localStorage.setItem(STORAGE_KEY, 'true');
        } catch (_) {
          // Ignore storage errors in restricted environments
        }
      }
      this.sound.playCatch(true);
      if (this.challengeMode) {
        const stars = this.score >= 800 ? '★★★' : this.score >= 400 ? '★★☆' : '★☆☆';
        this.ui.completeTitle.textContent = `Challenge Clear! ${stars}`;
        this.ui.completeSubtitle.textContent = `Best Score: ${this.challengeBest} • Remaining Moves Bonus Included`;
        this.ui.completeScore.textContent = String(this.score);
        if (this.ui.nextLevelBtn) {
          this.ui.nextLevelBtn.textContent = 'Play Challenge Again';
        }
        this.setState(STATE.COMPLETE);
        return;
      }
      this.ui.completeTitle.textContent = isLevel1
        ? 'Victory — Level 1 Complete!'
        : 'Victory — All Elemental Gates Unlocked!';
      this.ui.completeSubtitle.textContent = isLevel1
        ? 'Level 2 Advanced Spectroscope is now unlocked.'
        : 'You mastered the imperial spectroscope before the counterweights collapsed.';
      this.ui.completeScore.textContent = String(this.score);
      if (this.ui.nextLevelBtn) {
        this.ui.nextLevelBtn.textContent = isLevel1 ? 'Play Level 2' : 'Replay Level 2';
      }
      this.setState(STATE.COMPLETE);
    }

    updateUI() {
      const level = LEVELS[this.currentLevelIndex];
      const remainingLocks = this.locks.filter((l) => !l.unlocked).length;
      const timeSec = this.currentLevelIndex === 1
        ? Math.ceil(this.counterweightTimer)
        : Math.floor(this.levelElapsed || 0);
      const mm = String(Math.floor(timeSec / 60)).padStart(2, '0');
      const ss = String(timeSec % 60).padStart(2, '0');

      this.ui.level.textContent = this.challengeMode
        ? `Challenge W${this.challengeWave}`
        : (this.currentLevelIndex === 0 ? 'Beginner' : 'Advanced');
      this.ui.score.textContent = String(this.score);
      if (this.ui.timer) this.ui.timer.textContent = `${mm}:${ss}`;
      if (this.ui.objectives) this.ui.objectives.textContent = String(remainingLocks);
      if (this.ui.dangerFill) {
        const pct = this.currentLevelIndex === 1
          ? Math.max(0, Math.min(100, (this.counterweightTimer / this.counterweightMaxTime) * 100))
          : 100;
        this.ui.dangerFill.style.width = `${pct.toFixed(1)}%`;
        this.ui.dangerFill.style.background = pct < 25 ? '#ff6b7a' : pct < 55 ? '#f7c96e' : '#4ef2b8';
      }

      // Update Level 2 lock state
      if (this.ui.level2Card && this.ui.level2Status) {
        const unlocked = this.level1Completed;
        this.ui.level2Card.classList.toggle('is-locked', !unlocked);
        this.ui.level2Card.setAttribute('aria-disabled', String(!unlocked));
        this.ui.level2Status.textContent = unlocked
          ? 'Unlocked • 3 Integrity • Swift Motes'
          : 'Locked • Complete Level 1 to unlock';
      }

      this.ui.hud.classList.toggle('is-visible', this.state === STATE.PLAYING || this.state === STATE.PAUSED);
      this.ui.titleOverlay.classList.toggle('is-visible', this.state === STATE.MENU);
      this.ui.storyOverlay.classList.toggle('is-visible', this.state === STATE.STORY);
      this.ui.levelsOverlay.classList.toggle('is-visible', this.state === STATE.LEVELS);
      this.ui.instructionsOverlay.classList.toggle('is-visible', this.state === STATE.INSTRUCTIONS);
      this.ui.pauseOverlay.classList.toggle('is-visible', this.state === STATE.PAUSED);
      this.ui.completeOverlay.classList.toggle('is-visible', this.state === STATE.COMPLETE);
      this.ui.gameoverOverlay.classList.toggle('is-visible', this.state === STATE.GAMEOVER);
      this.ui.exitOverlay.classList.toggle('is-visible', this.state === STATE.EXIT);
    }

    spawnMote() {
      const level = LEVELS[this.currentLevelIndex];
      const margin = 36;
      const roll = Math.random();
      let kind = 'jade';
      if (roll > 1 - level.hazardRate) {
        kind = 'hazard';
      } else if (roll > 1 - level.hazardRate - 0.22) {
        kind = 'amber';
      }

      const speedBase = 105 + level.speedBonus + Math.min(this.score * 0.9, 190);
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
      this.garden.update(dt);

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
      for (const b of this.jadeBlocks) {
        b.pulse = Math.max(0, b.pulse - dt * 2.8);
      }

      // Smoothly animate light dispersion (active in gameplay, gentle idle preview in menu)
      const targetDispersion = this.state === STATE.PLAYING
        ? (this.spectroscopeActive ? 1 : 0.12)
        : 0.35;
      this.dispersion += (targetDispersion - this.dispersion) * (1 - Math.exp(-5.5 * dt));
      this.dispersionPulse = Math.max(0, this.dispersionPulse - dt * 1.8);
      if (this.feedbackTimer > 0) {
        this.feedbackTimer = Math.max(0, this.feedbackTimer - dt);
      }

      if (this.state === STATE.PLAYING) {
        this.levelElapsed = (this.levelElapsed || 0) + dt;
        // Update HUD timer smoothly
        if (Math.floor(this.levelElapsed * 2) !== Math.floor((this.levelElapsed - dt) * 2)) {
          this.updateUI();
        }
      }

      // Level 2: countdown cracking stone counterweights & dust particles
      if (this.state === STATE.PLAYING && this.currentLevelIndex === 1) {
        this.counterweightTimer = Math.max(0, this.counterweightTimer - dt);
        const danger = 1 - this.counterweightTimer / this.counterweightMaxTime;
        if (danger > 0.25 && Math.random() < danger * 0.14) {
          const sx = Math.random() < 0.5 ? this.width * 0.11 : this.width * 0.89;
          const sy = this.height * 0.24 + danger * 28 + 64;
          this.emitBurst(sx + (Math.random() - 0.5) * 32, sy, '#9aa8a4', 2);
        }
        if (this.counterweightTimer <= 0) {
          this.sound.playHit();
          this.showFeedback('Counterweights Collapsed!', '#ff6b7a');
          this.endGame();
          return;
        }
      }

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
      const level = LEVELS[this.currentLevelIndex];
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnMote();
        const ramp = Math.min(this.score * 0.004, level.baseInterval - level.minInterval);
        this.spawnTimer = level.baseInterval - ramp;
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
            this.sound.playHit();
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
          this.sound.playCatch(mote.kind === 'amber');
          this.emitBurst(
            mote.x,
            mote.y,
            mote.kind === 'amber' ? CONFIG.colors.amber : CONFIG.colors.jade,
            12
          );
          this.motes.splice(i, 1);
          this.updateUI();

          const activeLevel = LEVELS[this.currentLevelIndex];
          if (activeLevel.targetScore !== null && this.score >= activeLevel.targetScore) {
            this.completeLevel();
            return;
          }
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
      this.garden.render(this.ctx, this.elapsed);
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

    checkBlockPairing(draggedIndex) {
      const a = this.jadeBlocks[draggedIndex];
      if (!a) return;
      const acx = a.x + a.w * 0.5;
      const acy = a.y + a.h * 0.5;

      for (let i = 0; i < this.jadeBlocks.length; i += 1) {
        if (i === draggedIndex) continue;
        const b = this.jadeBlocks[i];
        const bcx = b.x + b.w * 0.5;
        const bcy = b.y + b.h * 0.5;
        const dist = Math.hypot(acx - bcx, acy - bcy);
        const touchDist = (a.w + b.w) * 0.55;

        if (dist <= touchDist) {
          const alreadyPaired = this.blockPairs.some(
            (p) => (p.a === draggedIndex && p.b === i) || (p.a === i && p.b === draggedIndex)
          );
          if (alreadyPaired) return;

          if (a.polarity !== b.polarity) {
            // Smooth magnetic snap beside its opposite-polarity partner
            const side = acx <= bcx ? -1 : 1;
            const targetX = b.x + side * (b.w + 18);
            const targetY = b.y;
            a.x = Math.min(Math.max(targetX, 12), this.width - a.w - 12);
            a.y = Math.min(Math.max(targetY, 90), this.height - a.h - 12);
            a.pulse = 1;
            b.pulse = 1;

            // Valid opposite-polarity pair!
            this.blockPairs.push({ a: draggedIndex, b: i });
            this.score += 30 * this.combo;
            this.combo = Math.min(8, this.combo + 1);
            this.sound.playCatch(true);
            this.showFeedback(`Snapped & Paired! (${a.polarity}) + (${b.polarity}) Bridge Ready`, '#4ef2b8');
            this.emitBurst((acx + bcx) * 0.5, (acy + bcy) * 0.5, '#4ef2b8', 18);
            if (this.currentLevelIndex === 0 && !this.tutorialDone && this.tutorialStep < 2) {
              const activeLock = this.locks[this.activeLockIndex];
              this.tutorialStep = activeLock && this.selectedBlockIndex === activeLock.elementIndex ? 3 : 2;
            }
            this.updateUI();
          } else {
            // Invalid same-polarity repulsion!
            const dx = acx - bcx || 1;
            const dy = acy - bcy || 0;
            const len = Math.hypot(dx, dy) || 1;
            a.x = Math.min(Math.max(a.x + (dx / len) * 56, 12), this.width - a.w - 12);
            a.y = Math.min(Math.max(a.y + (dy / len) * 32, 90), this.height - a.h - 12);
            this.sound.playHit();
            this.showFeedback(`Same Polarity (${a.polarity}/${b.polarity}) — Cannot Connect`, '#ff8a96');
            this.emitBurst((acx + bcx) * 0.5, (acy + bcy) * 0.5, '#ff6b7a', 12);
          }
          return;
        }
      }
    }

    renderJadeBlocks() {
      if (this.state !== STATE.PLAYING && this.state !== STATE.PAUSED) return;
      const { ctx } = this;

      // Render stable glowing jade bridges connecting paired opposite-polarity blocks
      // AND routing light between the spectroscope Entry Node and Dispersion Node
      for (const pair of this.blockPairs) {
        const ba = this.jadeBlocks[pair.a];
        const bb = this.jadeBlocks[pair.b];
        if (!ba || !bb) continue;
        const ax = ba.x + ba.w * 0.5;
        const ay = ba.y + ba.h * 0.5;
        const bx = bb.x + bb.w * 0.5;
        const by = bb.y + bb.h * 0.5;

        // Order left-to-right so light flows smoothly from Entry Node to Dispersion Node
        const left = ax <= bx ? { x: ax, y: ay } : { x: bx, y: by };
        const right = ax <= bx ? { x: bx, y: by } : { x: ax, y: ay };

        ctx.save();

        // Optional links connecting the paired bridge up to the spectroscope nodes
        if (this.spectroscopeBounds) {
          const { n1x, n2x, cy } = this.spectroscopeBounds;
          ctx.strokeStyle = 'rgba(78, 242, 184, 0.45)';
          ctx.lineWidth = 3;
          ctx.setLineDash([7, 6]);
          ctx.lineDashOffset = -this.elapsed * 32;
          ctx.beginPath();
          ctx.moveTo(n1x, cy);
          ctx.lineTo(left.x, left.y);
          ctx.moveTo(right.x, right.y);
          ctx.lineTo(n2x, cy);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Solid outer jade casing of the bridge
        ctx.strokeStyle = 'rgba(18, 92, 72, 0.92)';
        ctx.lineWidth = 10;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(left.x, left.y);
        ctx.lineTo(right.x, right.y);
        ctx.stroke();

        // Glowing jade energy core
        ctx.strokeStyle = '#4ef2b8';
        ctx.lineWidth = 4;
        ctx.shadowColor = '#4ef2b8';
        ctx.shadowBlur = 16;
        ctx.beginPath();
        ctx.moveTo(left.x, left.y);
        ctx.lineTo(right.x, right.y);
        ctx.stroke();

        // Traveling light pulses gliding along the bridge
        for (let p = 0; p < 2; p += 1) {
          const t = (this.elapsed * 0.85 + p * 0.5) % 1;
          ctx.fillStyle = '#fff6d6';
          ctx.beginPath();
          ctx.arc(left.x + (right.x - left.x) * t, left.y + (right.y - left.y) * t, 4.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      this.jadeBlocks.forEach((b, i) => {
        const isSelected = i === this.selectedBlockIndex;
        const isHovered = i === this.hoveredBlockIndex;
        const cx = b.x + b.w * 0.5;
        const cy = b.y + b.h * 0.5;
        const scale = 1 + (isSelected ? 0.08 : isHovered ? 0.04 : 0) + b.pulse * 0.08;

        // Placement preview ring when dragging another block near this one
        if (this.draggingBlockIndex !== -1 && this.draggingBlockIndex !== i) {
          const dragged = this.jadeBlocks[this.draggingBlockIndex];
          const dcx = dragged.x + dragged.w * 0.5;
          const dcy = dragged.y + dragged.h * 0.5;
          const dist = Math.hypot(dcx - cx, dcy - cy);
          if (dist <= (dragged.w + b.w) * 0.65) {
            const valid = dragged.polarity !== b.polarity;
            ctx.save();
            ctx.strokeStyle = valid ? '#4ef2b8' : '#ff6b7a';
            ctx.lineWidth = 2.4;
            ctx.setLineDash([5, 4]);
            ctx.beginPath();
            ctx.roundRect(b.x - 6, b.y - 6, b.w + 12, b.h + 12, 13);
            ctx.stroke();
            ctx.restore();
          }
        }

        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(scale, scale);

        const hw = b.w * 0.5;
        const hh = b.h * 0.5;

        // Selection outer glow
        if (isSelected) {
          ctx.shadowColor = b.color;
          ctx.shadowBlur = 22;
        } else if (isHovered) {
          ctx.shadowColor = 'rgba(78, 242, 184, 0.5)';
          ctx.shadowBlur = 12;
        }

        // Carved jade block body
        const grad = ctx.createLinearGradient(-hw, -hh, hw, hh);
        grad.addColorStop(0, isSelected ? '#1f6e5a' : '#124239');
        grad.addColorStop(1, isSelected ? '#0e3c32' : '#092420');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect(-hw, -hh, b.w, b.h, 10);
        ctx.fill();

        // Border stroke
        ctx.lineWidth = isSelected ? 2.6 : 1.5;
        ctx.strokeStyle = isSelected ? '#f7c96e' : isHovered ? b.color : 'rgba(78, 242, 184, 0.35)';
        ctx.stroke();

        // Corner selection brackets for unmistakable highlight
        if (isSelected) {
          const pad = 6;
          const len = 10;
          ctx.shadowBlur = 8;
          ctx.strokeStyle = '#4ef2b8';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          // Top-left
          ctx.moveTo(-hw - pad, -hh - pad + len);
          ctx.lineTo(-hw - pad, -hh - pad);
          ctx.lineTo(-hw - pad + len, -hh - pad);
          // Top-right
          ctx.moveTo(hw + pad - len, -hh - pad);
          ctx.lineTo(hw + pad, -hh - pad);
          ctx.lineTo(hw + pad, -hh - pad + len);
          // Bottom-left
          ctx.moveTo(-hw - pad, hh + pad - len);
          ctx.lineTo(-hw - pad, hh + pad);
          ctx.lineTo(-hw - pad + len, hh + pad);
          // Bottom-right
          ctx.moveTo(hw + pad - len, hh + pad);
          ctx.lineTo(hw + pad, hh + pad);
          ctx.lineTo(hw + pad, hh + pad - len);
          ctx.stroke();
        }

        // Elemental glyph
        ctx.shadowBlur = 0;
        ctx.fillStyle = isSelected ? '#fff6d6' : b.color;
        ctx.font = '600 20px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(b.glyph, 0, 2);

        // Clear polarity badge (+ positive in jade/gold, - negative in coral/amber)
        const isPos = b.polarity === '+';
        const badgeR = 10;
        const bx = hw - 4;
        const by = -hh + 4;
        ctx.fillStyle = isPos ? '#1ec88e' : '#e05361';
        ctx.beginPath();
        ctx.arc(bx, by, badgeR, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#041510';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.font = '700 14px system-ui, sans-serif';
        ctx.fillText(b.polarity, bx, by + 0.5);

        ctx.restore();
      });
    }

    renderSpectroscopeAssembly() {
      const { ctx, width, height, elapsed, dispersion, dispersionPulse } = this;
      const cy = height * 0.48;
      const spread = Math.min(width * 0.16, 150);
      const n1x = width * 0.5 - spread;
      const n2x = width * 0.5 + spread;
      const nodeR = Math.min(34, Math.max(24, Math.min(width, height) * 0.048));
      this.spectroscopeBounds = { n1x, n2x, cy, nodeR };

      const pulse = 0.9 + Math.sin(elapsed * 2.6) * 0.1;

      ctx.save();

      // Incoming white light beam entering Node 1
      const entryStartX = Math.max(24, n1x - spread * 0.95);
      const entryStartY = cy - nodeR * 1.1;
      const entryGrad = ctx.createLinearGradient(entryStartX, entryStartY, n1x, cy);
      entryGrad.addColorStop(0, 'rgba(255, 255, 255, 0.15)');
      entryGrad.addColorStop(1, `rgba(255, 252, 240, ${(0.55 + dispersion * 0.45).toFixed(3)})`);
      ctx.strokeStyle = entryGrad;
      ctx.lineWidth = 3.5 + dispersion * 2.5;
      ctx.shadowColor = '#fff7d6';
      ctx.shadowBlur = 14 + dispersion * 12;
      ctx.beginPath();
      ctx.moveTo(entryStartX, entryStartY);
      ctx.lineTo(n1x, cy);
      ctx.stroke();

      // Six visible spectrum bands (Red, Orange, Yellow, Green, Blue, Violet)
      // Realistic refraction ordering: red bends least, violet bends most
      const spectrum = [
        { name: 'Red', rgb: '255, 68, 82', angle: -0.34 },
        { name: 'Orange', rgb: '255, 148, 56', angle: -0.2 },
        { name: 'Yellow', rgb: '255, 224, 72', angle: -0.07 },
        { name: 'Green', rgb: '64, 232, 138', angle: 0.07 },
        { name: 'Blue', rgb: '72, 174, 255', angle: 0.2 },
        { name: 'Violet', rgb: '176, 108, 255', angle: 0.34 },
      ];
      const maxBeamLen = Math.min(width * 0.28, 270);
      const activeLen = maxBeamLen * (0.28 + dispersion * 0.72);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      spectrum.forEach((band, i) => {
        const wobble = Math.sin(elapsed * 2.2 + i * 0.65) * (0.008 + dispersion * 0.01);
        const a = band.angle * (0.35 + dispersion * 0.65) + wobble;
        const sx = n2x + nodeR * 0.35;
        const ex = sx + Math.cos(a) * activeLen;
        const ey = cy + Math.sin(a) * activeLen;

        const beamGrad = ctx.createLinearGradient(sx, cy, ex, ey);
        const alpha = (0.18 + dispersion * 0.62 + dispersionPulse * 0.16) * pulse;
        beamGrad.addColorStop(0, `rgba(${band.rgb}, ${Math.min(1, alpha * 1.15).toFixed(3)})`);
        beamGrad.addColorStop(0.65, `rgba(${band.rgb}, ${Math.min(1, alpha * 0.78).toFixed(3)})`);
        beamGrad.addColorStop(1, `rgba(${band.rgb}, 0)`);

        // Soft outer glow
        ctx.strokeStyle = beamGrad;
        ctx.lineWidth = (5 + dispersion * 8) * pulse;
        ctx.shadowColor = `rgba(${band.rgb}, 0.9)`;
        ctx.shadowBlur = 14 + dispersion * 10;
        ctx.beginPath();
        ctx.moveTo(sx, cy);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        // Crisp inner core ray
        ctx.lineWidth = 1.6 + dispersion * 1.4;
        ctx.beginPath();
        ctx.moveTo(sx, cy);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        // Traveling photon shimmer wave along each dispersed band
        if (dispersion > 0.25) {
          const waveT = (elapsed * 0.9 + i * 0.14) % 1;
          const wx = sx + (ex - sx) * waveT;
          const wy = cy + (ey - cy) * waveT;
          ctx.fillStyle = `rgba(255, 255, 255, ${(0.75 * dispersion * (1 - waveT)).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(wx, wy, 2.2 + dispersion * 1.2, 0, Math.PI * 2);
          ctx.fill();
        }
      });
      ctx.restore();

      // Connecting jade conduit between Node 1 and Node 2
      ctx.shadowColor = '#4ef2b8';
      ctx.shadowBlur = 12 + dispersion * 10;
      ctx.strokeStyle = 'rgba(20, 94, 73, 0.9)';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(n1x, cy);
      ctx.lineTo(n2x, cy);
      ctx.stroke();

      ctx.strokeStyle = `rgba(78, 242, 184, ${(0.65 + dispersion * 0.35).toFixed(3)})`;
      ctx.lineWidth = 3 + dispersion * 1.5;
      ctx.beginPath();
      ctx.moveTo(n1x, cy);
      ctx.lineTo(n2x, cy);
      ctx.stroke();

      // Traveling white-gold light pulse along the conduit
      const t = (elapsed * (0.55 + dispersion * 0.75)) % 1;
      const px = n1x + (n2x - n1x) * t;
      ctx.fillStyle = '#fff9e6';
      ctx.shadowColor = '#4ef2b8';
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(px, cy, 4 + dispersion * 1.8, 0, Math.PI * 2);
      ctx.fill();

      // Helper to draw each jade spectroscope node
      const drawNode = (x, y, rot, label) => {
        ctx.save();
        ctx.translate(x, y);

        const halo = ctx.createRadialGradient(0, 0, nodeR * 0.25, 0, 0, nodeR * (1.9 + dispersion * 0.35));
        halo.addColorStop(0, `rgba(78, 242, 184, ${(0.32 + dispersion * 0.24).toFixed(3)})`);
        halo.addColorStop(1, 'rgba(78, 242, 184, 0)');
        ctx.fillStyle = halo;
        ctx.shadowBlur = 0;
        ctx.beginPath();
        ctx.arc(0, 0, nodeR * (1.9 + dispersion * 0.35), 0, Math.PI * 2);
        ctx.fill();

        // Outer jade & gold ring
        ctx.strokeStyle = this.spectroscopeActive ? '#fff2b8' : '#f7c96e';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, nodeR, 0, Math.PI * 2);
        ctx.stroke();

        // Inner hexagonal jade crystal
        ctx.rotate(rot);
        ctx.fillStyle = `rgba(30, 200, 142, ${(0.28 + dispersion * 0.26).toFixed(3)})`;
        ctx.strokeStyle = '#4ef2b8';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        for (let i = 0; i < 6; i += 1) {
          const a = (Math.PI * 2 * i) / 6;
          const vx = Math.cos(a) * nodeR * 0.68;
          const vy = Math.sin(a) * nodeR * 0.68;
          if (i === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        // Subtle label beneath node
        ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(233, 255, 247, 0.78)';
        ctx.font = '600 11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(label, x, y + nodeR + 18);
      };

      drawNode(n1x, cy, elapsed * (0.5 + dispersion * 0.9), 'ENTRY NODE');
      drawNode(n2x, cy, -elapsed * (0.5 + dispersion * 0.9), 'DISPERSION NODE');

      // Level 2: Additional linked secondary spectroscope assembly & light path
      if (this.currentLevelIndex === 1 && (this.state === STATE.PLAYING || this.state === STATE.PAUSED)) {
        const subY = cy - Math.min(82, height * 0.13);
        const subSpan = spread * 0.58;
        const s1x = width * 0.5 - subSpan;
        const s2x = width * 0.5 + subSpan;
        const subR = nodeR * 0.68;

        ctx.strokeStyle = 'rgba(78, 242, 184, 0.45)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(n1x, cy);
        ctx.lineTo(s1x, subY);
        ctx.lineTo(s2x, subY);
        ctx.lineTo(n2x, cy);
        ctx.stroke();

        // Traveling pulse across the secondary light path
        const st = (elapsed * 0.95) % 1;
        const spx = s1x + (s2x - s1x) * st;
        ctx.fillStyle = '#f7c96e';
        ctx.shadowColor = '#f7c96e';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(spx, subY, 3.2, 0, Math.PI * 2);
        ctx.fill();

        const drawMiniNode = (x, y, label) => {
          ctx.save();
          ctx.translate(x, y);
          ctx.strokeStyle = '#4ef2b8';
          ctx.fillStyle = 'rgba(14, 58, 48, 0.8)';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(0, 0, subR, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#f7c96e';
          ctx.font = '600 9px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(label, 0, subR + 12);
          ctx.restore();
        };

        drawMiniNode(s1x, subY, 'RELAY A');
        drawMiniNode(s2x, subY, 'RELAY B');
      }

      ctx.restore();
    }

    renderAbsorptionStrip() {
      if (this.state !== STATE.PLAYING && this.state !== STATE.PAUSED) return;
      const { ctx, width, height, dispersion } = this;
      const idx = this.selectedBlockIndex >= 0 ? this.selectedBlockIndex : 0;
      const element = ELEMENTS[idx % ELEMENTS.length];

      const stripW = Math.min(340, width * 0.62);
      const stripH = 26;
      const x = (width - stripW) * 0.5;
      const y = height * 0.64;

      ctx.save();

      // Label above strip
      ctx.fillStyle = 'rgba(233, 255, 247, 0.88)';
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        `Element: ${element.name} (${element.glyph})  •  Absorption Pattern`,
        width * 0.5,
        y - 10
      );

      // Continuous visible spectrum background (Red -> Violet)
      const grad = ctx.createLinearGradient(x, y, x + stripW, y);
      grad.addColorStop(0.0, '#ff4452');
      grad.addColorStop(0.2, '#ff9438');
      grad.addColorStop(0.38, '#ffe048');
      grad.addColorStop(0.56, '#40e88a');
      grad.addColorStop(0.76, '#48aeff');
      grad.addColorStop(1.0, '#b06cff');

      ctx.globalAlpha = 0.45 + dispersion * 0.55;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(x, y, stripW, stripH, 6);
      ctx.fill();

      // Dark absorption lines for missing color bands
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#040b0a';
      element.lines.forEach((pos) => {
        const lx = x + pos * stripW;
        ctx.fillRect(lx - 2.5, y, 5, stripH);
      });

      // Crisp jade frame
      ctx.strokeStyle = 'rgba(78, 242, 184, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(x, y, stripW, stripH, 6);
      ctx.stroke();

      ctx.restore();
    }

    renderElementalLocks() {
      if (this.state !== STATE.PLAYING && this.state !== STATE.PAUSED) return;
      if (this.locks.length === 0) return;

      const { ctx, width } = this;
      const activeLock = this.locks[this.activeLockIndex];
      const targetEl = ELEMENTS[activeLock.elementIndex % ELEMENTS.length];

      const panelW = Math.min(340, width * 0.64);
      const panelH = 66;
      const px = (width - panelW) * 0.5;
      const py = 78;

      ctx.save();
      ctx.fillStyle = 'rgba(5, 19, 17, 0.78)';
      ctx.strokeStyle = 'rgba(247, 201, 110, 0.45)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(px, py, panelW, panelH, 12);
      ctx.fill();
      ctx.stroke();

      // Header + lock pips
      const unlockedCount = this.locks.filter((l) => l.unlocked).length;
      ctx.fillStyle = 'rgba(247, 201, 110, 0.92)';
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`ELEMENTAL LOCK  (${unlockedCount}/${this.locks.length} UNLOCKED)`, px + 14, py + 19);

      // Required pattern mini-strip
      const stripX = px + 14;
      const stripY = py + 29;
      const stripW = panelW - 28;
      const stripH = 22;

      const grad = ctx.createLinearGradient(stripX, stripY, stripX + stripW, stripY);
      grad.addColorStop(0.0, '#ff4452');
      grad.addColorStop(0.2, '#ff9438');
      grad.addColorStop(0.38, '#ffe048');
      grad.addColorStop(0.56, '#40e88a');
      grad.addColorStop(0.76, '#48aeff');
      grad.addColorStop(1.0, '#b06cff');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(stripX, stripY, stripW, stripH, 5);
      ctx.fill();

      // Dark required absorption lines
      ctx.fillStyle = '#040b0a';
      targetEl.lines.forEach((pos) => {
        ctx.fillRect(stripX + pos * stripW - 2.5, stripY, 5, stripH);
      });

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(stripX, stripY, stripW, stripH, 5);
      ctx.stroke();

      // Optional transient feedback toast below the lock panel
      if (this.feedbackTimer > 0 && this.feedbackText) {
        ctx.globalAlpha = Math.min(1, this.feedbackTimer * 1.4);
        ctx.fillStyle = this.feedbackColor;
        ctx.font = '600 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(this.feedbackText, width * 0.5, py + panelH + 18);
      }

      ctx.restore();
    }

    renderTutorialBanner() {
      if (this.state !== STATE.PLAYING || this.currentLevelIndex !== 0 || this.tutorialDone) return;

      const steps = [
        'Tutorial 1/4: Click a jade block (or press ← / →) to select it.',
        'Tutorial 2/4: Drag a (+) block onto a (−) block to build a glowing jade bridge.',
        'Tutorial 3/4: Select the jade block whose dark lines match the Elemental Lock above.',
        'Tutorial 4/4: Click a spectroscope node (or press Enter / E) to unlock the gate!',
      ];
      const text = steps[Math.min(this.tutorialStep, steps.length - 1)];

      const { ctx, width, height } = this;
      ctx.save();
      ctx.font = '600 12px system-ui, sans-serif';
      const padX = 18;
      const boxW = Math.min(width - 24, ctx.measureText(text).width + padX * 2);
      const boxH = 30;
      const x = (width - boxW) * 0.5;
      const y = height - boxH - 12;

      ctx.fillStyle = 'rgba(5, 19, 17, 0.86)';
      ctx.strokeStyle = 'rgba(247, 201, 110, 0.55)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(x, y, boxW, boxH, 999);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fff6d6';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, width * 0.5, y + boxH * 0.5 + 0.5);
      ctx.restore();
    }

    renderCounterweights() {
      if (this.currentLevelIndex !== 1) return;
      if (this.state !== STATE.PLAYING && this.state !== STATE.PAUSED) return;

      const { ctx, width, height, elapsed } = this;
      const danger = 1 - this.counterweightTimer / this.counterweightMaxTime;
      const urgent = this.counterweightTimer < 15;
      const shake = danger > 0.35 ? Math.sin(elapsed * (urgent ? 38 : 18)) * (danger * 4.5) : 0;

      // Suspended stone counterweights on left and right sides
      const positions = [width * 0.11, width * 0.89];
      const cwW = 54;
      const cwH = 68;
      const topY = height * 0.24;
      const dropY = danger * 28;

      positions.forEach((cx) => {
        ctx.save();
        ctx.translate(cx + shake, topY + dropY);

        // Suspension chain
        ctx.strokeStyle = urgent ? '#ff8a96' : '#6c807b';
        ctx.lineWidth = 3;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(0, -topY - dropY);
        ctx.lineTo(0, 0);
        ctx.stroke();
        ctx.setLineDash([]);

        // Carved stone block
        const stone = ctx.createLinearGradient(-cwW / 2, 0, cwW / 2, cwH);
        stone.addColorStop(0, urgent ? '#4a2b2e' : '#3a4a47');
        stone.addColorStop(1, urgent ? '#2b1618' : '#1e2826');
        ctx.fillStyle = stone;
        ctx.strokeStyle = urgent ? '#ff6b7a' : 'rgba(247, 201, 110, 0.45)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-cwW / 2, 0, cwW, cwH, 6);
        ctx.fill();
        ctx.stroke();

        // Progressive visible cracks based on danger (0 -> 1)
        ctx.strokeStyle = urgent ? '#ff8a96' : '#081210';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        if (danger > 0.15) {
          ctx.moveTo(-6, 0);
          ctx.lineTo(2, 16);
          ctx.lineTo(-4, 28);
        }
        if (danger > 0.4) {
          ctx.moveTo(2, 16);
          ctx.lineTo(14, 26);
          ctx.lineTo(8, 44);
        }
        if (danger > 0.65) {
          ctx.moveTo(-4, 28);
          ctx.lineTo(-18, 42);
          ctx.lineTo(-10, 58);
          ctx.moveTo(8, 44);
          ctx.lineTo(18, cwH);
        }
        if (danger > 0.85) {
          ctx.moveTo(-18, 42);
          ctx.lineTo(-24, 52);
          ctx.moveTo(14, 26);
          ctx.lineTo(24, 18);
        }
        ctx.stroke();
        ctx.restore();
      });

      // Danger meter bar at top-left below HUD
      const barW = Math.min(220, width * 0.44);
      const barH = 12;
      const bx = (width - barW) * 0.5;
      const by = 152;
      ctx.save();
      ctx.fillStyle = 'rgba(5, 19, 17, 0.82)';
      ctx.strokeStyle = urgent ? '#ff6b7a' : 'rgba(247, 201, 110, 0.4)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(bx, by, barW, barH, 999);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = urgent ? '#ff6b7a' : danger > 0.5 ? '#f7c96e' : '#4ef2b8';
      const fillW = Math.max(4, barW * (1 - danger));
      ctx.beginPath();
      ctx.roundRect(bx, by, fillW, barH, 999);
      ctx.fill();

      ctx.fillStyle = urgent ? '#ffb3bc' : '#e9fff7';
      ctx.font = '600 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`COUNTERWEIGHT INTEGRITY  ${Math.ceil(this.counterweightTimer)}s`, width * 0.5, by + barH + 12);
      ctx.restore();
    }

    render() {
      this.renderBackground();
      this.renderElementalLocks();
      this.renderCounterweights();
      this.renderSpectroscopeAssembly();
      this.renderAbsorptionStrip();
      this.renderJadeBlocks();
      this.renderMotes();
      this.renderPlayer();
      this.renderBursts();
      this.renderTutorialBanner();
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
