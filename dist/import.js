// Local files only. Read selected ZIP members without unpacking artwork or videos.
const MusicImport = (() => {
  const decoder = new TextDecoder(),
    mb = 1024 * 1024;
  function check(ok) {
    if (!ok) throw Error("Invalid map");
  }
  function archive(buffer) {
    const view = new DataView(buffer),
      u16 = (i) => view.getUint16(i, true),
      u32 = (i) => view.getUint32(i, true);
    let e = buffer.byteLength - 22;
    while (e >= Math.max(0, buffer.byteLength - 65557) && u32(e) !== 0x06054b50)
      e--;
    check(e >= 0 && u32(e) === 0x06054b50 && u16(e + 10) <= 4096);
    const entries = new Map();
    let p = u32(e + 16);
    for (let i = 0; i < u16(e + 10); i++) {
      check(u32(p) === 0x02014b50);
      const length = u16(p + 28),
        name = decoder
          .decode(new Uint8Array(buffer, p + 46, length))
          .replaceAll("\\", "/")
          .toLowerCase();
      const method = u16(p + 10),
        len = u32(p + 20),
        size = u32(p + 24),
        local = u32(p + 42),
        encrypted = u16(p + 8) & 1;
      entries.set(name, async (limit) => {
        check(
          !encrypted &&
            size <= limit &&
            len <= limit + 65536 &&
            u32(local) === 0x04034b50,
        );
        const start = local + 30 + u16(local + 26) + u16(local + 28);
        check(start + len <= buffer.byteLength);
        if (method === 0) {
          check(len === size);
          return buffer.slice(start, start + len);
        }
        check(method === 8);
        const reader = new Blob([new Uint8Array(buffer, start, len)])
          .stream()
          .pipeThrough(new DecompressionStream("deflate-raw"))
          .getReader();
        const out = new Uint8Array(size);
        let at = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (at + value.length > size) {
            await reader.cancel();
            throw Error("Size mismatch");
          }
          out.set(value, at);
          at += value.length;
        }
        check(at === size);
        return out.buffer;
      });
      p += 46 + length + u16(p + 30) + u16(p + 32);
    }
    return entries;
  }
  async function maps(buffer) {
    const entries = archive(buffer),
      result = [];
    let remaining = 8 * mb;
    for (const [name, read] of entries) {
      if (!name.endsWith(".osu")) continue;
      check(result.length < 64);
      const data = await read(Math.min(remaining, 2 * mb));
      remaining -= data.byteLength;
      const fields = Object.create(null),
        timing = [],
        hits = [];
      let section = "";
      for (let line of decoder.decode(data).split(/\r?\n/)) {
        line = line.trim();
        if (!line || line.startsWith("//")) continue;
        if (line.startsWith("[")) {
          section = line;
          continue;
        }
        if (section === "[HitObjects]") hits.push(line);
        else if (section === "[TimingPoints]") timing.push(line);
        else if (
          ["[General]", "[Metadata]", "[Difficulty]"].includes(section)
        ) {
          const cut = line.indexOf(":");
          if (cut > 0)
            fields[line.slice(0, cut).trim()] = line.slice(cut + 1).trim();
        }
      }
      if (
        Number(fields.Mode || 0) !== 0 ||
        !hits.length ||
        hits.length > 12000 ||
        timing.length > 20000
      )
        continue;
      const path = (fields.AudioFilename || "")
        .replaceAll("\\", "/")
        .toLowerCase();
      const readAudio =
        entries.get(name.slice(0, name.lastIndexOf("/") + 1) + path) ||
        entries.get(path);
      if (readAudio)
        result.push({
          name,
          title: fields.TitleUnicode || fields.Title || name,
          label: fields.Version || name,
          readAudio,
          parse: (duration) =>
            parse(
              hits,
              timing,
              Number(fields.SliderMultiplier || 1.4),
              duration,
            ),
        });
    }
    check(result.length);
    return result;
  }
  // Approximate the slider with equal-distance samples along its control polygon.
  function pathFor(x, y, curve, length) {
    const path = [[x, y, 0]];
    for (const pair of curve.split("|").slice(1)) {
      const [a, b] = pair.split(":").map(Number),
        [px, py, d] = path.at(-1);
      check(
        Number.isFinite(a + b) &&
          Math.abs(a) + Math.abs(b) < 10000 &&
          path.length < 512,
      );
      const ds = Math.hypot(a - px, b - py);
      if (ds) path.push([a, b, d + ds]);
    }
    check(path.length > 1);
    let j = 1;
    return Array.from({ length: 33 }, (_, i) => {
      const d = (i * length) / 32;
      while (j < path.length - 1 && path[j][2] < d) j++;
      const [a, b, s] = path[j - 1],
        [c, e, t] = path[j],
        f = Math.min(1, (d - s) / (t - s));
      return [
        Math.min(1, Math.max(0, (a + (c - a) * f) / 512)),
        Math.min(1, Math.max(0, (b + (e - b) * f) / 384)),
      ];
    });
  }
  function parse(hits, timing, mult, duration) {
    check(mult > 0 && mult <= 10);
    const points = timing
      .map((line) => line.split(",").slice(0, 2).map(Number))
      .sort((a, b) => a[0] - b[0]);
    let beat = 500,
      sv = 1,
      j = 0,
      prev = -1;
    return hits.map((line, i) => {
      const a = line.split(","),
        [x, y, ms, type] = a.slice(0, 4).map(Number);
      check(
        x >= 0 &&
          x <= 512 &&
          y >= 0 &&
          y <= 384 &&
          ms >= prev &&
          ms >= 0 &&
          ms <= duration + 1000,
      );
      prev = ms;
      while (j < points.length && points[j][0] <= ms) {
        const value = points[j++][1];
        if (value > 0) {
          beat = value;
          sv = 1;
        } else if (value < 0) sv = Math.max(0.1, Math.min(10, -100 / value));
      }
      const time = 1700 + ms,
        o = {
          u: x / 512,
          v: y / 384,
          time,
          number: i + 1,
          last: time,
          coverage: 0,
          angle: null,
        };
      if (type & 8) {
        o.kind = "spin";
        o.end = 1700 + Number(a[5]);
      } else if (type & 2) {
        const repeats = Number(a[6]),
          length = Number(a[7]);
        check(
          Number.isInteger(repeats) &&
            repeats >= 1 &&
            repeats <= 128 &&
            length > 0,
        );
        o.kind = "slide";
        o.repeats = repeats;
        o.path = pathFor(x, y, a[5], length);
        o.end = time + (beat * length * repeats) / (100 * mult * sv);
      } else check(type & 1);
      if (o.kind) check(o.end > time && o.end <= duration + 3700);
      return o;
    });
  }
  // Compare onset strengths at candidate beat intervals, then fold peaks onto the grid.
  function tempo(audio) {
    const samples = audio.getChannelData(0),
      rate = audio.sampleRate,
      n = Math.floor(Math.min(audio.duration, 90) * 200);
    if (n < 800) return null;
    const env = new Float32Array(n);
    let last = 0,
      total = 0;
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (
        let k = Math.floor((i * rate) / 200);
        k < Math.floor(((i + 1) * rate) / 200);
        k++
      )
        sum += Math.abs(samples[k]);
      env[i] = Math.max(0, sum - last);
      last = sum;
      total += env[i];
    }
    const peaks = [];
    for (let i = 0; i < n; i++)
      if (
        env[i] > (total * 2) / n &&
        env[i] >= (env[i - 1] || 0) &&
        env[i] > (env[i + 1] || 0)
      )
        peaks.push(i);
    if (peaks.length < 5) return null;
    let best = 0,
      bpm = 0;
    for (let b = 60; b <= 200; b++) {
      let score = 0;
      for (const i of peaks) {
        for (let m = 1; m <= 3; m++) {
          const j = i + Math.round((12000 * m) / b);
          if (j < n - 2)
            score +=
              (env[i] *
                Math.max(
                  env[j],
                  env[j - 1] * 0.94,
                  env[j + 1] * 0.94,
                  env[j - 2] * 0.8,
                  env[j + 2] * 0.8,
                )) /
              m;
        }
      }
      if (score > best) {
        best = score;
        bpm = b;
      }
    }
    if (!bpm) return null;
    const period = 12000 / bpm;
    let x = 0,
      y = 0,
      power = 0;
    for (const i of peaks) {
      let a = (2 * Math.PI * i) / period;
      x += Math.cos(a) * env[i];
      y += Math.sin(a) * env[i];
      power += env[i];
    }
    if (Math.hypot(x, y) < power * 0.13) return null;
    const phase = (Math.atan2(y, x) / (2 * Math.PI) + 1) % 1;
    return { bpm, offset: phase > 0.99 ? 0 : Math.round(phase * period * 5) };
  }
  return { maps, tempo };
})();
