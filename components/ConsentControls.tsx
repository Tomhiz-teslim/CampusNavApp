// components/ConsentControls.tsx — policy links + checkbox used by the
// registration screen, the consent screen and the provider agreement step.
import type { ReactNode } from "react";
import { Check } from "lucide-react-native";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

export function PolicyLinks({ onOpen }: { onOpen: (doc: string) => void }) {
  return (
    <View style={s.linksRow}>
      {[
        ["terms", "Terms"],
        ["privacy", "Privacy Policy"],
        ["community", "Community Guidelines"],
      ].map(([id, label]) => (
        <TouchableOpacity key={id} onPress={() => onOpen(id)} hitSlop={6}>
          <Text style={s.link}>{label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

export function Checkbox({
  checked,
  onToggle,
  children,
}: {
  checked: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <TouchableOpacity
      style={s.checkRow}
      onPress={onToggle}
      activeOpacity={0.8}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
    >
      <View style={[s.box, checked && s.boxOn]}>
        {checked ? <Check size={14} color="#fff" strokeWidth={3} /> : null}
      </View>
      <View style={{ flex: 1 }}>{children}</View>
    </TouchableOpacity>
  );
}


const s = StyleSheet.create({
  linksRow: { flexDirection: "row", flexWrap: "wrap", gap: 14, marginBottom: 14 },
  link: { color: "#1a5c38", fontWeight: "800", fontSize: 13, textDecorationLine: "underline" },
  checkRow: { flexDirection: "row", alignItems: "flex-start", gap: 10, marginBottom: 12 },
  box: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: "#9db5a6",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  boxOn: { backgroundColor: "#1a5c38", borderColor: "#1a5c38" },
});