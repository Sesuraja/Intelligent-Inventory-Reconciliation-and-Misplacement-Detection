import React, { useState, useEffect, useRef } from 'react';
import { Bot, Send, X, Sparkles, MessageSquare } from 'lucide-react';
import { api } from '../../services/api';
import { AIAssistantResponse } from '../../types';

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
  response?: AIAssistantResponse;
}

const renderInlineFormatting = (line: string): React.ReactNode[] => {
  const tokens = line.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**')) {
      return (
        <strong key={i} className="font-bold text-slate-900">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('*') && tok.endsWith('*')) {
      return (
        <em key={i} className="italic text-slate-600">
          {tok.slice(1, -1)}
        </em>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`')) {
      return (
        <code key={i} className="px-1 py-0.5 rounded bg-slate-100 text-slate-800 font-mono text-[11px]">
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={i}>{tok}</React.Fragment>;
  });
};

const FormattedAssistantText: React.FC<{ text: string }> = ({ text }) => {
  const lines = text.split('\n');
  return (
    <div className="space-y-1 text-xs leading-relaxed text-slate-800">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trimEnd();
        if (!line.trim()) {
          return <div key={idx} className="h-1" />;
        }
        const nestedBullet = line.match(/^\s{2,}[-•]\s+(.*)$/);
        if (nestedBullet) {
          return (
            <div key={idx} className="pl-4 flex items-start space-x-1.5">
              <span className="text-slate-400 mt-0.5">◦</span>
              <span>{renderInlineFormatting(nestedBullet[1])}</span>
            </div>
          );
        }
        const topBullet = line.match(/^\s*[-•]\s+(.*)$/);
        if (topBullet) {
          return (
            <div key={idx} className="pl-1 flex items-start space-x-1.5">
              <span className="text-[var(--action)] font-bold mt-0.5">•</span>
              <span>{renderInlineFormatting(topBullet[1])}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineFormatting(line)}</p>;
      })}
    </div>
  );
};

export const AIAssistantDrawer: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [dynamicPrompts, setDynamicPrompts] = useState<string[]>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      text: 'Hi! I am your live **AI Inventory Assistant**.\nAsk me any question about **EPCs**, **SKUs**, **shelves**, **zones**, **readers**, **alerts**, **WMS orders**, **discrepancies**, or **audits** and I will give you an exact answer from live system data.'
    }
  ]);

  useEffect(() => {
    if (!isOpen) return;
    api.getAIAssistantSuggestions()
      .then((res) => setDynamicPrompts(res.suggestions || []))
      .catch(() => setDynamicPrompts([]));
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, loading, isOpen]);

  const sendQuestion = async (qText: string) => {
    const trimmed = qText.trim();
    if (!trimmed || loading) return;

    setMessages((prev) => [...prev, { role: 'user', text: trimmed }]);
    setInput('');
    setLoading(true);
    try {
      const res: AIAssistantResponse = await api.queryAIAssistant(trimmed);
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: res.answer, response: res }
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: 'Unable to reach **AI Inventory Assistant** right now. Please try again.' }
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="fixed bottom-5 right-5 z-40 inline-flex items-center space-x-2 px-4 py-2.5 rounded-full bg-[var(--action)] text-white text-xs font-bold shadow-lg hover:bg-[var(--action-hover)] cursor-pointer transition-transform hover:scale-105"
          title="Open AI Inventory Assistant"
        >
          <Sparkles className="w-4 h-4" />
          <span>AI Assistant</span>
        </button>
      )}

      {isOpen && (
        <div className="fixed bottom-5 right-5 z-50 w-[400px] max-w-[calc(100vw-2rem)] h-[540px] max-h-[calc(100vh-3rem)] bg-white border border-slate-200 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
          <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Bot className="w-4 h-4 text-[var(--action)]" />
              <span className="text-xs font-bold">AI Inventory Assistant</span>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
              aria-label="Close AI Assistant"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3 bg-slate-50">
            {messages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[90%] rounded-xl px-3 py-2.5 ${
                    msg.role === 'user'
                      ? 'bg-[var(--action)] text-white text-xs'
                      : 'bg-white border border-slate-200 text-slate-800 shadow-xs'
                  }`}
                >
                  {msg.role === 'user' ? (
                    <span>{msg.text}</span>
                  ) : (
                    <FormattedAssistantText text={msg.text} />
                  )}
                </div>

                {msg.response?.suggested_followups && msg.response.suggested_followups.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {msg.response.suggested_followups.map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => sendQuestion(f)}
                        className="text-[11px] px-2 py-1 rounded-lg bg-white border border-slate-200 text-slate-600 hover:border-[var(--action)] hover:text-[var(--action)] cursor-pointer"
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {messages.length === 1 && dynamicPrompts.length > 0 && (
              <div className="pt-2 space-y-1.5">
                <p className="text-[11px] font-semibold text-slate-500 flex items-center space-x-1">
                  <MessageSquare className="w-3 h-3" />
                  <span>Live Suggestions:</span>
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {dynamicPrompts.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => sendQuestion(p)}
                      className="text-[11px] text-left px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:border-[var(--action)] hover:text-[var(--action)] cursor-pointer"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {loading && (
              <div className="text-xs text-slate-500 italic">Analyzing live warehouse data...</div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendQuestion(input);
            }}
            className="p-2.5 border-t border-slate-200 bg-white flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask anything about your warehouse..."
              className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-200 focus:outline-none focus:border-[var(--action)]"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="p-2 rounded-lg bg-[var(--action)] text-white hover:bg-[var(--action-hover)] disabled:opacity-50 cursor-pointer"
              aria-label="Send question"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}
    </>
  );
};
