
import { useState, useRef, useEffect } from "react";
import { api } from "../lib/api";
import "../style/chatbot.css";

type Message = {
  id: number;
  text: string;
  sender: "bot" | "user";
};

const chatbotMenus = [
  "Lecturer Suggestions",
  "Student Participation Level",
  "Class Average",
];

export default function Chatbot() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const [messages, setMessages] = useState<Message[]>([
    {
      id: 1,
      sender: "user",
      text: "Hello, I would like to know the students' academic progress.",
    },
    {
      id: 2,
      sender: "bot",
      text: "Hello! I'm NEXA Assistant. How can I help with class academic activities?",
    },
  ]);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Scroll otomatis ke pesan terbaru
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "end",
    });
  }, [messages]);

  // Send the question to the NEXA backend (Groq).
  async function handleMenuClick(menu: string) {
    if (busy) return;

    setMessages((prev) => [
      ...prev,
      { id: Date.now(), sender: "user", text: menu },
    ]);
    setMenuOpen(false);
    setBusy(true);

    try {
      const response = await api.chat(menu);
      setMessages((prev) => [
        ...prev,
        { id: Date.now() + 1, sender: "bot", text: response.reply },
      ]);
    } catch (error) {
      setMessages((prev) => [
        ...prev,
        {
          id: Date.now() + 1,
          sender: "bot",
          text:
            error instanceof Error
              ? error.message
              : "Failed to connect to NEXA Assistant.",
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="chatbot-container">

      {/* HEADER */}
      <div className="chatbot-header">
        <span>Chatbot Nexa</span>
      </div>

      {/* AREA PERCAKAPAN */}
      <div className="chatbot-conversation">

        {/* DAFTAR PESAN */}
        <div className="chatbot-messages">

          {messages.map((message) => {
            const isUser = message.sender === "user";

            return (
              <div
                key={message.id}
                className={`chat-message ${
                  isUser ? "user-message" : "bot-message"
                }`}
                style={{
                  // USER DI KANAN
                  // BOT DI KIRI
                  alignSelf: isUser ? "flex-end" : "flex-start",
                  marginLeft: isUser ? "auto" : "0",
                  marginRight: isUser ? "0" : "auto",
                  backgroundColor: isUser ? "#09275b" : "#91d4f1",
                  color: isUser ? "#ffffff" : "#09275b",
                }}
              >
                {message.text}
              </div>
            );
          })}

          {busy && (
            <div
              className="chat-message bot-message"
              style={{
                alignSelf: "flex-start",
                backgroundColor: "#91d4f1",
                color: "#09275b",
              }}
            >
              Mengetik...
            </div>
          )}

          <div ref={messagesEndRef} />

        </div>

        {/* POPUP MENU */}
        {menuOpen && (
          <div className="chatbot-menu-popup">

            <div className="chatbot-menu-title">
              ✦ Menu Chatbot
            </div>

            <div className="chatbot-menu-options">
              {chatbotMenus.map((menu) => (
                <button
                  key={menu}
                  type="button"
                  className="chatbot-option"
                  onClick={() => handleMenuClick(menu)}
                >
                  {menu}
                </button>
              ))}
            </div>

          </div>
        )}

        {/* TOMBOL MENU */}
        <button
          type="button"
          className="chatbot-menu-button"
          onClick={() => setMenuOpen((prev) => !prev)}
        >
          MENU
        </button>

      </div>
    </div>
  );
}
