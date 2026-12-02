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
  const $ = (id) => document.getElementById(id);
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");

  /* ---------------- estado ---------------- */
  const S = {
    token: localStorage.getItem("as_token") || "",
    me: null,             // respuesta de la API
    spinning: false,
    landed: false,
    pendingEmail: "",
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
      ok: true, name: DEMO_PEOPLE[meIdx][0], isAdmin: true, hasDraw: !!draw, demo: true,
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
        case "requestCode": return { ok: true };
        case "verifyCode": return { ...demoData(payload.email), token: "demo" };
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
    ctx: null, muted: localStorage.getItem("as_muted") === "1", lastTick: 0,
    ensure() {
      if (this.muted) return null;
      if (!this.ctx) { try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
      if (this.ctx.state === "suspended") this.ctx.resume();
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
  function vibrate(p) { try { navigator.vibrate && navigator.vibrate(p); } catch {} }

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
          row.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-user"/></svg><span></span>';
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
    let W = 0, H = 0, dpr = 1, flakes = [], raf = 0;
    const resize = () => {
      dpr = Math.min(2, devicePixelRatio || 1);
      const r = cv.getBoundingClientRect(); W = r.width; H = r.height;
      cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.round(Math.min(70, (W * H) / 14000));
      flakes = Array.from({ length: count }, () => mk(true));
    };
    const mk = (any) => ({ x: Math.random() * W, y: any ? Math.random() * H : -6, r: 0.8 + Math.random() * 2.1, vy: 9 + Math.random() * 20, ph: Math.random() * 6.28, sw: 6 + Math.random() * 14, a: 0.55 + Math.random() * 0.45 });
    let last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      ctx.clearRect(0, 0, W, H);
      for (const f of flakes) {
        f.y += f.vy * dt; f.ph += dt * 0.9;
        const x = f.x + Math.sin(f.ph) * f.sw;
        if (f.y > H + 6) Object.assign(f, mk(false));
        ctx.globalAlpha = f.a;
        ctx.beginPath(); ctx.arc(x, f.y, f.r + 0.6, 0, 6.283); ctx.fillStyle = "rgba(150,155,195,.35)"; ctx.fill();
        ctx.beginPath(); ctx.arc(x, f.y, f.r, 0, 6.283); ctx.fillStyle = "#fff"; ctx.fill();
      }
      raf = requestAnimationFrame(loop);
    };
    const run = () => { cancelAnimationFrame(raf); ctx.clearRect(0, 0, W, H); if (!reduceMotion.matches && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(loop); } };
    resize(); run();
    addEventListener("resize", () => { resize(); }, { passive: true });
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
  function setCTA(label, { disabled = false, busy = false } = {}) {
    ctaLabel.textContent = label; cta.disabled = disabled; cta.classList.toggle("busy", busy);
  }
  const SUB_DEFAULT = "Descubre quién es <br>tu amigo secreto.";

  function render() {
    const me = S.me;
    $("adminBtn").hidden = !(me && me.isAdmin && me.hasDraw);
    if (me && me.participants) $("factCount").textContent = me.participants.length;
    if (S.spinning) return;

    if (!me) {
      setCTA("Realizar sorteo");
      setStatus(DEMO ? "Modo demo: entra con cualquier correo para probar." : "Entra con tu correo para descubrir a tu amigo secreto.");
      return;
    }
    const hi = `Hola <b>${esc(first(me.name))}</b>`;
    const out = ` · <button class="link" type="button" data-logout>Salir</button>`;
    if (!me.hasDraw) {
      if (me.isAdmin) { setCTA("Realizar sorteo"); setStatus(`${hi}, eres el organizador. Realiza el sorteo para todos.${out}`); }
      else { setCTA("Sorteo pendiente", { disabled: true }); setStatus(`${hi}, el sorteo aún no se realiza. <button class="link" type="button" data-refresh>Actualizar</button>${out}`); }
      return;
    }
    setCTA(S.landed ? "Girar otra vez" : "Realizar sorteo");
    setStatus(S.landed ? `${hi}, ¡guarda el secreto! 🤫${out}` : `${hi}, dale al botón y descubre a quién le regalas.${out}`);
  }

  status.addEventListener("click", async (e) => {
    if (e.target.closest("[data-logout]")) {
      api("logout", { token: S.token }).catch(() => {});
      localStorage.removeItem("as_token"); S.token = ""; S.me = null; S.landed = false;
      subtitle.innerHTML = SUB_DEFAULT; $("frame").classList.remove("win");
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
    const others = (me.participants || []).filter((n) => n !== me.name);
    if (others.length) Reel.init(shuffle(others));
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
    runSpin(S.me.hasDraw ? Promise.resolve(S.me.to) : api("draw", { token: S.token }).then((d) => { S.me = d; return d.to; }));
  }

  async function runSpin(resultPromise) {
    S.spinning = true; S.landed = false;
    $("frame").classList.remove("win");
    subtitle.innerHTML = "Girando la ruleta…";
    setCTA("Girando…", { disabled: true, busy: true });
    setStatus("&nbsp;");
    hatAnim("wiggle"); Sound.whoosh();
    try {
      await Reel.spin(resultPromise);
      const to = S.me.to;
      S.landed = true;
      subtitle.innerHTML = `Tu amigo secreto es <br><b>${esc(to)}</b> 🎁`;
      $("srResult").textContent = `Tu amigo secreto es ${to}`;
      void $("frame").offsetWidth; $("frame").classList.add("win");
      Sound.win(); hatAnim("hop"); confetti($("frame"));
      api("revealed", { token: S.token }).catch(() => {});
    } catch (e) {
      subtitle.innerHTML = SUB_DEFAULT;
      S.spinning = false; render();
      setStatus(`<span style="color:#c4121b;font-weight:700">${esc(e.message || "No se pudo completar el sorteo.")}</span>`);
      return;
    }
    S.spinning = false; render();
  }

  /* ---------- login ---------- */
  const stepEmail = $("stepEmail"), stepCode = $("stepCode");
  function openLogin() {
    stepEmail.hidden = false; stepCode.hidden = true;
    $("emailErr").textContent = ""; $("codeErr").textContent = "";
    $("emailHelp").textContent = DEMO ? "Modo demo: escribe cualquier correo para ver cómo funciona." : "Te enviaremos un código de 6 dígitos para confirmar que eres tú.";
    stepEmail.querySelector("button[type=submit] span").textContent = DEMO ? "Entrar" : "Enviarme el código";
    openSheet("loginScrim", cta);
  }
  function fail(input, errEl, msg) { errEl.textContent = msg; input.classList.remove("shake"); void input.offsetWidth; input.classList.add("shake"); input.focus(); }
  function btnBusy(btn, busy, label) { btn.disabled = busy; btn.classList.toggle("busy", busy); if (label) btn.querySelector("span").textContent = label; }

  stepEmail.addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = $("emailInput"), err = $("emailErr"), btn = $("emailSubmit");
    const email = input.value.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(input, err, "Escribe un correo válido.");
    err.textContent = "";
    if (DEMO) { await finishLogin(await api("verifyCode", { email, code: "000000" })); return; }
    btnBusy(btn, true, "Enviando…");
    try {
      await api("requestCode", { email });
      S.pendingEmail = email; $("codeEmail").textContent = email;
      stepEmail.hidden = true; stepCode.hidden = false; $("codeInput").value = ""; $("codeErr").textContent = "";
      setTimeout(() => $("codeInput").focus(), 30);
    } catch (ex) { fail(input, err, ex.message); }
    finally { btnBusy(btn, false, "Enviarme el código"); }
  });

  $("codeInput").addEventListener("input", (e) => {
    e.target.value = e.target.value.replace(/\D/g, "").slice(0, 6);
    if (e.target.value.length === 6) stepCode.requestSubmit();
  });
  stepCode.addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = $("codeInput"), err = $("codeErr"), btn = $("codeSubmit");
    if (input.value.length !== 6) return fail(input, err, "El código tiene 6 dígitos.");
    if (btn.disabled) return;
    btnBusy(btn, true, "Verificando…");
    try { await finishLogin(await api("verifyCode", { email: S.pendingEmail, code: input.value })); }
    catch (ex) { fail(input, err, ex.message); }
    finally { btnBusy(btn, false, "Entrar"); }
  });
  $("changeEmail").addEventListener("click", () => { stepCode.hidden = true; stepEmail.hidden = false; $("emailInput").focus(); });
  $("resendCode").addEventListener("click", async (e) => {
    const b = e.currentTarget; b.disabled = true; b.textContent = "Enviando…";
    try { await api("requestCode", { email: S.pendingEmail }); b.textContent = "¡Enviado!"; }
    catch (ex) { $("codeErr").textContent = ex.message; b.textContent = "Reenviar código"; }
    setTimeout(() => { b.disabled = false; b.textContent = "Reenviar código"; }, 20000);
  });

  async function finishLogin(data) {
    S.token = data.token; localStorage.setItem("as_token", data.token);
    delete data.token; S.me = data;
    setupReelFor(data);
    closeSheet("loginScrim");
    render();
    if (data.hasDraw) { await wait(reduceMotion.matches ? 150 : 480); onMain(); }
  }

  /* ---------- panel del organizador ---------- */
  function fillAdmin() {
    const all = (S.me && S.me.all) || [];
    const seen = all.filter((r) => r.seen).length;
    $("adminSummary").innerHTML = `<b>${seen} de ${all.length}</b> ya vieron a su amigo secreto. Esta tabla solo la ves tú.`;
    $("adminRows").innerHTML = all.map((r) => `<tr><td>${esc(r.from)}</td><td>${esc(r.to)}</td><td>${esc(r.area)}</td><td>${r.seen ? "✅" : "—"}</td></tr>`).join("");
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
      S.landed = false; subtitle.innerHTML = SUB_DEFAULT; $("frame").classList.remove("win"); render();
    } catch (ex) { $("adminErr").textContent = ex.message; }
    redraw.disabled = false; redraw.textContent = "Sortear de nuevo";
  });

  /* ---------- sonido ---------- */
  const soundBtn = $("soundBtn");
  function syncSound() { soundBtn.setAttribute("aria-pressed", String(Sound.muted)); soundBtn.setAttribute("aria-label", Sound.muted ? "Activar sonidos" : "Silenciar sonidos"); }
  soundBtn.addEventListener("click", () => { Sound.muted = !Sound.muted; localStorage.setItem("as_muted", Sound.muted ? "1" : "0"); syncSound(); if (!Sound.muted) Sound.tick(10); });
  syncSound();

  /* ---------- arranque ---------- */
  $("factDays").textContent = CFG.FECHAS_ENGREIMIENTO || "7 al 17 de diciembre";
  $("factDate").textContent = CFG.FECHA_INTERCAMBIO || "18 de diciembre";
  $("factMin").textContent = `Intercambio · Mínimo ${CFG.MONTO_MINIMO || "S/ 80"}`;
  $("factCount").textContent = CFG.PARTICIPANTES || 24;
  $("demoBadge").hidden = !DEMO;

  // Estado inicial igual al diseño: María arriba, Carlos al centro, Lucía abajo.
  Reel.init(["Lucía Ramírez", "Carlos Pérez", "María Torres", "Jorge Salas", "Ana Gutiérrez", "Pedro Castillo", "Rosa Medina", "Diego Flores"], "Carlos Pérez");
  document.fonts && document.fonts.ready.then(() => { Reel.measure(); Reel.render(); });
  startSnow();
  if (DEMO && S.token && S.token !== "demo") { S.token = ""; localStorage.removeItem("as_token"); }
  if (S.token) refreshMe(); else render();
})();
