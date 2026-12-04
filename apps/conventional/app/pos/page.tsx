"use client";

import { PosApp } from "@kiosk/pos";

import { posApi } from "@/lib/client/pos-api";

export default function PosPage() {
  return <PosApp api={posApi} />;
}
