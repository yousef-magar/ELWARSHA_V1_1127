"use client";
import { Mic, Sparkles, Square } from "lucide-react";
import { motion } from "motion/react";
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/form";
import { api, ApiError } from "@/lib/api";
import type { VoiceAction, VoiceDraft } from "@/lib/drafts";

interface Recognition {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
}
type Support = "ok" | "insecure" | "unsupported";
const ctor = () => { const w = window as unknown as Record<string, (new () => Recognition) | undefined>; return w.SpeechRecognition ?? w.webkitSpeechRecognition; };
const support = (): Support => (!window.isSecureContext ? "insecure" : ctor() ? "ok" : "unsupported");
const SPEECH_ERRORS: Record<string, string> = {
  "not-allowed": "المتصفح يمنع استخدام الميكروفون. اسمح به من إعدادات الموقع، أو اكتب النص.",
  "service-not-allowed": "المتصفح يمنع خدمة التعرّف على الصوت. اكتب النص بدلًا من ذلك.",
  "audio-capture": "لا يوجد ميكروفون متصل بالجهاز.",
  network: "يحتاج التعرّف على الصوت إلى الإنترنت. اكتب النص بدلًا من ذلك.",
  "language-not-supported": "لا يدعم المتصفح التعرّف على العربية المصرية. اكتب النص بدلًا من ذلك.",
};

/** Speech to text in the browser. It only fills the text box; nothing is interpreted or saved here. */
function useSpeech(onText: (t: string) => void) {
  const state = useSyncExternalStore(() => () => {}, support, () => "ok" as Support);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState("");
  const rec = useRef<Recognition | null>(null);
  useEffect(() => () => rec.current?.abort(), []);
  const stop = useCallback(() => rec.current?.stop(), []);
  const start = () => {
    const C = ctor();
    if (!C) return;
    const r = new C();
    r.lang = "ar-EG"; r.continuous = true; r.interimResults = true;
    r.onresult = (e) => {
      let live = "";
      for (let i = e.resultIndex; i < e.results.length; i++) { const x = e.results[i]; if (x.isFinal) onText(x[0].transcript.trim()); else live += x[0].transcript; }
      setInterim(live);
    };
    r.onerror = (e) => { if (e.error !== "no-speech" && e.error !== "aborted") setError(SPEECH_ERRORS[e.error] ?? "توقّف التعرّف على الصوت. حاول مرة أخرى أو اكتب النص."); };
    r.onend = () => { setListening(false); setInterim(""); rec.current = null; };
    setError("");
    try { r.start(); rec.current = r; setListening(true); } catch { setError("الميكروفون مشغول. حاول مرة أخرى."); }
  };
  return { state, listening, interim, error, start, stop };
}

export function VoiceInput({ onDraft, examples, hint }: { onDraft: (d: VoiceDraft) => void; examples: string[]; hint?: string }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const speech = useSpeech(useCallback((t: string) => setText((old) => (old ? `${old} ${t}` : t)), []));
  const id = useId();

  const understand = async () => {
    speech.stop();
    setBusy(true); setProblem("");
    try {
      const d = await api<VoiceDraft>("POST", "/api/ai/voice", { transcript: text });
      if (d.actions.length) onDraft(d);
      else setProblem("لم يُفهم المطلوب. عدّل النص أو جرّب صيغة مشابهة للأمثلة.");
    } catch (e) { setProblem(e instanceof ApiError ? e.message : "حدث خطأ"); }
    finally { setBusy(false); }
  };

  return (
    <div>
      <div className="flex items-start gap-3">
        <div className="relative">
          {speech.listening && <motion.span className="absolute inset-0 rounded-full bg-amber/40" animate={{ scale: [1, 1.5], opacity: [0.6, 0] }} transition={{ duration: 1.3, repeat: Infinity }} />}
          <button type="button" disabled={speech.state !== "ok"} onClick={speech.listening ? speech.stop : speech.start} aria-pressed={speech.listening} aria-label={speech.listening ? "إيقاف التسجيل" : "بدء التحدث"}
            className="relative grid size-14 place-items-center rounded-full bg-amber text-amber-ink transition active:scale-95 disabled:bg-raised disabled:text-faint">
            {speech.listening ? <Square className="size-5 fill-current" /> : <Mic className="size-6" />}
          </button>
        </div>
        <div className="min-w-0 flex-1">
          <label htmlFor={id} className="sr-only">النص</label>
          <Textarea id={id} value={text} onChange={(e) => { setText(e.target.value); setProblem(""); }} placeholder="تحدّث أو اكتب هنا، ويمكنك تعديل النص قبل تحليله" onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && text.trim()) { e.preventDefault(); void understand(); } }} />
          <p aria-live="polite" className="min-h-6 text-sm text-faint">{speech.listening ? speech.interim || "جارٍ الاستماع..." : ""}</p>
        </div>
      </div>
      {(speech.error || speech.state !== "ok") && (
        <p className="mb-3 text-sm text-warn">{speech.error || (speech.state === "insecure" ? "يحتاج الميكروفون إلى اتصال آمن (HTTPS). اكتب النص، أو استخدم ميكروفون لوحة المفاتيح." : "لا يدعم هذا المتصفح التعرّف على الصوت. استخدم Chrome أو Edge، أو اكتب النص.")}</p>
      )}
      {problem && <p role="alert" className="mb-3 text-sm text-bad">{problem}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-faint">{hint ?? "لا يُحفظ شيء قبل أن تراجعه وتؤكده."}</p>
        <Button variant="primary" onClick={understand} loading={busy} disabled={!text.trim()}>{!busy && <Sparkles className="size-4" aria-hidden />} تحليل النص</Button>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {examples.map((x) => <button key={x} type="button" onClick={() => setText(x)} className="rounded-full border border-line-strong px-3 py-1.5 text-start text-sm text-muted transition hover:bg-hover hover:text-ink">{x}</button>)}
      </div>
    </div>
  );
}

/** Voice beside a normal form. It fills the same boxes typing does; the form's own save button is the confirmation. */
export function VoiceFill({ examples, onActions }: { examples: string[]; onActions: (a: VoiceAction[]) => number }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  return (
    <div className="mb-5">
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" onClick={() => setOpen((o) => !o)} aria-expanded={open}><Mic className="size-4 text-amber" aria-hidden /> {open ? "المتابعة بالكتابة" : "التعبئة بالصوت"}</Button>
        <p aria-live="polite" className="text-sm text-muted">{note}</p>
      </div>
      {open && (
        <div className="page-enter mt-3 rounded-xl border border-line-strong bg-bg p-4">
          <VoiceInput examples={examples} hint="يملأ كلامك الخانات أدناه، ثم تراجعها وتحفظها." onDraft={(d) => {
            const n = onActions(d.actions);
            setNote(n ? "مُلئت الخانات. راجعها ثم احفظ." : "هذا الكلام لا يخص هذه الشاشة.");
            if (n) setOpen(false);
          }} />
        </div>
      )}
    </div>
  );
}
