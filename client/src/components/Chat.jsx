import { useEffect, useRef, useState } from 'react';
import { TeamBadge } from './ui.jsx';

export default function Chat({ chat, act, compact }) {
  const [text, setText] = useState('');
  const listRef = useRef(null);
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat.length]);

  async function send(e) {
    e.preventDefault();
    if (!text.trim()) return;
    const res = await act('chat', { text });
    if (res.ok) setText('');
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={listRef} className={`scroll-thin flex-1 space-y-2 overflow-y-auto pr-1 ${compact ? 'max-h-64' : 'min-h-[12rem]'}`} aria-live="polite">
        {chat.length === 0 && <p className="py-6 text-center text-sm text-haze">No messages yet. Say hello to the room.</p>}
        {chat.map((m) => (
          <div key={m.id} className="flex items-start gap-2 text-sm">
            {m.team ? <TeamBadge code={m.team} size={22} /> : <span className="mt-0.5 rounded-sm bg-gold px-1 text-[10px] font-bold text-night">HOST</span>}
            <p className="min-w-0 break-words">
              <span className={`font-semibold ${m.admin ? 'text-gold' : 'text-lilac'}`}>{m.name}</span> <span className="text-chalk/90">{m.text}</span>
            </p>
          </div>
        ))}
      </div>
      <form onSubmit={send} className="mt-2 flex gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={240}
          placeholder="Message the room"
          aria-label="Chat message"
          className="min-w-0 flex-1 rounded border border-line bg-night/70 px-3 py-1.5 text-sm focus:border-lilac focus:outline-none"
        />
        <button className="rounded bg-volt px-3 text-sm font-semibold">Send</button>
      </form>
    </div>
  );
}
