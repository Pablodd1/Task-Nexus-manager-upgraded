export type MicPermissionState = 'granted' | 'prompt' | 'denied';

const MIC_AUTH_STORAGE_KEY = 'nexus_crm_mic_authorized_v1';

export async function queryMicrophonePermission(): Promise<MicPermissionState> {
  try {
    if (typeof navigator !== 'undefined' && navigator.permissions && navigator.permissions.query) {
      const result = await navigator.permissions.query({ name: 'microphone' as PermissionName });
      if (result.state === 'granted') {
        try {
          localStorage.setItem(MIC_AUTH_STORAGE_KEY, 'granted');
        } catch {}
        return 'granted';
      }
      if (result.state === 'denied') {
        return 'denied';
      }
    }
  } catch {
    // Fallback for browsers that do not support permissions.query('microphone')
  }

  try {
    if (localStorage.getItem(MIC_AUTH_STORAGE_KEY) === 'granted') {
      return 'granted';
    }
  } catch {}

  return 'prompt';
}

export function broadcastMicPermissionChange(state: MicPermissionState) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('nexus-mic-permission-changed', { detail: { state } }));
  }
}

/**
 * Explicitly requests hardware microphone authorization from the browser the first time
 * (or whenever needed) via navigator.mediaDevices.getUserMedia({ audio: true }).
 * Releases the probe stream tracks immediately once authorized so SpeechRecognition
 * or MediaRecorder can use the device without lock conflicts.
 */
export async function ensureMicrophoneAuthorized(): Promise<{
  authorized: boolean;
  state: MicPermissionState;
  error?: string;
}> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    // Even if mediaDevices is not exposed, Web Speech API might still be available
    const hasSpeechApi =
      typeof window !== 'undefined' &&
      Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
    if (hasSpeechApi) {
      return { authorized: true, state: 'granted' };
    }
    return {
      authorized: false,
      state: 'denied',
      error: 'Tu navegador no expone acceso local al micrófono (getUserMedia).'
    };
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      }
    });
    // Immediately stop tracks so the microphone is unlocked for SpeechRecognition / MediaRecorder
    stream.getTracks().forEach(track => track.stop());

    try {
      localStorage.setItem(MIC_AUTH_STORAGE_KEY, 'granted');
    } catch {}
    broadcastMicPermissionChange('granted');

    return { authorized: true, state: 'granted' };
  } catch (err: any) {
    const errName = err?.name || '';
    const isDenied =
      errName === 'NotAllowedError' ||
      errName === 'PermissionDeniedError' ||
      errName === 'SecurityError';
    const state: MicPermissionState = isDenied ? 'denied' : 'prompt';
    broadcastMicPermissionChange(state);

    return {
      authorized: false,
      state,
      error: isDenied
        ? 'Permiso de micrófono denegado. Haz clic en el icono de candado/micrófono en la barra de dirección del navegador y selecciona "Permitir".'
        : 'No se detectó un micrófono disponible localmente o está siendo usado por otra aplicación.'
    };
  }
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export async function transcribeAudioBlobViaServer(
  blob: Blob,
  mode: 'command' | 'dictation' = 'dictation'
): Promise<string> {
  if (!blob || blob.size < 400) return '';
  try {
    const audioBase64 = await blobToBase64(blob);
    if (!audioBase64) return '';

    const response = await fetch('/api/gemini/transcribe-audio', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioBase64,
        mimeType: blob.type || 'audio/webm',
        mode
      })
    });

    if (!response.ok) return '';
    const data = await response.json();
    if (data && data.success && typeof data.transcript === 'string') {
      return data.transcript.trim();
    }
    return '';
  } catch (err) {
    console.warn('Error transcribing audio blob:', err);
    return '';
  }
}

export interface LocalMediaRecorderSession {
  stopAndTranscribe: () => Promise<string>;
  cancel: () => void;
}

/**
 * Starts a background local MediaRecorder on the user's microphone so that if native
 * SpeechRecognition is unavailable or fails to emit results in an iframe/browser,
 * we still capture and transcribe the user's spoken audio reliably.
 */
export async function startLocalMediaRecorderFallback(
  mode: 'command' | 'dictation' = 'dictation'
): Promise<LocalMediaRecorderSession | null> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    return null;
  }
  if (typeof window === 'undefined' || typeof (window as any).MediaRecorder === 'undefined') {
    return null;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      }
    });

    const mimeCandidates = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/mp4',
      'audio/ogg;codecs=opus'
    ];
    let selectedMime = '';
    for (const candidate of mimeCandidates) {
      if ((window as any).MediaRecorder.isTypeSupported?.(candidate)) {
        selectedMime = candidate;
        break;
      }
    }

    const recorder: MediaRecorder = selectedMime
      ? new MediaRecorder(stream, { mimeType: selectedMime })
      : new MediaRecorder(stream);

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (e: BlobEvent) => {
      if (e.data && e.data.size > 0) {
        chunks.push(e.data);
      }
    };

    recorder.start(250);

    const cleanupStream = () => {
      try {
        stream.getTracks().forEach(t => t.stop());
      } catch {}
    };

    return {
      stopAndTranscribe: () =>
        new Promise<string>(resolve => {
          if (recorder.state === 'inactive') {
            cleanupStream();
            const blob = new Blob(chunks, { type: selectedMime || 'audio/webm' });
            transcribeAudioBlobViaServer(blob, mode).then(resolve).catch(() => resolve(''));
            return;
          }

          recorder.onstop = async () => {
            cleanupStream();
            const blob = new Blob(chunks, { type: selectedMime || recorder.mimeType || 'audio/webm' });
            const text = await transcribeAudioBlobViaServer(blob, mode);
            resolve(text);
          };

          try {
            recorder.stop();
          } catch {
            cleanupStream();
            resolve('');
          }
        }),
      cancel: () => {
        try {
          if (recorder.state !== 'inactive') {
            recorder.onstop = null;
            recorder.stop();
          }
        } catch {}
        cleanupStream();
      }
    };
  } catch {
    return null;
  }
}
