"use client";

import { BoardApp } from "@kiosk/board";

import { boardApi } from "@/lib/client/board-api";

export default function BoardPage() {
  return <BoardApp api={boardApi} />;
}
