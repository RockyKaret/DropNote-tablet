/* Note tones. The browser makes the sound itself, so there are no sound files and it works offline.
   To use a recorded piano later, only playKey has to change. */

/* Builds one note: a few pure tones on top of each other, the high ones fading first, as on a piano string.
   key = the piano key (middle C is 60). It works in any audio context, so it can be tested without speakers. */
function buildTone(audio, output, key, when, options) {
  const base = options.tuning * 2 ** ((key - 69) / 12), length = options.seconds * 2 ** ((60 - key) / 30);      // low notes ring longer
  const out = audio.createGain();
  out.gain.value = 0.42 * (options.level ?? 1) * 2 ** ((60 - key) / 48);              // low notes need a little more to sound as loud
  out.connect(output);
  [1, 0.55, 0.3, 0.16, 0.09, 0.05].forEach((strength, i) => {
    const n = i + 1, pitch = base * n * Math.sqrt(1 + 0.0004 * n * n);                    // the overtones of a string are slightly sharp
    if (pitch > 12000) return;
    const tone = audio.createOscillator(), level = audio.createGain(), fade = length / (1 + i * 0.55);
    tone.frequency.value = pitch;
    level.gain.setValueAtTime(0.0001, when);
    level.gain.exponentialRampToValueAtTime(strength * 0.5, when + 0.005);                // the hammer
    level.gain.exponentialRampToValueAtTime(strength * 0.22, when + 0.005 + fade * 0.18);
    level.gain.exponentialRampToValueAtTime(0.0001, when + fade);
    tone.connect(level).connect(out);
    tone.start(when); tone.stop(when + fade + 0.02);
  });
  return out;
}

let speaker = null;
const ringing = new Map();

/* hand keeps the tune and the chords apart, so the same key in both is not cut short. */
function releaseKey(key, hand = "tune") {                      // lets go of a key: its note dies away quickly
  ringing.get(hand + key)?.gain.setTargetAtTime(0, speaker.audio.currentTime, 0.08);
  ringing.delete(hand + key);
}

function playKey(key, options, hand = "tune") {
  try {
    if (!speaker) {
      const audio = new (window.AudioContext || window.webkitAudioContext)(), limit = audio.createDynamicsCompressor(), volume = audio.createGain();
      volume.connect(limit).connect(audio.destination);        // the limiter keeps several notes together from crackling
      speaker = { audio, volume };
    }
    const { audio, volume } = speaker, now = audio.currentTime + 0.005;
    if (audio.state === "suspended") audio.resume();
    volume.gain.value = options.volume;
    ringing.get(hand + key)?.gain.setTargetAtTime(0, now, 0.02);      // the same key again: let go of the first one
    ringing.set(hand + key, buildTone(audio, volume, key, now, options));
  } catch { /* no sound on this device: the app works without it */ }
}
