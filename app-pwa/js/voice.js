// ============================================================================
// MOTOR DE VOZ (MediaRecorder + WAV PCM 16kHz + VAD + TTS + Gemini Live)
// ============================================================================

import { CONFIG, state } from "./config.js";
import { callEdgeFunction } from "./auth.js";
import { blobToBase64 } from "./utils.js";
import { showToast } from "./ui.js";

export function unlockSpeechSynthesis() {
  if (!("speechSynthesis" in window)) return;
  try {
    const u = new SpeechSynthesisUtterance("");
    u.volume = 0;
    window.speechSynthesis.speak(u);
  } catch {
    // Ignore
  }
}

export function stopSpeaking() {
  if ("speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore
    }
  }
  const orb = document.getElementById("live-orb");
  if (orb) orb.classList.remove("is-speaking");
}

export function speakText(text, onDone = null) {
  const clean = String(text || "")
    .replace(/[*_`#]/g, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean || !("speechSynthesis" in window)) {
    if (onDone) onDone();
    return;
  }
  stopSpeaking();
  const utter = new SpeechSynthesisUtterance(clean);
  utter.lang = "es-ES";
  utter.rate = 1.04;
  const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
  const esVoice =
    voices.find((v) => /es[-_]ES/i.test(v.lang) && /(monica|jorge|paulina|google|siri|helena)/i.test(v.name)) ||
    voices.find((v) => /es[-_]ES/i.test(v.lang)) ||
    voices.find((v) => /^es/i.test(v.lang));
  if (esVoice) utter.voice = esVoice;

  const orb = document.getElementById("live-orb");
  if (orb && state.isLiveVoiceOpen) orb.classList.add("is-speaking");
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    if (orb) orb.classList.remove("is-speaking");
    if (onDone) onDone();
  };
  utter.onend = finish;
  utter.onerror = finish;
  try {
    window.speechSynthesis.speak(utter);
  } catch {
    finish();
  }
}

function encodeWavBlobFromFloatChunks(chunks, inputSampleRate) {
  let totalLen = 0;
  for (const c of chunks) totalLen += c.length;
  if (totalLen === 0) return null;

  const merged = new Float32Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }

  const targetRate = 16000;
  const ratio = inputSampleRate / targetRate;
  const outLen = Math.max(1, Math.floor(merged.length / ratio));
  const pcm = new Int16Array(outLen);
  for (let i = 0; i < outLen; i += 1) {
    const idx = Math.min(merged.length - 1, Math.floor(i * ratio));
    const s = Math.max(-1, Math.min(1, merged[idx]));
    pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }

  const buffer = new ArrayBuffer(44 + pcm.length * 2);
  const view = new DataView(buffer);
  const writeStr = (pos, str) => {
    for (let i = 0; i < str.length; i += 1) view.setUint8(pos + i, str.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + pcm.length * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i += 1) {
    view.setInt16(44 + i * 2, pcm[i], true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}

export const VoiceRecorderEngine = {
  isRecording: false,
  mode: "composer",
  actionAfterStop: "send",
  stream: null,
  audioCtx: null,
  analyser: null,
  processor: null,
  silentGain: null,
  mediaRecorder: null,
  mediaMime: "",
  mediaChunks: [],
  pcmChunks: [],
  sampleRate: 44100,
  startedAt: 0,
  timerId: null,
  meterId: null,
  speechDetectedAt: 0,
  lastLoudAt: 0,
  onComplete: null,

  async start({ mode = "composer", autoVad = false, onComplete }) {
    if (this.isRecording) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error("Tu navegador no permite acceso al micrófono. Usa el dictado del teclado iOS.");
    }

    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    });

    this.mode = mode;
    this.actionAfterStop = "send";
    this.mediaChunks = [];
    this.pcmChunks = [];
    this.startedAt = Date.now();
    this.speechDetectedAt = 0;
    this.lastLoudAt = Date.now();
    this.onComplete = onComplete;
    this.isRecording = true;

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      this.audioCtx = new AudioCtx();
      if (this.audioCtx.state === "suspended") {
        await this.audioCtx.resume().catch(() => {});
      }
      this.sampleRate = this.audioCtx.sampleRate || 44100;
      const source = this.audioCtx.createMediaStreamSource(this.stream);
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 256;
      source.connect(this.analyser);

      if (typeof this.audioCtx.createScriptProcessor === "function") {
        this.processor = this.audioCtx.createScriptProcessor(4096, 1, 1);
        this.silentGain = this.audioCtx.createGain();
        this.silentGain.gain.value = 0;
        this.processor.onaudioprocess = (ev) => {
          if (!this.isRecording) return;
          this.pcmChunks.push(new Float32Array(ev.inputBuffer.getChannelData(0)));
        };
        source.connect(this.processor);
        this.processor.connect(this.silentGain);
        this.silentGain.connect(this.audioCtx.destination);
      }
    }

    this.mediaRecorder = null;
    this.mediaMime = "";
    if (typeof MediaRecorder !== "undefined") {
      try {
        const candidates = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/aac"];
        const supported = candidates.find((t) => typeof MediaRecorder.isTypeSupported === "function" && MediaRecorder.isTypeSupported(t)) || "";
        this.mediaRecorder = supported
          ? new MediaRecorder(this.stream, { mimeType: supported })
          : new MediaRecorder(this.stream);
        this.mediaMime = (this.mediaRecorder.mimeType || supported || "audio/mp4").split(";")[0];
        this.mediaRecorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) this.mediaChunks.push(ev.data);
        };
        this.mediaRecorder.start(250);
      } catch {
        this.mediaRecorder = null;
      }
    }

    const recBars = document.getElementById("rec-bars");
    const liveOrb = document.getElementById("live-orb");
    const liveOrbRing = document.getElementById("live-orb-ring");
    const recTimer = document.getElementById("recording-timer");
    const dataBuf = this.analyser ? new Uint8Array(this.analyser.frequencyBinCount) : null;

    this.meterId = setInterval(() => {
      if (!this.isRecording) return;
      let rms = 0.04;
      if (this.analyser && dataBuf) {
        this.analyser.getByteTimeDomainData(dataBuf);
        let sum = 0;
        for (let i = 0; i < dataBuf.length; i += 1) {
          const v = (dataBuf[i] - 128) / 128;
          sum += v * v;
        }
        rms = Math.sqrt(sum / dataBuf.length);
      }
      const level = Math.min(1, rms * 5.5);

      if (this.mode === "composer" && recBars) {
        const spans = recBars.querySelectorAll("span");
        const factors = [0.55, 0.9, 1.1, 0.85, 0.5];
        spans.forEach((sp, i) => {
          const h = Math.round(4 + level * 14 * factors[i]);
          sp.style.height = `${Math.min(18, Math.max(4, h))}px`;
        });
      } else if (this.mode === "live" && liveOrb && liveOrbRing) {
        liveOrb.style.transform = `scale(${(1 + level * 0.22).toFixed(3)})`;
        liveOrbRing.style.transform = `scale(${(1 + level * 0.45).toFixed(3)})`;
      }

      if (autoVad) {
        const now = Date.now();
        if (rms > 0.032) {
          if (!this.speechDetectedAt) this.speechDetectedAt = now;
          this.lastLoudAt = now;
        } else if (
          this.speechDetectedAt &&
          now - this.speechDetectedAt > 450 &&
          now - this.startedAt > 1500 &&
          now - this.lastLoudAt > 1800
        ) {
          this.stop("send");
        }
      }
    }, 65);

    this.timerId = setInterval(() => {
      if (!this.isRecording) return;
      const sec = Math.floor((Date.now() - this.startedAt) / 1000);
      if (this.mode === "composer" && recTimer) {
        const m = Math.floor(sec / 60);
        const s = String(sec % 60).padStart(2, "0");
        recTimer.textContent = `Grabando ${m}:${s}`;
      }
      if (sec >= 45) this.stop("send");
    }, 400);
  },

  async stop(action = "send") {
    if (!this.isRecording) return;
    this.isRecording = false;
    this.actionAfterStop = action;

    clearInterval(this.timerId);
    clearInterval(this.meterId);
    this.timerId = null;
    this.meterId = null;

    const elapsedMs = Date.now() - this.startedAt;
    let mrBlob = null;
    if (this.mediaRecorder && this.mediaRecorder.state !== "inactive") {
      await new Promise((resolve) => {
        const timeout = setTimeout(resolve, 600);
        this.mediaRecorder.onstop = () => {
          clearTimeout(timeout);
          resolve();
        };
        try {
          this.mediaRecorder.stop();
        } catch {
          clearTimeout(timeout);
          resolve();
        }
      });
      if (this.mediaChunks.length > 0) {
        mrBlob = new Blob(this.mediaChunks, { type: this.mediaMime || "audio/mp4" });
      }
    }

    const wavBlob = encodeWavBlobFromFloatChunks(this.pcmChunks, this.sampleRate);

    if (this.processor) { try { this.processor.disconnect(); } catch {} this.processor = null; }
    if (this.silentGain) { try { this.silentGain.disconnect(); } catch {} this.silentGain = null; }
    if (this.audioCtx) { try { this.audioCtx.close(); } catch {} this.audioCtx = null; }
    if (this.stream) { this.stream.getTracks().forEach((t) => t.stop()); this.stream = null; }

    const liveOrb = document.getElementById("live-orb");
    const liveOrbRing = document.getElementById("live-orb-ring");
    if (liveOrb) liveOrb.style.transform = "scale(1)";
    if (liveOrbRing) liveOrbRing.style.transform = "scale(1)";

    if (action === "cancel") {
      if (this.onComplete) this.onComplete({ cancelled: true });
      return;
    }

    let chosenBlob = null;
    let chosenMime = "audio/wav";
    if (mrBlob && mrBlob.size >= 800) {
      chosenBlob = mrBlob;
      chosenMime = (mrBlob.type || this.mediaMime || "audio/mp4").split(";")[0];
    } else if (wavBlob && wavBlob.size >= 800) {
      chosenBlob = wavBlob;
      chosenMime = "audio/wav";
    }

    if (!chosenBlob || elapsedMs < 300) {
      if (this.onComplete) {
        this.onComplete({ cancelled: false, error: "Audio demasiado corto." });
      }
      return;
    }

    const base64 = await blobToBase64(chosenBlob);
    if (this.onComplete) {
      this.onComplete({ cancelled: false, action, audioBase64: base64, audioMimeType: chosenMime });
    }
  }
};

export function initVoice({ sendToGemini, syncComposerButtons }) {
  const micBtn = document.getElementById("mic-btn");
  const recPill = document.getElementById("recording-pill");
  const recTimer = document.getElementById("recording-timer");
  const sendRecBtn = document.getElementById("send-rec-btn");
  const dictateRecBtn = document.getElementById("dictate-rec-btn");
  const cancelRecBtn = document.getElementById("cancel-rec-btn");
  const voiceText = document.getElementById("voice-text");

  const liveOverlay = document.getElementById("voice-live-overlay");
  const liveBtn = document.getElementById("live-voice-btn");
  const liveCloseBtn = document.getElementById("live-close-btn");
  const liveMuteBtn = document.getElementById("live-mute-btn");
  const liveTapSendBtn = document.getElementById("live-tap-send-btn");
  const liveStatusText = document.getElementById("live-status-text");
  const liveTranscriptBox = document.getElementById("live-transcript-box");
  const liveReplyBox = document.getElementById("live-reply-box");

  const resetRecUi = () => {
    micBtn?.classList.remove("is-recording");
    recPill?.classList.add("hidden");
    if (recTimer) recTimer.textContent = "Escuchando 0:00";
  };

  async function handleComposerVoiceResult(res) {
    resetRecUi();
    if (!res || res.cancelled) return;
    if (res.error) {
      showToast(res.error);
      return;
    }
    if (res.action === "transcribe") {
      const origPh = voiceText.placeholder;
      voiceText.placeholder = "Transcribiendo audio...";
      try {
        const out = await callEdgeFunction(CONFIG.EDGE_FUNCTION_NAME, {
          mode: "transcribe",
          audioBase64: res.audioBase64,
          audioMimeType: res.audioMimeType
        });
        if (out.transcript) {
          const cur = voiceText.value.trim();
          voiceText.value = cur ? `${cur} ${out.transcript}` : out.transcript;
          voiceText.style.height = "auto";
          voiceText.style.height = `${Math.min(voiceText.scrollHeight, 110)}px`;
          syncComposerButtons();
          voiceText.focus();
        } else {
          showToast("No se entendió el audio.");
        }
      } catch (err) {
        showToast(`Error transcribiendo: ${err.message}`);
      } finally {
        voiceText.placeholder = origPh;
      }
      return;
    }

    await sendToGemini({
      audioBase64: res.audioBase64,
      audioMimeType: res.audioMimeType
    });
  }

  micBtn?.addEventListener("click", async () => {
    if (VoiceRecorderEngine.isRecording) {
      await VoiceRecorderEngine.stop("send");
      return;
    }
    stopSpeaking();
    try {
      micBtn.classList.add("is-recording");
      recPill?.classList.remove("hidden");
      if (recTimer) recTimer.textContent = "Grabando 0:00";
      await VoiceRecorderEngine.start({
        mode: "composer",
        autoVad: false,
        onComplete: handleComposerVoiceResult
      });
    } catch (err) {
      resetRecUi();
      showToast(err?.name === "NotAllowedError" ? "Permiso de micrófono denegado." : err?.message || "No se pudo iniciar micrófono.");
    }
  });

  sendRecBtn?.addEventListener("click", () => VoiceRecorderEngine.stop("send"));
  dictateRecBtn?.addEventListener("click", () => VoiceRecorderEngine.stop("transcribe"));
  cancelRecBtn?.addEventListener("click", () => VoiceRecorderEngine.stop("cancel"));

  async function runLiveCycle() {
    if (!state.isLiveVoiceOpen) return;
    if (liveStatusText) liveStatusText.textContent = "Escuchando... habla ahora";
    if (liveTapSendBtn) {
      liveTapSendBtn.disabled = false;
      liveTapSendBtn.textContent = "🎙️ Enviar ahora";
    }
    try {
      await VoiceRecorderEngine.start({
        mode: "live",
        autoVad: true,
        onComplete: async (res) => {
          if (!state.isLiveVoiceOpen || res?.cancelled) return;
          if (res?.error) {
            if (liveStatusText) liveStatusText.textContent = res.error;
            setTimeout(() => { if (state.isLiveVoiceOpen) runLiveCycle(); }, 900);
            return;
          }
          if (liveStatusText) liveStatusText.textContent = "Pensando...";
          if (liveTapSendBtn) liveTapSendBtn.disabled = true;

          const data = await sendToGemini({
            audioBase64: res.audioBase64,
            audioMimeType: res.audioMimeType
          });
          if (!state.isLiveVoiceOpen) return;
          if (!data) {
            if (liveStatusText) liveStatusText.textContent = "Error. Toca para reintentar";
            if (liveTapSendBtn) liveTapSendBtn.disabled = false;
            return;
          }
          if (liveTranscriptBox && data.transcript) {
            liveTranscriptBox.textContent = `Tú: «${data.transcript}»`;
            liveTranscriptBox.classList.remove("hidden");
          }
          const replyText = data.spoken_reply || data.reply || "Listo.";
          if (liveReplyBox) {
            liveReplyBox.textContent = replyText;
            liveReplyBox.classList.remove("hidden");
          }
          if (!state.liveVoiceMuted) {
            if (liveStatusText) liveStatusText.textContent = "Hablando...";
            speakText(replyText, () => {
              if (state.isLiveVoiceOpen) setTimeout(() => runLiveCycle(), 350);
            });
          } else {
            if (liveStatusText) liveStatusText.textContent = "Listo. Escuchando de nuevo...";
            setTimeout(() => runLiveCycle(), 900);
          }
        }
      });
    } catch (err) {
      if (liveStatusText) liveStatusText.textContent = err?.message || "No se pudo abrir el micrófono.";
    }
  }

  liveBtn?.addEventListener("click", () => {
    if (!state.currentSession) return;
    unlockSpeechSynthesis();
    stopSpeaking();
    state.isLiveVoiceOpen = true;
    liveOverlay?.classList.remove("hidden");
    liveTranscriptBox?.classList.add("hidden");
    liveReplyBox?.classList.add("hidden");
    runLiveCycle();
  });

  liveCloseBtn?.addEventListener("click", async () => {
    state.isLiveVoiceOpen = false;
    stopSpeaking();
    await VoiceRecorderEngine.stop("cancel");
    liveOverlay?.classList.add("hidden");
  });

  liveMuteBtn?.addEventListener("click", () => {
    state.liveVoiceMuted = !state.liveVoiceMuted;
    liveMuteBtn.textContent = state.liveVoiceMuted ? "🔇 Voz OFF" : "🔊 Voz ON";
    if (state.liveVoiceMuted) stopSpeaking();
  });

  liveTapSendBtn?.addEventListener("click", async () => {
    if (VoiceRecorderEngine.isRecording) {
      await VoiceRecorderEngine.stop("send");
    } else if (state.isLiveVoiceOpen) {
      stopSpeaking();
      runLiveCycle();
    }
  });
}
