import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Bot,
  Send,
  Plus,
  Trash2,
  Copy,
  Check,
  RefreshCw,
  BookOpen,
  Upload,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Sparkles,
  Database,
  FileText,
  Cpu,
  AlertCircle,
  Loader2,
  MessageSquare,
  X,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Square,
} from 'lucide-react';
import { api } from '../../services/api';
import {
  createSpeechRecognition,
  isSpeechRecognitionSupported,
  speakText,
  stopSpeaking,
} from '../../utils/voiceAssistant';

interface Citation {
  source_type: string;
  label: string;
}

interface ToolCallLog {
  name: string;
  args?: Record<string, any>;
  source_type?: string;
  has_error?: boolean;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: Citation[];
  tool_calls?: ToolCallLog[];
  model_name?: string;
  error_message?: string | null;
  created_at?: string;
}

interface ActionProposal {
  id: string;
  action_type: string;
  title: string;
  description: string;
  payload?: Record<string, any>;
  status: 'pending_approval' | 'executed' | 'rejected' | string;
  approved_by?: string | null;
  execution_result?: Record<string, any> | null;
}

interface ConversationSummary {
  id: string;
  title: string;
  updated_at?: string;
  message_count: number;
}

interface DocItem {
  id: string;
  title: string;
  filename: string;
  doc_type: string;
  chunk_count: number;
  is_system_doc: boolean;
}

const QUICK_SUGGESTIONS = [
  'Analyse inventory discrepancies',
  'Find misplaced items',
  'Check RFID reader performance',
  'Analyse BLE telemetry',
  'Investigate gateway errors',
  'Generate warehouse reports',
];

const renderInline = (line: string): React.ReactNode[] => {
  const tokens = line.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**')) {
      return <strong key={i} className="font-semibold text-slate-900">{tok.slice(2, -2)}</strong>;
    }
    if (tok.startsWith('*') && tok.endsWith('*')) {
      return <em key={i} className="italic text-slate-700">{tok.slice(1, -1)}</em>;
    }
    if (tok.startsWith('`') && tok.endsWith('`')) {
      return (
        <code key={i} className="px-1.5 py-0.5 rounded bg-slate-100 text-blue-900 font-mono text-[12px]">
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={i}>{tok}</React.Fragment>;
  });
};

const MarkdownBody: React.FC<{ text: string }> = ({ text }) => {
  const lines = (text || '').split('\n');
  return (
    <div className="space-y-1.5 text-sm leading-relaxed text-slate-800">
      {lines.map((raw, idx) => {
        const line = raw.trimEnd();
        if (!line.trim()) return <div key={idx} className="h-1.5" />;
        if (line.startsWith('### ')) {
          return <h4 key={idx} className="text-sm font-bold text-[#0f294a] pt-1">{renderInline(line.slice(4))}</h4>;
        }
        if (line.startsWith('## ')) {
          return <h3 key={idx} className="text-base font-bold text-[#0f294a] pt-1.5">{renderInline(line.slice(3))}</h3>;
        }
        if (line.startsWith('# ')) {
          return <h2 key={idx} className="text-lg font-bold text-[#0f294a] pt-1.5">{renderInline(line.slice(2))}</h2>;
        }
        if (line.startsWith('> ')) {
          return (
            <blockquote key={idx} className="border-l-4 border-blue-600 bg-blue-50/70 px-3 py-2 rounded-r-lg text-xs text-slate-700">
              {renderInline(line.slice(2))}
            </blockquote>
          );
        }
        const numbered = line.match(/^\s*(\d+\.)\s+(.*)$/);
        if (numbered) {
          return (
            <div key={idx} className="pl-1 flex items-start gap-2">
              <span className="font-semibold text-blue-700 shrink-0">{numbered[1]}</span>
              <span>{renderInline(numbered[2])}</span>
            </div>
          );
        }
        const bullet = line.match(/^\s*[-•*]\s+(.*)$/);
        if (bullet) {
          return (
            <div key={idx} className="pl-2 flex items-start gap-2">
              <span className="text-blue-600 font-bold mt-0.5">•</span>
              <span>{renderInline(bullet[1])}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInline(line)}</p>;
      })}
    </div>
  );
};

export const AIWarehouseAssistantTab: React.FC = () => {
  const [status, setStatus] = useState<{ gemini_configured: boolean; model: string; indexed_documents: number } | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [proposals, setProposals] = useState<ActionProposal[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamStatus, setStreamStatus] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [showDocsModal, setShowDocsModal] = useState(false);
  const [docs, setDocs] = useState<DocItem[]>([]);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [voiceMode, setVoiceMode] = useState(false);
  const [isListening, setIsListening] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeConvIdRef = useRef<string | null>(null);
  activeConvIdRef.current = activeConvId;
  const skipLoadConvRef = useRef<string | null>(null);
  const streamingRef = useRef<boolean>(false);
  streamingRef.current = streaming;
  const abortControllerRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<any>(null);
  const micSilenceTimerRef = useRef<number | null>(null);
  const micTranscriptRef = useRef<string>('');
  const spokenBufferRef = useRef<string>('');
  const voiceModeRef = useRef(voiceMode);
  voiceModeRef.current = voiceMode;

  const loadConversations = useCallback(async (selectFirstIfNone: boolean = true) => {
    try {
      const [st, convRes] = await Promise.all([
        api.getAssistantStatus(),
        api.listAssistantConversations(),
      ]);
      setStatus(st);
      const list = convRes.conversations || [];
      setConversations(list);
      if (selectFirstIfNone && list.length > 0 && !activeConvIdRef.current) {
        setActiveConvId(list[0].id);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to connect to AI Assistant.');
    }
  }, []);

  useEffect(() => {
    loadConversations(true);
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {}
      stopSpeaking();
    };
  }, [loadConversations]);

  useEffect(() => {
    if (!activeConvId) {
      setMessages([]);
      setProposals([]);
      return;
    }
    if (skipLoadConvRef.current === activeConvId || streamingRef.current) {
      skipLoadConvRef.current = null;
      return;
    }
    api.getAssistantConversation(activeConvId)
      .then((res) => {
        if (!streamingRef.current) {
          setMessages(res.messages || []);
          setProposals(res.proposals || []);
        }
      })
      .catch(() => {});
  }, [activeConvId]);

  useEffect(() => {
    const el = messagesContainerRef.current;
    if (!el || messages.length === 0) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distanceFromBottom < 140) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, streaming]);

  const sendPromptRef = useRef<(text: string) => void>(() => {});

  useEffect(() => {
    const handleVoicePrompt = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      const prompt = detail?.prompt;
      if (!prompt) return;
      if (detail?.speak) {
        setVoiceMode(true);
        voiceModeRef.current = true;
      }
      setInput(prompt);
      window.setTimeout(() => sendPromptRef.current(prompt), 120);
    };

    window.addEventListener('app:voice-assistant-prompt', handleVoicePrompt);

    try {
      const pendingRaw = sessionStorage.getItem('pending_voice_assistant_prompt');
      if (pendingRaw) {
        sessionStorage.removeItem('pending_voice_assistant_prompt');
        const pending = JSON.parse(pendingRaw);
        if (pending?.prompt && Date.now() - (pending.ts || 0) < 15000) {
          if (pending.speak) {
            setVoiceMode(true);
            voiceModeRef.current = true;
          }
          setInput(pending.prompt);
          window.setTimeout(() => sendPromptRef.current(pending.prompt), 200);
        }
      }
    } catch {}

    return () => {
      window.removeEventListener('app:voice-assistant-prompt', handleVoicePrompt);
    };
  }, []);

  const handleNewConversation = async () => {
    setErrorMsg(null);
    try {
      const created = await api.createAssistantConversation('New Warehouse Conversation');
      activeConvIdRef.current = created.id;
      setActiveConvId(created.id);
      setMessages([]);
      setProposals([]);
      setConversations((prev) => [
        { id: created.id, title: created.title, updated_at: created.updated_at, message_count: 0 },
        ...prev.filter((c) => c.id !== created.id),
      ]);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not create conversation.');
    }
  };

  const handleClearConversation = async (convId?: string) => {
    const targetId = convId || activeConvId;
    if (!targetId) return;
    setErrorMsg(null);
    try {
      await api.deleteAssistantConversation(targetId);
      const remaining = conversations.filter((c) => c.id !== targetId);
      setConversations(remaining);
      if (targetId === activeConvId) {
        const nextId = remaining.length > 0 ? remaining[0].id : null;
        activeConvIdRef.current = nextId;
        setActiveConvId(nextId);
        if (!nextId) {
          setMessages([]);
          setProposals([]);
        }
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to delete conversation.');
    }
  };

  const handleClearAllHistory = async () => {
    setErrorMsg(null);
    try {
      await api.deleteAllAssistantConversations();
      activeConvIdRef.current = null;
      setActiveConvId(null);
      setConversations([]);
      setMessages([]);
      setProposals([]);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to clear chat history.');
    }
  };

  const sendPrompt = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || streaming) return;

    setErrorMsg(null);
    setLastFailedPrompt(null);

    let convId = activeConvId;
    if (!convId) {
      try {
        const created = await api.createAssistantConversation(trimmed.slice(0, 72));
        convId = created.id;
        skipLoadConvRef.current = convId;
        activeConvIdRef.current = convId;
        setActiveConvId(convId);
        setConversations((prev) => [
          { id: created.id, title: created.title, updated_at: created.updated_at, message_count: 0 },
          ...prev.filter((c) => c.id !== created.id),
        ]);
      } catch (err: any) {
        setErrorMsg(err?.message || 'Failed to initialize conversation.');
        return;
      }
    }

    const tempUserId = `u-${Date.now()}`;
    const tempAssistantId = `a-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { id: tempUserId, role: 'user', content: trimmed },
      { id: tempAssistantId, role: 'assistant', content: '' },
    ]);
    setInput('');
    setStreaming(true);
    setStreamStatus('Connecting to AI Assistant...');
    spokenBufferRef.current = '';
    if (voiceModeRef.current) {
      stopSpeaking();
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      await api.streamAssistantMessage(convId!, trimmed, (ev) => {
        if (ev.type === 'status') {
          setStreamStatus(ev.message || 'Analyzing...');
        } else if (ev.type === 'tool_call') {
          setStreamStatus(`Querying ${ev.name}...`);
        } else if (ev.type === 'delta') {
          const deltaText = ev.text || '';
          if (voiceModeRef.current && deltaText) {
            spokenBufferRef.current += deltaText;
            const match = spokenBufferRef.current.match(/^([\s\S]*?[.!?]\s+)/);
            if (match) {
              speakText(match[1]);
              spokenBufferRef.current = spokenBufferRef.current.slice(match[1].length);
            }
          }
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAssistantId ? { ...m, content: (m.content || '') + deltaText } : m
            )
          );
        } else if (ev.type === 'done') {
          if (voiceModeRef.current && spokenBufferRef.current.trim()) {
            speakText(spokenBufferRef.current);
            spokenBufferRef.current = '';
          }
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAssistantId
                ? {
                    ...m,
                    id: ev.message_id || m.id,
                    model_name: ev.model_name,
                    citations: ev.citations || [],
                    tool_calls: ev.tool_calls || [],
                  }
                : m
            )
          );
          if (Array.isArray(ev.proposals) && ev.proposals.length > 0) {
            setProposals(ev.proposals);
          }
        }
      }, controller.signal);
      const convRes = await api.listAssistantConversations();
      setConversations(convRes.conversations || []);
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        stopSpeaking();
      } else {
        setErrorMsg(err?.message || 'Streaming failed. You can retry the last message.');
        setLastFailedPrompt(trimmed);
        setMessages((prev) => prev.filter((m) => m.id !== tempAssistantId));
      }
    } finally {
      abortControllerRef.current = null;
      setStreaming(false);
      setStreamStatus('');
    }
  };
  sendPromptRef.current = sendPrompt;

  const handleStopStreaming = () => {
    try {
      abortControllerRef.current?.abort();
    } catch {}
    stopSpeaking();
    setStreaming(false);
    setStreamStatus('');
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const toggleVoiceMic = () => {
    if (isListening) {
      if (micSilenceTimerRef.current) {
        window.clearTimeout(micSilenceTimerRef.current);
        micSilenceTimerRef.current = null;
      }
      try {
        recognitionRef.current?.stop();
      } catch {}
      const pending = micTranscriptRef.current.trim();
      micTranscriptRef.current = '';
      setIsListening(false);
      if (pending) {
        sendPrompt(pending);
      }
      return;
    }

    if (!isSpeechRecognitionSupported()) {
      setErrorMsg('Voice input is not supported in this browser. Please use Chrome or Edge.');
      return;
    }

    setVoiceMode(true);
    voiceModeRef.current = true;
    micTranscriptRef.current = '';
    const rec = createSpeechRecognition({ continuous: true, interimResults: true });
    if (!rec) return;
    recognitionRef.current = rec;

    rec.onstart = () => setIsListening(true);
    rec.onend = () => {
      setIsListening(false);
    };
    rec.onerror = () => setIsListening(false);
    rec.onresult = (event: any) => {
      let fullText = '';
      for (let i = 0; i < event.results.length; i++) {
        fullText += ` ${event.results[i][0]?.transcript || ''}`;
      }
      const cleanFull = fullText.replace(/\s+/g, ' ').trim();
      if (!cleanFull) return;

      micTranscriptRef.current = cleanFull;
      setInput(cleanFull);

      if (micSilenceTimerRef.current) {
        window.clearTimeout(micSilenceTimerRef.current);
      }
      micSilenceTimerRef.current = window.setTimeout(() => {
        micSilenceTimerRef.current = null;
        const toSend = micTranscriptRef.current.trim();
        micTranscriptRef.current = '';
        try {
          rec.stop();
        } catch {}
        if (toSend) {
          sendPrompt(toSend);
        }
      }, 1600);
    };
    try {
      rec.start();
    } catch {}
  };

  const handleApproveProposal = async (proposalId: string) => {
    try {
      const res = await api.approveAssistantAction(proposalId);
      setProposals((prev) => prev.map((p) => (p.id === proposalId ? res.proposal : p)));
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to approve action.');
    }
  };

  const handleRejectProposal = async (proposalId: string) => {
    try {
      const res = await api.rejectAssistantAction(proposalId);
      setProposals((prev) => prev.map((p) => (p.id === proposalId ? res.proposal : p)));
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to reject action.');
    }
  };

  const openDocsModal = async () => {
    setShowDocsModal(true);
    setDocError(null);
    try {
      const res = await api.listAssistantDocs();
      setDocs(res.documents || []);
    } catch (err: any) {
      setDocError(err?.message || 'Failed to load documentation index.');
    }
  };

  const handleDocUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingDoc(true);
    setDocError(null);
    try {
      await api.uploadAssistantDoc(file);
      const res = await api.listAssistantDocs();
      setDocs(res.documents || []);
      const st = await api.getAssistantStatus();
      setStatus(st);
    } catch (err: any) {
      setDocError(err?.message || 'Document upload failed.');
    } finally {
      setUploadingDoc(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden flex flex-col lg:flex-row min-h-[680px] max-h-[calc(100vh-210px)]">
      {/* Left Sidebar: Conversation History */}
      <aside className="w-full lg:w-72 border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50/70 flex flex-col shrink-0">
        <div className="p-4 border-b border-slate-200 bg-white flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleNewConversation}
            className="flex-1 inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-[var(--action)] hover:bg-[var(--action-hover)] text-white text-xs font-semibold transition cursor-pointer shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>New Conversation</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 space-y-1 max-h-48 lg:max-h-none">
          {conversations.length === 0 ? (
            <div className="text-center py-8 px-3 text-xs text-slate-500">
              No saved conversations yet. Start asking a warehouse question.
            </div>
          ) : (
            conversations.map((c) => {
              const active = c.id === activeConvId;
              return (
                <div
                  key={c.id}
                  className={`group flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs transition cursor-pointer ${
                    active
                      ? 'bg-blue-50 border border-blue-200 text-[#0f294a] font-semibold'
                      : 'hover:bg-white text-slate-700 border border-transparent'
                  }`}
                  onClick={() => setActiveConvId(c.id)}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <MessageSquare className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-blue-700' : 'text-slate-400'}`} />
                    <span className="truncate">{c.title}</span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleClearConversation(c.id);
                    }}
                    title="Delete conversation"
                    className="opacity-70 hover:opacity-100 p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        {conversations.length > 0 && (
          <div className="p-3 border-t border-slate-200 bg-white text-[11px]">
            <button
              type="button"
              onClick={handleClearAllHistory}
              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50/70 text-rose-700 hover:bg-rose-100 font-semibold transition cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear All History</span>
            </button>
          </div>
        )}
      </aside>

      {/* Main Chat Panel */}
      <div className="flex-1 flex flex-col bg-white min-w-0">
        {/* Top Bar */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[var(--action)] text-white flex items-center justify-center shrink-0">
              <Bot className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[var(--ink)] truncate">AI Assistant</h2>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                const next = !voiceMode;
                setVoiceMode(next);
                if (!next) stopSpeaking();
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition cursor-pointer ${
                voiceMode
                  ? 'bg-blue-50 border-blue-300 text-[#0f294a]'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
              title="Toggle real-time spoken AI responses"
            >
              {voiceMode ? <Volume2 className="w-3.5 h-3.5 text-blue-700" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>{voiceMode ? 'Voice On' : 'Voice Off'}</span>
            </button>
            {activeConvId && messages.length > 0 && (
              <button
                type="button"
                onClick={() => handleClearConversation(activeConvId)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:text-rose-700 hover:bg-rose-50 hover:border-rose-200 transition cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>

        {/* Messages Feed */}
        <div ref={messagesContainerRef} className="flex-1 overflow-y-auto p-5 space-y-5 bg-slate-50/40">
          {messages.length === 0 && (
            <div className="max-w-2xl mx-auto py-8 text-center space-y-5">
              <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-100 text-blue-700 flex items-center justify-center mx-auto">
                <Sparkles className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#0f294a]">Ask anything about your warehouse operations</h3>
              </div>
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                {QUICK_SUGGESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => sendPrompt(q)}
                    className="px-3.5 py-2 rounded-full bg-white border border-blue-200 text-xs font-medium text-[#0f294a] hover:bg-blue-50 hover:border-blue-400 transition cursor-pointer shadow-2xs"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m) => (
            <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 shadow-2xs ${
                  m.role === 'user'
                    ? 'bg-[var(--action)] text-white rounded-br-sm'
                    : 'bg-white border border-slate-200 text-slate-800 rounded-bl-sm'
                }`}
              >
                {m.role === 'user' ? (
                  <p className="text-sm whitespace-pre-wrap">{m.content}</p>
                ) : (
                  <div className="space-y-2.5">
                    {m.content ? (
                      <MarkdownBody text={m.content} />
                    ) : (
                      <div className="flex items-center gap-2 text-xs text-slate-500 py-1">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                        <span>{streamStatus || 'Thinking...'}</span>
                      </div>
                    )}

                    {/* Copy Action */}
                    {m.content && (
                      <div className="pt-2 border-t border-slate-100 flex items-center justify-end">
                        <button
                          type="button"
                          onClick={() => handleCopy(m.id, m.content)}
                          className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-[#0f294a] cursor-pointer"
                          title="Copy response"
                        >
                          {copiedId === m.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedId === m.id ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}

          {/* Pending / Executed Action Proposals */}
          {proposals.length > 0 && (
            <div className="space-y-2.5 max-w-2xl">
              {proposals.map((p) => (
                <div key={p.id} className="bg-white border border-blue-200 rounded-xl p-4 shadow-xs">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <ShieldCheck className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-[#0f294a]">{p.title}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              p.status === 'executed'
                                ? 'bg-emerald-50 text-emerald-700'
                                : p.status === 'rejected'
                                ? 'bg-slate-100 text-slate-600'
                                : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {p.status.replace('_', ' ')}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 mt-1">{p.description}</p>
                      </div>
                    </div>
                  </div>
                  {p.status === 'pending_approval' && (
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleApproveProposal(p.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f294a] hover:bg-[#163a66] text-white text-xs font-semibold cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Approve & Execute</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRejectProposal(p.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {errorMsg && (
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 flex items-center justify-between gap-3 text-xs text-rose-800">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{errorMsg}</span>
              </div>
              {lastFailedPrompt && (
                <button
                  type="button"
                  onClick={() => sendPrompt(lastFailedPrompt)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-rose-300 text-rose-700 font-semibold hover:bg-rose-100 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Retry</span>
                </button>
              )}
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Quick Chips & Input */}
        <div className="p-4 border-t border-slate-200 bg-white space-y-2.5">
          {messages.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {QUICK_SUGGESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={streaming}
                  onClick={() => sendPrompt(q)}
                  className="shrink-0 px-2.5 py-1 rounded-full bg-slate-50 border border-slate-200 text-[11px] font-medium text-slate-700 hover:bg-blue-50 hover:border-blue-300 hover:text-[#0f294a] transition cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendPrompt(input);
            }}
            className="flex items-center gap-2"
          >
            <button
              type="button"
              onClick={toggleVoiceMic}
              disabled={streaming}
              title={isListening ? 'Stop listening' : 'Speak your question in real time'}
              className={`p-2.5 rounded-full border transition cursor-pointer shrink-0 ${
                isListening
                  ? 'bg-rose-600 text-white border-rose-600 animate-pulse'
                  : 'bg-slate-50 text-[#0f294a] border-slate-300 hover:bg-blue-50 hover:border-blue-400'
              }`}
            >
              {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={isListening ? 'Listening... speak your warehouse question or problem' : 'Ask or speak about EPCs, discrepancies, RFID readers, gateway errors, or solutions...'}
              disabled={streaming}
              className="flex-1 px-4 py-2.5 rounded-full border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
            {streaming ? (
              <button
                type="button"
                onClick={handleStopStreaming}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition cursor-pointer"
                title="Stop generating response"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[var(--action)] hover:bg-[var(--action-hover)] disabled:opacity-50 text-white text-xs font-semibold transition cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>Send</span>
              </button>
            )}
          </form>
        </div>
      </div>

      {/* RAG Documentation Knowledge Base Modal */}
      {showDocsModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <BookOpen className="w-5 h-5 text-[#0f294a]" />
                <div>
                  <h3 className="text-sm font-bold text-[#0f294a]">Software Documentation Knowledge Base (RAG)</h3>
                  <p className="text-xs text-slate-500">Supports .md, .txt, .pdf, and .docx manuals and guides</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDocsModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              <div className="flex items-center justify-between gap-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".md,.txt,.pdf,.docx"
                  onChange={handleDocUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingDoc}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#0f294a] hover:bg-[#163a66] text-white text-xs font-semibold cursor-pointer"
                >
                  {uploadingDoc ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                  <span>Upload Documentation</span>
                </button>
                <span className="text-xs text-slate-500">{docs.length} document(s) indexed</span>
              </div>

              {docError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {docError}
                </div>
              )}

              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {docs.map((d) => (
                  <div key={d.id} className="px-4 py-3 flex items-center justify-between gap-3 bg-white">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">{d.title}</p>
                      <p className="text-[11px] text-slate-500">
                        {d.filename} · {d.doc_type.toUpperCase()} · {d.chunk_count} chunks
                      </p>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${d.is_system_doc ? 'bg-blue-50 text-blue-700' : 'bg-slate-100 text-slate-700'}`}>
                      {d.is_system_doc ? 'System Doc' : 'Uploaded'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
