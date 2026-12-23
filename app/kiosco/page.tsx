import type { Metadata, Viewport } from "next";
import { getKioskDevice } from "@/lib/kiosk/session";
import { KioskApp } from "@/components/kiosk/kiosk-app";
import { PairScreen } from "@/components/kiosk/pair-screen";

export const metadata: Metadata = {
  title: "Kiosco",
  robots: { index: false },
  manifest: "/kiosco/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Kiosco", statusBarStyle: "black-translucent" },
};
export const viewport: Viewport = { themeColor: "#1B2440", userScalable: false, viewportFit: "cover" };

export default async function KioskPage() {
  const device = await getKioskDevice();
  if (!device) return <PairScreen />;
  return (
    <KioskApp
      device={{ name: device.name, companyName: device.companyName, branchName: device.branchName }}
      initialOptions={{ requireBlink: device.requireBlink, punchLunch: device.punchLunch }}
    />
  );
}
