"use client";

import { useEffect, useRef, useState } from "react";

const MAX_SECONDS = 120;
// Loudest sample, on a 0-1 scale. A muted or dead mic records ~0 and room hiss stays
// around 0.01; speech near a phone or laptop mic peaks far higher.
const SPEECH_PEAK = 0.03;

/**
 * True only when the recording is known to be silent. Gemini invents plausible sentences for
 * silent audio, so these must never be sent. If the browser can't decode its own recording,
 * the server's check decides instead.
 */
async function isSilent(audio: Blob): Promise<boolean> {
  try {
    const decoded = await new OfflineAudioContext(1, 1, 16_000).decodeAudioData(
      await audio.arrayBuffer(),
    );
    for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
      for (const sample of decoded.getChannelData(channel)) {
        if (Math.abs(sample) >= SPEECH_PEAK) return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

export function useRecorder(onDone: (audio: Blob) => void) {
  const active = useRef<{ recorder: MediaRecorder; send: boolean } | null>(null);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");

  function stop(send: boolean) {
    if (!active.current || active.current.recorder.state === "inactive") return;
    active.current.send = send;
    active.current.recorder.stop();
  }

  useEffect(() => {
    if (!recording) return;
    const startedAt = Date.now();
    const timer = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      setSeconds(elapsed);
      if (elapsed >= MAX_SECONDS) stop(true);
    }, 250);
    return () => clearInterval(timer);
  }, [recording]);

  useEffect(() => () => stop(false), []);

  async function start() {
    setError("");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError("Allow microphone access to send a voice note.");
      return;
    }
    const recorder = new MediaRecorder(stream, { audioBitsPerSecond: 32_000 });
    const session = { recorder, send: false };
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => chunks.push(event.data);
    recorder.onstop = async () => {
      stream.getTracks().forEach((track) => track.stop());
      active.current = null;
      setRecording(false);
      if (!session.send) return;
      const audio = new Blob(chunks, { type: recorder.mimeType });
      if (await isSilent(audio)) {
        setError("We couldn't hear anything. Check your microphone and try again.");
        return;
      }
      onDone(audio);
    };
    active.current = session;
    recorder.start();
    setSeconds(0);
    setRecording(true);
  }

  return {
    recording,
    seconds,
    error,
    start,
    finish: () => stop(true),
    cancel: () => stop(false),
  };
}
