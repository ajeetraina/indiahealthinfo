"use client";
import { useState } from "react";
import { MessageCircle, X } from "lucide-react";

const CHATBOT_URL = "https://indian-health-info.zapier.app";

export default function ChatbotWidget() {
  const [open, setOpen] = useState(false);
  return (
    <>
      {open && (
        <div className="chatbot-panel" role="dialog" aria-label="IndiaHealthInfo AI assistant">
          <div className="chatbot-head">
            <strong>IndiaHealthInfo AI Assistant</strong>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close chat">
              <X size={18} />
            </button>
          </div>
          <p className="chatbot-note">
            AI-generated general information, not medical advice. Don&apos;t share personal health details.
          </p>
          {/* The iframe loads only after the visitor opens the chat */}
          <iframe src={CHATBOT_URL} title="IndiaHealthInfo AI assistant" loading="lazy" />
          <a href={CHATBOT_URL} target="_blank" rel="noopener noreferrer" className="chatbot-fallback">
            Open in a new tab ↗
          </a>
        </div>
      )}
      <button type="button" className="chatbot-fab" onClick={() => setOpen(o => !o)} aria-label="Open AI assistant">
        <MessageCircle size={20} /> Ask AI
      </button>
    </>
  );
}