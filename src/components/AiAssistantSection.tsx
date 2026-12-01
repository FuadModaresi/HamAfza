import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Maximize2,
  Minimize2,
  RotateCcw,
  Send,
  User,
} from 'lucide-react';
import { getCopy } from '../shared/i18n';
import type { ChatMessage, FundDetail, Language } from '../shared/types';

interface AiAssistantSectionProps {
  lang: Language;
  fund: FundDetail | null;
}

function formatMessageTime(iso: string, lang: Language): string {
  try {
    return new Date(iso).toLocaleTimeString(lang === 'fa' ? 'fa-IR' : 'en-US', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function renderInlineBold(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-[var(--theme-ink)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function renderFormattedProse(content: string): React.ReactNode {
  const lines = content.split('\n');
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keyPrefix: string) => {
    if (listItems.length === 0) return;
    blocks.push(
      <ul key={`${keyPrefix}-list`} className="space-y-1.5 ps-5 list-disc marker:text-[var(--theme-primary)]">
        {listItems.map((item, idx) => (
          <li key={idx} className="leading-[1.85]">
            {renderInlineBold(item)}
          </li>
        ))}
      </ul>
    );
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList(`b-${idx}`);
      return;
    }

    if (/^[-*•]\s+/.test(trimmed)) {
      listItems.push(trimmed.replace(/^[-*•]\s+/, ''));
      return;
    }

    flushList(`b-${idx}`);

    if (/^#{1,3}\s+/.test(trimmed)) {
      blocks.push(
        <h3 key={`h-${idx}`} className="text-base font-bold text-[var(--theme-ink)] pt-1">
          {renderInlineBold(trimmed.replace(/^#{1,3}\s+/, ''))}
        </h3>
      );
      return;
    }

    blocks.push(
      <p key={`p-${idx}`} className="leading-[1.85]">
        {renderInlineBold(trimmed)}
      </p>
    );
  });

  flushList('end');
  return <div className="space-y-2.5">{blocks}</div>;
}

export function AiAssistantSection({ lang, fund }: AiAssistantSectionProps) {
  const t = getCopy(lang);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: t.assistant.welcomeMessage,
      createdAt: new Date().toISOString(),
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].id === 'welcome') {
        return [{ ...prev[0], content: t.assistant.welcomeMessage }];
      }
      return prev;
    });
  }, [t.assistant.welcomeMessage]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expanded]);

  const adjustTextareaHeight = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
  };

  const handleCopyMessage = async (msgId: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(msgId);
      setTimeout(() => {
        setCopiedId((cur) => (cur === msgId ? null : cur));
      }, 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleResetChat = () => {
    if (loading) return;
    setMessages([
      {
        id: 'welcome',
        role: 'assistant',
        content: t.assistant.welcomeMessage,
        createdAt: new Date().toISOString(),
      },
    ]);
    setError(null);
  };

  const sendPrompt = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: clean,
      createdAt: new Date().toISOString(),
    };

    const assistantMsgId = `a-${Date.now()}`;
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    setError(null);
    setLoading(true);

    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          message: clean,
          fundId: fund?.id ?? null,
          history: nextHistory
            .filter((m) => m.id !== 'welcome')
            .map((m) => ({ role: m.role, content: m.content })),
          lang,
        }),
      });

      if (!res.ok || !res.body) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(typeof errData.error === 'string' ? errData.error : t.errors.generic);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';
      let addedBubble = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const evt of events) {
          const line = evt
            .split('\n')
            .find((l) => l.startsWith('data: '));
          if (!line) continue;
          const payload = JSON.parse(line.slice(6)) as {
            chunk?: string;
            done?: boolean;
            error?: string;
          };
          if (payload.error) {
            throw new Error(payload.error);
          }
          if (payload.chunk) {
            accumulated += payload.chunk;
            if (!addedBubble) {
              addedBubble = true;
              setMessages((prev) => [
                ...prev,
                {
                  id: assistantMsgId,
                  role: 'assistant',
                  content: accumulated,
                  createdAt: new Date().toISOString(),
                },
              ]);
            } else {
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantMsgId ? { ...m, content: accumulated } : m))
              );
            }
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t.errors.generic);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendPrompt(input);
  };

  const handleComposerKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendPrompt(input);
    }
  };

  return (
    <>
      {expanded && (
        <div
          aria-hidden="true"
          onClick={() => setExpanded(false)}
          className="fixed inset-0 z-30 bg-black/35 backdrop-blur-xs"
        />
      )}

      <section
        className={`glass-panel flex flex-col overflow-hidden transition-[box-shadow] duration-200 ${
          expanded
            ? 'fixed inset-3 sm:inset-6 z-40 rounded-3xl shadow-2xl'
            : 'rounded-2xl min-h-[580px] h-[calc(100dvh-9rem)] md:h-[calc(100vh-7.5rem)] max-h-[960px]'
        }`}
      >
        {/* Header */}
        <div className="px-5 py-4 sm:px-7 sm:py-5 border-b border-[var(--theme-border)] flex items-start sm:items-center justify-between gap-4 shrink-0 bg-[var(--theme-surface-soft)]/70">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h1 className="text-lg sm:text-xl font-bold text-[var(--theme-ink)] tracking-tight">
                {t.assistant.title}
              </h1>
              {fund && (
                <>
                  <span aria-hidden="true" className="text-[var(--theme-ink-subtle)] text-xs">
                    ·
                  </span>
                  <span className="text-xs font-semibold text-[var(--theme-primary)] truncate">
                    {lang === 'fa' ? `زمینه فعال: ${fund.name}` : `Active context: ${fund.name}`}
                  </span>
                </>
              )}
            </div>
            <p className="text-xs sm:text-sm text-[var(--theme-ink-muted)] leading-relaxed">
              {t.assistant.subtitle}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {messages.length > 1 && (
              <button
                type="button"
                disabled={loading}
                onClick={handleResetChat}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-xs font-semibold text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[var(--theme-primary)]" aria-hidden="true" />
                <span className="hidden sm:inline">{t.assistant.newChat}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-label={expanded ? t.assistant.collapseCanvas : t.assistant.expandCanvas}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-soft)] text-xs font-semibold text-[var(--theme-ink)] hover:bg-[var(--theme-surface-alt)] transition-colors whitespace-nowrap shrink-0"
            >
              {expanded ? (
                <Minimize2 className="w-3.5 h-3.5 text-[var(--theme-primary)]" aria-hidden="true" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5 text-[var(--theme-primary)]" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">
                {expanded ? t.assistant.collapseCanvas : t.assistant.expandCanvas}
              </span>
            </button>
          </div>
        </div>

        {/* Starter Prompt Strip */}
        <div className="px-5 py-2.5 sm:px-7 border-b border-[var(--theme-border)] bg-[var(--theme-surface-soft)]/50 flex items-center gap-2 overflow-x-auto sm:flex-wrap shrink-0">
          {t.assistant.quickPrompts.map((q) => (
            <button
              key={q}
              type="button"
              disabled={loading}
              onClick={() => sendPrompt(q)}
              className="min-h-[36px] px-3.5 py-1.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-card)] text-xs font-medium text-[var(--theme-ink)] hover:border-[var(--theme-primary)] hover:text-[var(--theme-primary)] transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>

        {/* Reading Canvas (Messages Viewport) */}
        <div className="flex-1 min-h-[380px] sm:min-h-[460px] overflow-y-auto px-4 py-6 sm:px-8 sm:py-7 space-y-5 bg-transparent">
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            const timeLabel = formatMessageTime(msg.createdAt, lang);
            const copied = copiedId === msg.id;

            if (isUser) {
              return (
                <div key={msg.id} className="w-full flex justify-end">
                  <div className="max-w-[92%] sm:max-w-[76%] rounded-2xl bg-[var(--theme-primary)] text-[var(--theme-on-primary)] px-5 py-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-4 text-[11px] opacity-80">
                      <span className="inline-flex items-center gap-1.5 font-semibold">
                        <User className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t.assistant.youAuthor}</span>
                      </span>
                      {timeLabel && <span className="tabular-nums">{timeLabel}</span>}
                    </div>
                    <p
                      dir="auto"
                      className="text-[15px] sm:text-base leading-[1.8] whitespace-pre-wrap"
                    >
                      {msg.content}
                    </p>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={msg.id}
                className="w-full rounded-2xl glass-panel-soft px-5 py-4 sm:px-6 sm:py-5 space-y-3"
              >
                <div className="flex items-center justify-between gap-3 pb-2.5 border-b border-[var(--theme-surface-muted)]">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-[var(--theme-primary)]/10 text-[var(--theme-primary)] flex items-center justify-center shrink-0">
                      <Bot className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="text-xs sm:text-sm font-bold text-[var(--theme-ink)]">
                        {t.assistant.assistantAuthor}
                      </span>
                      {timeLabel && (
                        <>
                          <span aria-hidden="true" className="text-[var(--theme-ink-subtle)] text-xs">
                            ·
                          </span>
                          <span className="text-xs text-[var(--theme-ink-subtle)] tabular-nums">{timeLabel}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleCopyMessage(msg.id, msg.content)}
                    className="inline-flex items-center gap-1.5 min-h-[34px] px-2.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-surface-soft)] text-xs font-medium text-[var(--theme-ink-secondary)] hover:border-[var(--theme-primary)] hover:text-[var(--theme-primary)] transition-colors whitespace-nowrap shrink-0"
                  >
                    {copied ? (
                      <Check className="w-3.5 h-3.5 text-[var(--theme-primary)]" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{copied ? t.assistant.copiedReply : t.assistant.copyReply}</span>
                  </button>
                </div>

                <div
                  dir="auto"
                  className="text-[15px] sm:text-base text-[var(--theme-ink)] max-w-[74ch]"
                >
                  {renderFormattedProse(msg.content)}
                </div>
              </div>
            );
          })}

          {loading &&
            !messages.some(
              (m) =>
                m.role === 'assistant' &&
                m.id.startsWith('a-') &&
                m.content.length > 0 &&
                messages[messages.length - 1]?.id === m.id
            ) && (
              <div className="w-full rounded-2xl glass-panel-soft px-5 py-4 sm:px-6 flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl bg-[var(--theme-primary)]/10 text-[var(--theme-primary)] flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4" aria-hidden="true" />
                </div>
                <span className="text-sm font-medium text-[var(--theme-ink-muted)]">{t.assistant.analyzing}</span>
              </div>
            )}

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--theme-danger-border)] bg-[var(--theme-danger-bg)] px-4 py-3 text-sm font-medium text-[var(--theme-danger-text)]"
            >
              {error}
            </div>
          )}
          <div ref={scrollEndRef} />
        </div>

        {/* Multi-line Composer */}
        <form
          onSubmit={handleSubmit}
          className="px-4 py-3.5 sm:px-7 sm:py-4 border-t border-[var(--theme-border)] bg-[var(--theme-surface-soft)]/70 flex items-end gap-3 shrink-0"
        >
          <label htmlFor="ai-chat-input" className="sr-only">
            {t.assistant.placeholder}
          </label>
          <textarea
            ref={textareaRef}
            id="ai-chat-input"
            rows={2}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              adjustTextareaHeight();
            }}
            onKeyDown={handleComposerKeyDown}
            placeholder={t.assistant.placeholder}
            className="flex-1 min-h-[54px] max-h-[144px] py-3 px-4 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-card)] text-[15px] leading-relaxed text-[var(--theme-ink)] resize-none focus:outline-none focus:border-[var(--theme-primary)] transition-colors"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            aria-label={t.actions.send}
            className="inline-flex items-center justify-center gap-2 min-h-[54px] px-5 sm:px-6 rounded-xl bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-sm font-semibold hover:bg-[var(--theme-primary-hover)] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            <span>{t.actions.send}</span>
          </button>
        </form>
      </section>
    </>
  );
}
