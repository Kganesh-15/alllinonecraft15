import { useEffect, useRef, useState } from "react";
import { Bot, LoaderCircle, Send, Sparkles, Volume2, VolumeX, X } from "lucide-react";
import { chatAI } from "../services/openai";
import { isSpeechSupported, speakText, stopSpeaking } from "../services/speech";
import VoiceInputButton from "./VoiceInputButton";

const POSITION_KEY = "plotcraft_muse_position";
const VOICE_KEY = "plotcraft_muse_voice_replies";
const GREETING = "Hi, I’m Muse. Ask me about PlotCraft, a tool, or how to get started.";

const readPosition = () => {
  if (typeof window === "undefined") return { right: 24, bottom: 24 };
  try {
    const saved = JSON.parse(localStorage.getItem(POSITION_KEY) || "null");
    if (saved && Number.isFinite(saved.right) && Number.isFinite(saved.bottom)) {
      return clampPosition(saved);
    }
  } catch {
    // Use the default position when stored preferences are unavailable.
  }
  return { right: 24, bottom: 24 };
};

const resolveCreationTool = (prompt) => {
  const text = prompt.toLowerCase();
  if (/\b(video|movie|film|reel|animation|vfx|clip|motion)\b/.test(text)) return "AI Video Generator";
  if (/\b(song|music|lyrics|audio|melody|soundtrack)\b/.test(text)) return "AI Chat";
  if (/\b(edit|crop|resize|retouch|document|pdf|spreadsheet|file)\b/.test(text)) return "Files Editor";
  if (/\b(image|photo|picture|illustration|logo|thumbnail|poster|artwork|draw|painting)\b/.test(text)) return "AI Image Generator";
  if (/\b(story|stories|horror|romance|fantasy|novel|tale)\b|కథ|హారర్|[\u0c00-\u0c7f]/.test(text)) return "Story & Writing";
  return "AI Chat";
};

const clampPosition = ({ right, bottom }) => ({
  right: Math.max(12, Math.min(right, window.innerWidth - 68)),
  bottom: Math.max(12, Math.min(bottom, window.innerHeight - 68)),
});

export default function PlotCraftMuse({ open, onOpenChange, pageContext, onCreate }) {
  const [position, setPosition] = useState(readPosition);
  const [messages, setMessages] = useState([{ role: "assistant", content: GREETING }]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [speaking, setSpeaking] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(() => {
    try {
      return localStorage.getItem(VOICE_KEY) !== "false";
    } catch {
      return true;
    }
  });
  const dragRef = useRef(null);
  const suppressClickRef = useRef(false);
  const chatRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    const resize = () => setPosition((current) => clampPosition(current));
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(POSITION_KEY, JSON.stringify(position));
    } catch {
      // The widget remains draggable for this session if storage is unavailable.
    }
  }, [position]);

  useEffect(() => {
    try {
      localStorage.setItem(VOICE_KEY, String(speakReplies));
    } catch {
      // Voice preference is optional.
    }
  }, [speakReplies]);

  useEffect(() => {
    if (!open) return undefined;
    inputRef.current?.focus();
    const onKeyDown = (event) => {
      if (event.key === "Escape") onOpenChange(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (chatRef.current) chatRef.current.scrollTop = chatRef.current.scrollHeight;
  }, [messages, busy, open]);

  useEffect(() => () => stopSpeaking(), []);

  const sendMessage = async (value) => {
    const content = String(value || "").trim();
    if (!content || busy) return;

    const nextMessages = [...messages, { role: "user", content }];
    setMessages(nextMessages);
    setDraft("");
    setError("");
    setBusy(true);

    try {
      const reply = await chatAI({
        assistant: "muse",
        pageContext,
        messages: nextMessages.slice(-10),
      });
      setMessages((current) => [...current, { role: "assistant", content: reply }]);
      if (speakReplies && isSpeechSupported()) {
        await speakText(reply, {
          onStart: () => setSpeaking(true),
          onEnd: () => setSpeaking(false),
          onMissingVoice: () => setError("This device doesn’t have a speech voice for part of the reply."),
        });
      }
    } catch (requestError) {
      setError(requestError.message || "Muse couldn’t answer just now. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    sendMessage(draft);
  };

  const handlePointerDown = (event) => {
    if (event.button !== 0) return;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      right: position.right,
      bottom: position.bottom,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    drag.moved = true;
    setPosition(clampPosition({ right: drag.right - dx, bottom: drag.bottom - dy }));
  };

  const handlePointerUp = (event) => {
    if (dragRef.current?.pointerId === event.pointerId) {
      suppressClickRef.current = dragRef.current.moved;
      dragRef.current = null;
    }
  };

  const handleLauncherClick = () => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    onOpenChange(!open);
  };

  const launcherRight = Math.min(position.right, Math.max(12, window.innerWidth - 360));
  const panelBottom = Math.min(position.bottom + 76, Math.max(12, window.innerHeight - 520));

  return (
    <>
      {open && (
        <section
          role="dialog"
          aria-label="PlotCraft Muse assistant"
          className="fixed z-[110] flex w-[min(24rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-3xl border border-violet-300/20 bg-slate-950/95 text-slate-100 shadow-2xl shadow-violet-950/40 backdrop-blur-2xl"
          style={{ right: launcherRight, bottom: panelBottom, maxHeight: "min(34rem, calc(100dvh - 2rem))" }}
        >
          <header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-violet-500 to-cyan-400 text-white shadow-lg shadow-violet-500/25">
                <Bot className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="font-bold">PlotCraft Muse</p>
                <p className="truncate text-[11px] text-slate-400">{pageContext || "PlotCraft guide"}</p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  const next = !speakReplies;
                  if (!next) {
                    stopSpeaking();
                    setSpeaking(false);
                  }
                  setSpeakReplies(next);
                }}
                aria-label={speakReplies ? "Turn voice replies off" : "Turn voice replies on"}
                aria-pressed={speakReplies}
                title={isSpeechSupported() ? "Toggle spoken replies" : "Speech is not supported in this browser"}
                className="rounded-xl p-2 text-slate-300 transition hover:bg-white/10 disabled:opacity-40"
                disabled={!isSpeechSupported()}
              >
                {speakReplies ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>
              {speaking && (
                <button
                  type="button"
                  onClick={() => {
                    stopSpeaking();
                    setSpeaking(false);
                  }}
                  className="rounded-xl px-2 py-1 text-[11px] font-semibold text-violet-200 hover:bg-white/10"
                >
                  Stop
                </button>
              )}
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                aria-label="Close PlotCraft Muse"
                className="rounded-xl p-2 text-slate-300 transition hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </header>

          <div ref={chatRef} className="min-h-36 flex-1 space-y-3 overflow-y-auto px-4 py-4">
            {messages.map((message, index) => (
              <div
                key={`${index}-${message.role}`}
                className={`max-w-[90%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                  message.role === "user"
                    ? "ml-auto rounded-br-md bg-violet-600 text-white"
                    : "rounded-bl-md border border-white/10 bg-white/[0.06] text-slate-100"
                }`}
              >
                {message.content}
              </div>
            ))}
            {busy && (
              <p role="status" className="flex items-center gap-2 text-xs text-violet-200">
                <LoaderCircle className="h-4 w-4 animate-spin" /> Muse is thinking…
              </p>
            )}
            {error && <p role="alert" className="rounded-xl bg-red-500/10 px-3 py-2 text-xs text-red-200">{error}</p>}
          </div>

          <form onSubmit={handleSubmit} className="border-t border-white/10 p-3">
            <label htmlFor="plotcraft-muse-input" className="sr-only">Ask PlotCraft Muse</label>
            <textarea
              ref={inputRef}
              id="plotcraft-muse-input"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  handleSubmit(event);
                }
              }}
              rows={2}
              maxLength={2000}
              placeholder="Ask about this page or any PlotCraft tool…"
              className="w-full resize-none rounded-2xl border border-white/10 bg-white/[0.06] px-3.5 py-3 text-sm text-white outline-none placeholder:text-slate-500 focus:border-violet-400/60"
            />
            <div className="mt-2 flex items-center justify-between gap-2">
              <VoiceInputButton
                compact
                className="text-slate-300"
                onTranscript={(transcript) => sendMessage(transcript)}
              />
              <button
                type="submit"
                disabled={!draft.trim() || busy}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 px-4 py-2.5 text-xs font-bold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {busy ? "Sending…" : "Send"} <Send className="h-3.5 w-3.5" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => onCreate?.(resolveCreationTool(draft), draft.trim(), speakReplies)}
              disabled={!draft.trim() || busy}
              className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-violet-300/20 px-3 py-2 text-xs font-semibold text-violet-200 transition hover:bg-violet-400/10 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Create in {draft.trim() ? resolveCreationTool(draft) : "a PlotCraft tool"}
            </button>
            <p className="mt-2 text-[10px] text-slate-500">
              Mic is used only when you tap Speak. Voice replies can be muted above.
            </p>
          </form>
        </section>
      )}

      <button
        type="button"
        aria-label={open ? "Close PlotCraft Muse" : "Open PlotCraft Muse"}
        aria-expanded={open}
        title="Drag to move · Click to open PlotCraft Muse"
        onClick={handleLauncherClick}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="fixed z-[111] grid h-14 w-14 touch-none place-items-center rounded-2xl border border-white/30 bg-gradient-to-br from-violet-600 via-fuchsia-500 to-cyan-400 text-white shadow-xl shadow-violet-700/35 transition-transform hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-violet-300/50"
        style={{ right: position.right, bottom: position.bottom }}
      >
        {open ? <X className="h-6 w-6" /> : <Bot className="h-6 w-6" />}
        {!open && <Sparkles className="absolute -right-1 -top-1 h-4 w-4 rounded-full bg-slate-950 p-0.5 text-cyan-200" />}
      </button>
    </>
  );
}
