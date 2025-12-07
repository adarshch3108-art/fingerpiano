// ===== CONFIG =====
const NOTES = ["C4", "D4", "E4", "F4", "G4", "A4", "B4", "C5"];
const NOTE_KEYBOARD_MAP = {
  z: "C4",
  x: "D4",
  c: "E4",
  v: "F4",
  b: "G4",
  n: "A4",
  m: "B4",
  ",": "C5",
};
const SOUND_PACKS = ["piano", "synth", "pad", "guitar"];
const PLAY_COOLDOWN_MS = 280;

// ===== STATE =====
let audioMap = {}; // { pack: { note: Audio } }
let lastPlayTime = {}; // { pack_note: time }
let isMuted = false;
let overlayEnabled = true;
let mode = "finger"; // 'finger' or 'keyboard'
let currentPack = "piano";

let activeKeyboardNotes = new Set();

// Recording state (records only notes & timings, replay uses currentPack)
let isRecording = false;
let isReplaying = false;
let recordStartTime = 0;
let recordedEvents = []; // {time, note}
let replayTimeouts = [];

// DOM elements
let statusText, noteText;
let themeToggle, muteToggle, overlayToggle;
let volumeRange, soundPackSelect;
let modeFingerChip, modeKeyboardChip;
let recordBtn, stopBtn, playBtn;
let keysEls = [];

let videoEl, canvasEl, canvasCtx;
let hands, camera;

// ===== INIT =====
window.addEventListener("DOMContentLoaded", () => {
  cacheDom();
  setupThemeToggle();
  setupModeToggle();
  setupMuteToggle();
  setupOverlayToggle();
  setupVolumeControl();
  setupSoundPackSelect();
  setupPianoKeys();
  preloadAudio();
  setupRecordingControls();
  initHands();
  setupKeyboardInput();
});

// Cache DOM references
function cacheDom() {
  statusText = document.getElementById("statusText");
  noteText = document.getElementById("noteText");
  themeToggle = document.getElementById("themeToggle");
  muteToggle = document.getElementById("muteToggle");
  overlayToggle = document.getElementById("overlayToggle");
  volumeRange = document.getElementById("volumeRange");
  soundPackSelect = document.getElementById("soundPackSelect");
  modeFingerChip = document.getElementById("modeFinger");
  modeKeyboardChip = document.getElementById("modeKeyboard");

  recordBtn = document.getElementById("recordBtn");
  stopBtn = document.getElementById("stopBtn");
  playBtn = document.getElementById("playBtn");

  videoEl = document.getElementById("inputVideo");
  canvasEl = document.getElementById("outputCanvas");
  canvasCtx = canvasEl.getContext("2d");
}

// ===== THEME =====
function setupThemeToggle() {
  themeToggle.addEventListener("click", () => {
    document.body.classList.toggle("theme-light");
    document.body.classList.toggle("theme-dark");
  });
}

// ===== MUTE =====
function setupMuteToggle() {
  muteToggle.addEventListener("click", () => {
    isMuted = !isMuted;
    muteToggle.textContent = isMuted ? "Unmute" : "Mute";
  });
}

// ===== OVERLAY =====
function setupOverlayToggle() {
  overlayToggle.addEventListener("click", () => {
    overlayEnabled = !overlayEnabled;
    overlayToggle.textContent = `Hand Overlay: ${
      overlayEnabled ? "ON" : "OFF"
    }`;
  });
}

// ===== VOLUME =====
function setupVolumeControl() {
  volumeRange.addEventListener("input", () => {
    const v = parseFloat(volumeRange.value);
    SOUND_PACKS.forEach((pack) => {
      const packMap = audioMap[pack] || {};
      Object.values(packMap).forEach((audio) => {
        audio.volume = v;
      });
    });
  });
}

// ===== SOUND PACK SELECT =====
function setupSoundPackSelect() {
  soundPackSelect.addEventListener("change", () => {
    currentPack = soundPackSelect.value;
    statusText.textContent = `Status: ${capitalize(
      currentPack
    )} pack selected.`;
  });
}

function capitalize(str) {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

// ===== PIANO KEYS =====
function setupPianoKeys() {
  keysEls = NOTES.map((note) =>
    document.querySelector(`.key[data-note="${note}"]`)
  );

  // Allow mouse clicking on keys
  keysEls.forEach((el, index) => {
    el.addEventListener("mousedown", () => {
      playNoteByIndex(index);
      activateSingleKey(index);
    });
    el.addEventListener("mouseup", () => {
      deactivateAllKeys();
    });
    el.addEventListener("mouseleave", () => {
      deactivateAllKeys();
    });
  });
}

// ===== AUDIO LOADING (multiple packs) =====
function preloadAudio() {
  const volume = parseFloat(volumeRange.value);

  SOUND_PACKS.forEach((pack) => {
    audioMap[pack] = {};
    NOTES.forEach((note) => {
      const src = `sounds/${pack}/${note}.wav`;
      const audio = new Audio(src);
      audio.volume = volume;

      audio.addEventListener("canplaythrough", () => {
        console.log(`✅ Loaded: [${pack}] ${src}`);
      });

      audio.addEventListener("error", () => {
        console.warn(`❌ Error loading: [${pack}] ${src}`);
      });

      audioMap[pack][note] = audio;
      lastPlayTime[`${pack}_${note}`] = 0;
    });
  });

  statusText.textContent =
    "Status: Audio packs loading… Waiting for camera.";
}

// ===== PLAY NOTE (uses currentPack) =====
function playNote(noteName) {
  if (isMuted) return;

  const pack = currentPack;
  const packMap = audioMap[pack] || {};
  const baseAudio = packMap[noteName];

  if (!baseAudio) {
    console.warn(`No audio for ${noteName} in pack ${pack}`);
    return;
  }

  const key = `${pack}_${noteName}`;
  const now = performance.now();
  const last = lastPlayTime[key] || 0;
  if (now - last < PLAY_COOLDOWN_MS) return;

  // Clone for polyphony (multi-clicks/chords)
  const audio = baseAudio.cloneNode();
  audio.volume = baseAudio.volume;

  audio
    .play()
    .then(() => {
      // ok
    })
    .catch((err) => {
      console.error("Audio play() failed:", err);
    });

  lastPlayTime[key] = now;
  noteText.textContent = `Current note: ${noteName} (${capitalize(pack)})`;

  recordEvent(noteName);
}

function playNoteByIndex(index) {
  const note = NOTES[index];
  playNote(note);
}

// ===== KEYS VISUALS =====
function deactivateAllKeys() {
  keysEls.forEach((k) => k.classList.remove("key-active"));
}

function activateSingleKey(index) {
  deactivateAllKeys();
  if (index < 0 || index >= keysEls.length) return;
  const el = keysEls[index];
  el.classList.add("key-active");
}

function setKeyActiveByNote(noteName, isActive) {
  const idx = NOTES.indexOf(noteName);
  if (idx === -1) return;
  const el = keysEls[idx];
  if (!el) return;

  if (isActive) {
    el.classList.add("key-active");
  } else {
    el.classList.remove("key-active");
  }
}

function flashKeyByNote(noteName, duration = 200) {
  const idx = NOTES.indexOf(noteName);
  if (idx === -1) return;
  const el = keysEls[idx];
  if (!el) return;

  el.classList.add("key-active");
  setTimeout(() => {
    el.classList.remove("key-active");
  }, duration);
}

// ===== HANDS + CAMERA =====
function initHands() {
  if (!window.Hands || !window.Camera) {
    statusText.textContent =
      "Status: MediaPipe scripts not loaded. Check internet connection.";
    return;
  }

  hands = new Hands({
    locateFile: (file) =>
      `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
  });

  hands.setOptions({
    maxNumHands: 1,
    modelComplexity: 1,
    minDetectionConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });

  hands.onResults(onResults);

  const width = 640;
  const height = 480;
  canvasEl.width = width;
  canvasEl.height = height;

  camera = new Camera(videoEl, {
    onFrame: async () => {
      await hands.send({ image: videoEl });
    },
    width,
    height,
  });

  camera
    .start()
    .then(() => {
      statusText.textContent =
        "Status: Camera running. Move your index finger over the keys.";
    })
    .catch((err) => {
      console.error(err);
      statusText.textContent =
        "Status: Unable to start camera. Please allow access and reload.";
    });
}

function onResults(results) {
  canvasCtx.save();
  canvasCtx.clearRect(0, 0, canvasEl.width, canvasEl.height);

  if (results.image) {
    canvasCtx.drawImage(
      results.image,
      0,
      0,
      canvasEl.width,
      canvasEl.height
    );
  }

  if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
    const landmarks = results.multiHandLandmarks[0];

    if (overlayEnabled) {
      drawConnectors(canvasCtx, landmarks, HAND_CONNECTIONS, {
        color: "#34d399",
        lineWidth: 3,
      });
      drawLandmarks(canvasCtx, landmarks, {
        color: "#f97316",
        lineWidth: 1,
      });
    }

    if (mode === "finger") {
      handleFingerMode(landmarks);
    }
  } else {
    if (mode === "finger") {
      deactivateAllKeys();
    }
  }

  canvasCtx.restore();
}

function handleFingerMode(landmarks) {
  const indexTip = landmarks[8];
  const x = indexTip.x * canvasEl.width;
  const y = indexTip.y * canvasEl.height;

  // Fingertip indicator
  canvasCtx.beginPath();
  canvasCtx.arc(x, y, 10, 0, Math.PI * 2);
  canvasCtx.fillStyle = "rgba(59,130,246,0.9)";
  canvasCtx.fill();

  const keyWidth = canvasEl.width / NOTES.length;
  let keyIndex = Math.floor(x / keyWidth);
  if (keyIndex < 0) keyIndex = 0;
  if (keyIndex >= NOTES.length) keyIndex = NOTES.length - 1;

  activateSingleKey(keyIndex);
  playNoteByIndex(keyIndex);
}

// ===== MODE TOGGLE =====
function setupModeToggle() {
  modeFingerChip.addEventListener("click", () => {
    mode = "finger";
    modeFingerChip.classList.add("chip-active");
    modeKeyboardChip.classList.remove("chip-active");
    statusText.textContent = "Status: Finger Mode (webcam).";
    deactivateAllKeys();
  });

  modeKeyboardChip.addEventListener("click", () => {
    mode = "keyboard";
    modeKeyboardChip.classList.add("chip-active");
    modeFingerChip.classList.remove("chip-active");
    statusText.textContent =
      "Status: Keyboard Mode. Use Z X C V B N M , to play. (Supports chords!)";
    deactivateAllKeys();
  });
}

// ===== KEYBOARD INPUT MODE (multi-keys) =====
function setupKeyboardInput() {
  window.addEventListener("keydown", (e) => {
    if (mode !== "keyboard") return;
    const key = e.key.toLowerCase();
    const noteName = NOTE_KEYBOARD_MAP[key];
    if (!noteName) return;

    if (activeKeyboardNotes.has(noteName)) return; // avoid repeat

    activeKeyboardNotes.add(noteName);
    setKeyActiveByNote(noteName, true);
    playNote(noteName);
  });

  window.addEventListener("keyup", (e) => {
    if (mode !== "keyboard") return;
    const key = e.key.toLowerCase();
    const noteName = NOTE_KEYBOARD_MAP[key];
    if (!noteName) return;

    activeKeyboardNotes.delete(noteName);
    setKeyActiveByNote(noteName, false);
  });
}

// ===== RECORDING & REPLAY =====
function setupRecordingControls() {
  recordBtn.addEventListener("click", () => {
    if (isReplaying) return;
    startRecording();
  });

  stopBtn.addEventListener("click", () => {
    stopRecording();
    stopReplay();
  });

  playBtn.addEventListener("click", () => {
    if (isRecording) return;
    replayRecording();
  });

  updateRecordButtons();
}

function startRecording() {
  isRecording = true;
  isReplaying = false;
  recordedEvents = [];
  recordStartTime = performance.now();
  statusText.textContent = "Status: Recording… Play some notes!";
  updateRecordButtons();
}

function stopRecording() {
  if (!isRecording) return;
  isRecording = false;
  statusText.textContent = `Status: Recording stopped. Events: ${recordedEvents.length}`;
  updateRecordButtons();
}

function stopReplay() {
  if (!isReplaying) return;
  replayTimeouts.forEach((id) => clearTimeout(id));
  replayTimeouts = [];
  isReplaying = false;
  statusText.textContent = "Status: Replay stopped.";
  updateRecordButtons();
}

function replayRecording() {
  if (!recordedEvents.length) {
    statusText.textContent = "Status: Nothing recorded yet.";
    return;
  }

  isReplaying = true;
  statusText.textContent = `Status: Replaying with ${capitalize(
    currentPack
  )} pack…`;
  updateRecordButtons();

  deactivateAllKeys();

  replayTimeouts = recordedEvents.map((evt, index) => {
    const delay = evt.time;
    return setTimeout(() => {
      playNote(evt.note);
      flashKeyByNote(evt.note);

      if (index === recordedEvents.length - 1) {
        setTimeout(() => {
          isReplaying = false;
          statusText.textContent = "Status: Replay finished.";
          updateRecordButtons();
        }, 200);
      }
    }, delay);
  });
}

function recordEvent(noteName) {
  if (!isRecording || isReplaying) return;
  const t = performance.now() - recordStartTime;
  recordedEvents.push({ time: t, note: noteName });
}

function updateRecordButtons() {
  recordBtn.disabled = isRecording || isReplaying;
  stopBtn.disabled = !isRecording && !isReplaying;
  playBtn.disabled = isReplaying || (!recordedEvents.length && !isRecording);

  recordBtn.textContent = isRecording ? "Recording…" : "● Record";
  playBtn.textContent = isReplaying ? "Replaying…" : "▶ Replay";
}