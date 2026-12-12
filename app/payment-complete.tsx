// app/payment-complete.tsx — Paystack sends the payer back here after
// checkout (…/payment-complete?reference=…). We ask the server to confirm the
// payment with Paystack; the server activates the listing.
import { router, useLocalSearchParams } from "expo-router";
import { CheckCircle2, Clock, XCircle } from "lucide-react-native";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { checkPayment } from "../lib/payments";

type State = "checking" | "success" | "pending" | "failed";

export default function PaymentCompleteScreen() {
  const params = useLocalSearchParams<{ reference?: string; trxref?: string }>();
  const reference = String(params.reference || params.trxref || "");
  const [state, setState] = useState<State>("checking");
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [bonus, setBonus] = useState(false);
  const [message, setMessage] = useState("");

  const check = useCallback(async () => {
    if (!reference) {
      setState("failed");
      setMessage("No payment reference was found.");
      return;
    }
    setState("checking");
    setMessage("");
    try {
      const r = await checkPayment(reference);
      if (r.status === "success") {
        setExpiresAt(r.expiresAt ?? null);
        setBonus(!!(r as any).bonus);
        setState("success");
      } else if (r.status === "failed" || r.status === "mismatch") {
        setState("failed");
        setMessage(
          r.status === "mismatch"
            ? "The payment didn't match this listing. Please contact support with your reference."
            : "The payment failed. You haven't been charged — please try again.",
        );
      } else {
        setState("pending");
      }
    } catch (e: any) {
      setState("pending");
      setMessage(e.message || "Couldn't check the payment right now.");
    }
  }, [reference]);

  useEffect(() => {
    check();
  }, [check]);

  return (
    <View style={s.container}>
      <View style={s.card}>
        {state === "checking" && (
          <>
            <ActivityIndicator size="large" color="#1a5c38" />
            <Text style={s.title}>Confirming your payment…</Text>
            <Text style={s.body}>This only takes a moment.</Text>
          </>
        )}

        {state === "success" && (
          <>
            <View style={[s.icon, { backgroundColor: "#1a5c38", borderColor: "#d7efe0" }]}>
              <CheckCircle2 size={34} color="#fff" strokeWidth={2.2} />
            </View>
            <Text style={s.title}>Payment successful</Text>
            <Text style={s.body}>
              Your listing is live
              {expiresAt
                ? ` until ${new Date(expiresAt).toLocaleDateString("en-GB", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}`
                : ""}
              .{bonus ? " That includes your free bonus month 🎁." : ""} Thank you!
            </Text>
          </>
        )}

        {state === "pending" && (
          <>
            <View style={[s.icon, { backgroundColor: "#d97706", borderColor: "#fde9c8" }]}>
              <Clock size={34} color="#fff" strokeWidth={2.2} />
            </View>
            <Text style={s.title}>Not confirmed yet</Text>
            <Text style={s.body}>
              {message ||
                "If you paid by bank transfer or USSD, it can take a minute to arrive. Your listing activates automatically once it does."}
            </Text>
            <TouchableOpacity style={s.secondaryBtn} onPress={check}>
              <Text style={s.secondaryText}>Check again</Text>
            </TouchableOpacity>
          </>
        )}

        {state === "failed" && (
          <>
            <View style={[s.icon, { backgroundColor: "#b3261e", borderColor: "#f8d7d3" }]}>
              <XCircle size={34} color="#fff" strokeWidth={2.2} />
            </View>
            <Text style={s.title}>Payment not completed</Text>
            <Text style={s.body}>{message}</Text>
          </>
        )}

        {state !== "checking" && (
          <TouchableOpacity style={s.btn} onPress={() => router.replace("/my-services" as any)}>
            <Text style={s.btnText}>Go to my listing</Text>
          </TouchableOpacity>
        )}
        {reference ? <Text style={s.ref}>Reference: {reference}</Text> : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F5F7F5", justifyContent: "center", padding: 20 },
  card: {
    backgroundColor: "#fff",
    borderRadius: 24,
    padding: 26,
    alignItems: "center",
    width: "100%",
    maxWidth: 460,
    alignSelf: "center",
    shadowColor: "#0f2e1d",
    shadowOpacity: 0.08,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  icon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
    borderWidth: 6,
  },
  title: { fontSize: 22, fontWeight: "800", color: "#1f2937", marginTop: 6, marginBottom: 8, textAlign: "center" },
  body: { fontSize: 14.5, color: "#5b6b62", textAlign: "center", lineHeight: 21, marginBottom: 12 },
  btn: {
    backgroundColor: "#1a5c38",
    borderRadius: 14,
    paddingVertical: 15,
    alignSelf: "stretch",
    alignItems: "center",
    marginTop: 8,
  },
  btnText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  secondaryBtn: {
    borderRadius: 14,
    paddingVertical: 13,
    alignSelf: "stretch",
    alignItems: "center",
    backgroundColor: "#EAF6EE",
  },
  secondaryText: { color: "#1a5c38", fontWeight: "800", fontSize: 14 },
  ref: { fontSize: 11, color: "#9aa8a0", marginTop: 14 },
});