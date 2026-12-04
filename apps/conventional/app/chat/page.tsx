"use client";

import { AgentChat } from "@kiosk/agent";

import { agentApi } from "@/lib/client/agent-api";

export default function ChatPage() {
  return <AgentChat api={agentApi} />;
}
