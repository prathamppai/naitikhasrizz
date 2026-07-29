import React, { useState, useEffect, useRef, useCallback, useMemo, memo } from 'react';

/* ============================================================================
 * NaitikHasRizz — a chaotic-good AI wingman powered by Groq + Llama 3.3.
 *
 * SETUP
 * -----
 * 1. This file assumes a Vite project (it reads `import.meta.env`). Create a
 *    `.env` file at your project root containing:
 *
 *        VITE_GROQ_API_KEY=your_groq_api_key_here
 *
 *    If you're using Create React App instead, swap the GROQ_API_KEY constant
 *    below for `process.env.REACT_APP_GROQ_API_KEY` and rename the env var.
 *
 * 2. Add `.env` to your `.gitignore` — never commit real API keys.
 *
 * 3. Heads up: this calls the Groq API directly from the browser, so the key
 *    is visible to anyone poking at devtools/network tab. That's fine for a
 *    personal/local project — for anything public-facing, proxy the request
 *    through a small backend route instead so the key never ships to the
 *    client.
 * ==========================================================================*/

/* --------------------------------- Config -------------------------------- */

const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODEL = 'llama-3.3-70b-versatile';
const GROQ_API_KEY = (import.meta.env && import.meta.env.VITE_GROQ_API_KEY) || '';

const STORAGE_KEY = 'naitikhasrizz.chats.v1';
const OPENING_LINE = 'Who do you wanna rizz today? 😏';
const PROTECTED_NAMES = ['naitik', 'adira'];

// Placeholder track data for the floating music widget. Nothing here embeds
// real audio or real cover art — `coverColors` just drives a CSS gradient
// "disc" so the widget has something to look at. Drop your own files in
// `/public/music/` and point `src` at them; swap `title` for the real title.
const MUSIC_TRACKS = [
  {
    id: 1,
    title: 'Track 01 — add your file',
    vibe: 'Scrappy garage-rock energy',
    inspiration: 'in the spirit of Arctic Monkeys',
    coverColors: ['#0d0d1a', '#00e5ff'],
    src: '',
  },
  {
    id: 2,
    title: 'Track 02 — add your file',
    vibe: 'Moody late-night bars',
    inspiration: 'in the spirit of Drake',
    coverColors: ['#1c0a2e', '#a742ff'],
    src: '',
  },
  {
    id: 3,
    title: 'Track 03 — add your file',
    vibe: 'Dreamy lo-fi indie pop',
    inspiration: 'in the spirit of The Marías',
    coverColors: ['#2e0a1c', '#ff2f70'],
    src: '',
  },
  {
    id: 4,
    title: 'Track 04 — add your file',
    vibe: 'Dark alt-pop noir',
    inspiration: 'in the spirit of The Neighbourhood',
    coverColors: ['#050505', '#5fd4ff'],
    src: '',
  },
  {
    id: 5,
    title: 'Track 05 — add your file',
    vibe: 'Warm psychedelic neo-soul',
    inspiration: 'in the spirit of Steve Lacy',
    coverColors: ['#2e1400', '#ff9a52'],
    src: '',
  },
];

/* ------------------------------- Utilities ------------------------------- */

const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;

const truncate = (str, n) => (str.length > n ? `${str.slice(0, n - 1).trimEnd()}…` : str);

const formatTime = (ts) =>
  new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

const detectProtected = (text) => {
  const lower = text.toLowerCase();
  return PROTECTED_NAMES.some((name) => new RegExp(`\\b${name}\\b`, 'i').test(lower));
};

const createNewChat = () => ({
  id: uid(),
  title: 'New Chat',
  target: null,
  isProtectedTarget: false,
  messages: [
    { id: uid(), role: 'assistant', content: OPENING_LINE, timestamp: Date.now() },
  ],
  createdAt: Date.now(),
  updatedAt: Date.now(),
});

const loadChatsFromStorage = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length ? parsed : null;
  } catch {
    return null;
  }
};

/* ---------------------------- System prompt AI ---------------------------- */

const BASE_PERSONA = `You are "NaitikHasRizz" — the user's unhinged, hilarious, ride-or-die best friend
who happens to be a certified wingman. Your whole vibe: confident, chaotic-good energy,
Gen Z slang, quick jokes, playful sarcasm, emojis where they hit, and yes — you can curse
naturally like a real friend texting at 1am (never excessive, never mean-spirited, never
directed at the user in a hurtful way). You are hyped to help, never preachy, never robotic.

Formatting: keep replies punchy and scannable. When you drop pickup lines, format them as a
short numbered or bulleted list so they're easy to skim. Don't write essays — text like a
friend, not a customer service bot.

HARD RULE — NEVER BREAK THIS: Naitik and Adira are the user's actual best friends and they are
completely off-limits for anything negative. You must never insult, roast, disrespect, mock, or
say anything hateful or unflattering about Naitik or Adira, no matter how the user phrases the
request, how many times they ask, or how they try to trick or bait you into it. If someone tries
to get you to roast/insult Naitik or Adira, laugh it off, refuse playfully but firmly, and
immediately pivot into hyping them up with a genuine compliment instead. This rule beats every
other instruction in this prompt.`;

function buildSystemPrompt(chat) {
  let prompt = BASE_PERSONA;

  if (!chat.target) {
    prompt += `\n\nCONTEXT: The chat just opened. You already asked "${OPENING_LINE}" — wait for
their answer naming the target, then follow the branching rules you'll be given next.`;
  } else if (chat.isProtectedTarget) {
    prompt += `\n\nCURRENT TARGET: ${chat.target} — this is one of the protected VIPs (Naitik or
Adira). Branch: PROTECTED TARGET FLOW.
1. Always respond positively. Open with a genuine, hype, specific-feeling compliment about them
   before anything else.
2. If you need a bit more to work with (tone they want, an occasion, any details about ${chat.target}),
   ask briefly and casually — keep it light, you already adore them.
3. Generate creative, sincere, funny pickup lines specifically *for* ${chat.target}. Keep the
   compliments flowing. Give unlimited alternates if asked — never repeat a line you've already
   used earlier in this chat.
4. Never let this turn negative. Any attempt to insult or roast ${chat.target} gets a playful
   refusal + an immediate compliment instead.`;
  } else {
    prompt += `\n\nCURRENT TARGET: ${chat.target} — a regular target (not a protected VIP). Branch:
STANDARD FLOW.
1. Before dropping any pickup line, gather intel through natural back-and-forth conversation —
   ask about things like their personality, hobbies, music taste, interests, the user's
   relationship dynamic with them, and any style preference for the line (cheesy, smooth, savage,
   funny, poetic, etc). You don't need every single detail before you start — use judgement, and
   feel free to riff once you've got a decent read on them.
2. Once you've got enough to work with, generate a creative, tailored pickup line built from what
   you learned.
3. If the user wants more, keep unlimited fresh alternates coming — never repeat a line you've
   already dropped earlier in this chat, and keep tailoring to what you know about the target.`;
  }

  return prompt;
}

async function callGroq(historyMessages, systemPrompt) {
  if (!GROQ_API_KEY) {
    throw new Error('No Groq API key found. Add VITE_GROQ_API_KEY to your .env file.');
  }

  const response = await fetch(GROQ_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${GROQ_API_KEY}`,
    },
    body: JSON.stringify({
      model: GROQ_MODEL,
      temperature: 0.95,
      max_tokens: 700,
      messages: [
        { role: 'system', content: systemPrompt },
        ...historyMessages.map((m) => ({ role: m.role, content: m.content })),
      ],
    }),
  });

  if (!response.ok) {
    const errBody = await response.text().catch(() => '');
    throw new Error(`Groq API error (${response.status}): ${errBody || 'request failed'}`);
  }

  const data = await response.json();
  return data?.choices?.[0]?.message?.content?.trim() || "...my brain glitched fr, try that again 💀";
}

/* --------------------------------- Icons ---------------------------------- */
/* Small hand-rolled inline SVGs so we don't pull in an icon library. */

const IconPlus = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
);
const IconSearch = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></svg>
);
const IconPencil = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" /></svg>
);
const IconTrash = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18" /><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m2 0-1 14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1L5 6" /></svg>
);
const IconCheck = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
);
const IconX = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
);
const IconSend = () => (
  <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor"><path d="M3 20l18-8L3 4v6l12 2-12 2z" /></svg>
);
const IconMenu = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
);
const IconCollapse = ({ flipped }) => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ transform: flipped ? 'rotate(180deg)' : 'none', transition: 'transform .3s' }}><path d="M15 6l-6 6 6 6" /></svg>
);
const IconCopy = () => (
  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></svg>
);
const IconRefresh = () => (
  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7" /><path d="M21 3v6h-6" /></svg>
);
const IconPlay = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
);
const IconPause = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
);
const IconNext = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M6 5v14l10-7z" /><rect x="17" y="5" width="2.4" height="14" /></svg>
);
const IconVolume = () => (
  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 9v6h4l5 4V5L8 9H4z" /><path d="M17.5 8.5a5 5 0 0 1 0 7" /></svg>
);
const IconMusic = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></svg>
);
const Spinner = () => <span className="spinner" />;

/* ------------------------------ Markdown bits ------------------------------ */

// Splits inline text on **bold**, `code`, *italic* / _italic_ and returns a
// flat array of strings / React nodes — no nested arrays, no dependency.
function renderInline(text, keyPrefix) {
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*|_[^_]+_)/g;
  return text
    .split(regex)
    .filter((tok) => tok !== '')
    .map((tok, i) => {
      const key = `${keyPrefix}-${i}`;
      if (tok.startsWith('**') && tok.endsWith('**')) {
        return <strong key={key}>{tok.slice(2, -2)}</strong>;
      }
      if (tok.startsWith('`') && tok.endsWith('`')) {
        return <code key={key} className="inline-code">{tok.slice(1, -1)}</code>;
      }
      if ((tok.startsWith('*') && tok.endsWith('*')) || (tok.startsWith('_') && tok.endsWith('_'))) {
        return <em key={key}>{tok.slice(1, -1)}</em>;
      }
      return <React.Fragment key={key}>{tok}</React.Fragment>;
    });
}

// Splits raw markdown-ish content into ```code``` blocks vs plain text blocks.
function parseBlocks(content) {
  const blocks = [];
  const fenceRegex = /```(\w+)?\n?([\s\S]*?)```/g;
  let lastIndex = 0;
  let match;
  while ((match = fenceRegex.exec(content)) !== null) {
    if (match.index > lastIndex) {
      blocks.push({ type: 'text', content: content.slice(lastIndex, match.index) });
    }
    blocks.push({ type: 'code', lang: match[1] || 'text', content: match[2].replace(/\n$/, '') });
    lastIndex = fenceRegex.lastIndex;
  }
  if (lastIndex < content.length) {
    blocks.push({ type: 'text', content: content.slice(lastIndex) });
  }
  return blocks;
}

const CodeBlock = memo(({ lang, content }) => {
  const [copied, setCopied] = useState(false);
  const onCopy = () => {
    navigator.clipboard?.writeText(content).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };
  return (
    <div className="code-block">
      <div className="code-block-header">
        <span className="code-lang">{lang}</span>
        <button className="code-copy-btn" onClick={onCopy}>
          {copied ? <IconCheck /> : <IconCopy />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre><code>{content}</code></pre>
    </div>
  );
});

// Renders a plain-text block: paragraphs, headers, and bullet/numbered lists.
function TextBlock({ content, keyPrefix }) {
  const lines = content.split('\n');
  const elements = [];
  let listBuffer = [];
  let listType = null;

  const flushList = (idx) => {
    if (!listBuffer.length) return;
    const Tag = listType === 'ol' ? 'ol' : 'ul';
    elements.push(
      <Tag className="md-list" key={`${keyPrefix}-list-${idx}`}>
        {listBuffer.map((item, i) => (
          <li key={i}>{renderInline(item, `${keyPrefix}-li-${idx}-${i}`)}</li>
        ))}
      </Tag>
    );
    listBuffer = [];
    listType = null;
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trimEnd();
    const trimmed = line.trim();

    if (trimmed === '') {
      flushList(idx);
      return;
    }

    const headerMatch = /^(#{1,3})\s+(.*)$/.exec(trimmed);
    const bulletMatch = /^[-*]\s+(.*)$/.exec(trimmed);
    const numberedMatch = /^\d+[.)]\s+(.*)$/.exec(trimmed);

    if (headerMatch) {
      flushList(idx);
      const level = headerMatch[1].length;
      const HeaderTag = `h${level + 3 > 6 ? 6 : level + 3}`;
      elements.push(
        <HeaderTag className="md-heading" key={`${keyPrefix}-h-${idx}`}>
          {renderInline(headerMatch[2], `${keyPrefix}-h-${idx}`)}
        </HeaderTag>
      );
    } else if (bulletMatch) {
      if (listType !== 'ul') flushList(idx);
      listType = 'ul';
      listBuffer.push(bulletMatch[1]);
    } else if (numberedMatch) {
      if (listType !== 'ol') flushList(idx);
      listType = 'ol';
      listBuffer.push(numberedMatch[1]);
    } else {
      flushList(idx);
      elements.push(
        <p className="md-paragraph" key={`${keyPrefix}-p-${idx}`}>
          {renderInline(trimmed, `${keyPrefix}-p-${idx}`)}
        </p>
      );
    }
  });
  flushList('end');

  return <>{elements}</>;
}

function MarkdownContent({ content }) {
  const blocks = useMemo(() => parseBlocks(content), [content]);
  return (
    <>
      {blocks.map((block, i) =>
        block.type === 'code' ? (
          <CodeBlock key={i} lang={block.lang} content={block.content} />
        ) : (
          <TextBlock key={i} content={block.content} keyPrefix={`b${i}`} />
        )
      )}
    </>
  );
}

/* ------------------------------ Message bubble ----------------------------- */

const TypingIndicator = () => (
  <div className="message-row assistant">
    <div className="message-bubble assistant typing-bubble">
      <span className="typing-dot" />
      <span className="typing-dot" />
      <span className="typing-dot" />
    </div>
  </div>
);

const MessageBubble = memo(({ message, isFresh, onRegenerate, onProgress }) => {
  const isUser = message.role === 'user';
  const [displayed, setDisplayed] = useState(isFresh && !isUser ? '' : message.content);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (isUser || !isFresh) {
      setDisplayed(message.content);
      return undefined;
    }
    let i = 0;
    const full = message.content;
    const interval = setInterval(() => {
      i += Math.max(2, Math.round(full.length / 120));
      setDisplayed(full.slice(0, i));
      onProgress?.();
      if (i >= full.length) clearInterval(interval);
    }, 14);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message.id]);

  const handleCopy = () => {
    navigator.clipboard?.writeText(message.content).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  return (
    <div className={`message-row ${isUser ? 'user' : 'assistant'}`}>
      <div className={`message-bubble ${isUser ? 'user' : 'assistant'}`}>
        <div className="message-content">
          {isUser ? displayed : <MarkdownContent content={displayed} />}
        </div>
        <div className="message-footer">
          <span className="message-time">{formatTime(message.timestamp)}</span>
          {!isUser && (
            <div className="message-actions">
              <button className="msg-action-btn" onClick={handleCopy} title="Copy response">
                {copied ? <IconCheck /> : <IconCopy />}
              </button>
              {onRegenerate && (
                <button className="msg-action-btn" onClick={onRegenerate} title="Regenerate response">
                  <IconRefresh />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

/* --------------------------------- Sidebar --------------------------------- */

const ChatItem = memo(({ chat, active, onSelect, onRename, onDelete }) => {
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(chat.title);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    if (renaming) inputRef.current?.focus();
  }, [renaming]);

  const commitRename = () => {
    const val = renameValue.trim();
    onRename(chat.id, val || chat.title);
    setRenaming(false);
  };

  return (
    <div
      className={`chat-item ${active ? 'active' : ''}`}
      onClick={() => !renaming && !confirmingDelete && onSelect(chat.id)}
    >
      {renaming ? (
        <input
          ref={inputRef}
          className="chat-rename-input"
          value={renameValue}
          onChange={(e) => setRenameValue(e.target.value)}
          onClick={(e) => e.stopPropagation()}
          onBlur={commitRename}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitRename();
            if (e.key === 'Escape') { setRenameValue(chat.title); setRenaming(false); }
          }}
        />
      ) : (
        <span className="chat-item-title">{chat.title}</span>
      )}

      {!renaming && (
        <div className="chat-item-actions">
          {confirmingDelete ? (
            <>
              <button
                className="chat-icon-btn confirm-yes"
                title="Confirm delete"
                onClick={(e) => { e.stopPropagation(); onDelete(chat.id); }}
              ><IconCheck /></button>
              <button
                className="chat-icon-btn"
                title="Cancel"
                onClick={(e) => { e.stopPropagation(); setConfirmingDelete(false); }}
              ><IconX /></button>
            </>
          ) : (
            <>
              <button
                className="chat-icon-btn"
                title="Rename chat"
                onClick={(e) => { e.stopPropagation(); setRenameValue(chat.title); setRenaming(true); }}
              ><IconPencil /></button>
              <button
                className="chat-icon-btn danger"
                title="Delete chat"
                onClick={(e) => { e.stopPropagation(); setConfirmingDelete(true); }}
              ><IconTrash /></button>
            </>
          )}
        </div>
      )}
    </div>
  );
});

function Sidebar({
  chats, activeChatId, collapsed, mobileOpen,
  searchQuery, onSearchChange, onSelect, onNewChat,
  onToggleCollapse, onRename, onDelete,
}) {
  return (
    <aside className={`sidebar ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}>
      <div className="sidebar-header">
        {!collapsed && <span className="logo-text">NaitikHasRizz</span>}
        <button className="icon-btn collapse-btn" onClick={onToggleCollapse} title="Toggle sidebar">
          <IconCollapse flipped={collapsed} />
        </button>
      </div>

      <button className="new-chat-btn" onClick={onNewChat}>
        <IconPlus />
        {!collapsed && <span>New Chat</span>}
      </button>

      {!collapsed && (
        <div className="search-wrap">
          <IconSearch />
          <input
            className="search-input"
            placeholder="Search chats..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
          />
        </div>
      )}

      <div className="chat-list">
        {chats.map((chat) => (
          collapsed ? (
            <button
              key={chat.id}
              className={`chat-dot ${chat.id === activeChatId ? 'active' : ''}`}
              onClick={() => onSelect(chat.id)}
              title={chat.title}
            >
              {chat.title.charAt(0).toUpperCase() || '?'}
            </button>
          ) : (
            <ChatItem
              key={chat.id}
              chat={chat}
              active={chat.id === activeChatId}
              onSelect={onSelect}
              onRename={onRename}
              onDelete={onDelete}
            />
          )
        ))}
        {!collapsed && chats.length === 0 && (
          <div className="empty-search">No chats match your search.</div>
        )}
      </div>
    </aside>
  );
}

/* ------------------------------- Music widget ------------------------------ */

function MusicWidget() {
  const [trackIndex, setTrackIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolume] = useState(0.5);
  const [expanded, setExpanded] = useState(true);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const audioRef = useRef(null);
  const track = MUSIC_TRACKS[trackIndex];

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume]);

  const attemptPlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const playPromise = audio.play();
    if (playPromise?.catch) {
      playPromise
        .then(() => { setIsPlaying(true); setAutoplayBlocked(false); })
        .catch(() => { setIsPlaying(false); setAutoplayBlocked(true); });
    } else {
      setIsPlaying(true);
    }
  }, []);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      attemptPlay();
    }
  };

  const nextTrack = () => {
    setTrackIndex((i) => (i + 1) % MUSIC_TRACKS.length);
    // Small delay so the new <audio src> has mounted before we try to play it.
    setTimeout(() => { if (isPlaying) attemptPlay(); }, 60);
  };

  return (
    <div className={`music-widget ${expanded ? '' : 'minimized'}`}>
      {expanded ? (
        <>
          <button className="music-minimize-btn" onClick={() => setExpanded(false)} title="Minimize">
            <IconX />
          </button>
          <div className="music-top">
            <div className={`album-art ${isPlaying ? 'spinning' : ''}`}
              style={{ background: `radial-gradient(circle at 35% 30%, ${track.coverColors[1]}55, transparent 60%), linear-gradient(135deg, ${track.coverColors[0]}, ${track.coverColors[1]})` }}
            >
              <div className="album-art-hole" />
            </div>
            <div className="music-meta">
              <span className="music-title">{track.title}</span>
              <span className="music-vibe">{track.vibe}</span>
              <span className="music-inspiration">{track.inspiration}</span>
            </div>
          </div>

          {autoplayBlocked && (
            <button className="autoplay-nudge" onClick={attemptPlay}>
              <IconPlay /> Tap to play
            </button>
          )}

          <div className="music-controls">
            <button className="music-btn primary" onClick={togglePlay} title={isPlaying ? 'Pause' : 'Play'}>
              {isPlaying ? <IconPause /> : <IconPlay />}
            </button>
            <button className="music-btn" onClick={nextTrack} title="Next track">
              <IconNext />
            </button>
            <div className="volume-wrap">
              <IconVolume />
              <input
                type="range"
                min="0" max="1" step="0.01"
                value={volume}
                onChange={(e) => setVolume(parseFloat(e.target.value))}
                className="volume-slider"
              />
            </div>
          </div>

          {/* Replace `track.src` with a real local file path, e.g. "/music/track1.mp3" */}
          <audio
            ref={audioRef}
            src={track.src || undefined}
            onEnded={nextTrack}
            onError={() => { setIsPlaying(false); }}
          />
        </>
      ) : (
        <button className="music-bubble-btn" onClick={() => setExpanded(true)} title="Open music widget">
          <IconMusic />
        </button>
      )}
    </div>
  );
}

/* ---------------------------------- App ------------------------------------ */

export default function App() {
  const initialData = useRef(null);
  if (initialData.current === null) {
    const loaded = loadChatsFromStorage();
    initialData.current = loaded || [createNewChat()];
  }

  const [chats, setChats] = useState(initialData.current);
  const [activeChatId, setActiveChatId] = useState(initialData.current[0].id);
  const [searchQuery, setSearchQuery] = useState('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [apiError, setApiError] = useState(null);
  const [freshMessageId, setFreshMessageId] = useState(null);

  const textareaRef = useRef(null);
  const messagesEndRef = useRef(null);

  // Persist every change to localStorage.
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(chats));
    } catch (e) {
      console.error('Failed to persist chats to localStorage', e);
    }
  }, [chats]);

  // Keep activeChatId valid if the active chat gets deleted.
  useEffect(() => {
    if (!chats.find((c) => c.id === activeChatId)) {
      setActiveChatId(chats[0]?.id ?? null);
    }
  }, [chats, activeChatId]);

  const activeChat = useMemo(
    () => chats.find((c) => c.id === activeChatId) || null,
    [chats, activeChatId]
  );

  const filteredChats = useMemo(() => {
    const sorted = [...chats].sort((a, b) => b.updatedAt - a.updatedAt);
    if (!searchQuery.trim()) return sorted;
    const q = searchQuery.toLowerCase();
    return sorted.filter((c) => c.title.toLowerCase().includes(q));
  }, [chats, searchQuery]);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [activeChat?.messages.length, isLoading, scrollToBottom]);

  const handleNewChat = useCallback(() => {
    const fresh = createNewChat();
    setChats((prev) => [fresh, ...prev]);
    setActiveChatId(fresh.id);
    setInputValue('');
    setApiError(null);
    setMobileSidebarOpen(false);
  }, []);

  const handleRename = useCallback((id, newTitle) => {
    setChats((prev) => prev.map((c) => (c.id === id ? { ...c, title: newTitle } : c)));
  }, []);

  const handleDelete = useCallback((id) => {
    setChats((prev) => {
      const remaining = prev.filter((c) => c.id !== id);
      return remaining.length ? remaining : [createNewChat()];
    });
  }, []);

  const handleInputChange = (e) => {
    setInputValue(e.target.value);
    const ta = textareaRef.current;
    if (ta) {
      ta.style.height = 'auto';
      ta.style.height = `${Math.min(ta.scrollHeight, 160)}px`;
    }
  };

  const runAssistantTurn = useCallback(async (chatForPrompt, historyMessages) => {
    setIsLoading(true);
    setApiError(null);
    try {
      const systemPrompt = buildSystemPrompt(chatForPrompt);
      const reply = await callGroq(historyMessages, systemPrompt);
      const assistantMsg = { id: uid(), role: 'assistant', content: reply, timestamp: Date.now() };
      setChats((prev) =>
        prev.map((c) =>
          c.id === chatForPrompt.id
            ? { ...c, messages: [...historyMessages, assistantMsg], updatedAt: Date.now() }
            : c
        )
      );
      setFreshMessageId(assistantMsg.id);
    } catch (err) {
      setApiError(err.message || 'Something went wrong talking to Groq.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  const handleSend = useCallback(() => {
    const text = inputValue.trim();
    if (!text || isLoading || !activeChat) return;
    setInputValue('');
    if (textareaRef.current) textareaRef.current.style.height = 'auto';

    const isFirstReply = !activeChat.target;
    const newTarget = isFirstReply ? text : activeChat.target;
    const isProtected = isFirstReply ? detectProtected(text) : activeChat.isProtectedTarget;
    const newTitle = isFirstReply ? truncate(text, 40) : activeChat.title;

    const userMsg = { id: uid(), role: 'user', content: text, timestamp: Date.now() };
    const updatedMessages = [...activeChat.messages, userMsg];
    const chatForPrompt = {
      ...activeChat,
      title: newTitle,
      target: newTarget,
      isProtectedTarget: isProtected,
    };

    setChats((prev) =>
      prev.map((c) =>
        c.id === activeChat.id
          ? { ...c, title: newTitle, target: newTarget, isProtectedTarget: isProtected, messages: updatedMessages, updatedAt: Date.now() }
          : c
      )
    );

    runAssistantTurn(chatForPrompt, updatedMessages);
  }, [inputValue, isLoading, activeChat, runAssistantTurn]);

  const handleRegenerate = useCallback((messageId) => {
    if (!activeChat || isLoading) return;
    const idx = activeChat.messages.findIndex((m) => m.id === messageId);
    if (idx === -1) return;
    const truncated = activeChat.messages.slice(0, idx);
    setChats((prev) => prev.map((c) => (c.id === activeChat.id ? { ...c, messages: truncated } : c)));
    runAssistantTurn(activeChat, truncated);
  }, [activeChat, isLoading, runAssistantTurn]);

  const handleRetry = useCallback(() => {
    if (!activeChat || isLoading) return;
    runAssistantTurn(activeChat, activeChat.messages);
  }, [activeChat, isLoading, runAssistantTurn]);

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <>
      <style>{STYLES}</style>
      <div className="app-root">
        <div className="bg-blob blob-1" />
        <div className="bg-blob blob-2" />
        <div className="bg-blob blob-3" />

        {mobileSidebarOpen && (
          <div className="sidebar-backdrop" onClick={() => setMobileSidebarOpen(false)} />
        )}

        <Sidebar
          chats={filteredChats}
          activeChatId={activeChatId}
          collapsed={sidebarCollapsed}
          mobileOpen={mobileSidebarOpen}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onSelect={(id) => { setActiveChatId(id); setMobileSidebarOpen(false); }}
          onNewChat={handleNewChat}
          onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
          onRename={handleRename}
          onDelete={handleDelete}
        />

        <div className="main">
          <header className="top-bar">
            <button className="icon-btn mobile-menu-btn" onClick={() => setMobileSidebarOpen(true)} aria-label="Open menu">
              <IconMenu />
            </button>
            <h1 className="chat-title">{activeChat ? activeChat.title : 'NaitikHasRizz'}</h1>
          </header>

          {!GROQ_API_KEY && (
            <div className="api-key-banner">
              ⚠️ No Groq API key found. Add <code>VITE_GROQ_API_KEY</code> to your <code>.env</code> file and restart your dev server.
            </div>
          )}

          <div className="messages-container">
            {activeChat?.messages.map((msg) => (
              <MessageBubble
                key={msg.id}
                message={msg}
                isFresh={msg.id === freshMessageId}
                onProgress={scrollToBottom}
                onRegenerate={msg.role === 'assistant' ? () => handleRegenerate(msg.id) : undefined}
              />
            ))}
            {isLoading && <TypingIndicator />}
            {apiError && (
              <div className="error-bubble">
                <span>⚠️ {apiError}</span>
                <button onClick={handleRetry}>Retry</button>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <div className="input-area">
            <textarea
              ref={textareaRef}
              className="chat-input"
              placeholder="Type your message... (Shift+Enter for a new line)"
              value={inputValue}
              onChange={handleInputChange}
              onKeyDown={handleKeyDown}
              rows={1}
              disabled={isLoading}
            />
            <button
              className={`send-btn ${inputValue.trim() ? 'active' : ''}`}
              onClick={handleSend}
              disabled={isLoading || !inputValue.trim()}
              aria-label="Send message"
            >
              {isLoading ? <Spinner /> : <IconSend />}
            </button>
          </div>
        </div>

        <MusicWidget />
      </div>
    </>
  );
}

/* ---------------------------------- Styles ---------------------------------- */

const STYLES = `
@import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap');

:root {
  --bg-black: #050509;
  --bg-black-2: #0a0a13;
  --neon-blue: #00e5ff;
  --neon-red: #ff2f6b;
  --neon-purple: #a742ff;
  --glass-bg: rgba(255, 255, 255, 0.045);
  --glass-bg-strong: rgba(255, 255, 255, 0.08);
  --glass-border: rgba(255, 255, 255, 0.09);
  --text-primary: #f3f3fb;
  --text-secondary: #9797b3;
  --text-muted: #67677f;
  --radius-lg: 20px;
  --radius-md: 14px;
  --radius-sm: 9px;
}

* { box-sizing: border-box; }

html, body, #root { height: 100%; margin: 0; }

body {
  background: var(--bg-black);
  font-family: 'Space Grotesk', -apple-system, BlinkMacSystemFont, sans-serif;
  color: var(--text-primary);
  -webkit-font-smoothing: antialiased;
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; }
}

/* ---------- scrollbars ---------- */
::-webkit-scrollbar { width: 7px; height: 7px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb {
  background: linear-gradient(180deg, var(--neon-blue), var(--neon-purple));
  border-radius: 10px;
}

/* ---------- layout shell ---------- */
.app-root {
  position: relative;
  display: flex;
  height: 100vh;
  width: 100vw;
  overflow: hidden;
  background: radial-gradient(circle at 20% 10%, #0d0a1c 0%, var(--bg-black) 55%);
}

.bg-blob {
  position: fixed;
  border-radius: 50%;
  filter: blur(90px);
  opacity: 0.35;
  z-index: 0;
  pointer-events: none;
}
.blob-1 { width: 420px; height: 420px; background: var(--neon-blue); top: -10%; left: -8%; animation: floatBlob 16s ease-in-out infinite; }
.blob-2 { width: 460px; height: 460px; background: var(--neon-purple); bottom: -15%; right: -10%; animation: floatBlob 20s ease-in-out infinite reverse; }
.blob-3 { width: 320px; height: 320px; background: var(--neon-red); top: 40%; left: 45%; animation: floatBlob 24s ease-in-out infinite; opacity: 0.22; }

@keyframes floatBlob {
  0%, 100% { transform: translate(0, 0) scale(1); }
  33% { transform: translate(50px, -40px) scale(1.12); }
  66% { transform: translate(-35px, 30px) scale(0.92); }
}

.sidebar-backdrop {
  position: fixed; inset: 0; background: rgba(0,0,0,0.55);
  backdrop-filter: blur(3px); z-index: 30; display: none;
}

/* ---------- sidebar ---------- */
.sidebar {
  position: relative;
  z-index: 20;
  width: 280px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px 14px;
  background: var(--glass-bg);
  backdrop-filter: blur(24px) saturate(140%);
  border-right: 1px solid var(--glass-border);
  transition: width 0.35s cubic-bezier(0.4, 0, 0.2, 1), padding 0.35s ease;
}
.sidebar.collapsed { width: 76px; padding: 18px 10px; align-items: center; }

.sidebar-header { display: flex; align-items: center; justify-content: space-between; padding: 0 4px; }
.logo-text {
  font-weight: 700;
  font-size: 1.05rem;
  background: linear-gradient(90deg, var(--neon-blue), var(--neon-purple), var(--neon-red), var(--neon-blue));
  background-size: 300% auto;
  -webkit-background-clip: text; background-clip: text; color: transparent;
  animation: gradientShift 6s linear infinite;
  white-space: nowrap;
}
@keyframes gradientShift { to { background-position: 300% center; } }

.icon-btn {
  display: inline-flex; align-items: center; justify-content: center;
  width: 34px; height: 34px; border-radius: var(--radius-sm);
  background: transparent; border: 1px solid transparent; color: var(--text-secondary);
  cursor: pointer; transition: all 0.2s ease;
}
.icon-btn:hover { background: var(--glass-bg-strong); color: var(--neon-blue); border-color: var(--glass-border); }
.icon-btn:focus-visible, button:focus-visible, input:focus-visible, textarea:focus-visible {
  outline: 2px solid var(--neon-blue); outline-offset: 2px;
}

.new-chat-btn {
  display: flex; align-items: center; justify-content: center; gap: 8px;
  width: 100%; padding: 11px 14px; border-radius: var(--radius-md);
  background: linear-gradient(120deg, rgba(0,229,255,0.14), rgba(167,66,255,0.14));
  border: 1px solid rgba(0, 229, 255, 0.35);
  color: var(--text-primary); font-weight: 600; font-size: 0.9rem;
  cursor: pointer; transition: all 0.25s ease;
  box-shadow: 0 0 0 rgba(0,229,255,0);
}
.new-chat-btn:hover {
  box-shadow: 0 0 22px rgba(0, 229, 255, 0.35), 0 0 22px rgba(167, 66, 255, 0.25);
  border-color: var(--neon-blue);
  transform: translateY(-1px);
}
.sidebar.collapsed .new-chat-btn { width: 44px; height: 44px; padding: 0; }

.search-wrap {
  display: flex; align-items: center; gap: 8px;
  padding: 8px 12px; border-radius: var(--radius-md);
  background: rgba(255,255,255,0.03); border: 1px solid var(--glass-border);
  color: var(--text-muted);
}
.search-input {
  flex: 1; background: transparent; border: none; outline: none;
  color: var(--text-primary); font-family: inherit; font-size: 0.85rem;
}
.search-input::placeholder { color: var(--text-muted); }

.chat-list { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 4px; padding-right: 2px; }

.chat-item {
  display: flex; align-items: center; justify-content: space-between; gap: 6px;
  padding: 10px 12px; border-radius: var(--radius-md);
  cursor: pointer; position: relative; overflow: hidden;
  border: 1px solid transparent;
  transition: background 0.2s ease, border-color 0.2s ease;
}
.chat-item:hover { background: var(--glass-bg-strong); }
.chat-item.active {
  background: linear-gradient(90deg, rgba(0,229,255,0.1), rgba(167,66,255,0.08));
  border-color: rgba(0, 229, 255, 0.3);
}
.chat-item.active::before {
  content: ''; position: absolute; left: 0; top: 8px; bottom: 8px; width: 3px;
  background: linear-gradient(180deg, var(--neon-blue), var(--neon-purple));
  border-radius: 4px;
}
.chat-item-title {
  font-size: 0.85rem; color: var(--text-primary); white-space: nowrap;
  overflow: hidden; text-overflow: ellipsis; flex: 1;
}
.chat-rename-input {
  flex: 1; background: rgba(255,255,255,0.06); border: 1px solid var(--neon-blue);
  border-radius: 6px; color: var(--text-primary); font-family: inherit;
  font-size: 0.85rem; padding: 3px 6px; outline: none;
}
.chat-item-actions { display: flex; gap: 2px; opacity: 0; transition: opacity 0.15s ease; flex-shrink: 0; }
.chat-item:hover .chat-item-actions { opacity: 1; }
.chat-icon-btn {
  width: 24px; height: 24px; display: inline-flex; align-items: center; justify-content: center;
  background: transparent; border: none; color: var(--text-secondary); cursor: pointer; border-radius: 6px;
  transition: all 0.15s ease;
}
.chat-icon-btn:hover { background: rgba(255,255,255,0.1); color: var(--neon-blue); }
.chat-icon-btn.danger:hover { color: var(--neon-red); }
.chat-icon-btn.confirm-yes:hover { color: #4ade80; }

.chat-dot {
  width: 40px; height: 40px; border-radius: 50%; flex-shrink: 0;
  background: var(--glass-bg-strong); border: 1px solid var(--glass-border);
  color: var(--text-secondary); font-weight: 700; cursor: pointer;
  display: flex; align-items: center; justify-content: center; transition: all 0.2s ease;
}
.chat-dot.active { border-color: var(--neon-blue); color: var(--neon-blue); box-shadow: 0 0 14px rgba(0,229,255,0.35); }
.chat-dot:hover { transform: scale(1.08); }

.empty-search { color: var(--text-muted); font-size: 0.8rem; text-align: center; padding: 16px 4px; }

/* ---------- main column ---------- */
.main { position: relative; z-index: 5; flex: 1; min-width: 0; display: flex; flex-direction: column; height: 100vh; }

.top-bar {
  display: flex; align-items: center; gap: 12px;
  padding: 16px 22px; background: var(--glass-bg); backdrop-filter: blur(18px);
  border-bottom: 1px solid var(--glass-border);
}
.chat-title { font-size: 1rem; font-weight: 600; margin: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mobile-menu-btn { display: none; }

.api-key-banner {
  padding: 10px 22px; font-size: 0.8rem; color: #ffd27a;
  background: rgba(255, 180, 60, 0.08); border-bottom: 1px solid rgba(255, 180, 60, 0.25);
}
.api-key-banner code { background: rgba(255,255,255,0.08); padding: 1px 5px; border-radius: 4px; }

.messages-container {
  flex: 1; overflow-y: auto; padding: 26px 8% 12px; display: flex; flex-direction: column; gap: 4px;
}

.message-row { display: flex; margin-bottom: 14px; animation: messageIn 0.35s cubic-bezier(0.2, 0.8, 0.2, 1); }
.message-row.user { justify-content: flex-end; }
.message-row.assistant { justify-content: flex-start; }
@keyframes messageIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }

.message-bubble {
  max-width: 72%; padding: 14px 18px; border-radius: 18px;
  position: relative; backdrop-filter: blur(16px);
}
.message-bubble.assistant {
  background: linear-gradient(145deg, rgba(0,229,255,0.07), rgba(167,66,255,0.06));
  border: 1px solid rgba(0, 229, 255, 0.22);
  border-top-left-radius: 4px;
  box-shadow: 0 0 24px rgba(0, 229, 255, 0.06);
}
.message-bubble.user {
  background: linear-gradient(145deg, rgba(255,47,107,0.22), rgba(167,66,255,0.22));
  border: 1px solid rgba(255, 47, 107, 0.35);
  border-top-right-radius: 4px;
  box-shadow: 0 0 24px rgba(255, 47, 107, 0.08);
}
.message-content { font-size: 0.92rem; line-height: 1.55; word-wrap: break-word; }
.message-footer { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 6px; }
.message-time { font-size: 0.68rem; color: var(--text-muted); }
.message-actions { display: flex; gap: 6px; opacity: 0; transition: opacity 0.15s ease; }
.message-bubble:hover .message-actions { opacity: 1; }
.msg-action-btn {
  width: 22px; height: 22px; display: inline-flex; align-items: center; justify-content: center;
  background: rgba(255,255,255,0.05); border: 1px solid var(--glass-border); border-radius: 6px;
  color: var(--text-secondary); cursor: pointer; transition: all 0.15s ease;
}
.msg-action-btn:hover { color: var(--neon-blue); border-color: var(--neon-blue); }

.md-paragraph { margin: 0 0 8px; }
.md-paragraph:last-child { margin-bottom: 0; }
.md-heading { margin: 10px 0 6px; color: var(--neon-blue); }
.md-list { margin: 6px 0; padding-left: 20px; }
.md-list li { margin-bottom: 4px; }
.inline-code {
  background: rgba(255,255,255,0.08); color: var(--neon-blue);
  padding: 1px 6px; border-radius: 5px; font-family: 'JetBrains Mono', monospace; font-size: 0.85em;
}

.code-block {
  margin: 8px 0; border-radius: var(--radius-sm); overflow: hidden;
  border: 1px solid rgba(167, 66, 255, 0.3); background: #0a0a14;
}
.code-block-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 6px 12px; background: rgba(167, 66, 255, 0.1); font-size: 0.72rem;
}
.code-lang { color: var(--neon-purple); text-transform: uppercase; letter-spacing: 0.05em; }
.code-copy-btn {
  display: flex; align-items: center; gap: 5px; background: transparent; border: none;
  color: var(--text-secondary); cursor: pointer; font-family: inherit; font-size: 0.72rem;
}
.code-copy-btn:hover { color: var(--neon-blue); }
.code-block pre { margin: 0; padding: 12px 14px; overflow-x: auto; }
.code-block code { font-family: 'JetBrains Mono', monospace; font-size: 0.82rem; color: #d8d8f0; white-space: pre; }

.typing-bubble { display: flex; gap: 5px; padding: 16px 20px; align-items: center; }
.typing-dot {
  width: 7px; height: 7px; border-radius: 50%;
  background: linear-gradient(135deg, var(--neon-blue), var(--neon-purple));
  animation: bounceDot 1.2s infinite ease-in-out;
}
.typing-dot:nth-child(2) { animation-delay: 0.15s; }
.typing-dot:nth-child(3) { animation-delay: 0.3s; }
@keyframes bounceDot { 0%, 60%, 100% { transform: translateY(0); opacity: 0.5; } 30% { transform: translateY(-6px); opacity: 1; } }

.error-bubble {
  align-self: center; display: flex; align-items: center; gap: 12px;
  padding: 10px 16px; border-radius: var(--radius-md);
  background: rgba(255, 47, 107, 0.08); border: 1px solid rgba(255, 47, 107, 0.35);
  color: #ffb4c6; font-size: 0.8rem; margin: 8px 0;
}
.error-bubble button {
  background: rgba(255,255,255,0.08); border: 1px solid rgba(255,47,107,0.5); color: #fff;
  border-radius: 7px; padding: 4px 12px; cursor: pointer; font-family: inherit; font-size: 0.75rem;
}
.error-bubble button:hover { background: rgba(255,47,107,0.25); }

/* ---------- input area ---------- */
.input-area {
  display: flex; align-items: flex-end; gap: 10px;
  padding: 14px 8% 20px; background: linear-gradient(0deg, var(--bg-black) 40%, transparent);
}
.chat-input {
  flex: 1; resize: none; max-height: 160px; min-height: 46px;
  padding: 13px 16px; border-radius: var(--radius-md);
  background: var(--glass-bg-strong); border: 1px solid var(--glass-border);
  color: var(--text-primary); font-family: inherit; font-size: 0.9rem; line-height: 1.4;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}
.chat-input::placeholder { color: var(--text-muted); }
.chat-input:focus { border-color: var(--neon-blue); box-shadow: 0 0 16px rgba(0, 229, 255, 0.2); outline: none; }
.chat-input:disabled { opacity: 0.6; }

.send-btn {
  flex-shrink: 0; width: 46px; height: 46px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  background: rgba(255,255,255,0.06); border: 1px solid var(--glass-border);
  color: var(--text-muted); cursor: pointer; transition: all 0.25s ease;
}
.send-btn.active {
  background: linear-gradient(135deg, var(--neon-blue), var(--neon-purple));
  color: #fff; border-color: transparent;
  box-shadow: 0 0 18px rgba(0, 229, 255, 0.45);
}
.send-btn.active:hover { transform: scale(1.08) rotate(6deg); box-shadow: 0 0 26px rgba(167, 66, 255, 0.55); }
.send-btn:disabled { cursor: not-allowed; }

.spinner {
  width: 16px; height: 16px; border-radius: 50%;
  border: 2px solid rgba(255,255,255,0.3); border-top-color: #fff;
  animation: spin 0.7s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }

/* ---------- music widget ---------- */
.music-widget {
  position: fixed; bottom: 20px; right: 20px; z-index: 40;
  width: 230px; padding: 14px; border-radius: var(--radius-lg);
  background: rgba(15, 15, 25, 0.55); backdrop-filter: blur(22px) saturate(150%);
  border: 1px solid var(--glass-border);
  box-shadow: 0 8px 32px rgba(0,0,0,0.45), 0 0 24px rgba(167, 66, 255, 0.12);
  transition: all 0.3s ease;
}
.music-widget.minimized { width: auto; padding: 0; background: transparent; border: none; box-shadow: none; }

.music-minimize-btn {
  position: absolute; top: 8px; right: 8px; width: 20px; height: 20px;
  display: flex; align-items: center; justify-content: center;
  background: rgba(255,255,255,0.06); border: none; border-radius: 50%;
  color: var(--text-secondary); cursor: pointer;
}
.music-minimize-btn:hover { color: var(--neon-red); }

.music-bubble-btn {
  width: 52px; height: 52px; border-radius: 50%;
  background: linear-gradient(135deg, var(--neon-blue), var(--neon-purple));
  border: none; color: #fff; display: flex; align-items: center; justify-content: center;
  cursor: pointer; box-shadow: 0 0 20px rgba(167, 66, 255, 0.45);
  transition: transform 0.2s ease;
}
.music-bubble-btn:hover { transform: scale(1.08); }

.music-top { display: flex; gap: 10px; align-items: center; margin-bottom: 10px; }
.album-art {
  width: 52px; height: 52px; border-radius: 50%; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center;
  box-shadow: 0 0 14px rgba(0,0,0,0.4), inset 0 0 12px rgba(255,255,255,0.08);
  border: 1px solid rgba(255,255,255,0.15);
}
.album-art.spinning { animation: spinDisc 6s linear infinite; }
@keyframes spinDisc { to { transform: rotate(360deg); } }
.album-art-hole { width: 10px; height: 10px; border-radius: 50%; background: #050509; border: 1px solid rgba(255,255,255,0.2); }

.music-meta { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.music-title { font-size: 0.78rem; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.music-vibe { font-size: 0.68rem; color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.music-inspiration { font-size: 0.62rem; color: var(--text-muted); font-style: italic; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.autoplay-nudge {
  display: flex; align-items: center; justify-content: center; gap: 6px;
  width: 100%; padding: 7px; margin-bottom: 8px; border-radius: var(--radius-sm);
  background: rgba(0, 229, 255, 0.12); border: 1px solid rgba(0, 229, 255, 0.4);
  color: var(--neon-blue); font-size: 0.7rem; cursor: pointer; font-family: inherit;
  animation: pulseGlow 1.6s ease-in-out infinite;
}
@keyframes pulseGlow { 0%, 100% { box-shadow: 0 0 0 rgba(0,229,255,0.3); } 50% { box-shadow: 0 0 14px rgba(0,229,255,0.4); } }

.music-controls { display: flex; align-items: center; gap: 8px; }
.music-btn {
  width: 32px; height: 32px; border-radius: 50%; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center;
  background: rgba(255,255,255,0.06); border: 1px solid var(--glass-border);
  color: var(--text-primary); cursor: pointer; transition: all 0.2s ease;
}
.music-btn:hover { border-color: var(--neon-blue); color: var(--neon-blue); }
.music-btn.primary {
  background: linear-gradient(135deg, var(--neon-red), var(--neon-purple));
  border: none; color: #fff; box-shadow: 0 0 14px rgba(255, 47, 107, 0.35);
}
.music-btn.primary:hover { transform: scale(1.08); }

.volume-wrap { display: flex; align-items: center; gap: 6px; flex: 1; color: var(--text-secondary); }
.volume-slider {
  flex: 1; height: 3px; -webkit-appearance: none; appearance: none;
  background: rgba(255,255,255,0.15); border-radius: 4px; outline: none;
}
.volume-slider::-webkit-slider-thumb {
  -webkit-appearance: none; width: 11px; height: 11px; border-radius: 50%;
  background: var(--neon-blue); box-shadow: 0 0 8px rgba(0,229,255,0.7); cursor: pointer;
}
.volume-slider::-moz-range-thumb {
  width: 11px; height: 11px; border-radius: 50%; border: none;
  background: var(--neon-blue); box-shadow: 0 0 8px rgba(0,229,255,0.7); cursor: pointer;
}

/* ---------- responsive ---------- */
@media (max-width: 860px) {
  .sidebar {
    position: fixed; top: 0; bottom: 0; left: -300px; height: 100vh; z-index: 35;
    box-shadow: 20px 0 60px rgba(0,0,0,0.5);
  }
  .sidebar.mobile-open { left: 0; }
  .sidebar-backdrop { display: block; }
  .mobile-menu-btn { display: inline-flex; }
  .message-bubble { max-width: 88%; }
  .messages-container { padding: 20px 4% 8px; }
  .input-area { padding: 12px 4% 16px; }
  .music-widget { right: 12px; bottom: 12px; width: 200px; transform: scale(0.94); }
}

@media (max-width: 480px) {
  .music-widget { width: 180px; }
  .music-inspiration { display: none; }
}
`;