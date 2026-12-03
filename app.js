/* =========================================================
   Amigo Secreto · lógica de la página
   - Modo real: habla con la API de Apps Script (config.js → API_URL)
   - Modo demo: sin API, con nombres de ejemplo
   ========================================================= */
(() => {
  "use strict";
  const CFG = window.AMIGO_CONFIG || {};
  const API = (CFG.API_URL || "").trim();
  const DEMO = !API;
  const GID = (CFG.GOOGLE_CLIENT_ID || "").trim();
  const $ = (id) => document.getElementById(id);
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");

  /* ---------------- estado ---------------- */
  const S = {
    token: localStorage.getItem("as_token") || "",
    me: null,             // respuesta de la API
    spinning: false,
    landed: false,
  };

  /* ---------------- datos de demo ---------------- */
  const DEMO_PEOPLE = [
    ["Ana Gutiérrez", "A"], ["Lucía Ramírez", "B"], ["Carlos Pérez", "C"], ["María Torres", "A"],
    ["Jorge Salas", "B"], ["Rosa Medina", "C"], ["Pedro Castillo", "A"], ["Sofía Herrera", "B"],
    ["Diego Flores", "C"], ["Carmen Rojas", "A"], ["Luis Vargas", "B"], ["Valeria Núñez", "C"],
  ];
  function demoDraw() {
    const n = DEMO_PEOPLE.length;
    for (let tries = 0; tries < 500; tries++) {
      const idx = shuffle([...Array(n).keys()]);
      if (idx.every((r, g) => r !== g && DEMO_PEOPLE[r][1] !== DEMO_PEOPLE[g][1])) return idx;
    }
    return [...Array(n).keys()].map((i) => (i + 1) % n);
  }
  function demoData(email) {
    let draw = JSON.parse(localStorage.getItem("as_demo_draw") || "null");
    const meIdx = 2; // en demo eres "Carlos Pérez"
    const res = {
      ok: true, name: DEMO_PEOPLE[meIdx][0], isAdmin: true, hasDraw: !!draw, demo: true, revealed: !!(draw && localStorage.getItem("as_demo_seen")),
      participants: DEMO_PEOPLE.map((p) => p[0]), to: draw ? DEMO_PEOPLE[draw[meIdx]][0] : null,
    };
    if (draw) res.all = DEMO_PEOPLE.map((p, i) => ({ from: p[0], area: "Área " + p[1], to: DEMO_PEOPLE[draw[i]][0], seen: i === meIdx && !!localStorage.getItem("as_demo_seen") }));
    return res;
  }

  /* ---------------- API ---------------- */
  async function api(action, payload = {}) {
    if (DEMO) {
      await wait(450 + Math.random() * 350);
      switch (action) {
        case "verifyCode": return { ...demoData(payload.email), token: "demo" };
        case "google": return { ...demoData(), token: "demo" };
        case "me": return demoData();
        case "draw":
        case "redraw":
          if (action === "redraw" || !localStorage.getItem("as_demo_draw")) { localStorage.setItem("as_demo_draw", JSON.stringify(demoDraw())); localStorage.removeItem("as_demo_seen"); }
          return demoData();
        case "revealed": localStorage.setItem("as_demo_seen", "1"); return { ok: true };
        case "logout": return { ok: true };
      }
    }
    const r = await fetch(API, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action, ...payload }),
      redirect: "follow",
    });
    if (!r.ok) throw new Error("No se pudo conectar (" + r.status + ").");
    const data = await r.json();
    if (!data.ok) { const e = new Error(data.error || "Algo salió mal."); e.api = true; throw e; }
    return data;
  }

  /* ---------------- utilidades ---------------- */
  function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }
  function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; }
  const mod = (a, n) => ((a % n) + n) % n;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const first = (name) => String(name || "").split(" ")[0];

  /* =========================================================
     SONIDO (Web Audio, sin archivos)
     ========================================================= */
  const Sound = {
    ctx: null, muted: sessionStorage.getItem("as_muted") === "1", lastTick: 0,   // el silencio dura solo esta visita
    ensure() {
      if (this.muted) return null;
      if (!this.ctx) { try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
      if (this.ctx.state === "suspended" || this.ctx.state === "interrupted") this.ctx.resume();
      return this.ctx;
    },
    tick(speed) {
      const c = this.ensure(); if (!c) return;
      const now = c.currentTime;
      if (now - this.lastTick < 0.032) return;
      this.lastTick = now;
      const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
      o.type = "triangle";
      o.frequency.setValueAtTime(1500 + Math.min(speed, 25) * 20, now);
      o.frequency.exponentialRampToValueAtTime(700, now + 0.03);
      f.type = "highpass"; f.frequency.value = 500;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.09, now + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
      o.connect(f).connect(g).connect(c.destination);
      o.start(now); o.stop(now + 0.06);
    },
    bell(freq, at, dur = 1.6, vol = 0.12) {
      const c = this.ctx; const g = c.createGain(); g.connect(c.destination);
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(vol, at + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      [1, 2.76, 5.4].forEach((m, i) => {
        const o = c.createOscillator(), og = c.createGain();
        o.type = "sine"; o.frequency.value = freq * m;
        og.gain.value = [1, 0.35, 0.12][i];
        o.connect(og).connect(g); o.start(at); o.stop(at + dur);
      });
    },
    sleigh(at, len = 0.5) {
      const c = this.ctx; const n = Math.floor(c.sampleRate * len);
      const buf = c.createBuffer(1, n, c.sampleRate); const d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2) * (0.6 + 0.4 * Math.sin(i / 90));
      const s = c.createBufferSource(); s.buffer = buf;
      const f = c.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 7000; f.Q.value = 1.2;
      const g = c.createGain(); g.gain.value = 0.07;
      s.connect(f).connect(g).connect(c.destination); s.start(at);
    },
    win() {
      const c = this.ensure(); if (!c) return;
      const t = c.currentTime + 0.02;
      this.sleigh(t, 0.7);
      // "Jingle bells, jingle bells" (melodía tradicional, dominio público)
      const E = 659.25, G = 783.99, C = 523.25, D = 587.33;
      const notes = [[E, 0], [E, 0.16], [E, 0.32], [E, 0.62], [E, 0.78], [E, 0.94], [E, 1.24], [G, 1.4], [C, 1.56], [D, 1.72], [E, 1.9]];
      notes.forEach(([f, dt], i) => this.bell(f, t + 0.12 + dt, i === notes.length - 1 ? 2.2 : 0.9, i === notes.length - 1 ? 0.13 : 0.09));
    },
    whoosh() {
      const c = this.ensure(); if (!c) return;
      const t = c.currentTime; this.sleigh(t, 0.45);
    },
  };

  /* =========================================================
     MÚSICA DE FONDO: "Jingle Bells" (J. L. Pierpont, 1857 — dominio público)
     Caja musical + bajo + cascabeles, sintetizado (sin archivos).
     ========================================================= */
  const Music = {
    on: false, gain: null, timer: 0, idx: 0, loopStart: 0, events: null, noise: null,
    BPM: 156, LOOP: 64, VOL: 0.5,
    build() {
      const mel = [[76,1],[76,1],[76,2],[76,1],[76,1],[76,2],[76,1],[79,1],[72,1.5],[74,.5],[76,4],
        [77,1],[77,1],[77,1.5],[77,.5],[77,1],[76,1],[76,1],[76,.5],[76,.5],[76,1],[74,1],[74,1],[76,1],[74,2],[79,2],
        [76,1],[76,1],[76,2],[76,1],[76,1],[76,2],[76,1],[79,1],[72,1.5],[74,.5],[76,4],
        [77,1],[77,1],[77,1.5],[77,.5],[77,1],[76,1],[76,1],[76,.5],[76,.5],[79,1],[79,1],[77,1],[74,1],[72,4]];
      const roots = [48,48,48,48,53,48,50,43, 48,48,48,48,53,48,43,48];
      const chords = { 48: [60,64,67], 53: [60,65,69], 50: [62,66,69], 43: [59,62,67] };
      const ev = []; let t = 0;
      for (const [m, d] of mel) { ev.push({ t, k: "mel", m, d }); t += d; }
      roots.forEach((r, bar) => {
        const b0 = bar * 4;
        ev.push({ t: b0, k: "bass", m: r, d: 1.6 }, { t: b0 + 2, k: "bass", m: r + 7, d: 1.6 });
        [1, 3].forEach((q) => chords[r].forEach((m) => ev.push({ t: b0 + q, k: "chord", m, d: .8 })));
        for (let e = 0; e < 8; e++) ev.push({ t: b0 + e / 2, k: "jingle", v: e % 2 ? .5 : 1 });
      });
      this.events = ev.sort((x, y) => x.t - y.t);
      const c = Sound.ctx, n = Math.floor(c.sampleRate * 0.12);
      this.noise = c.createBuffer(1, n, c.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
    },
    hz: (m) => 440 * Math.pow(2, (m - 69) / 12),
    note(e, at, spb) {
      const c = Sound.ctx, out = this.gain;
      if (e.k === "jingle") {
        const s = c.createBufferSource(); s.buffer = this.noise;
        const f = c.createBiquadFilter(); f.type = "highpass"; f.frequency.value = 6500;
        const g = c.createGain(); g.gain.value = 0.05 * e.v;
        s.connect(f).connect(g).connect(out); s.start(at); return;
      }
      const dur = e.d * spb;
      const g = c.createGain(); g.connect(out);
      const peak = e.k === "mel" ? 0.13 : e.k === "bass" ? 0.16 : 0.035;
      const rel = e.k === "mel" ? Math.max(0.5, dur * 1.4) : e.k === "bass" ? dur : 0.35;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(peak, at + (e.k === "bass" ? 0.02 : 0.006));
      g.gain.exponentialRampToValueAtTime(0.0001, at + rel);
      const parts = e.k === "mel" ? [[1, 1, "sine"], [2, .32, "sine"], [3, .12, "sine"], [4.2, .05, "sine"]]
                  : e.k === "bass" ? [[1, 1, "triangle"], [2, .2, "sine"]]
                  : [[1, 1, "triangle"]];
      for (const [mul, v, type] of parts) {
        const o = c.createOscillator(), og = c.createGain();
        o.type = type; o.frequency.value = this.hz(e.m) * mul; og.gain.value = v;
        o.connect(og).connect(g); o.start(at); o.stop(at + rel + 0.05);
      }
    },
    pump() {
      const c = Sound.ctx, spb = 60 / this.BPM, ahead = c.currentTime + 0.6;
      while (true) {
        const e = this.events[this.idx];
        const at = this.loopStart + e.t * spb;
        if (at > ahead) break;
        if (at >= c.currentTime - 0.05) this.note(e, at, spb);
        this.idx++;
        if (this.idx >= this.events.length) { this.idx = 0; this.loopStart += this.LOOP * spb + spb * 2; } // pequeña pausa entre vueltas
      }
    },
    start() {
      if (this.on || Sound.muted) return;
      const c = Sound.ensure(); if (!c) return;
      if (!this.events) this.build();
      this.gain = c.createGain(); this.gain.connect(c.destination);
      this.gain.gain.setValueAtTime(0.0001, c.currentTime);
      this.gain.gain.exponentialRampToValueAtTime(this.VOL, c.currentTime + 1.2);
      this.on = true; this.idx = 0; this.loopStart = c.currentTime + 0.15;
      this.pump(); this.timer = setInterval(() => this.pump(), 150);
      document.body.classList.add("music-on"); syncSound();
    },
    stop() {
      if (!this.on) return;
      const c = Sound.ctx, g = this.gain;
      clearInterval(this.timer); this.on = false;
      g.gain.cancelScheduledValues(c.currentTime);
      g.gain.setTargetAtTime(0.0001, c.currentTime, 0.12);
      setTimeout(() => g.disconnect(), 900);
      document.body.classList.remove("music-on");
    },
    reset() {   // al cambiar de contexto de audio, todo se vuelve a armar
      clearInterval(this.timer); this.on = false; this.gain = null; this.events = null; this.noise = null;
      document.body.classList.remove("music-on"); syncSound();
    },
    duck(level, hold = 0, back = 1.2) {
      if (!this.on) return;
      const c = Sound.ctx, g = this.gain.gain, t = c.currentTime;
      g.cancelScheduledValues(t); g.setValueAtTime(Math.max(g.value, 0.0001), t);
      g.linearRampToValueAtTime(this.VOL * level, t + 0.25);
      if (hold) { g.setValueAtTime(this.VOL * level, t + hold); g.linearRampToValueAtTime(this.VOL, t + hold + back); }
    },
  };
  // Los navegadores no dejan sonar nada hasta que la persona toca la página.
  // El audio se crea DENTRO del toque (así arranca sonando en Chrome, Edge, Safari y Firefox).
  // Si el navegador ya deja sonar, la pantalla de entrada se abre sola.
  const audioRunning = () => !!(Sound.ctx && Sound.ctx.state === "running");
  const AC = window.AudioContext || window.webkitAudioContext;
  // solo eventos que el navegador cuenta como "toque real" (pointerdown en celular no cuenta)
  const UNLOCK_EVENTS = ["pointerup", "touchend", "click", "keydown"];
  let unlockOn = false;
  function listenUnlock(on) {
    if (on === unlockOn) return; unlockOn = on;
    UNLOCK_EVENTS.forEach((t) => on ? addEventListener(t, unlockAudio, { capture: true, passive: true }) : removeEventListener(t, unlockAudio, true));
  }
  function adopt(c) {
    if (Sound.ctx && Sound.ctx !== c) { try { Sound.ctx.close(); } catch {} }
    Music.reset(); Sound.ctx = c;
    c.addEventListener("statechange", () => {   // si el sistema lo corta (llamada, otra app), el próximo toque lo revive
      if (c === Sound.ctx && c.state !== "running" && !document.hidden && !Sound.muted) listenUnlock(true);
      syncSound();
    });
  }
  function tryAudio() {   // llamar solo desde un toque/clic/tecla
    if (Sound.muted || !AC) return;
    try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch {}   // iPhone en modo silencio
    if (!audioRunning()) { try { adopt(new AC()); } catch { return; } }
    Sound.ensure(); Music.start();
    if (audioRunning()) listenUnlock(false);
    else Promise.resolve(Sound.ctx.resume()).then(() => { if (audioRunning()) listenUnlock(false); }).catch(() => {});
  }
  function unlockAudio(e) {
    if (e && e.target && e.target.closest && e.target.closest("#soundBtn")) return; // ese botón decide por su cuenta
    tryAudio();
  }

  // ¿este navegador ya deja sonar sin toque? se prueba sin hacer ruido; si no, suena al primer toque
  if (!Sound.muted && AC) {
    listenUnlock(true);
    let probe = null; try { probe = new AC(); } catch {}
    setTimeout(() => {
      if (!probe) return;
      if (Sound.ctx || probe.state !== "running") { try { probe.close(); } catch {} return; }
      adopt(probe); Music.start(); listenUnlock(false);
    }, 250);
  }
  // parlante: tachado mientras la música no suena
  function syncSound() {
    const b = $("soundBtn"); if (!b) return;
    const off = Sound.muted || !Music.on || !audioRunning();
    b.classList.toggle("off", off);
    b.setAttribute("aria-pressed", String(off));
    b.setAttribute("aria-label", off ? "Activar música" : "Silenciar música");
  }
  document.addEventListener("visibilitychange", () => {
    if (!Sound.ctx) return;
    if (document.hidden) Sound.ctx.suspend(); else if (!Sound.muted) Sound.ctx.resume();
  });
  function vibrate(p) { try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(p); } catch {} }

  /* =========================================================
     RULETA (lista virtual infinita, física de desaceleración)
     ========================================================= */
  const Reel = {
    el: $("rows"), dev: $("mblurDev"),
    names: [], slots: [], pos: 0, vel: 0, rowH: 1, blur: 0,
    VISIBLE: 7,
    init(names, centerName) {
      this.names = names.slice();
      if (!this.slots.length) {
        for (let i = 0; i < this.VISIBLE; i++) {
          const row = document.createElement("div");
          row.className = "row";
          row.innerHTML = "<span></span>";
          this.el.appendChild(row);
          this.slots.push({ row, label: row.lastChild, j: null });
        }
      }
      this.slots.forEach((s) => (s.j = null));
      const c = centerName ? this.names.indexOf(centerName) : -1;
      this.pos = c >= 0 ? c : Math.floor(Math.random() * this.names.length);
      this.measure(); this.render();
    },
    measure() { const r = this.el.getBoundingClientRect(); this.rowH = (r.width / 465) * 96 || 1; },
    render() {
      const n = this.names.length; if (!n) return;
      const base = Math.floor(this.pos), half = (this.VISIBLE - 1) / 2;
      for (let i = 0; i < this.VISIBLE; i++) {
        const s = this.slots[i], j = base - half + i;
        if (s.j !== j) { s.j = j; s.label.textContent = this.names[mod(j, n)]; }
        const d = this.pos - j;               // filas desde el centro (+ = abajo)
        const a = Math.abs(d);
        s.row.style.transform = `translate3d(0, ${(d * this.rowH).toFixed(2)}px, 0) scale(${(1 - Math.min(a, 1.6) * 0.09).toFixed(4)})`;
        s.row.style.opacity = Math.max(0, 1 - a * 0.34).toFixed(3);
        const bl = a < 0.12 ? 0 : Math.round(Math.min(a, 1.4) * 2.6 * (this.rowH / 96) * 10) / 10;
        if (s.bl !== bl) { s.bl = bl; s.row.style.filter = bl ? `blur(${bl}px)` : "none"; }
      }
      const b = reduceMotion.matches ? 0 : Math.max(0, Math.min(7, (this.vel - 5) * 0.3)) * (this.rowH / 96);
      if (Math.abs(b - this.blur) > 0.15 || (b === 0 && this.blur !== 0)) {
        this.blur = b;
        this.dev.setAttribute("stdDeviation", `0 ${b.toFixed(2)}`);
        this.el.classList.toggle("blur", b > 0.2);
      }
    },
    centerIndex() { return mod(Math.round(this.pos), this.names.length); },
    /* gira: arranca al instante, sigue girando hasta que llegue el resultado,
       luego desacelera con la misma velocidad (sin cortes) hasta el nombre. */
    spin(resultPromise) {
      return new Promise((resolve, reject) => {
        const VMAX = reduceMotion.matches ? 9 : 22;  // filas/seg
        const ACC = 0.5, MIN_CRUISE = reduceMotion.matches ? 0.4 : 1.3, T_DEC = reduceMotion.matches ? 1.4 : 3.2;
        let t0 = performance.now(), last = t0, phase = "acc", target = null, err = null;
        let dec = null, settleT0 = 0, lastCenter = Math.round(this.pos);
        resultPromise.then((name) => { target = name; }, (e) => { err = e; });

        const step = (now) => {
          const dt = Math.min(0.05, (now - last) / 1000); last = now;
          const el = (now - t0) / 1000;
          if (phase === "acc") {
            this.vel = VMAX * Math.min(1, (el / ACC) ** 2);
            this.pos += this.vel * dt;
            if (el >= ACC) phase = "cruise";
          } else if (phase === "cruise") {
            this.vel = VMAX; this.pos += this.vel * dt;
            if (el >= ACC + MIN_CRUISE && (target !== null || err)) {
              const n = this.names.length;
              let idx = err ? -1 : this.names.indexOf(target);
              if (idx < 0 && !err) { this.names.push(target); idx = this.names.length - 1; }
              const minD = reduceMotion.matches ? 6 : 22;
              let J = Math.ceil(this.pos + minD);
              if (idx >= 0) while (mod(J, this.names.length) !== idx) J++;
              const D = J - this.pos;
              const p = Math.max(1.4, (VMAX * T_DEC) / D);  // potencia que conserva la velocidad inicial
              dec = { from: this.pos, D, T: (p * D) / VMAX, p, t: now, J };
              phase = "dec";
            }
          } else if (phase === "dec") {
            const x = Math.min(1, (now - dec.t) / 1000 / dec.T);
            const prev = this.pos;
            this.pos = dec.from + dec.D * (1 - (1 - x) ** dec.p);
            this.vel = (this.pos - prev) / Math.max(dt, 0.001);
            if (x >= 1) { this.pos = dec.J; this.vel = 0; phase = "settle"; settleT0 = now; vibrate(18); }
          } else if (phase === "settle") {
            // pequeño "clic" al encajar (resorte amortiguado)
            const t = (now - settleT0) / 1000;
            const off = reduceMotion.matches ? 0 : 0.07 * Math.exp(-t / 0.085) * Math.sin(t * 2 * Math.PI * 4.2);
            this.pos = dec.J - off;
            if (t > 0.42) { this.pos = dec.J; this.render(); return err ? reject(err) : resolve(); }
          }
          const c = Math.round(this.pos);
          if (c !== lastCenter) { lastCenter = c; if (phase !== "settle") { Sound.tick(this.vel); if (phase === "dec" && this.vel < 7) vibrate(3); } }
          this.render();
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
    },
  };
  addEventListener("resize", () => { Reel.measure(); Reel.render(); }, { passive: true });

  /* =========================================================
     NIEVE + CONFETI (canvas)
     ========================================================= */
  function startSnow() {
    const cv = $("snow"), ctx = cv.getContext("2d");
    let W = 0, H = 0, flakes = [], raf = 0, t = 0;
    // copos dibujados una vez (cristal de 6 puntas con borde azulado para verse sobre blanco)
    const crystal = (variant) => {
      const S = 96, c = document.createElement("canvas"); c.width = c.height = S;
      const g = c.getContext("2d"); g.translate(S / 2, S / 2); g.lineCap = "round";
      const arm = (w, col) => {
        g.strokeStyle = col; g.lineWidth = w;
        for (let k = 0; k < 6; k++) {
          g.save(); g.rotate((k * Math.PI) / 3);
          g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -38);
          const br = variant === 0 ? [[-14, 10], [-25, 9]] : variant === 1 ? [[-12, 13], [-22, 11], [-31, 7]] : [[-20, 14]];
          for (const [y, l] of br) { g.moveTo(0, y); g.lineTo(-l * .75, y - l * .7); g.moveTo(0, y); g.lineTo(l * .75, y - l * .7); }
          g.stroke(); g.restore();
        }
      };
      g.shadowColor = "rgba(120,135,190,.55)"; g.shadowBlur = 6;
      arm(9, "rgba(165,178,220,.55)");           // contorno suave
      g.shadowBlur = 0; arm(5.2, "#ffffff");      // cuerpo blanco
      g.fillStyle = "#fff"; g.beginPath(); g.arc(0, 0, 6, 0, 6.283); g.fill();
      return c;
    };
    const dot = (() => {
      const c = document.createElement("canvas"); c.width = c.height = 48;
      const g = c.getContext("2d"), r = g.createRadialGradient(24, 24, 0, 24, 24, 24);
      r.addColorStop(0, "#fff"); r.addColorStop(.5, "rgba(255,255,255,.95)"); r.addColorStop(.68, "rgba(175,186,222,.7)"); r.addColorStop(1, "rgba(175,186,222,0)");
      g.fillStyle = r; g.fillRect(0, 0, 48, 48); return c;
    })();
    const sprites = [crystal(0), crystal(1), crystal(2)];
    const mobile = () => W < 600;
    const mk = (any) => {
      const z = Math.random();                       // profundidad: 0 lejos · 1 cerca
      const kind = z < 0.42 ? "dot" : "crystal";
      const size = kind === "dot" ? 3 + z * 6 : (mobile() ? 9 : 11) + (z - 0.42) * (mobile() ? 20 : 30);
      return { x: Math.random() * W, y: any ? Math.random() * H : -size - Math.random() * 60, z, kind, size,
        img: kind === "dot" ? dot : sprites[(Math.random() * 3) | 0],
        vy: 16 + z * 44, ph: Math.random() * 6.28, sw: 6 + z * 20, sp: .4 + Math.random() * .8,
        rot: Math.random() * 6.28, vr: (Math.random() - .5) * 1.6, a: .62 + z * .38 };
    };
    const resize = () => {
      const dpr = Math.min(2, devicePixelRatio || 1);
      const r = cv.getBoundingClientRect(); W = r.width; H = r.height;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      const count = Math.round(Math.min(110, Math.max(40, (W * H) / 9000)));
      flakes = Array.from({ length: count }, () => mk(true)).sort((a, b) => a.z - b.z);
      cv._dpr = dpr;
    };
    let last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
      const wind = Math.sin(t * .23) * 16 + Math.sin(t * .71) * 7;   // ráfagas suaves
      const dpr = cv._dpr;
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
      for (const f of flakes) {
        f.y += f.vy * dt; f.ph += dt * f.sp; f.rot += f.vr * dt;
        f.x += wind * (.35 + f.z) * dt;
        if (f.y > H + f.size) Object.assign(f, mk(false));
        if (f.x < -40) f.x += W + 80; else if (f.x > W + 40) f.x -= W + 80;
        const x = f.x + Math.sin(f.ph) * f.sw, d = f.size;
        ctx.globalAlpha = f.a;
        if (f.kind === "dot") { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.drawImage(f.img, x - d / 2, f.y - d / 2, d, d); }
        else {
          const c = Math.cos(f.rot) * dpr, s = Math.sin(f.rot) * dpr;
          ctx.setTransform(c, s, -s, c, x * dpr, f.y * dpr);
          ctx.drawImage(f.img, -d / 2, -d / 2, d, d);
        }
      }
      raf = requestAnimationFrame(loop);
    };
    const run = () => { cancelAnimationFrame(raf); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); if (!reduceMotion.matches && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(loop); } };
    resize(); run();
    let rz = 0; addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(resize, 120); }, { passive: true });
    document.addEventListener("visibilitychange", run);
    reduceMotion.addEventListener?.("change", run);
  }

  function confetti(originEl) {
    if (reduceMotion.matches) return;
    const cv = $("confetti"), ctx = cv.getContext("2d");
    const dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const r = originEl.getBoundingClientRect();
    const ox = r.left + r.width * 0.45, oy = r.top + r.height * 0.45;
    const colors = ["#e1232b", "#f5b82e", "#ffffff", "#1f9d55", "#ff7a7f", "#ffd76a"];
    const scale = Math.max(0.7, Math.min(1.2, r.width / 700));
    const P = Array.from({ length: 170 }, () => {
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.25;
      const sp = (420 + Math.random() * 620) * scale;
      return { x: ox + (Math.random() - 0.5) * r.width * 0.3, y: oy, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, w: 6 + Math.random() * 7, h: 4 + Math.random() * 5, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 14, c: colors[(Math.random() * colors.length) | 0], circle: Math.random() < 0.25, flip: Math.random() * 6 };
    });
    let last = performance.now(), t = 0;
    const loop = (now) => {
      const dt = Math.min(0.04, (now - last) / 1000); last = now; t += dt;
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      let alive = 0;
      for (const p of P) {
        p.vx *= Math.pow(0.12, dt); p.vy = p.vy * Math.pow(0.35, dt) + 900 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; p.flip += dt * 9;
        if (p.y < innerHeight + 20) alive++;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.globalAlpha = Math.max(0, Math.min(1, 3.6 - t));
        ctx.fillStyle = p.c;
        if (p.c === "#ffffff") { ctx.shadowColor = "rgba(0,0,0,.18)"; ctx.shadowBlur = 2; }
        if (p.circle) { ctx.beginPath(); ctx.arc(0, 0, p.h / 2, 0, 6.283); ctx.fill(); }
        else ctx.fillRect(-p.w / 2, (-p.h / 2) * Math.cos(p.flip), p.w, p.h * Math.cos(p.flip));
        ctx.restore();
      }
      if (alive && t < 3.6) requestAnimationFrame(loop); else ctx.clearRect(0, 0, innerWidth, innerHeight);
    };
    requestAnimationFrame(loop);
  }

  /* =========================================================
     HOJAS (abren desde el botón que las llamó y vuelven a él)
     ========================================================= */
  let lastOpener = null;
  function openSheet(scrimId, opener) {
    const scrim = $(scrimId), sheet = scrim.querySelector(".sheet");
    lastOpener = opener || document.activeElement;
    scrim.hidden = false; scrim.classList.remove("closing");
    if (opener) {
      const o = opener.getBoundingClientRect(), s = sheet.getBoundingClientRect();
      sheet.style.setProperty("--ox", `${o.left + o.width / 2 - s.left}px`);
      sheet.style.setProperty("--oy", `${o.top + o.height / 2 - s.top}px`);
    }
    const f = sheet.querySelector("input:not([hidden]), .step:not([hidden]) input");
    setTimeout(() => (f && !f.closest("[hidden]") ? f : sheet.querySelector(".sheet-x")).focus({ preventScroll: true }), 60);
  }
  function closeSheet(scrimId) {
    const scrim = $(scrimId); if (scrim.hidden || scrim.classList.contains("closing")) return;
    scrim.classList.add("closing");
    setTimeout(() => { scrim.hidden = true; scrim.classList.remove("closing"); }, reduceMotion.matches ? 120 : 210);
    if (lastOpener && lastOpener.focus) lastOpener.focus({ preventScroll: true });
  }
  document.querySelectorAll(".scrim").forEach((scrim) => {
    scrim.addEventListener("pointerdown", (e) => { if (e.target === scrim) closeSheet(scrim.id); });
    scrim.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => closeSheet(scrim.id)));
  });
  addEventListener("keydown", (e) => { if (e.key === "Escape") { closeSheet("loginScrim"); closeSheet("adminScrim"); } });

  /* =========================================================
     UI
     ========================================================= */
  const cta = $("cta"), ctaLabel = $("ctaLabel"), status = $("status"), subtitle = $("subtitle");
  const hat = document.querySelector(".hat");
  hat.addEventListener("animationend", (e) => { if (e.animationName === "hatDrop") hat.classList.add("settled"); else hat.classList.remove("wiggle", "hop"); });
  if (reduceMotion.matches) hat.classList.add("settled");
  function hatAnim(cls) { if (!hat.classList.contains("settled")) return; hat.classList.remove("wiggle", "hop"); void hat.offsetWidth; hat.classList.add(cls); }

  function setStatus(html) { status.innerHTML = html; }
  function setCTA(label, { disabled = false, busy = false, done = false } = {}) {
    ctaLabel.textContent = label; cta.disabled = disabled; cta.classList.toggle("busy", busy); cta.classList.toggle("done", done);
  }
  const isDone = () => !!(S.me && S.me.hasDraw && (S.me.revealed || S.landed));
  function showResult(animated) {
    const to = S.me.to;
    subtitle.innerHTML = `Tu amigo secreto es <br><b>${esc(to)}</b> 🎁`;
    $("srResult").textContent = `Tu amigo secreto es ${to}`;
    const fr = $("frame");
    fr.classList.remove("win", "won"); void fr.offsetWidth;
    fr.classList.add(animated ? "win" : "won");
  }
  const SUB_DEFAULT = "Descubre quién es <br>tu amigo secreto.";

  function render() {
    const me = S.me;
    $("adminBtn").hidden = !(me && me.isAdmin && me.hasDraw);
    if (me && me.participants) $("factCount").textContent = me.participants.length;
    if (S.spinning) return;

    if (!me) {
      setCTA("Realizar sorteo");
      setStatus(DEMO ? "Modo demo: entra con cualquier correo para probar." : "Entra con tu cuenta de Google para descubrir a tu amigo secreto.");
      return;
    }
    const hi = `Hola <b>${esc(first(me.name))}</b>`;
    const out = ` · <button class="link" type="button" data-logout>Salir</button>`;
    if (!me.hasDraw) {
      if (me.isAdmin) { setCTA("Realizar sorteo"); setStatus(`${hi}, eres el organizador. Realiza el sorteo para todos.${out}`); }
      else { setCTA("Sorteo pendiente", { disabled: true }); setStatus(`${hi}, el sorteo aún no se realiza. <button class="link" type="button" data-refresh>Actualizar</button>${out}`); }
      return;
    }
    if (isDone()) {
      setCTA("¡Ya salió tu amigo!", { done: true });
      setStatus(`${hi}, ¡guarda el secreto! 🤫 Solo se gira una vez.${out}`);
      return;
    }
    setCTA("Realizar sorteo");
    setStatus(`${hi}, dale al botón y descubre a quién le regalas. Solo se gira una vez.${out}`);
  }

  status.addEventListener("click", async (e) => {
    if (e.target.closest("[data-logout]")) {
      api("logout", { token: S.token }).catch(() => {});
      try { gReady && google.accounts.id.disableAutoSelect(); } catch {}
      localStorage.removeItem("as_token"); S.token = ""; S.me = null; S.landed = false;
      subtitle.innerHTML = SUB_DEFAULT; $("frame").classList.remove("win", "won");
      Reel.init(Reel.names); render();
    }
    if (e.target.closest("[data-refresh]")) { await refreshMe(); }
  });

  async function refreshMe() {
    if (!S.token) { render(); return; }
    try {
      setCTA("Cargando…", { disabled: true, busy: true });
      S.me = await api("me", { token: S.token });
      setupReelFor(S.me);
    } catch (e) {
      if (e.api) { localStorage.removeItem("as_token"); S.token = ""; S.me = null; }
      setStatus(esc(e.message));
    }
    render();
  }

  function setupReelFor(me) {
    const others = shuffle((me.participants || []).filter((n) => n !== me.name));
    const done = me.hasDraw && me.revealed && me.to;
    if (done && !others.includes(me.to)) others.push(me.to);
    if (others.length) Reel.init(others, done ? me.to : undefined);
    if (done) showResult(false);
    else { subtitle.innerHTML = SUB_DEFAULT; $("frame").classList.remove("win", "won"); }
  }

  /* ---------- botón principal: respuesta inmediata al presionar ---------- */
  cta.addEventListener("pointerdown", () => { if (!cta.disabled) cta.classList.add("pressed"); });
  ["pointerup", "pointerleave", "pointercancel"].forEach((ev) => cta.addEventListener(ev, () => cta.classList.remove("pressed")));
  cta.addEventListener("click", onMain);

  async function onMain() {
    if (S.spinning) return;
    Sound.ensure();
    if (!S.me) { openLogin(); return; }
    if (!S.me.hasDraw && !S.me.isAdmin) return;
    if (isDone()) {
      hatAnim("wiggle"); vibrate([10, 40, 10]);
      cta.classList.remove("nope"); void cta.offsetWidth; cta.classList.add("nope");
      setStatus(`La ruleta solo se gira una vez 😉 Tu amigo secreto es <b>${esc(S.me.to)}</b>.`);
      return;
    }
    runSpin(S.me.hasDraw ? Promise.resolve(S.me.to) : api("draw", { token: S.token }).then((d) => { S.me = d; return d.to; }));
  }

  async function runSpin(resultPromise) {
    S.spinning = true; S.landed = false;
    $("frame").classList.remove("win", "won"); $("frame").classList.add("spinning");
    subtitle.innerHTML = "Girando la ruleta…";
    setCTA("Girando…", { disabled: true, busy: true });
    setStatus("&nbsp;");
    hatAnim("wiggle"); Sound.whoosh(); Music.duck(0.35);
    try {
      await Reel.spin(resultPromise).finally(() => $("frame").classList.remove("spinning"));
      S.landed = true; S.me.revealed = true;
      showResult(true);
      Music.duck(0, 3.4, 1.6); Sound.win(); hatAnim("hop"); confetti($("frame"));
      api("revealed", { token: S.token }).catch(() => {});
    } catch (e) {
      subtitle.innerHTML = SUB_DEFAULT;
      S.spinning = false; render();
      setStatus(`<span style="color:#c4121b;font-weight:700">${esc(e.message || "No se pudo completar el sorteo.")}</span>`);
      return;
    }
    S.spinning = false; render();
  }

  /* ---------- login con Google (cuenta ya abierta en el navegador) ---------- */
  let gReady = false;
  function setupGoogle() {
    if (!GID || DEMO || gReady) return;
    if (!(window.google && google.accounts && google.accounts.id)) { setTimeout(setupGoogle, 300); return; }
    google.accounts.id.initialize({
      client_id: GID,
      callback: onGoogle,
      auto_select: true,
      cancel_on_tap_outside: true,
      use_fedcm_for_prompt: true,
      context: "signin",
      ux_mode: "popup",
    });
    gReady = true;
    google.accounts.id.renderButton($("gbtn"), {
      theme: "outline", size: "large", shape: "pill", text: "continue_with", logo_alignment: "left",
      width: Math.min(340, $("gbtn").clientWidth || 320), locale: "es",
    });
  }
  async function onGoogle(resp) {
    $("gErr").textContent = "Verificando tu cuenta…";
    try { await finishLogin(await api("google", { credential: resp.credential })); $("gErr").textContent = ""; }
    catch (ex) { $("gErr").textContent = ex.message; }
  }

  /* ---------- login ---------- */
  const stepEmail = $("stepEmail"), stepGoogle = $("stepGoogle");
  function openLogin() {
    stepGoogle.hidden = DEMO; stepEmail.hidden = !DEMO;
    $("emailErr").textContent = ""; $("gErr").textContent = "";
    if (!DEMO) {
      setupGoogle();
      if (!GID) $("gErr").textContent = "Falta configurar el inicio con Google (GOOGLE_CLIENT_ID en config.js).";
      else if (gReady) { try { google.accounts.id.prompt(); } catch {} }
    }
    openSheet("loginScrim", cta);
  }
  function fail(input, errEl, msg) { errEl.textContent = msg; input.classList.remove("shake"); void input.offsetWidth; input.classList.add("shake"); input.focus(); }

  // solo modo demo
  stepEmail.addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = $("emailInput"), err = $("emailErr");
    const email = input.value.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(input, err, "Escribe un correo válido.");
    err.textContent = "";
    await finishLogin(await api("verifyCode", { email, code: "000000" }));
  });

  async function finishLogin(data) {
    S.token = data.token; localStorage.setItem("as_token", data.token);
    delete data.token; S.me = data;
    setupReelFor(data);
    closeSheet("loginScrim");
    render();
    if (data.hasDraw && !data.revealed) { await wait(reduceMotion.matches ? 150 : 480); onMain(); }
  }

  /* ---------- panel del organizador ---------- */
  function fillAdmin() {
    const all = (S.me && S.me.all) || [];
    const seen = all.filter((r) => r.seen).length;
    $("adminSummary").innerHTML = `<b>${seen} de ${all.length}</b> ya vieron a su amigo secreto. Esta tabla solo la ves tú.`;
    $("adminRows").innerHTML = all.map((r) => `<tr><td>${esc(r.from)}</td><td>${esc(r.to)}</td><td>${r.seen ? "✅" : "—"}</td></tr>`).join("");
  }
  $("adminBtn").addEventListener("click", async (e) => {
    fillAdmin(); $("adminErr").textContent = "";
    openSheet("adminScrim", e.currentTarget);
    try { S.me = await api("me", { token: S.token }); fillAdmin(); } catch {}
  });
  const redraw = $("redrawBtn"); let armTimer = 0;
  redraw.addEventListener("click", async () => {
    if (!redraw.classList.contains("armed")) {
      redraw.classList.add("armed"); redraw.textContent = "Toca otra vez para confirmar";
      clearTimeout(armTimer); armTimer = setTimeout(() => { redraw.classList.remove("armed"); redraw.textContent = "Sortear de nuevo"; }, 4000);
      return;
    }
    clearTimeout(armTimer); redraw.classList.remove("armed"); redraw.disabled = true; redraw.textContent = "Sorteando…";
    try {
      S.me = await api("redraw", { token: S.token }); fillAdmin();
      S.landed = false; setupReelFor(S.me); render();
    } catch (ex) { $("adminErr").textContent = ex.message; }
    redraw.disabled = false; redraw.textContent = "Sortear de nuevo";
  });

  /* ---------- sonido ---------- */
  const soundBtn = $("soundBtn");
  soundBtn.addEventListener("click", () => {
    // si aún no sonaba (el navegador esperaba un toque), este toque la enciende en vez de apagarla
    if (!Sound.muted && !audioRunning()) { tryAudio(); syncSound(); return; }
    Sound.muted = !Sound.muted; sessionStorage.setItem("as_muted", Sound.muted ? "1" : "0");
    if (Sound.muted) Music.stop(); else { listenUnlock(false); tryAudio(); Sound.tick(10); }
    syncSound();
  });
  syncSound();

  /* ---------- ambiente: luces en pinos/guirnalda y destellos ---------- */
  function buildFx() {
    const rnd = (a, b) => (a + Math.random() * (b - a)).toFixed(2);
    const add = (box, W, H, list, cls) => list.forEach(([x, y, sz]) => {
      const e = document.createElement("i"); e.className = cls;
      e.style.left = (x / W * 100) + "%"; e.style.top = (y / H * 100) + "%";
      if (sz) e.style.setProperty("--s", sz);
      e.style.setProperty("--dur", (cls === "light" ? rnd(1.6, 3.2) : rnd(3.2, 5.6)) + "s");
      e.style.setProperty("--del", "-" + rnd(0, 5) + "s");
      box.appendChild(e);
    });
    // coordenadas dentro del marco (720 x 585), detectadas en la imagen
    add($("frameFx"), 720, 585, [[204, 70, 18], [434, 72, 18], [175, 104, 22], [426, 104, 22], [476, 104, 18], [260, 46, 14], [312, 106, 12], [357, 110, 12],
      [704, 205, 16], [690, 257, 14], [700, 317, 18], [679, 317, 14], [556, 450, 16]], "light");
    add($("frameFx"), 720, 585, [[30, 120, 26], [690, 150, 22], [585, 40, 18], [70, 455, 24], [640, 400, 20], [335, 20, 16], [610, 520, 18]], "spark");
    // solo escritorio (1160 x 690): pinos de las esquinas, arbolito y alrededor del titulo
    add($("cardFx"), 1160, 690, [[32, 61, 18], [39, 72, 16], [20, 17, 14], [1140, 26, 16], [1145, 63, 20], [1119, 89, 22], [18, 461, 16], [45, 464, 18]], "light");
    add($("cardFx"), 1160, 690, [[70, 160, 22], [400, 175, 26], [360, 345, 18], [215, 405, 16], [1040, 210, 20], [880, 640, 18]], "spark");
  }

  /* ---------- ruleta en reposo: avanza sola de a un nombre ---------- */
  let idleTimer = 0;
  function idleStep() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      const ok = !S.spinning && !isDone() && !document.hidden && !reduceMotion.matches && $("loginScrim").hidden;
      if (!ok) return idleStep();
      const from = Math.round(Reel.pos), t0 = performance.now(), D = 620;
      const ease = (x) => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2; // pequeno rebote
      const tick = (now) => {
        if (S.spinning) return;
        const x = Math.min(1, (now - t0) / D);
        Reel.pos = from + ease(x); Reel.render();
        if (x < 1) requestAnimationFrame(tick); else { Reel.pos = from + 1; Reel.render(); idleStep(); }
      };
      requestAnimationFrame(tick);
    }, 2300);
  }

  /* si el organizador re-sortea, quien vuelva a la pagina ve el estado nuevo */
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && S.token && !S.spinning) {
      api("me", { token: S.token }).then((d) => {
        const changed = !S.me || d.hasDraw !== S.me.hasDraw || d.to !== S.me.to || d.revealed !== S.me.revealed;
        S.me = d; if (changed) { S.landed = false; setupReelFor(d); } render();
      }).catch(() => {});
    }
  });

  /* ---------- arranque ---------- */
  $("factDays").textContent = CFG.FECHAS_ENGREIMIENTO || "7 al 17 de diciembre";
  $("factDate").textContent = CFG.FECHA_INTERCAMBIO || "18 de diciembre";
  $("factMin").textContent = `Intercambio · Mínimo ${CFG.MONTO_MINIMO || "S/ 80"}`;
  $("factCount").textContent = CFG.PARTICIPANTES || 24;
  $("demoBadge").hidden = !DEMO;

  // Demo: igual al diseño (María arriba, Carlos al centro, Lucía abajo).
  // Real: sin nombres inventados hasta que la persona entra.
  if (DEMO) Reel.init(["Lucía Ramírez", "Carlos Pérez", "María Torres", "Jorge Salas", "Ana Gutiérrez", "Pedro Castillo", "Rosa Medina", "Diego Flores"], "Carlos Pérez");
  else Reel.init(["• • •", "¿Quién será?", "• • •", "¿Quién será?"], "¿Quién será?");
  document.fonts && document.fonts.ready.then(() => { Reel.measure(); Reel.render(); });
  startSnow(); buildFx(); idleStep(); setupGoogle();
  if (DEMO && S.token && S.token !== "demo") { S.token = ""; localStorage.removeItem("as_token"); }
  if (S.token) refreshMe(); else render();
})();
