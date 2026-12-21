(() => {
  const canvas = document.querySelector("#game");
  const ctx = canvas.getContext("2d");
  const $ = (s) => document.querySelector(s);
  const ui = {
    menu: $("#menu"),
    hud: $("#hud"),
    results: $("#results"),
    pauseMenu: $("#pauseMenu"),
    score: $("#score"),
    accuracy: $("#accuracy"),
    combo: $("#combo"),
    health: $("#healthBar"),
  };
  const TAU = Math.PI * 2;
  let W = 0,
    H = 0,
    dpr = 1,
    state = "menu",
    difficulty = "normal",
    audio = null,
    startTime = 0,
    pauseAt = 0,
    pausedTotal = 0,
    objects = [],
    effects = [],
    cursor = { x: 0, y: 0, down: false },
    raf = 0;
  let stats = {
    score: 0,
    combo: 0,
    maxCombo: 0,
    health: 100,
    total: 0,
    weighted: 0,
    c300: 0,
    c100: 0,
    c50: 0,
    miss: 0,
  };
  const settings = {
    normal: {
      preempt: 1150,
      window: [75, 145, 230],
      radius: 48,
      interval: 610,
    },
    hard: { preempt: 900, window: [60, 120, 190], radius: 43, interval: 480 },
    insane: { preempt: 720, window: [48, 95, 155], radius: 39, interval: 370 },
  };

  let track = null,
    trackId = "",
    output,
    key;
  function context() {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    return audio;
  }
  let collection = [],
    chart = null,
    fileId = "",
    estimate = "";
  const selector = $("#maps");
  function clearTrack() {
    collection = [];
    chart = null;
    estimate = "";
    selector.replaceChildren();
    selector.classList.add("hidden");
    $(".difficulty").classList.remove("hidden");
    track = null;
    trackId = "";
    $("#file").value = "";
    $("#song").textContent = "새벽 정원 · 데모";
    $("#timing").classList.add("hidden");
    $("#demo").classList.add("hidden");
    $("#status").textContent = "음악 파일은 이 기기에서만 재생돼요.";
    refresh();
  }
  $("#choose").onclick = () => $("#file").click();
  $("#demo").onclick = clearTrack;

  function busy(value) {
    $("#choose").disabled = selector.disabled = $("#demo").disabled = value;
    refresh();
    if (value) $("#status").textContent = "음악과 노트 분석 중…";
  }
  async function decode(buffer) {
    const song = await context().decodeAudioData(buffer);
    if (song.duration < 2 || song.duration > 600) throw Error();
    return song;
  }
  async function selectMap() {
    const map = collection[selector.selectedIndex];
    busy(true);
    try {
      const audioBuffer = await decode(await map.readAudio(50 * 1024 * 1024));
      const notes = map.parse(audioBuffer.duration * 1000);
      track = audioBuffer;
      chart = notes;
      trackId = fileId + map.name;
      $("#song").textContent = map.title;
      $(".difficulty").classList.add("hidden");
      selector.classList.remove("hidden");
      $("#demo").classList.remove("hidden");
    } finally {
      busy(false);
    }
  }
  selector.onchange = async () => {
    try {
      await selectMap();
    } catch {
      clearTrack();
      $("#status").textContent = "이 난이도의 음악이나 노트를 읽지 못했어요.";
    }
  };
  $("#file").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    clearTrack();
    busy(true);
    const pack = /\.osz$/i.test(file.name);
    try {
      if (file.size > 50 * 1024 * 1024) throw Error();
      fileId = JSON.stringify([file.name, file.size, file.lastModified]);
      if (pack) {
        collection = await MusicImport.maps(await file.arrayBuffer());
        collection.forEach((m) => selector.add(new Option(m.label, m.name)));
        await selectMap();
      } else {
        track = await decode(await file.arrayBuffer());
        trackId = fileId;
        $("#song").textContent = file.name;
        $("#timing").classList.remove("hidden");
        $("#demo").classList.remove("hidden");
        const guess = MusicImport.tempo(track);
        $("#bpm").value = guess?.bpm ?? 120;
        $("#offset").value = guess?.offset ?? 0;
        estimate = guess
          ? "자동 추정 · " +
            guess.bpm +
            " BPM · " +
            guess.offset +
            " ms. 필요하면 수정하세요."
          : "박자를 찾지 못했어요. BPM과 첫 박자를 입력하세요.";
      }
    } catch {
      clearTrack();
      $("#status").textContent = pack
        ? "음악이 포함된 스탠더드 .osz를 선택하세요 (최대 50MB, 2초~10분)."
        : "재생 가능한 음악을 선택하세요 (2초~10분, 최대 50MB).";
    } finally {
      busy(false);
    }
  };
  function best() {
    try {
      return Number(localStorage.getItem(key)) || 0;
    } catch {
      return 0;
    }
  }
  function refresh() {
    const bpm = $("#bpm"),
      offset = $("#offset");
    const valid =
      !!chart ||
      !track ||
      (bpm.valueAsNumber >= 40 &&
        bpm.validity.valid &&
        offset.valueAsNumber >= 0 &&
        offset.validity.valid &&
        offset.valueAsNumber <= track.duration * 1000 - 1000);
    if (chart)
      $("#status").textContent =
        "스탠더드 · 노트 " + chart.length + "개 · 맵 타이밍 적용";
    else if (track)
      $("#status").textContent = valid
        ? estimate
        : "BPM은 40~240, 첫 박자는 곡이 끝나기 1초 전까지 입력하세요.";
    $("#play").disabled = !valid || $("#choose").disabled;
    key = JSON.stringify([
      "pulse-v2",
      chart ? "map" : difficulty,
      trackId,
      ...(track && !chart ? [bpm.valueAsNumber, offset.valueAsNumber] : []),
    ]);
    $("#best").textContent =
      "최고 기록  ·  " + (best().toLocaleString() || "0");
  }
  $("#timing").oninput = refresh;
  function stopMusic() {
    if (output) {
      output.source?.stop();
      output.disconnect();
      output = null;
    }
  }
  function project(u, v) {
    const scale = Math.max(0.01, Math.min((W - 108) / 512, (H - 202) / 384));
    return {
      x: W / 2 + (u - 0.5) * 512 * scale,
      y: H / 2 + 22 + (v - 0.5) * 384 * scale,
    };
  }
  function layout() {
    for (const o of objects) {
      if (chart) {
        Object.assign(o, project(o.u, o.v));
        continue;
      }
      const margin = settings[chart ? "hard" : difficulty].radius + 10;
      o.x = W / 2 + (o.u - 0.5) * Math.max(0, W - 2 * margin);
      o.y = H / 2 + 22 + (o.v - 0.5) * Math.max(0, H - 154 - 2 * margin);
    }
  }
  function resize() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth;
    H = innerHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    layout();
  }
  addEventListener("resize", resize);
  resize();
  function now() {
    return audio ? audio.currentTime * 1000 - startTime - pausedTotal : 0;
  }
  function reset() {
    stats = {
      score: 0,
      combo: 0,
      maxCombo: 0,
      health: 100,
      total: 0,
      weighted: 0,
      c300: 0,
      c100: 0,
      c50: 0,
      miss: 0,
    };
    effects = [];
    generateMap();
    updateHud();
  }
  // Keep the complete beat grid for music, even during sustained gestures.
  let beats = [];
  function patterns(grid) {
    const notes = [];
    for (let i = 0; i < grid.length; i++) {
      const o = grid[i],
        phase = i % 24;
      o.number = notes.length + 1;
      notes.push(o);
      const spin = phase === 16;
      if (!spin && phase !== 4 && phase !== 10) continue;
      let end = i + 1;
      while (grid[end] && grid[end].time - o.time < (spin ? 1650 : 720)) end++;
      if (!grid[end] || grid[end].time - o.time > (spin ? 3000 : 1750))
        continue;
      o.end = grid[end].time;
      o.kind = spin ? "spin" : "slide";
      o.last = o.time;
      o.coverage = 0;
      o.angle = null;
      if (spin) {
        o.u = o.v = 0.5;
      }
      i = end;
    }
    return notes;
  }
  function position(o, t) {
    const f = Math.max(0, Math.min(1, (t - o.time) / (o.end - o.time)));
    if (o.path) {
      const cycle = (f * o.repeats) % 2,
        idx = (cycle <= 1 ? cycle : 2 - cycle) * 32;
      const i = Math.min(31, Math.floor(idx)),
        a = o.path[i],
        b = o.path[i + 1];
      return project(
        a[0] + (b[0] - a[0]) * (idx - i),
        a[1] + (b[1] - a[1]) * (idx - i),
      );
    }
    const reach = Math.min(300, W * 0.33);
    const rise = Math.min(110, Math.max(0, (H - 280) * 0.35));
    return {
      x: o.x + (o.u < 0.5 ? 1 : -1) * reach * f,
      y: o.y + (o.v < 0.5 ? 1 : -1) * rise * 4 * f * (1 - f),
    };
  }
  function advance(o, t, s) {
    if (o.hit || t < o.time) return;
    if (!o.kind || (o.kind === "slide" && !o.head)) {
      if (t > o.time + s.window[2]) miss(o);
      return;
    }
    const elapsed = Math.min(o.end, t) - o.last;
    const duration = o.end - o.time;
    const dx = cursor.x - o.x,
      dy = cursor.y - o.y;
    if (o.kind === "slide") {
      const p = position(o, t);
      if (
        cursor.down &&
        Math.hypot(cursor.x - p.x, cursor.y - p.y) < s.radius * 1.5
      )
        o.coverage += Math.min(100, elapsed) / duration;
    } else if (cursor.down && Math.hypot(dx, dy) > 30) {
      const a = Math.atan2(dy, dx);
      if (o.angle !== null) {
        const delta = a - o.angle;
        o.coverage +=
          Math.min(
            Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta))),
            elapsed * 0.022,
          ) /
          ((TAU * duration) / 1000);
      }
      o.angle = a;
    } else o.angle = null;
    o.last = Math.min(o.end, t);
    if (t < o.end) return;
    const score =
      o.coverage >= 0.8
        ? 300
        : o.coverage >= 0.55
          ? 100
          : o.coverage >= 0.3
            ? 50
            : 0;
    if (!score) {
      miss(o);
      return;
    }
    const result = Math.min(o.head || 300, score);
    judge(o, result);
    hitSound(result);
  }
  function gesture(o, t, r, a, approach) {
    ctx.save();
    ctx.globalAlpha = a;
    ctx.lineCap = "round";
    if (o.kind === "slide") {
      ctx.beginPath();
      for (let i = 0; i <= 32; i++) {
        const p = position(
          o,
          o.time + ((o.end - o.time) * i) / (32 * (o.repeats || 1)),
        );
        ctx.lineTo(p.x, p.y);
      }
      for (const [width, color] of [
        [r * 1.55, "#77eadc"],
        [r * 1.42, "#163346"],
        [3, "#87e8ec"],
      ]) {
        ctx.lineWidth = width;
        ctx.strokeStyle = color;
        ctx.stroke();
      }
      const p = position(o, t);
      drawCircle(
        { ...p, number: o.head ? "◆" : o.number },
        r,
        o.head ? 1 : approach,
        a,
      );
    } else {
      const radius = Math.min(125, W * 0.28, H * 0.23);
      ctx.beginPath();
      ctx.arc(o.x, o.y, radius, 0, TAU);
      ctx.fillStyle = "#152339ef";
      ctx.fill();
      ctx.lineWidth = 12;
      ctx.strokeStyle = "#514267";
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(
        o.x,
        o.y,
        radius,
        -TAU / 4,
        -TAU / 4 + TAU * Math.min(1, o.coverage),
      );
      ctx.strokeStyle = "#7affda";
      ctx.stroke();
      const angle = ((t - o.time) * TAU) / 1000;
      ctx.beginPath();
      ctx.arc(
        o.x + radius * Math.cos(angle),
        o.y + radius * Math.sin(angle),
        10,
        0,
        TAU,
      );
      ctx.fillStyle = "#ff78b7";
      ctx.fill();
      ctx.textAlign = "center";
      ctx.fillStyle = "#fff";
      ctx.font = "bold 18px sans-serif";
      ctx.fillText("↻  돌리기", o.x, o.y - 6);
      ctx.fillText(
        Math.min(100, Math.floor(o.coverage * 100)) + "%",
        o.x,
        o.y + 22,
      );
    }
    ctx.restore();
  }
  function generateMap() {
    if (chart) {
      objects = chart.map((note) => ({ ...note }));
      layout();
      $("#progress").max = objects.reduce(
        (end, o) => Math.max(end, o.end || o.time),
        1700 + track.duration * 1000,
      );
      return;
    }
    const s = settings[chart ? "hard" : difficulty],
      count = difficulty === "insane" ? 62 : difficulty === "hard" ? 52 : 44;
    objects = [];
    let seed = 1871;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;

    const beat = 60000 / $("#bpm").valueAsNumber;
    const offset = $("#offset").valueAsNumber;
    const step = difficulty === "insane" ? 0.5 : 1;
    for (let i = 0; ; i++) {
      const pos = i * step;
      const ms = offset + pos * beat;
      if (track ? ms > track.duration * 1000 - 100 : i >= count) break;
      if (track && difficulty === "normal" && i % 2) continue;
      const time = 1700 + (track ? ms : i * s.interval);
      objects.push({
        u: rnd(),
        v: rnd(),
        time,
        number: objects.length + 1,
        hit: false,
        result: null,
      });
    }
    beats = objects;
    objects = patterns(beats);
    layout();
    $("#progress").max = track
      ? 1700 + track.duration * 1000
      : beats.at(-1).time;
  }
  function start() {
    stopMusic();
    context().resume();
    output = audio.createGain();
    output.connect(audio.destination);
    reset();
    held.clear();
    cursor.down = false;
    state = "playing";
    ui.menu.classList.add("hidden");
    ui.results.classList.add("hidden");
    ui.pauseMenu.classList.add("hidden");
    ui.hud.classList.remove("hidden");
    startTime = audio.currentTime * 1000;
    pausedTotal = 0;
    scheduleMusic();
    loop();
  }
  function scheduleMusic() {
    if (track) {
      const source = audio.createBufferSource();
      source.buffer = track;
      output.gain.value = 0.65;
      source.connect(output);
      source.start(startTime / 1000 + 1.7);
      source.onended = () => source.disconnect();
      output.source = source;
      return;
    }

    function tone(t, hz, level, length, type = "sine") {
      const osc = audio.createOscillator(),
        amp = audio.createGain();
      osc.type = type;
      osc.frequency.value = hz;
      amp.gain.setValueAtTime(0.0001, t);
      amp.gain.exponentialRampToValueAtTime(level, t + 0.008);
      amp.gain.exponentialRampToValueAtTime(0.0001, t + length);
      osc.connect(amp).connect(output);
      osc.start(t);
      osc.stop(t + length);
    }
    const step = settings[chart ? "hard" : difficulty].interval / 1000;
    beats.forEach((o, i) => {
      const t = (startTime + o.time) / 1000,
        root = [45, 41, 48, 43][Math.floor(i / 4) % 4];
      const pitch = (n) => 440 * 2 ** ((n - 69) / 12);
      tone(t, 65, 0.17, 0.24);
      tone(t, pitch(root), 0.12, step, "triangle");
      tone(t, pitch(root + [12, 19, 24, 19][i % 4]), 0.09, step * 0.95);
      tone(t + step / 2, pitch(root + 24), 0.045, step * 0.48, "triangle");
    });
  }
  function hitSound(result) {
    const osc = audio.createOscillator(),
      gain = audio.createGain(),
      t = audio.currentTime;
    osc.type = "sine";
    osc.frequency.setValueAtTime(
      result === 300 ? 880 : result === 100 ? 660 : 440,
      t,
    );
    gain.gain.setValueAtTime(0.09, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    osc.connect(gain).connect(audio.destination);
    osc.start();
    osc.stop(t + 0.09);
  }
  function attempt() {
    if (state !== "playing") return;
    const t = now(),
      s = settings[chart ? "hard" : difficulty];
    let best = null,
      dist = Infinity;
    for (const o of objects) {
      if (o.hit || o.head || o.kind === "spin") continue;
      const dt = Math.abs(t - o.time),
        d = Math.hypot(cursor.x - o.x, cursor.y - o.y);
      if (dt <= s.window[2] && d <= s.radius * 1.2 && d < dist) {
        best = o;
        dist = d;
      }
    }
    if (!best) return;
    const delta = Math.abs(t - best.time);
    let result = delta <= s.window[0] ? 300 : delta <= s.window[1] ? 100 : 50;
    if (best.kind === "slide") best.head = result;
    else judge(best, result);
    hitSound(result);
  }
  function judge(o, result) {
    o.hit = true;
    o.result = result;
    stats.total++;
    stats.weighted += result;
    stats["c" + result]++;
    stats.combo++;
    stats.maxCombo = Math.max(stats.maxCombo, stats.combo);
    stats.health = Math.min(
      100,
      stats.health + (result === 300 ? 4 : result === 100 ? 2 : 1),
    );
    stats.score += Math.round(result * (1 + stats.combo / 25));
    effects.push({ x: o.x, y: o.y, result, born: performance.now() });
    updateHud();
  }
  function miss(o) {
    o.hit = true;
    o.result = 0;
    stats.total++;
    stats.miss++;
    stats.combo = 0;
    stats.health = Math.max(0, stats.health - 11);
    effects.push({ x: o.x, y: o.y, result: 0, born: performance.now() });
    updateHud();
  }
  function updateHud() {
    const acc = stats.total
      ? (stats.weighted / (stats.total * 300)) * 100
      : 100;
    ui.score.textContent = String(stats.score).padStart(8, "0");
    ui.accuracy.textContent = acc.toFixed(2) + "%";
    ui.combo.textContent = stats.combo + "x";
    ui.health.style.width = stats.health + "%";
  }
  function draw() {
    ctx.clearRect(0, 0, W, H);
    if (state === "menu") {
      drawAmbient();
      return;
    }
    const t = now(),
      s = settings[chart ? "hard" : difficulty];
    for (const o of objects) {
      if (o.hit) continue;
      const until = o.time - t;
      if (until > s.preempt || t > (o.end ?? o.time + s.window[2])) continue;
      const alpha = Math.min(1, (s.preempt - until) / 260);
      const approach = 1 + (Math.max(0, until) / s.preempt) * 2.6;
      if (o.kind) gesture(o, t, s.radius, alpha, approach);
      else drawCircle(o, s.radius, approach, alpha);
    }
    const n = performance.now();
    effects = effects.filter((e) => n - e.born < 650);
    for (const e of effects) drawEffect(e, n - e.born);
    ctx.beginPath();
    ctx.arc(cursor.x, cursor.y, 8, 0, TAU);
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cursor.x, cursor.y, 3, 0, TAU);
    ctx.fillStyle = cursor.down ? "#ff69ac" : "#fff";
    ctx.fill();
  }
  function drawAmbient() {
    const t = performance.now() / 1000;
    for (let i = 0; i < 7; i++) {
      const x = W * (0.12 + i * 0.14) + Math.sin(t * 0.45 + i) * 28,
        y = H * (0.2 + (i % 3) * 0.27) + Math.cos(t * 0.4 + i) * 22;
      ctx.beginPath();
      ctx.arc(x, y, 18 + i * 3, 0, TAU);
      ctx.strokeStyle = `rgba(255,105,172,${0.05 + i * 0.008})`;
      ctx.lineWidth = 4;
      ctx.stroke();
    }
  }
  function drawCircle(o, r, approach, a) {
    ctx.save();
    ctx.globalAlpha = a;
    ctx.beginPath();
    ctx.arc(o.x, o.y, r * approach, 0, TAU);
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(o.x, o.y, r, 0, TAU);
    ctx.fillStyle = o.number % 2 ? "#e94f98" : "#52bde9";
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(o.x, o.y, r - 8, 0, TAU);
    ctx.strokeStyle = "#ffffff33";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.font = `800 ${Math.round(r * 0.68)}px Segoe UI`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(o.number, o.x, o.y + 1);
    ctx.restore();
  }
  function drawEffect(e, age) {
    const p = age / 650;
    ctx.save();
    ctx.globalAlpha = 1 - p;
    ctx.fillStyle =
      e.result === 300
        ? "#7ee8ff"
        : e.result === 100
          ? "#8dff82"
          : e.result === 50
            ? "#ffd867"
            : "#ff6b7f";
    ctx.font = `900 ${28 + p * 12}px Segoe UI`;
    ctx.textAlign = "center";
    ctx.fillText(e.result || "miss", e.x, e.y - 18 - p * 18);
    ctx.restore();
  }
  function loop() {
    cancelAnimationFrame(raf);
    const frame = () => {
      if (state === "playing") {
        const t = now(),
          s = settings[chart ? "hard" : difficulty];
        objects.forEach((o) => {
          advance(o, t, s);
        });
        $("#progress").value = Math.max(0, t);
        if (
          stats.health <= 0 ||
          (stats.total === objects.length && t >= $("#progress").max)
        ) {
          finish();
          return;
        }
      }
      draw();
      raf = requestAnimationFrame(frame);
    };
    frame();
  }
  function finish() {
    stopMusic();
    const cleared = stats.health > 0;
    $("#results .eyebrow").textContent = cleared ? "COMPLETE" : "FAILED";
    $("#record").textContent = "";
    if (cleared && stats.score > best()) {
      try {
        localStorage.setItem(key, String(stats.score));
        $("#record").textContent = "최고 기록 달성!";
      } catch {
        $("#record").textContent = "Storage unavailable";
      }
    }
    state = "results";
    cancelAnimationFrame(raf);
    ui.hud.classList.add("hidden");
    ui.results.classList.remove("hidden");
    const acc = stats.total ? (stats.weighted / (stats.total * 300)) * 100 : 0;
    const grade =
      acc >= 98
        ? "S"
        : acc >= 92
          ? "A"
          : acc >= 82
            ? "B"
            : acc >= 70
              ? "C"
              : "D";
    $("#grade").textContent = grade;
    $("#grade").className = "grade " + grade;
    $("#resultScore").textContent = String(stats.score).padStart(8, "0");
    $("#resultAccuracy").textContent =
      `Accuracy ${acc.toFixed(2)}% · Max combo ${stats.maxCombo}x`;
    $("#count300").textContent = stats.c300;
    $("#count100").textContent = stats.c100;
    $("#count50").textContent = stats.c50;
    $("#countMiss").textContent = stats.miss;
    draw();
  }
  function pause() {
    if (state !== "playing") return;
    state = "paused";
    pauseAt = audio.currentTime * 1000;
    ui.pauseMenu.classList.remove("hidden");
    audio.suspend();
  }
  function resume() {
    if (state !== "paused") return;
    audio.resume();
    pausedTotal += audio.currentTime * 1000 - pauseAt;
    state = "playing";
    ui.pauseMenu.classList.add("hidden");
    loop();
  }
  function quit() {
    stopMusic();
    refresh();
    state = "menu";
    cancelAnimationFrame(raf);
    ui.hud.classList.add("hidden");
    ui.results.classList.add("hidden");
    ui.pauseMenu.classList.add("hidden");
    ui.menu.classList.remove("hidden");
    draw();
  }
  const held = new Set();
  function hold(id, down) {
    if (down) held.add(id);
    else held.delete(id);
    cursor.down = held.size > 0;
  }
  addEventListener("blur", () => {
    held.clear();
    cursor.down = false;
    pause();
  });
  addEventListener("pointercancel", (e) => hold(e.pointerId, false));
  function point(e) {
    const p = e.touches?.[0] || e;
    cursor.x = p.clientX;
    cursor.y = p.clientY;
  }
  addEventListener("pointermove", point);
  canvas.addEventListener("pointerdown", (e) => {
    point(e);
    hold(e.pointerId, true);
    attempt();
  });
  addEventListener("pointerup", (e) => hold(e.pointerId, false));
  addEventListener("keydown", (e) => {
    if ((e.code === "KeyZ" || e.code === "KeyX") && !e.repeat) {
      hold(e.code, true);
      attempt();
    }
    if (e.key === "Escape") {
      state === "playing" ? pause() : state === "paused" && resume();
    }
  });
  addEventListener("keyup", (e) => {
    if (e.code === "KeyZ" || e.code === "KeyX") hold(e.code, false);
  });
  document.querySelectorAll(".diff").forEach(
    (b) =>
      (b.onclick = () => {
        document
          .querySelectorAll(".diff")
          .forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
        difficulty = b.dataset.diff;
        refresh();
      }),
  );
  refresh();
  $("#play").onclick = start;
  $("#again").onclick = start;
  $("#pause").onclick = pause;
  $("#resume").onclick = resume;
  $("#retry").onclick = start;
  document.querySelectorAll(".quit").forEach((b) => (b.onclick = quit));
  draw();
})();
