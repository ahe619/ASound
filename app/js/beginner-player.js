// The starter course uses small recorded examples. It never initializes a voice,
// recognition or conversation model, even when those packs are installed.
export function createPlayer(onStatus) {
  const clips = new Map();
  let url = "", slowUrl = "", text = "", mode = "idle", recording = null, current = null;
  const canRecord = !!(window.isSecureContext !== false && navigator.mediaDevices?.getUserMedia
    && window.MediaRecorder && window.URL?.createObjectURL);
  // WebKit's media backend can reject valid MP3 blob URLs before the first
  // frame. Its native URL player uses byte ranges, supported by our worker.
  const nativeURL = /AppleWebKit/i.test(navigator.userAgent) &&
    (!/Chrome|Chromium|Android/i.test(navigator.userAgent) || /iPhone|iPad|iPod/i.test(navigator.userAgent));

  function report(next, message = "") {
    mode = next;
    onStatus({ mode, message, recorded: !!recording });
  }

  // Prepare the native decoder before tapping on WebKit. Other engines
  // can play a prefetched blob without a second request for the same file.
  function warm(src) {
    const clip = clips.get(src);
    if (!nativeURL || !clip || clip.audio) return;
    try {
      clip.audio = new Audio();
      clip.audio.preload = "auto";
      clip.audio.src = src;
    } catch { clip.audio = null; }
  }
  function prefetch(src) {
    if (src.startsWith("data:")) return; // The portable edition already embeds this clip.
    if (clips.has(src) || !window.URL?.createObjectURL) return;
    const item = { controller: new AbortController(), blob: null };
    clips.set(src, item);
    item.timer = setTimeout(() => item.controller.abort(), 8000);
    fetch(src, { signal: item.controller.signal }).then(response => {
      if (!response.ok) throw new Error("clip unavailable");
      return response.blob();
    }).then(blob => {
      if (!blob.size || blob.size > 100000 || /^text\//i.test(blob.type)) throw new Error("invalid clip");
      item.blob = blob.type === "audio/mpeg" ? blob : blob.slice(0, blob.size, "audio/mpeg");
    }).catch(() => {
      if (clips.get(src) === item) clips.delete(src);
    }).finally(() => clearTimeout(item.timer));
  }

  function keepClips(urls) {
    for (const [src, item] of clips) {
      if (urls.has(src)) continue;
      clips.delete(src);
      if (item.audio) {
        item.audio.removeAttribute("src");
        item.audio.load();
      }
      clearTimeout(item.timer);
      item.controller.abort();
    }
    for (const src of urls) prefetch(src);
  }

  function release(stream) {
    for (const track of stream?.getTracks() || []) track.stop();
  }

  // Each action owns its asynchronous callbacks. In particular, a late
  // microphone grant must never start recording after the learner has left.
  function cancel() {
    const job = current;
    current = null;
    if (!job) return;
    clearTimeout(job.timer);
    if (job.audio) {
      job.audio.onended = job.audio.onerror = job.audio.onplaying = null;
      job.audio.pause();
      job.audio.removeAttribute("src");
      job.audio.load();
    }
    if (job.objectUrl) URL.revokeObjectURL(job.objectUrl);
    if (job.speech) {
      job.speech.onend = job.speech.onerror = null;
      window.speechSynthesis.cancel();
    }
    if (job.recorder) {
      job.recorder.onstop = job.recorder.onerror = job.recorder.ondataavailable = null;
      try { if (job.recorder.state !== "inactive") job.recorder.stop(); } catch {}
    }
    release(job.stream);
  }

  function finish(job, message = "") {
    if (current !== job) return;
    cancel();
    report("idle", message);
  }

  function prepare(src, en, nextUrls = [], slowSrc = "") {
    const changed = src !== url || en !== text;
    if (changed) {
      cancel();
      url = src;
      slowUrl = slowSrc;
      text = en;
      recording = null;
    }
    keepClips(new Set([src, slowSrc, ...nextUrls.slice(0, slowSrc ? 4 : 2)].filter(Boolean)));
    warm(src);
    warm(slowSrc);
    if (changed) report("idle");
  }

  function reset() {
    cancel();
    keepClips(new Set());
    url = slowUrl = text = "";
    recording = null;
    report("idle");
  }

  const playError = "暂时没能播放。请检查网络或音量，再点一次。";
  function systemVoice(slow) {
    const job = current = {};
    try {
      const synth = window.speechSynthesis;
      const voices = synth.getVoices();
      const english = voices.filter(v => /^en([-_]|$)/i.test(v.lang));
      if (voices.length && !english.length) return finish(job, playError);
      const speech = job.speech = new SpeechSynthesisUtterance(text);
      speech.lang = "en-US";
      speech.rate = slow ? 0.65 : 0.88;
      if (english.length) speech.voice = english.find(v => /^en[-_]US$/i.test(v.lang)) || english[0];
      speech.onend = () => finish(job);
      speech.onerror = () => finish(job, playError);
      job.timer = setTimeout(() => finish(job, playError), 9000);
      report(slow ? "slow" : "normal", "正在用设备的英语声音朗读。");
      synth.speak(speech);
    } catch { finish(job, playError); }
  }

  function startAudio(next, blob) {
    const replaying = next === "replay", slow = next === "slow";
    const src = slow && slowUrl ? slowUrl : url;
    if (mode === next) return stop();
    cancel();
    const job = current = {};
    const error = replaying ? "录音无法回放，请再录一次。" : playError;
    const failed = () => {
      if (current !== job) return;
      // If any of the example played, restarting in a different voice would
      // sound like a second tap. Never read the example in place of a replay.
      if (replaying || job.started || job.audio?.currentTime > 0) return finish(job, error);
      if (blob && clips.get(src)?.blob === blob) clips.delete(src); // retry the URL on the next tap
      cancel();
      systemVoice(slow);
    };
    try {
      const clip = !replaying && clips.get(src);
      const ready = clip?.audio;
      if (ready) clip.audio = null;
      const audio = job.audio = ready && !ready.error ? ready : new Audio();
      audio.playsInline = true;
      audio.onended = () => finish(job);
      audio.onerror = failed;
      audio.onplaying = () => {
        if (current !== job) return;
        job.started = true;
        clearTimeout(job.timer);
        job.timer = setTimeout(() => finish(job, error), 20000);
        report(next);
      };
      if (blob) job.objectUrl = URL.createObjectURL(blob);
      if (audio !== ready) audio.src = job.objectUrl || src;
      // A separate slow reading keeps the original pitch and word boundaries.
      // Some media backends jump to the end when playbackRate is below one.
      if (slow && !slowUrl) audio.defaultPlaybackRate = audio.playbackRate = 0.75;
      audio.preservesPitch = true;
      job.timer = setTimeout(failed, window.speechSynthesis ? 4000 : 10000);
      report(next, "正在准备声音…");
      audio.play()?.catch(failed);
    } catch { failed(); }
  }

  function play(slow = false) {
    if (!url) return;
    const src = slow && slowUrl ? slowUrl : url;
    startAudio(slow ? "slow" : "normal", nativeURL ? null : clips.get(src)?.blob);
  }

  function replay() {
    if (recording) startAudio("replay", recording);
  }

  const recordError = "这次没录好，可以再试一次，或直接跟着读。";
  function endRecording(job) {
    if (current !== job || job.ending) return;
    job.ending = true;
    clearTimeout(job.timer);
    // stop() queues the final data and stop events. Release the microphone
    // immediately even if the browser never dispatches those events.
    job.timer = setTimeout(() => finish(job, recordError), 3000);
    try { job.recorder.stop(); } catch { finish(job, recordError); }
    release(job.stream);
    job.stream = null;
  }

  function stop() {
    if (current?.recorder) return endRecording(current);
    cancel();
    report("idle");
  }

  async function record() {
    if (mode === "recording" || mode === "requesting") return stop();
    if (!canRecord || !url) return;
    cancel();
    const job = current = {};
    report("requesting", "请允许使用麦克风，也可以取消后直接跟读。");
    job.timer = setTimeout(() => finish(job, "暂时没能打开麦克风。可以重新点录音。"), 15000);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (current !== job) return release(stream);
      job.stream = stream;
      clearTimeout(job.timer);
      // The browser chooses its own supported recording format (including
      // audio/mp4 on Safari). The only copy stays in memory for this sentence.
      const recorder = job.recorder = new MediaRecorder(stream);
      const parts = [];
      recorder.ondataavailable = event => {
        if (current === job && event.data.size) parts.push(event.data);
      };
      recorder.onerror = () => finish(job, recordError);
      recorder.onstop = () => {
        if (current !== job) return;
        if (!parts.length) return finish(job, recordError);
        recording = new Blob(parts, { type: recorder.mimeType || parts[0].type });
        finish(job, "已录好，可以听听自己的声音。");
      };
      recorder.start();
      job.timer = setTimeout(() => endRecording(job), 12000);
      report("recording", "正在录音，读完点停止。最多录 12 秒。");
    } catch (error) {
      finish(job, ["NotAllowedError", "SecurityError"].includes(error?.name)
        ? "没有麦克风权限，也可以直接跟读。想录音时，请在浏览器里允许麦克风。"
        : recordError);
    }
  }

  return { prepare, play, record, replay, stop, reset, canRecord, get busy() { return mode !== "idle"; } };
}
