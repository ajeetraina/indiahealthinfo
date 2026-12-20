"use client";
import { useState } from "react";
import { MessageCircle, X } from "lucide-react";

const EMBED_URL = "https://interfaces.zapier.com/embed/chatbot/cmxlx33ij004eyymcbvbv86rp";

export default function ChatbotWidget() {
  const [open, setOpen] = useState(false);
  return (
    <>
      {open && (
        <div className="chatbot-panel" role="dialog" aria-label="Ask our Health Advisor, the IndiaHealthInfo AI assistant">
          <div className="chatbot-head">
            <strong>Ask our Health Advisor</strong>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close chat">
              <X size={18} />
            </button>
          </div>
          <p className="chatbot-note">
            AI-generated general information
          </p>
          <iframe
            src={EMBED_URL}
            title="Ask our Health Advisor, the IndiaHealthInfo AI assistant"
            allow="clipboard-write *"
            loading="lazy"
          />
        </div>
      )}
      <button
        type="button"
        className="chatbot-fab"
        onClick={() => setOpen(o => !o)}
        aria-label={open ? "Close Health Advisor chat" : "Ask our Health Advisor"}
      >
        <MessageCircle size={20} /> {open ? "Close" : "Ask our Health Advisor"}
      </button>
    </>
  );
}