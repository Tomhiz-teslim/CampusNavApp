// components/AlertHost.tsx — draws the app's alerts as CampusNav's styled
// pop-up (see lib/webAlert.ts). Mounted once in app/_layout.tsx.
import { AlertTriangle, CheckCircle2, Info } from "lucide-react-native";
import { useEffect, useState } from "react";
import { StyledModal } from "../app/StyledModal";
import { dismissAlert, QueuedAlert, subscribeAlerts } from "../lib/webAlert";

/** A fitting icon from the title's wording. */
function iconFor(title: string) {
  if (/error|couldn.?t|can.?t|fail|wrong|denied|not |no |invalid|busy|limit/i.test(title)) return AlertTriangle;
  if (/saved|done|success|sent|published|removed|cleared|found|added|updated|finished|welcome|thanks/i.test(title))
    return CheckCircle2;
  return Info;
}

export default function AlertHost() {
  const [queue, setQueue] = useState<QueuedAlert[]>([]);
  useEffect(() => subscribeAlerts(setQueue), []);
  const a = queue[0];
  if (!a) return null;
  return (
    <StyledModal
      visible
      title={a.title}
      message={a.message}
      icon={iconFor(a.title)}
      buttons={a.buttons.map((b) => ({
        text: b.text || "OK",
        style: b.style === "cancel" ? "cancel" : b.style === "destructive" ? "destructive" : "default",
        onPress: () => {
          dismissAlert(a.id);
          b.onPress?.();
        },
      }))}
    />
  );
}