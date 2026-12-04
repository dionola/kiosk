"use client";

import { KdsApp } from "@kiosk/pos";

import { posApi } from "@/lib/client/pos-api";

export default function KitchenPage() {
  return <KdsApp api={posApi} />;
}
