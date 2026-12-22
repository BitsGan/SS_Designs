import React, { useState, useEffect, useRef } from 'react';
import { Mic, MicOff, Volume2, Sparkles, X, CheckCircle2 } from 'lucide-react';
import { sound } from '../utils/audio';
import { auth } from '../firebase';
import { recordingToWavBase64 } from '../utils/wavEncoder';
import { AppMode, RoomType, ToolType } from '../types';

interface VoiceControlProps {
  isActive: boolean;
  onToggle: () => void;
  onExecuteVoiceCommand: (cmd: {
    action: string;
    roomType?: RoomType;
    tool?: ToolType;
    mode?: AppMode;
    prompt?: string;
  }) => void;
}

// Plain-language causes for SpeechRecognition error codes
const SPEECH_ERRORS: Record<string, string> = {
  'not-allowed': 'Microphone permission is blocked. Allow it from the address bar.',
  'service-not-allowed': 'This browser does not allow its speech service.',
  'audio-capture': 'No microphone was found.',
  network: 'Cannot reach the speech service. Some browsers (such as Brave) do not support it.',
  'no-speech': 'No speech heard. Check that the right microphone is selected.',
  'language-not-supported': 'The language en-US is not supported here.',
  aborted: 'Listening was interrupted.',
};

const MAX_RECORDING_MS = 6000;

// Errors meaning the browser's own recognition cannot work, so record instead
const UNSUPPORTED_ERRORS = ['network', 'service-not-allowed', 'language-not-supported'];

export const VoiceControl: React.FC<VoiceControlProps> = ({
  isActive,
  onToggle,
  onExecuteVoiceCommand,
}) => {
  const [transcript, setTranscript] = useState<string>('');
  const [lastActionFeedback, setLastActionFeedback] = useState<string | null>(null);
  const [isListening, setIsListening] = useState<boolean>(false);
  const recognitionRef = useRef<any>(null);
  // Brave exposes the speech API but it returns no results, so start in record mode there
  const [useRecorder, setUseRecorder] = useState<boolean>(
    () =>
      Boolean((navigator as any).brave) ||
      !((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition)
  );
  const [recordState, setRecordState] = useState<'idle' | 'recording' | 'sending'>('idle');
  const recorderRef = useRef<MediaRecorder | null>(null);
  const closedRef = useRef(false);
  // Always call the latest handler, not the one from the render that started listening
  const commandHandlerRef = useRef(onExecuteVoiceCommand);
  commandHandlerRef.current = onExecuteVoiceCommand;
  const [debugLog, setDebugLog] = useState<string[]>([]);

  // Show each step on screen and in the console (last 6 lines)
  const debug = (message: string) => {
    const line = `${new Date().toLocaleTimeString()} ${message}`;
    console.log('[voice]', line);
    setDebugLog((prev) => [...prev.slice(-5), line]);
  };

  useEffect(() => {
    // Check Speech Recognition browser support
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!isActive || useRecorder) return;

    debug(
      `secure page: ${window.isSecureContext}, speech API: ${Boolean(SpeechRecognition)}, ` +
        `Brave: ${Boolean((navigator as any).brave)}, online: ${navigator.onLine}`
    );
    navigator.permissions
      ?.query({ name: 'microphone' as PermissionName })
      .then((p) => debug(`microphone permission: ${p.state}`))
      .catch(() => debug('microphone permission: unknown'));

    if (!SpeechRecognition) {
      setUseRecorder(true);
      return;
    }

    // Set when the banner closes or a fatal error occurs, so onend does not restart
    let stopped = false;

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';

    recognition.onstart = () => {
      setIsListening(true);
      debug('recognition started');
    };
    recognition.onaudiostart = () => debug('microphone is capturing audio');
    recognition.onspeechstart = () => debug('speech detected');

    recognition.onend = () => {
      if (stopped) {
        setIsListening(false);
        return;
      }
      try {
        recognition.start();
      } catch (e: any) {
        setIsListening(false);
        debug(`restart failed: ${e?.message || e}`);
      }
    };

    recognition.onerror = (event: any) => {
      console.warn('Speech recognition error:', event.error);
      debug(`ERROR ${event.error}: ${SPEECH_ERRORS[event.error] || event.message || 'unknown cause'}`);
      // Silence and interruptions can be retried; other errors would just repeat
      if (event.error !== 'no-speech' && event.error !== 'aborted') {
        stopped = true;
        setIsListening(false);
        if (UNSUPPORTED_ERRORS.includes(event.error)) {
          debug('switching to tap-to-speak');
          setUseRecorder(true);
        }
      }
    };

    recognition.onresult = (event: any) => {
      const current = event.resultIndex;
      const text = event.results[current][0].transcript.toLowerCase().trim();
      setTranscript(text);
      if (event.results[current].isFinal) debug(`heard: "${text}"`);

      if (event.results[current].isFinal) {
        processCommand(text);
      }
    };

    recognitionRef.current = recognition;

    try {
      recognition.start();
      sound.playSuccess();
    } catch (e: any) {
      debug(`start failed: ${e?.message || e}`);
    }

    return () => {
      stopped = true;
      try {
        recognition.stop();
      } catch (e) {
        // ignore
      }
    };
  }, [isActive, useRecorder]);

  // Release the microphone if the banner closes during a recording
  useEffect(() => {
    closedRef.current = false;
    return () => {
      closedRef.current = true;
      if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
    };
  }, []);

  const transcribe = async (recording: Blob) => {
    setRecordState('sending');
    try {
      const audio = await recordingToWavBase64(recording);
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/ai/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ audio }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `request failed (${res.status})`);
      if (closedRef.current) return;

      const text = String(data.text || '').toLowerCase().trim();
      setTranscript(text);
      debug(text ? `heard: "${text}"` : 'no speech heard');
      if (text) processCommand(text);
    } catch (e: any) {
      debug(`ERROR ${e?.message || e}`);
    } finally {
      setRecordState('idle');
    }
  };

  const toggleRecording = async () => {
    if (recordState === 'recording') {
      recorderRef.current?.stop();
      return;
    }
    if (!auth.currentUser) {
      debug('ERROR Please sign in to use voice commands in this browser.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      debug('ERROR this browser cannot record audio.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (closedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      const timer = window.setTimeout(() => {
        if (recorder.state === 'recording') recorder.stop();
      }, MAX_RECORDING_MS);
      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.onstop = () => {
        window.clearTimeout(timer);
        stream.getTracks().forEach((t) => t.stop());
        if (!closedRef.current) transcribe(new Blob(chunks, { type: recorder.mimeType }));
      };
      recorderRef.current = recorder;
      recorder.start();
      setTranscript('');
      setRecordState('recording');
      debug('recording');
    } catch (e: any) {
      debug(`ERROR microphone: ${e?.name || e}`);
    }
  };

  const processCommand = (phrase: string) => {
    let feedback = '';

    if (phrase.includes('bedroom')) {
      commandHandlerRef.current({ action: 'addRoom', roomType: 'bedroom' });
      feedback = 'Drafting Bedroom';
    } else if (phrase.includes('living room') || phrase.includes('living')) {
      commandHandlerRef.current({ action: 'addRoom', roomType: 'living' });
      feedback = 'Drafting Living Room';
    } else if (phrase.includes('kitchen')) {
      commandHandlerRef.current({ action: 'addRoom', roomType: 'kitchen' });
      feedback = 'Drafting Kitchen';
    } else if (phrase.includes('bathroom') || phrase.includes('bath')) {
      commandHandlerRef.current({ action: 'addRoom', roomType: 'bathroom' });
      feedback = 'Drafting Bathroom';
    } else if (phrase.includes('pool') || phrase.includes('swimming')) {
      commandHandlerRef.current({ action: 'addRoom', roomType: 'pool' });
      feedback = 'Adding Swimming Pool';
    } else if (phrase.includes('garage') || phrase.includes('parking')) {
      commandHandlerRef.current({ action: 'addRoom', roomType: 'garage' });
      feedback = 'Drafting Garage';
    } else if (phrase.includes('3d') || phrase.includes('hologram')) {
      commandHandlerRef.current({ action: 'setMode', mode: '3d' });
      feedback = 'Switched to 3D Holographic View';
    } else if (phrase.includes('walkthrough') || phrase.includes('walk')) {
      commandHandlerRef.current({ action: 'startWalkthrough' });
      feedback = 'Initiating First-Person Walkthrough';
    } else if (phrase.includes('blueprint') || phrase.includes('2d')) {
      commandHandlerRef.current({ action: 'setMode', mode: 'blueprint' });
      feedback = 'Switched to 2D Blueprint View';
    } else if (phrase.includes('realistic')) {
      commandHandlerRef.current({ action: 'setMode', mode: 'realistic' });
      feedback = 'Switched to Realistic Render View';
    } else if (phrase.includes('door')) {
      commandHandlerRef.current({ action: 'setTool', tool: 'door' });
      feedback = 'Selected Door Tool';
    } else if (phrase.includes('window')) {
      commandHandlerRef.current({ action: 'setTool', tool: 'window' });
      feedback = 'Selected Window Tool';
    } else if (phrase.includes('wall')) {
      commandHandlerRef.current({ action: 'setTool', tool: 'wall' });
      feedback = 'Selected Wall Tool';
    } else if (phrase.includes('undo')) {
      commandHandlerRef.current({ action: 'undo' });
      feedback = 'Undid Last Action';
    } else if (phrase.includes('clear')) {
      commandHandlerRef.current({ action: 'clear' });
      feedback = 'Canvas Cleared';
    } else if (phrase.includes('analyze') || phrase.includes('audit')) {
      commandHandlerRef.current({ action: 'openAnalysis' });
      feedback = 'Opening Architectural Audit';
    } else if (phrase.includes('cost') || phrase.includes('estimate') || phrase.includes('boq')) {
      commandHandlerRef.current({ action: 'openBOQ' });
      feedback = 'Opening BOQ & Cost Estimation';
    } else if (phrase.includes('furnish') || phrase.includes('furniture')) {
      commandHandlerRef.current({ action: 'autoFurnish' });
      feedback = 'Smart Auto-Furnishing Floor Plan';
    } else if (phrase.includes('generate') || phrase.includes('villa') || phrase.includes('create house')) {
      commandHandlerRef.current({ action: 'openGenerator', prompt: phrase });
      feedback = 'Opening AI Generative Floorplan Engine';
    }

    if (feedback) {
      sound.playSuccess();
      setLastActionFeedback(`🎙 Command: "${feedback}"`);
      setTimeout(() => setLastActionFeedback(null), 3500);
    }
  };

  if (!isActive) return null;

  return (
    <div className="fixed top-16 left-1/2 -translate-x-1/2 z-40 flex flex-col items-center gap-2 animate-in fade-in slide-in-from-top-3 select-none">
      <div className="flex items-center gap-3 px-4 py-2 bg-[#0a0f1d]/95 border border-purple-500/50 rounded-2xl shadow-2xl backdrop-blur-xl">
        <div className="relative flex items-center justify-center">
          <div className="w-7 h-7 rounded-full bg-purple-600/30 border border-purple-400 flex items-center justify-center text-purple-300">
            <Mic className="w-4 h-4 animate-pulse" />
          </div>
          <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-emerald-400 rounded-full animate-ping" />
        </div>

        <div className="flex flex-col">
          <div className="flex items-center gap-2">
            <span className="text-xs font-dm-mono font-bold text-purple-300 uppercase tracking-wider">
              Voice Architecture Assistant
            </span>
            <span className="text-[9px] font-dm-mono px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/30">
              {useRecorder
                ? { idle: 'Tap to speak', recording: 'Recording', sending: 'Processing' }[recordState]
                : isListening
                  ? 'Live Listening'
                  : 'Not Listening'}
            </span>
          </div>
          <div className="text-[11px] font-dm-sans text-slate-300 max-w-xs truncate">
            {transcript ? `"${transcript}"` : 'Say "Add living room", "Switch to 3D", "Auto furnish"...'}
          </div>
        </div>

        {useRecorder && (
          <button
            type="button"
            onClick={toggleRecording}
            disabled={recordState === 'sending'}
            className="px-2 py-1 rounded-md bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-[11px] font-dm-mono cursor-pointer"
          >
            {recordState === 'recording' ? 'Stop' : 'Speak'}
          </button>
        )}

        <button
          onClick={onToggle}
          className="p-1 rounded-md text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer ml-1"
          title="Deactivate Voice Control"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {debugLog.length > 0 && (
        <div className="max-w-md px-3 py-2 bg-[#0a0f1d]/95 border border-slate-700 rounded-xl text-[10px] font-dm-mono text-slate-300 shadow-xl select-text">
          {debugLog.map((line, i) => (
            <div key={i} className={/ERROR|STOPPED|failed/.test(line) ? 'text-red-300' : ''}>
              {line}
            </div>
          ))}
        </div>
      )}

      {lastActionFeedback && (
        <div className="px-3 py-1.5 bg-gradient-to-r from-purple-950 to-slate-900 border border-purple-500/40 rounded-xl text-[11px] font-dm-mono text-purple-200 shadow-xl flex items-center gap-1.5 animate-in fade-in">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>{lastActionFeedback}</span>
        </div>
      )}
    </div>
  );
};
