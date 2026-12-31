/* 2026 Travel Wrapped — Client-Side 1080x1920 30fps MP4 Video Exporter
 *
 * Uses WebCodecs (VideoEncoder + AudioEncoder) + Mp4Muxer for faster-than-realtime
 * client-side 1080x1920 MP4 encoding with studio S-curve audio fade-out, falling back
 * gracefully across codec profiles (H.264 -> VP9, AAC -> Opus) or MediaRecorder.
 */
(function () {
  const FPS = 30;
  const WIDTH = 1080;
  const HEIGHT = 1920;

  async function pickVideoCodec() {
    if (typeof VideoEncoder === 'undefined') return null;
    const candidates = [
      { webcodec: 'avc1.640028', muxer: 'avc' },
      { webcodec: 'avc1.4d0028', muxer: 'avc' },
      { webcodec: 'avc1.420028', muxer: 'avc' },
      { webcodec: 'vp09.00.10.08', muxer: 'vp9' }
    ];
    for (const c of candidates) {
      for (const accel of ['no-preference', 'prefer-software']) {
        try {
          const cfg = {
            codec: c.webcodec,
            width: WIDTH,
            height: HEIGHT,
            bitrate: 8_000_000,
            framerate: FPS,
            hardwareAcceleration: accel
          };
          const res = await VideoEncoder.isConfigSupported(cfg);
          if (res && res.supported) {
            return { config: res.config || cfg, muxerCodec: c.muxer };
          }
        } catch (_) {}
      }
    }
    return null;
  }

  async function pickAudioCodec() {
    if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') return null;
    const candidates = [
      { webcodec: 'mp4a.40.2', muxer: 'aac', sampleRate: 44100, bitrate: 128_000 },
      { webcodec: 'mp4a.40.2', muxer: 'aac', sampleRate: 48000, bitrate: 128_000 },
      { webcodec: 'opus', muxer: 'opus', sampleRate: 48000, bitrate: 128_000 }
    ];
    for (const c of candidates) {
      try {
        const cfg = {
          codec: c.webcodec,
          sampleRate: c.sampleRate,
          numberOfChannels: 2,
          bitrate: c.bitrate
        };
        const res = await AudioEncoder.isConfigSupported(cfg);
        if (res && res.supported) {
          return {
            config: res.config || cfg,
            muxerCodec: c.muxer,
            sampleRate: c.sampleRate,
            numberOfChannels: 2
          };
        }
      } catch (_) {}
    }
    return null;
  }

  async function loadAndShapeAudio(audioArrayBuffer, totalDurationSec, targetSampleRate) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    const actx = new AudioCtx();
    let decoded;
    try {
      decoded = await actx.decodeAudioData(audioArrayBuffer.slice(0));
    } finally {
      try {
        await actx.close();
      } catch (_) {}
    }

    const totalFrames = Math.max(1, Math.ceil(totalDurationSec * targetSampleRate));
    const offline = new OfflineAudioContext(2, totalFrames, targetSampleRate);

    // Loop source track seamlessly if video exceeds audio track length
    let cursorSec = 0;
    const trackDur = Math.max(0.1, decoded.duration);
    while (cursorSec < totalDurationSec) {
      const src = offline.createBufferSource();
      src.buffer = decoded;
      src.connect(offline.destination);
      src.start(cursorSec);
      cursorSec += trackDur;
    }

    const rendered = await offline.startRendering();
    const left = rendered.getChannelData(0);
    const right = rendered.numberOfChannels > 1 ? rendered.getChannelData(1) : new Float32Array(left);

    // Apply 40ms de-click fade-in + 2.6s raised-cosine studio fade-out on the Finale
    const fadeInSamples = Math.min(totalFrames, Math.floor(0.04 * targetSampleRate));
    for (let i = 0; i < fadeInSamples; i++) {
      const g = i / fadeInSamples;
      left[i] *= g;
      right[i] *= g;
    }

    const fadeOutSec = Math.min(2.6, totalDurationSec * 0.25);
    const fadeOutSamples = Math.min(totalFrames, Math.floor(fadeOutSec * targetSampleRate));
    const fadeStart = totalFrames - fadeOutSamples;
    for (let i = 0; i < fadeOutSamples; i++) {
      const u = i / fadeOutSamples;
      const gain = 0.5 * (1 + Math.cos(Math.PI * u)); // Smooth S-curve 1.0 -> 0.0
      const idx = fadeStart + i;
      left[idx] *= gain;
      right[idx] *= gain;
    }

    return { left, right, totalFrames, sampleRate: targetSampleRate };
  }

  async function fetchAudioBytes(audioSetting) {
    if (!audioSetting || audioSetting.mode === 'none') return null;
    if (audioSetting.mode === 'custom' && audioSetting.customBuffer) {
      return audioSetting.customBuffer;
    }
    const url = audioSetting.builtinUrl || 'assets/audio/for_life_cc.mp3';
    const resp = await fetch(url);
    if (!resp.ok) throw new Error('Could not load soundtrack file.');
    return await resp.arrayBuffer();
  }

  async function exportWithWebCodecs({ renderer, timeline, audioSetting, onProgress, signal }) {
    const videoSelection = await pickVideoCodec();
    if (!videoSelection || typeof Mp4Muxer === 'undefined') {
      return null; // Caller will use MediaRecorder fallback
    }

    let rawAudioBytes = null;
    let audioSelection = null;
    let shapedAudio = null;

    if (audioSetting && audioSetting.mode !== 'none') {
      try {
        audioSelection = await pickAudioCodec();
        if (audioSelection) {
          onProgress({ phase: 'Preparing soundtrack…', percent: 2, frame: 0, totalFrames: Math.ceil(timeline.totalDuration * FPS) });
          rawAudioBytes = await fetchAudioBytes(audioSetting);
          if (rawAudioBytes) {
            shapedAudio = await loadAndShapeAudio(rawAudioBytes, timeline.totalDuration, audioSelection.sampleRate);
          }
        }
      } catch (err) {
        console.warn('Audio encode setup skipped, exporting video track only:', err);
        shapedAudio = null;
        audioSelection = null;
      }
    }

    const totalFrames = Math.max(1, Math.round(timeline.totalDuration * FPS));
    const target = new Mp4Muxer.ArrayBufferTarget();
    const muxerOpts = {
      target,
      video: {
        codec: videoSelection.muxerCodec,
        width: WIDTH,
        height: HEIGHT,
        frameRate: FPS
      },
      fastStart: 'in-memory'
    };
    if (shapedAudio && audioSelection) {
      muxerOpts.audio = {
        codec: audioSelection.muxerCodec,
        numberOfChannels: 2,
        sampleRate: shapedAudio.sampleRate
      };
    }

    const muxer = new Mp4Muxer.Muxer(muxerOpts);
    let encoderError = null;

    const videoEncoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (e) => {
        encoderError = e;
      }
    });
    videoEncoder.configure(videoSelection.config);

    // Encode audio upfront if present (fast in-memory planar f32 chunks)
    if (shapedAudio && audioSelection) {
      const audioEncoder = new AudioEncoder({
        output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
        error: (e) => {
          console.warn('AudioEncoder warning:', e);
        }
      });
      audioEncoder.configure(audioSelection.config);

      const chunkFrames = 1024;
      for (let offset = 0; offset < shapedAudio.totalFrames; offset += chunkFrames) {
        if (signal && signal.aborted) {
          try { audioEncoder.close(); videoEncoder.close(); } catch (_) {}
          throw new DOMException('Export cancelled', 'AbortError');
        }
        const len = Math.min(chunkFrames, shapedAudio.totalFrames - offset);
        const planar = new Float32Array(len * 2);
        planar.set(shapedAudio.left.subarray(offset, offset + len), 0);
        planar.set(shapedAudio.right.subarray(offset, offset + len), len);

        const timestampUs = Math.round((offset / shapedAudio.sampleRate) * 1_000_000);
        const ad = new AudioData({
          format: 'f32-planar',
          sampleRate: shapedAudio.sampleRate,
          numberOfFrames: len,
          numberOfChannels: 2,
          timestamp: timestampUs,
          data: planar
        });
        audioEncoder.encode(ad);
        ad.close();

        while (audioEncoder.encodeQueueSize > 24) {
          await new Promise((r) => setTimeout(r, 4));
        }
      }
      await audioEncoder.flush();
      audioEncoder.close();
    }

    // Offscreen 1080x1920 export canvas so live preview isn't disturbed by resize
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = WIDTH;
    exportCanvas.height = HEIGHT;
    const exportRenderer = new window.WrappedRenderer(exportCanvas);
    exportRenderer.timeline = timeline;
    exportRenderer.showSafeZoneGuide = false;

    const frameDurationUs = Math.round(1_000_000 / FPS);
    const t0 = performance.now();

    for (let f = 0; f < totalFrames; f++) {
      if (signal && signal.aborted) {
        try { videoEncoder.close(); } catch (_) {}
        throw new DOMException('Export cancelled', 'AbortError');
      }
      if (encoderError) throw encoderError;

      const timeSec = f / FPS;
      exportRenderer.renderAtTime(timeSec, true);

      const vf = new VideoFrame(exportCanvas, {
        timestamp: Math.round((f * 1_000_000) / FPS),
        duration: frameDurationUs
      });
      const isKeyFrame = f % (FPS * 2) === 0;
      videoEncoder.encode(vf, { keyFrame: isKeyFrame });
      vf.close();

      while (videoEncoder.encodeQueueSize > 8) {
        await new Promise((r) => setTimeout(r, 4));
      }

      if (f % 4 === 0 || f === totalFrames - 1) {
        const pct = Math.min(98, Math.round(5 + (f / totalFrames) * 92));
        const elapsed = (performance.now() - t0) / 1000;
        const rate = (f + 1) / Math.max(0.1, elapsed);
        const remSec = Math.max(0, Math.ceil((totalFrames - f - 1) / Math.max(1, rate)));
        onProgress({
          phase: 'Rendering Full-HD 1080×1920 frames…',
          percent: pct,
          frame: f + 1,
          totalFrames,
          etaSec: remSec
        });
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    onProgress({
      phase: 'Finalizing MP4 container…',
      percent: 99,
      frame: totalFrames,
      totalFrames,
      etaSec: 0
    });

    await videoEncoder.flush();
    videoEncoder.close();
    muxer.finalize();

    return {
      blob: new Blob([target.buffer], { type: 'video/mp4' }),
      ext: 'mp4',
      mimeType: 'video/mp4'
    };
  }

  async function exportWithMediaRecorder({ timeline, onProgress, signal }) {
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = WIDTH;
    exportCanvas.height = HEIGHT;
    const exportRenderer = new window.WrappedRenderer(exportCanvas);
    exportRenderer.timeline = timeline;
    exportRenderer.showSafeZoneGuide = false;

    const stream = exportCanvas.captureStream(FPS);
    const mimeCandidates = [
      'video/mp4;codecs=avc1',
      'video/mp4',
      'video/webm;codecs=vp9',
      'video/webm'
    ];
    let chosenMime = '';
    for (const m of mimeCandidates) {
      if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) {
        chosenMime = m;
        break;
      }
    }

    const recorder = new MediaRecorder(stream, chosenMime ? { mimeType: chosenMime, videoBitsPerSecond: 7_000_000 } : { videoBitsPerSecond: 7_000_000 });
    const chunks = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    const donePromise = new Promise((resolve) => {
      recorder.onstop = () => resolve();
    });

    recorder.start(250);
    const totalFrames = Math.max(1, Math.round(timeline.totalDuration * FPS));
    const startWall = performance.now();

    for (let f = 0; f < totalFrames; f++) {
      if (signal && signal.aborted) {
        recorder.stop();
        throw new DOMException('Export cancelled', 'AbortError');
      }
      exportRenderer.renderAtTime(f / FPS, true);
      const targetElapsedMs = ((f + 1) / FPS) * 1000;
      const waitMs = Math.max(0, targetElapsedMs - (performance.now() - startWall));
      if (f % 5 === 0 || f === totalFrames - 1) {
        onProgress({
          phase: 'Recording video stream…',
          percent: Math.round(((f + 1) / totalFrames) * 98),
          frame: f + 1,
          totalFrames,
          etaSec: Math.ceil((totalFrames - f) / FPS)
        });
      }
      await new Promise((r) => setTimeout(r, waitMs));
    }

    recorder.stop();
    await donePromise;
    const isMp4 = chosenMime.includes('mp4');
    return {
      blob: new Blob(chunks, { type: chosenMime || 'video/webm' }),
      ext: isMp4 ? 'mp4' : 'webm',
      mimeType: chosenMime || 'video/webm'
    };
  }

  async function exportReelVideo(options) {
    const wcResult = await exportWithWebCodecs(options);
    if (wcResult) return wcResult;
    return await exportWithMediaRecorder(options);
  }

  window.WrappedExporter = {
    exportReelVideo
  };
})();
