export const instant = false;

import LiveTrackingClient from "./_client";

export const metadata = { title: "Live Tracking | SMRT Dashboard" };

export default function LiveTrackingPage() {
  return <LiveTrackingClient />;
}
