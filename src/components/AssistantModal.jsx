import React, { useState } from 'react';
import { X, Bot, Send, Sparkles } from 'lucide-react';
import { finosApi } from '../services/finosApi';

const PERSONA_PROMPTS = {
  teenager: [
    'Can I afford ₹450?',
    'How much can I spend today?',
    'How is my savings goal going?'
  ],
  student: [
    'Can I afford ₹450?',
    'Where am I overspending?',
    'Why is this feature ranked #1?'
  ],
  professional: [
    'Will I have enough money for rent and EMI?',
    'Can I afford ₹5000?',
    'Why is this feature ranked #1?'
  ],
  parent: [
    'Will I have enough money for bills?',
    'How much can I spend today?',
    'Any pending child approvals?'
  ],
  business: [
    'Which customers owe my business money?',
    'What happens if a customer pays late?',
    'Can I afford ₹8000?'
  ]
};

export default function AssistantModal({ isOpen, onClose, profileId, personaConfig }) {
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const prompts = PERSONA_PROMPTS[personaConfig.id] || PERSONA_PROMPTS.student;

  const askQuestion = async (text) => {
    const q = text.trim();
    if (!q || loading) return;

    const userMsg = { id: `u_${Date.now()}`, role: 'user', text: q };
    setMessages((prev) => [...prev, userMsg]);
    setQuestion('');
    setLoading(true);

    try {
      const res = await finosApi.queryAssistant({ profileId, question: q });
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: res.answer,
          toolsUsed: res.toolsUsed || [],
          disclaimer: res.disclaimer
        }
      ]);
    } catch (_err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'assistant',
          text: 'Context Assistant could not reach the backend API. Start the backend server on port 4000 to run deterministic financial tools.',
          toolsUsed: []
        }
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-sheet-container"
        style={{ maxWidth: 480, height: '80vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div className="modal-title-row">
            <Bot size={20} style={{ color: personaConfig.theme.accent }} />
            <div>
              <h3>FinOS Financial Assistant</h3>
              <p className="modal-subtitle">
                Context-aware deterministic tools • {personaConfig.label}
              </p>
            </div>
          </div>
          <button type="button" className="modal-close-btn" onClick={onClose} aria-label="Close assistant">
            <X size={20} />
          </button>
        </div>

        {/* Quick Prompt Chips */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '0.75rem' }}>
          {prompts.map((p) => (
            <button
              key={p}
              type="button"
              className="finos-action-pill"
              onClick={() => askQuestion(p)}
            >
              <Sparkles size={11} />
              <span>{p}</span>
            </button>
          ))}
        </div>

        {/* Conversation Area */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.6rem',
            marginBottom: '0.75rem'
          }}
        >
          {messages.length === 0 ? (
            <div className="finos-sub-item">
              <div className="finos-item-title">Ask about your financial context</div>
              <p className="finos-item-meta" style={{ marginTop: 4, lineHeight: 1.45 }}>
                All answers compute balances, budgets, forecasts, invoices, and rankings deterministically. The assistant never executes payments on its own.
              </p>
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className="finos-sub-item"
                style={
                  m.role === 'user'
                    ? {
                        alignSelf: 'flex-end',
                        maxWidth: '85%',
                        background: personaConfig.theme.accentSoft,
                        borderColor: personaConfig.theme.accentBorder
                      }
                    : { alignSelf: 'flex-start', maxWidth: '94%' }
                }
              >
                <div style={{ fontSize: '0.8rem', color: '#f8fafc', lineHeight: 1.45 }}>
                  {m.text}
                </div>
                {m.toolsUsed?.length > 0 && (
                  <div className="finos-item-meta mono-text" style={{ fontSize: '0.63rem', marginTop: 5 }}>
                    Tools: {m.toolsUsed.join(', ')}
                  </div>
                )}
              </div>
            ))
          )}
          {loading && <div className="finos-item-meta">Running financial tools...</div>}
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            askQuestion(question);
          }}
          style={{ display: 'flex', gap: '0.45rem' }}
        >
          <input
            type="text"
            className="form-input"
            placeholder="Ask: Can I afford ₹600? Where am I overspending?"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            style={{ flex: 1 }}
          />
          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: 'auto', padding: '0 0.9rem' }}
            disabled={!question.trim() || loading}
            aria-label="Ask assistant"
          >
            <Send size={16} />
          </button>
        </form>
      </div>
    </div>
  );
}
