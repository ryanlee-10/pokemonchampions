import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { MessageSquare, ScrollText, Send, X, Sparkles, ArrowUp, ArrowDown } from 'lucide-react';
import type { LogMeta } from '../engine/battleEngine';
import { peerManager } from '../network/peerManager';
import { useAppStore } from '../app/store';
import { DRAWER_PANEL, INSTANT_TRANSITION, MODAL_BACKDROP } from '../motion/presets';

let nextChatMsgSeq = 1;
const createChatMsgId = () => `msg-${Date.now()}-${nextChatMsgSeq++}`;

export interface ChatMessage {
  id: string;
  sender: string;
  isMe: boolean;
  text: string;
  time: string;
}

interface BattleSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  turn: number;
  battleLog: { text: string; meta?: LogMeta }[];
  isMultiplayer: boolean;
  opponentName?: string;
}

export const BattleSidebar: React.FC<BattleSidebarProps> = ({
  isOpen,
  onClose,
  turn,
  battleLog,
  isMultiplayer,
  opponentName = 'Opponent',
}) => {
  const [activeTab, setActiveTab] = useState<'LOG' | 'CHAT'>('LOG');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    {
      id: 'init-1',
      sender: 'System',
      isMe: false,
      text: 'Battle connected. Good luck, Trainers!',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [inputText, setInputText] = useState('');
  const logEndRef = useRef<HTMLDivElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const storeReducedMotion = useAppStore((s) => s.settings.reducedMotion);
  const systemReducedMotion = useReducedMotion();
  const reducedMotion = storeReducedMotion || Boolean(systemReducedMotion);

  // Auto-scroll log
  useEffect(() => {
    if (activeTab === 'LOG' && isOpen) {
      logEndRef.current?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
    }
  }, [battleLog, activeTab, isOpen, reducedMotion]);

  // Auto-scroll chat
  useEffect(() => {
    if (activeTab === 'CHAT' && isOpen) {
      chatEndRef.current?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
    }
  }, [chatMessages, activeTab, isOpen, reducedMotion]);

  // Handle incoming chat messages over PeerJS
  useEffect(() => {
    if (!isMultiplayer) return;

    const handleMsg = (msg: { type: string; payload?: { sender?: string; text?: string } }) => {
      if (msg.type === 'CHAT_MESSAGE') {
        setChatMessages((prev) => [
          ...prev,
          {
            id: createChatMsgId(),
            sender: msg.payload?.sender || opponentName,
            isMe: false,
            text: msg.payload?.text || '',
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
      }
    };

    peerManager.addMessageListener?.(handleMsg);
    return () => {
      peerManager.removeMessageListener?.(handleMsg);
    };
  }, [isMultiplayer, opponentName]);

  const handleSendMessage = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputText.trim()) return;

    const newMsg: ChatMessage = {
      id: createChatMsgId(),
      sender: 'You',
      isMe: true,
      text: inputText.trim(),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setChatMessages((prev) => [...prev, newMsg]);

    if (isMultiplayer) {
      peerManager.sendMessage('CHAT_MESSAGE', { text: inputText.trim(), sender: 'Player' });
    }

    setInputText('');
  };

  const sendQuickChat = (phrase: string) => {
    const newMsg: ChatMessage = {
      id: createChatMsgId(),
      sender: 'You',
      isMe: true,
      text: phrase,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setChatMessages((prev) => [...prev, newMsg]);

    if (isMultiplayer) {
      peerManager.sendMessage('CHAT_MESSAGE', { text: phrase, sender: 'Player' });
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop blur on small screens */}
          <motion.div
            className="bv-sb-backdrop"
            variants={reducedMotion ? undefined : MODAL_BACKDROP}
            initial={reducedMotion ? { opacity: 0 } : 'hidden'}
            animate={reducedMotion ? { opacity: 1 } : 'show'}
            exit={reducedMotion ? { opacity: 0 } : 'exit'}
            transition={reducedMotion ? INSTANT_TRANSITION : undefined}
            onClick={onClose}
          />

          {/* Slide-out Drawer Panel */}
          <motion.aside
            className="bv-sb-drawer"
            variants={reducedMotion ? undefined : DRAWER_PANEL}
            initial={reducedMotion ? { opacity: 0 } : 'hidden'}
            animate={reducedMotion ? { opacity: 1 } : 'show'}
            exit={reducedMotion ? { opacity: 0 } : 'exit'}
            transition={reducedMotion ? INSTANT_TRANSITION : undefined}
          >
            {/* Header with Dual Tabs */}
            <div className="bv-sb-head">
              <div className="bv-sb-tabs">
                <button
                  type="button"
                  onClick={() => setActiveTab('LOG')}
                  className={`bv-sb-tab ${activeTab === 'LOG' ? 'active' : ''}`}
                >
                  <ScrollText size={16} />
                  <span>Battle Log</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('CHAT')}
                  className={`bv-sb-tab ${activeTab === 'CHAT' ? 'active' : ''}`}
                >
                  <MessageSquare size={16} />
                  <span>Chat</span>
                </button>
              </div>

              <button
                type="button"
                className="bv-sb-close"
                onClick={onClose}
                aria-label="Close battle sidebar"
              >
                <X size={16} />
              </button>
            </div>

            {/* TAB CONTENT: BATTLE LOG */}
            {activeTab === 'LOG' && (
              <div className="bv-sb-log-stream">
                <div className="bv-sb-turn-banner">
                  Turn {turn > 0 ? turn : 1} In Progress
                </div>

                {battleLog.map((log, idx) => {
                  const isAbility =
                    log.meta?.kind === 'ability' ||
                    log.text.includes('Ability:') ||
                    log.text.includes('Trace') ||
                    log.text.includes('Intimidate') ||
                    log.text.includes('Surge');
                  const isStatDown =
                    (log.meta?.kind === 'stat' && log.meta.dir === 'down') ||
                    log.text.includes('fell') ||
                    log.text.includes('dropped') ||
                    log.text.includes('lowered');
                  const isStatUp =
                    (log.meta?.kind === 'stat' && log.meta.dir === 'up') ||
                    log.text.includes('rose') ||
                    log.text.includes('boosted');
                  const isWeatherTerrain =
                    log.text.includes('rain') || log.text.includes('sun') || log.text.includes('terrain');
                  const isFainted = log.text.includes('fainted');

                  const toneCls = isAbility
                    ? 'is-ability'
                    : isStatDown
                    ? 'is-stat-down'
                    : isStatUp
                    ? 'is-stat-up'
                    : isFainted
                    ? 'is-faint'
                    : isWeatherTerrain
                    ? 'is-field'
                    : 'is-default';

                  return (
                    <div key={`log-${idx}`} className={`bv-sb-log-card ${toneCls}`}>
                      <div className="bv-sb-log-meta">
                        {isAbility && <Sparkles size={14} className="bv-sb-icon-ability" />}
                        {isStatDown && <ArrowDown size={14} className="bv-sb-icon-down" />}
                        {isStatUp && <ArrowUp size={14} className="bv-sb-icon-up" />}
                        <span className="bv-sb-log-kind">
                          {isAbility
                            ? 'Ability'
                            : isStatDown
                            ? 'Stat Drop'
                            : isStatUp
                            ? 'Stat Boost'
                            : isFainted
                            ? 'Faint'
                            : isWeatherTerrain
                            ? 'Field'
                            : 'Action'}
                        </span>
                      </div>
                      <div className="bv-sb-log-text">{log.text}</div>
                    </div>
                  );
                })}
                <div ref={logEndRef} />
              </div>
            )}

            {/* TAB CONTENT: CHAT */}
            {activeTab === 'CHAT' && (
              <div className="bv-sb-chat-wrap">
                {/* Chat message stream */}
                <div className="bv-sb-chat-stream">
                  {chatMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`bv-sb-chat-msg ${msg.isMe ? 'is-me' : 'is-them'}`}
                    >
                      <span className="bv-sb-chat-meta">
                        {msg.sender} • {msg.time}
                      </span>
                      <div className={`bv-sb-chat-bubble ${msg.isMe ? 'is-me' : 'is-them'}`}>
                        {msg.text}
                      </div>
                    </div>
                  ))}
                  <div ref={chatEndRef} />
                </div>

                {/* Quick Chat Pills */}
                <div className="bv-sb-quick-bar">
                  {['Good luck!', 'Nice move!', 'GG!', 'Well played!'].map((phrase) => (
                    <button
                      key={phrase}
                      type="button"
                      className="bv-sb-quick-pill"
                      onClick={() => sendQuickChat(phrase)}
                    >
                      {phrase}
                    </button>
                  ))}
                </div>

                {/* Input Bar */}
                <form className="bv-sb-input-bar" onSubmit={handleSendMessage}>
                  <input
                    type="text"
                    className="bv-sb-input"
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    placeholder="Type a message..."
                  />
                  <button type="submit" className="bv-sb-send-btn" aria-label="Send message">
                    <Send size={16} />
                  </button>
                </form>
              </div>
            )}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
};
