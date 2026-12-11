(() => {
  "use strict";

  const STORAGE_KEY = "nabd_alwatan_v2";
  const API_BASE = "/api";

  const DEFAULT_STATE = {
    muted: false,
    signedName: "",
    done: { m1: false, m2: false, m3: false },
    counts: { p: 0, i: 0, m: 0 },
    wall: [],
    ticker: [
      "🇸🇦 مرحباً بكم في مبادرة نبض الوطن · الحدود الشمالية · تعليم رفحاء",
      "✨ شاركي في المهام الثلاث لتظهر مشاركتكِ مباشرة في الجدارية والعداد",
    ],
  };

  let state = loadState();
  let currentCard = 0;
  let shareMode = "msg";
  let uploadedImgData = "";
  let lbIndex = 0;

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(DEFAULT_STATE);
      const parsed = JSON.parse(raw);
      return {
        ...structuredClone(DEFAULT_STATE),
        ...parsed,
        done: { ...DEFAULT_STATE.done, ...(parsed.done || {}) },
        counts: { ...DEFAULT_STATE.counts, ...(parsed.counts || {}) },
        wall: Array.isArray(parsed.wall) ? parsed.wall : [],
        ticker: Array.isArray(parsed.ticker) && parsed.ticker.length ? parsed.ticker : DEFAULT_STATE.ticker,
      };
    } catch {
      return structuredClone(DEFAULT_STATE);
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }

  // ==================== CLOUD STORAGE SYNC ====================
  async function syncFromCloud() {
    try {
      const res = await fetch(`${API_BASE}/info`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (data.counts) state.counts = { ...state.counts, ...data.counts };
      if (Array.isArray(data.wall)) state.wall = data.wall;
      if (Array.isArray(data.ticker) && data.ticker.length) state.ticker = data.ticker;
      saveState();
      renderCounts();
      renderTicker();
      if ($("#scr-wall").classList.contains("open")) renderWall();
    } catch {
      // Offline / local preview without cloud backend: keep localStorage state
    }
  }

  async function pushSignToCloud(name) {
    try {
      const res = await fetch(`${API_BASE}/sign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data.counts) state.counts = { ...state.counts, ...data.counts };
      if (Array.isArray(data.ticker) && data.ticker.length) state.ticker = data.ticker;
      saveState();
      renderCounts();
      renderTicker();
    } catch {
      // Fallback already handled locally
    }
  }

  async function pushPostToCloud(post) {
    try {
      const res = await fetch(`${API_BASE}/post`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(post),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data.counts) state.counts = { ...state.counts, ...data.counts };
      if (Array.isArray(data.wall)) state.wall = data.wall;
      if (Array.isArray(data.ticker) && data.ticker.length) state.ticker = data.ticker;
      saveState();
      renderCounts();
      renderTicker();
      if ($("#scr-wall").classList.contains("open")) renderWall();
    } catch {
      // Fallback already handled locally
    }
  }

  // ==================== SAUDI MAP SVG ====================
  function mapSVG() {
    return `
      <svg viewBox="0 0 240 200" width="100%" height="100%" aria-hidden="true">
        <defs>
          <linearGradient id="saGrad" x1="15%" y1="10%" x2="85%" y2="90%">
            <stop offset="0%" stop-color="#2f8a4f" />
            <stop offset="55%" stop-color="#17602f" />
            <stop offset="100%" stop-color="#0b3d1d" />
          </linearGradient>
          <filter id="saGlow" x="-15%" y="-15%" width="130%" height="130%">
            <feDropShadow dx="0" dy="0" stdDeviation="3.5" flood-color="#3dff8f" flood-opacity="0.55" />
          </filter>
        </defs>
        <path
          d="M46,54 L66,46 L82,30 L108,34 L126,46 L144,54 L162,72 L180,82 L188,92 L184,104 L196,112 L208,116 L202,130 L182,140 L154,148 L128,158 L112,166 L98,176 L88,166 L76,150 L68,132 L54,114 L42,92 L30,72 L36,60 Z"
          fill="url(#saGrad)"
          stroke="#3dff8f"
          stroke-width="2.6"
          stroke-linejoin="round"
          filter="url(#saGlow)"
        />
        <line x1="16" y1="102" x2="224" y2="102" stroke="#ff3148" stroke-width="5.5" stroke-linecap="round" opacity="0.92" />
      </svg>
    `;
  }

  // ==================== WEB AUDIO API SFX (HIGH-CLARITY MASTERED) ====================
  let audioCtx = null;
  let masterOut = null;

  function ensureAudio() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) {
        audioCtx = new Ctx();
        const comp = audioCtx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.knee.value = 18;
        comp.ratio.value = 6;
        comp.attack.value = 0.003;
        comp.release.value = 0.15;

        const gain = audioCtx.createGain();
        gain.gain.value = 1.45;

        comp.connect(gain);
        gain.connect(audioCtx.destination);
        masterOut = comp;
      }
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function tone(f1, f2, dur, type = "sine", vol = 0.45, delay = 0) {
    if (state.muted) return;
    const ctx = ensureAudio();
    if (!ctx || !masterOut) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f1, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f2), now + dur);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(gain);
    gain.connect(masterOut);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  }

  function noise(dur, freq = 1400, vol = 0.38, delay = 0) {
    if (state.muted) return;
    const ctx = ensureAudio();
    if (!ctx || !masterOut) return;

    const now = ctx.currentTime + delay;
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(freq, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(masterOut);
    src.start(now);
  }

  function buzz(pattern) {
    if (navigator.vibrate) navigator.vibrate(pattern);
  }

  let activeVoiceNode = null;
  let activeVoiceEl = null;
  const voiceCache = new Map();

  function stopVoice() {
    if (activeVoiceNode) {
      try { activeVoiceNode.stop(); } catch {}
      activeVoiceNode = null;
    }
    if (activeVoiceEl) {
      activeVoiceEl.pause();
      activeVoiceEl.currentTime = 0;
      activeVoiceEl = null;
    }
  }

  async function loadVoiceBuffer(file) {
    if (voiceCache.has(file)) return voiceCache.get(file);
    const ctx = ensureAudio();
    if (!ctx) return null;
    try {
      const res = await fetch(`assets/v/${file}?v=4`);
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      const buf = await ctx.decodeAudioData(arr);
      voiceCache.set(file, buf);
      return buf;
    } catch {
      return null;
    }
  }

  function preloadVoices() {
    ["slogan.mp3", "say-1.mp3", "pledge.mp3", "say-2.mp3", "say-3.mp3", "say-4.mp3", "say-5.mp3", "say-6.mp3"].forEach(
      (f) => loadVoiceBuffer(f)
    );
  }

  async function playVoice(file) {
    if (state.muted) return;
    stopVoice();
    const ctx = ensureAudio();
    if (ctx && masterOut) {
      const buf = await loadVoiceBuffer(file);
      if (buf && !state.muted) {
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const vGain = ctx.createGain();
        vGain.gain.value = 1.65;
        src.connect(vGain);
        vGain.connect(masterOut);
        src.start(0);
        activeVoiceNode = src;
        return;
      }
    }
    // Fallback HTML5 Audio
    try {
      const audio = new Audio(`assets/v/${file}?v=4`);
      audio.volume = 1.0;
      activeVoiceEl = audio;
      audio.play().catch(() => {});
    } catch {
      // Ignore playback errors
    }
  }

  const SFX = {
    activate() {
      // Deep impact + rising patriotic fanfare chord
      tone(80, 42, 0.45, "sine", 0.65, 0);
      noise(0.26, 1200, 0.35, 0.03);
      tone(261.6, 261.6, 0.42, "triangle", 0.38, 0.12);
      tone(329.6, 329.6, 0.45, "triangle", 0.38, 0.2);
      tone(392.0, 392.0, 0.5, "triangle", 0.42, 0.28);
      tone(523.2, 523.2, 0.65, "sine", 0.48, 0.36);
      buzz([35, 40, 70]);
    },
    stamp() {
      // Crisp heavy wax-seal thud + paper crunch
      tone(160, 38, 0.24, "sine", 0.75, 0);
      noise(0.14, 950, 0.52, 0.005);
      tone(420, 180, 0.12, "triangle", 0.28, 0.02);
      buzz(55);
    },
    paper() {
      // Realistic 3-stage parchment unroll rustle
      noise(0.16, 2800, 0.36, 0);
      noise(0.2, 1600, 0.32, 0.09);
      noise(0.18, 1000, 0.26, 0.2);
    },
    blast() {
      // Shield impact + energy sweep
      tone(140, 28, 0.42, "sine", 0.7, 0);
      noise(0.36, 950, 0.5, 0.01);
      tone(440, 110, 0.28, "sawtooth", 0.22, 0.03);
      buzz([40, 30, 80]);
    },
    pop() {
      // Crisp bubble pop
      tone(1100, 220, 0.12, "triangle", 0.42, 0);
      tone(1700, 900, 0.06, "sine", 0.22, 0.02);
    },
    send() {
      // Clear ascending chime
      tone(587.3, 587.3, 0.16, "triangle", 0.42, 0);
      tone(880.0, 880.0, 0.28, "triangle", 0.48, 0.11);
      tone(1174.6, 1174.6, 0.32, "sine", 0.3, 0.18);
      buzz(35);
    },
    open() {
      tone(520, 820, 0.14, "triangle", 0.32, 0);
    },
    done() {
      // Celebratory 4-note victory arpeggio
      tone(523.25, 523.25, 0.18, "triangle", 0.38, 0);
      tone(659.25, 659.25, 0.18, "triangle", 0.4, 0.1);
      tone(783.99, 783.99, 0.22, "triangle", 0.42, 0.2);
      tone(1046.5, 1046.5, 0.42, "sine", 0.5, 0.3);
    },
    tick() {
      tone(1400, 1100, 0.055, "triangle", 0.28, 0);
    },
  };

  // ==================== UI HELPERS ====================
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function toast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove("show"), 2800);
  }

  function toArabicDigits(n) {
    return String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);
  }

  function renderCounts() {
    $("#c-p").textContent = state.counts.p;
    $("#c-i").textContent = state.counts.i;
    $("#c-m").textContent = state.counts.m;
    $("#m-p").textContent = state.counts.p;
    $("#m-i").textContent = state.counts.i;
    $("#m-m").textContent = state.counts.m;
    $("#s-i").textContent = state.counts.i;
    $("#s-m").textContent = state.counts.m;
    $("#introCount").textContent = state.counts.p;
    $("#mineSumCount").textContent = state.counts.p;
    $("#wallTotal").textContent = state.counts.i + state.counts.m;
  }

  function renderTicker() {
    const track = $("#tickerTrack");
    const items = [...state.ticker, ...state.ticker];
    track.innerHTML = items.map((t) => `<span class="ticker-item">${t}</span>`).join("");
  }

  function renderMissions() {
    const doneCount = [state.done.m1, state.done.m2, state.done.m3].filter(Boolean).length;
    $("#progCount").textContent = toArabicDigits(doneCount);

    const map = [
      ["#btn-m1", "#st-m1", state.done.m1],
      ["#btn-m2", "#st-m2", state.done.m2],
      ["#btn-m3", "#st-m3", state.done.m3],
    ];

    let foundNext = false;
    map.forEach(([btnSel, stSel, isDone]) => {
      const btn = $(btnSel);
      const st = $(stSel);
      btn.classList.remove("done", "active-glow");
      if (isDone) {
        btn.classList.add("done");
        st.textContent = "✓ تمّت";
      } else if (!foundNext) {
        foundNext = true;
        btn.classList.add("active-glow");
        st.textContent = "ابدئي";
      } else {
        st.textContent = "قريباً";
      }
    });

    if (state.signedName) {
      $("#mineSub").textContent = `مختومة باسم: ${state.signedName}`;
      $("#mineEmpty").classList.add("hidden");
      $("#mineReady").classList.remove("hidden");
      $("#mineUserName").textContent = state.signedName;
      drawWhatsAppCard(state.signedName);
    }
  }

  // ==================== SCREEN NAVIGATION ====================
  function openScreen(id) {
    $$(".screen").forEach((s) => {
      s.classList.remove("open");
      s.setAttribute("aria-hidden", "true");
    });
    const target = document.getElementById(id);
    if (!target) return;
    target.classList.add("open");
    target.setAttribute("aria-hidden", "false");
    SFX.open();

    if (id === "scr-wall") renderWall();
    if (id === "scr-mine" && state.signedName) drawWhatsAppCard(state.signedName);
    if (id === "scr-pledge" && !state.done.m1) setTimeout(() => playVoice("say-1.mp3"), 280);
    if (id === "scr-rumors" && !state.done.m2) setTimeout(() => playVoice("say-3.mp3"), 280);
    if (id === "scr-share") setTimeout(() => playVoice("say-5.mp3"), 280);
    if (id === "scr-admin") renderAdminList();
  }

  function closeScreens() {
    $$(".screen").forEach((s) => {
      s.classList.remove("open");
      s.setAttribute("aria-hidden", "true");
    });
  }

  // ==================== INTRO FLOW ====================
  function setupIntro() {
    const intro = $("#intro");
    const sealBtn = $("#sealBtn");
    const skipBtn = $("#skip");
    const enterBtn = $("#enter");

    sealBtn.addEventListener("click", () => {
      ensureAudio();
      preloadVoices();
      SFX.stamp();
      setTimeout(() => SFX.activate(), 180);
      setTimeout(() => playVoice("slogan.mp3"), 650);

      $("#introBand").classList.add("lit");
      $("#introSealWrap").classList.add("hidden");
      $("#introMapWrap").classList.remove("hidden");
      $("#introActivated").classList.remove("hidden");
    });

    const closeIntro = () => {
      ensureAudio();
      preloadVoices();
      SFX.open();
      intro.classList.add("closing");
      document.body.classList.remove("locked");
      setTimeout(() => intro.classList.add("hidden"), 550);
    };

    skipBtn.addEventListener("click", closeIntro);
    enterBtn.addEventListener("click", closeIntro);
  }

  // ==================== MISSION 1: PLEDGE ====================
  function setupPledge() {
    $("#pledgeForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const name = $("#pledgeName").value.trim();
      if (!name) return;
      SFX.paper();
      $("#scrollUserName").textContent = name;
      $("#pledgeForm").classList.add("hidden");
      $("#scrollWrap").classList.remove("hidden");
      setTimeout(() => playVoice("pledge.mp3"), 380);
    });

    $("#stampDocBtn").addEventListener("click", () => {
      const name = $("#scrollUserName").textContent.trim();
      SFX.stamp();
      $(".parchment").classList.add("shake");
      $("#stampDocBtn").classList.add("hidden");
      $("#docStampedMark").classList.remove("hidden");
      $("#pledgeActions").classList.remove("hidden");

      if (!state.done.m1) {
        state.done.m1 = true;
        state.counts.p += 1;
        state.ticker.unshift(`🔴 ${name} وقّعت وثيقة العهد 📜`);
        pushSignToCloud(name);
      }
      state.signedName = name;
      saveState();
      renderCounts();
      renderTicker();
      renderMissions();
      setTimeout(() => {
        SFX.done();
        playVoice("say-2.mp3");
      }, 350);
      toast("تم ختم وثيقة العهد باسمكِ بنجاح! 📜");
    });
  }

  // ==================== MISSION 2: BLOCK RUMORS ====================
  const RULES = [
    { icon: "✋", title: "أتوقف", body: "لا أنشر أي خبر أو مقطع قبل أن أتأكد من صحته." },
    { icon: "🔍", title: "أتحقق", body: "مصدري الجهات الرسمية فقط: واس، الدفاع المدني، وزارة الداخلية، وزارة التعليم." },
    { icon: "📵", title: "لا أصوّر ولا أنشر", body: "أي موقع أو حدث حساس، فنشر الشائعات يضر بأمن الوطن." },
    { icon: "🚫", title: "لا أصدّق", body: "عبارات «عاجل» و«انشرها» و«مصدر مطلع» بلا مصدر رسمي واضح." },
    { icon: "💬", title: "أنبّه بلطف", body: "أهلي وأصدقائي إذا تداولوا خبراً غير موثوق أو شائعة." },
    { icon: "🚩", title: "أبلّغ", body: "عن الحسابات والرسائل المسيئة أو المضللة عبر القنوات الرسمية." },
    { icon: "🇸🇦", title: "كلمتي أمانة… ووطني نبض قلبي", body: "أحسنتِ! أنتِ الآن حارسة الوعي في مبادرة نبض الوطن." },
  ];

  function setupRumors() {
    const track = $("#cards");
    const dots = $("#dots");

    track.innerHTML = RULES.map(
      (r) => `
      <div class="rule-card">
        <div class="rule-icon">${r.icon}</div>
        <h4>${r.title}</h4>
        <p>${r.body}</p>
      </div>`
    ).join("");

    dots.innerHTML = RULES.map((_, idx) => `<span class="dot ${idx === 0 ? "active" : ""}"></span>`).join("");

    const updateCards = () => {
      // RTL flex track moves positive X to show next cards
      track.style.transform = `translateX(${currentCard * 100}%)`;
      $$("#dots .dot").forEach((d, idx) => d.classList.toggle("active", idx === currentCard));
      if (currentCard === RULES.length - 1) {
        $("#rumorDoneBox").classList.remove("hidden");
        SFX.done();
        playVoice("say-6.mp3");
      }
    };

    $("#prevCard").addEventListener("click", () => {
      if (currentCard > 0) {
        currentCard -= 1;
        SFX.tick();
        updateCards();
      }
    });

    $("#nextCard").addEventListener("click", () => {
      if (currentCard < RULES.length - 1) {
        currentCard += 1;
        SFX.tick();
        updateCards();
      }
    });

    $("#blockBtn").addEventListener("click", () => {
      SFX.blast();
      const bubbles = $$("#rumorBubbles .r-bubble");
      bubbles.forEach((b, idx) => {
        setTimeout(() => {
          b.classList.add("popped");
          SFX.pop();
        }, idx * 110);
      });

      setTimeout(() => {
        $("#rumorHero").classList.add("hidden");
        $("#rulesWrap").classList.remove("hidden");
        if (!state.done.m2) {
          state.done.m2 = true;
          state.ticker.unshift("🔴 حارسة وعي جديدة صدّت الشائعات 🛡️");
          saveState();
          renderTicker();
          renderMissions();
        }
        playVoice("say-4.mp3");
        toast("تم صدّ الشائعات بنجاح! 🛡️");
      }, bubbles.length * 110 + 350);
    });
  }

  // ==================== MISSION 3: SHARE ====================
  function setupShare() {
    $$(".mode-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        $$(".mode-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        shareMode = btn.dataset.mode;
        $("#modeMsg").classList.toggle("hidden", shareMode !== "msg");
        $("#modeImg").classList.toggle("hidden", shareMode !== "img");
        SFX.tick();
      });
    });

    $("#shFile").addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        uploadedImgData = reader.result;
        $("#shPreview").src = uploadedImgData;
        $("#shPreview").classList.remove("hidden");
      };
      reader.readAsDataURL(file);
    });

    $("#shareForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const name = $("#shName").value.trim();
      const role = $("#shRole").value;
      if (!name) return;

      let newPost = null;
      if (shareMode === "msg") {
        const text = $("#shMsg").value.trim();
        if (!text) {
          toast("اكتبي رسالتكِ أولاً ✉️");
          return;
        }
        newPost = { id: Date.now(), type: "msg", name, role, text };
        state.wall.unshift(newPost);
        state.counts.m += 1;
        state.ticker.unshift(`🔴 ${name} كتبت رسالة فخر ✉️`);
      } else {
        if (!uploadedImgData) {
          toast("اختاري صورة أولاً 📸");
          return;
        }
        const caption = $("#shCaption").value.trim() || "لقطة ولاء وفخر للوطن 🇸🇦";
        newPost = { id: Date.now(), type: "img", name, role, src: uploadedImgData, text: caption };
        state.wall.unshift(newPost);
        state.counts.i += 1;
        state.ticker.unshift(`🔴 ${name} شاركت لقطة ولاء 📸`);
      }

      state.done.m3 = true;
      saveState();
      renderCounts();
      renderTicker();
      renderMissions();
      pushPostToCloud(newPost);
      SFX.send();
      setTimeout(() => SFX.done(), 300);

      $("#shareForm").reset();
      $("#shPreview").classList.add("hidden");
      uploadedImgData = "";
      toast("تمت إضافة مشاركتكِ إلى جدارية الوطن! 🎉");
      openScreen("scr-wall");
    });
  }

  // ==================== WALL & LIGHTBOX ====================
  function renderWall() {
    const grid = $("#wallGrid");
    if (!state.wall.length) {
      grid.innerHTML = `<div style="grid-column:1/-1;padding:32px 16px;background:var(--card);border:1px solid rgba(61,255,143,.25);border-radius:18px;color:var(--ink-soft);">لا توجد مشاركات بعد — كوني أول من يشارك في جدارية الوطن! 🇸🇦</div>`;
      return;
    }
    grid.innerHTML = state.wall
      .map((item, idx) => {
        if (item.type === "img") {
          return `
            <article class="wall-item photo-post" data-idx="${idx}">
              <img src="${item.src}" alt="${item.text}" />
              <div class="w-body">
                <p style="font-size:0.85rem;margin-bottom:6px;">${item.text}</p>
                <div class="wall-author">${item.name} · ${item.role}</div>
              </div>
            </article>`;
        }
        return `
          <article class="wall-item" data-idx="${idx}">
            <p class="wall-msg">«${item.text}»</p>
            <div class="wall-author">${item.name} · ${item.role}</div>
          </article>`;
      })
      .join("");

    $$("#wallGrid .wall-item").forEach((card) => {
      card.addEventListener("click", () => {
        lbIndex = Number(card.dataset.idx);
        showLightbox();
      });
    });
  }

  function showLightbox() {
    const item = state.wall[lbIndex];
    if (!item) return;
    const content = $("#lbContent");
    content.innerHTML = `
      ${item.type === "img" ? `<img src="${item.src}" alt="${item.text}" />` : ""}
      <p style="font-family:var(--f-script);font-size:1.5rem;margin-bottom:10px;">«${item.text}»</p>
      <p style="color:var(--gold);font-weight:700;">${item.name} · ${item.role}</p>
    `;
    $("#lbCounter").textContent = `${lbIndex + 1} / ${state.wall.length}`;
    $("#lb").classList.remove("hidden");
  }

  function setupLightbox() {
    $("#lbClose").addEventListener("click", () => $("#lb").classList.add("hidden"));
    $("#lbPrev").addEventListener("click", () => {
      lbIndex = (lbIndex - 1 + state.wall.length) % state.wall.length;
      showLightbox();
    });
    $("#lbNext").addEventListener("click", () => {
      lbIndex = (lbIndex + 1) % state.wall.length;
      showLightbox();
    });
  }

  // ==================== WHATSAPP CANVAS CARD ====================
  function drawWhatsAppCard(name) {
    const canvas = $("#waCanvas");
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "#0a3b22");
    grad.addColorStop(0.55, "#041a10");
    grad.addColorStop(1, "#020d07");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Border frame
    ctx.strokeStyle = "#3dff8f";
    ctx.lineWidth = 6;
    ctx.strokeRect(28, 28, w - 56, h - 56);

    // Red glowing band
    ctx.fillStyle = "#e3122f";
    ctx.fillRect(28, 220, w - 56, 20);

    ctx.textAlign = "center";
    ctx.fillStyle = "#f2c24c";
    ctx.font = "bold 28px Tajawal, sans-serif";
    ctx.fillText("منطقة الحدود الشمالية · تعليم رفحاء", w / 2, 110);

    ctx.fillStyle = "#3dff8f";
    ctx.font = "bold 32px Tajawal, sans-serif";
    ctx.fillText("مبادرة وطنية تفاعلية", w / 2, 165);

    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 84px Lalezar, Tajawal, sans-serif";
    ctx.fillText("نبض الوطن", w / 2, 370);

    ctx.fillStyle = "#f7eed6";
    ctx.font = "bold 36px Tajawal, sans-serif";
    ctx.fillText("وثيقة عهد وولاء مختومة", w / 2, 460);

    // Name box
    ctx.fillStyle = "rgba(61, 255, 143, 0.12)";
    ctx.fillRect(90, 520, w - 180, 120);
    ctx.strokeStyle = "#f2c24c";
    ctx.lineWidth = 3;
    ctx.strokeRect(90, 520, w - 180, 120);

    ctx.fillStyle = "#f2c24c";
    ctx.font = "bold 48px Aref Ruqaa, Tajawal, sans-serif";
    ctx.fillText(name, w / 2, 595);

    // Stamp circle
    ctx.save();
    ctx.translate(w / 2, 770);
    ctx.rotate(-0.15);
    ctx.strokeStyle = "#ff3148";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(0, 0, 74, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#ff3148";
    ctx.font = "bold 32px Tajawal, sans-serif";
    ctx.fillText("مختوم ✓", 0, 10);
    ctx.restore();

    ctx.fillStyle = "rgba(243,251,245,0.85)";
    ctx.font = "bold 24px Tajawal, sans-serif";
    ctx.fillText("المديرة: وداد فهد الشمري", w / 2, 930);
    ctx.fillText("منفذة المبادرة: هيلة ابراهيم الحامد", w / 2, 975);
  }

  function setupMineDownload() {
    $("#dlWaCard").addEventListener("click", () => {
      const canvas = $("#waCanvas");
      const link = document.createElement("a");
      link.download = "وثيقة-نبض-الوطن.png";
      link.href = canvas.toDataURL("image/png");
      link.click();
      SFX.done();
      toast("تم تحميل بطاقة الواتساب! 📲");
    });
  }

  // ==================== ADMIN PANEL ====================
  let adminPin = "";

  function renderAdminList() {
    const list = $("#adminList");
    if (!list) return;
    if (!state.wall.length) {
      list.innerHTML = `<p style="color:var(--ink-soft);padding:16px;">لا توجد مشاركات في الجدارية حالياً.</p>`;
      return;
    }
    list.innerHTML = state.wall
      .map(
        (item, idx) => `
      <div class="admin-row">
        <div class="admin-row-info">
          <strong>${item.name} · ${item.role}</strong>
          <p>${item.type === "img" ? "📸 " + item.text : item.text}</p>
        </div>
        <button class="admin-del-btn" data-del-idx="${idx}" type="button">🗑️ حذف</button>
      </div>`
      )
      .join("");

    $$("#adminList .admin-del-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const idx = Number(btn.dataset.delIdx);
        const item = state.wall[idx];
        if (!item) return;

        if (item.blobKey) {
          try {
            const res = await fetch(`${API_BASE}/admin/delete`, {
              method: "POST",
              headers: { "Content-Type": "application/json", "x-admin-pin": adminPin },
              body: JSON.stringify({ blobKey: item.blobKey, pin: adminPin }),
            });
            if (res.ok) {
              const data = await res.json();
              state.counts = data.counts;
              state.wall = data.wall;
              state.ticker = data.ticker;
              saveState();
              renderCounts();
              renderTicker();
              renderAdminList();
              toast("تم حذف المشاركة من التخزين السحابي ✓");
              return;
            }
          } catch {
            // Fall through to local delete
          }
        }

        state.wall.splice(idx, 1);
        if (item.type === "img") state.counts.i = Math.max(0, state.counts.i - 1);
        else state.counts.m = Math.max(0, state.counts.m - 1);
        saveState();
        renderCounts();
        renderAdminList();
        toast("تم حذف المشاركة ✓");
      });
    });
  }

  function setupAdmin() {
    $("#adminLoginBtn").addEventListener("click", () => {
      const val = $("#adminPin").value.trim();
      if (!val) {
        toast("أدخلي رمز الإدارة أولاً");
        return;
      }
      adminPin = val;
      $("#adminAuth").classList.add("hidden");
      $("#adminPanel").classList.remove("hidden");
      renderAdminList();
      SFX.tick();
    });

    $("#adminResetBtn").addEventListener("click", async () => {
      try {
        const res = await fetch(`${API_BASE}/admin/reset`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-admin-pin": adminPin },
          body: JSON.stringify({ pin: adminPin }),
        });
        if (res.status === 403) {
          toast("رمز الإدارة غير صحيح ❌");
          $("#adminAuth").classList.remove("hidden");
          $("#adminPanel").classList.add("hidden");
          return;
        }
        if (res.ok) {
          const data = await res.json();
          state.counts = data.counts;
          state.wall = data.wall;
          state.ticker = data.ticker;
        }
      } catch {
        // Local reset fallback
        state.counts = { p: 0, i: 0, m: 0 };
        state.wall = [];
      }
      state.done = { m1: false, m2: false, m3: false };
      state.signedName = "";
      localStorage.removeItem(STORAGE_KEY);
      saveState();
      renderCounts();
      renderTicker();
      renderMissions();
      renderAdminList();
      SFX.done();
      toast("تم تصفير جميع العدادات والمشاركات إلى 0 ✓");
    });
  }

  // ==================== INIT ====================
  function init() {
    $$("[data-map-slot]").forEach((el) => (el.innerHTML = mapSVG()));

    $$("[data-open]").forEach((btn) => {
      btn.addEventListener("click", () => openScreen(btn.dataset.open));
    });
    $$("[data-close]").forEach((btn) => {
      btn.addEventListener("click", closeScreens);
    });

    const muteBtn = $("#muteMini");
    const syncMuteUI = () => {
      muteBtn.textContent = state.muted ? "🔇" : "🔊";
      muteBtn.setAttribute("aria-label", state.muted ? "تشغيل الصوت" : "كتم الصوت");
    };
    syncMuteUI();
    muteBtn.addEventListener("click", () => {
      state.muted = !state.muted;
      if (state.muted) stopVoice();
      saveState();
      syncMuteUI();
      if (!state.muted) SFX.tick();
    });

    renderCounts();
    renderTicker();
    renderMissions();
    setupIntro();
    setupPledge();
    setupRumors();
    setupShare();
    setupLightbox();
    setupMineDownload();
    setupAdmin();
    syncFromCloud();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
