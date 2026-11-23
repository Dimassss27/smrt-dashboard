export const instant = false;

import ChatInterface from "@/components/chat/ChatInterface";

export const metadata = {
  title: "AI Chat — SMRT Dashboard",
};

export default function ChatPage() {
  return (
    <div className="h-full">
      <ChatInterface />
    </div>
  );
}
