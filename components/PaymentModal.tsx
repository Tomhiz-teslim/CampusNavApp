import { onValue, ref } from "firebase/database";
import { CheckCircle2, CreditCard, ShieldCheck } from "lucide-react-native";
import * as WebBrowser from "expo-web-browser";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { database } from "../lib/firebase";
import { GREEN, SUBSCRIPTION_FEE } from "../lib/serviceShared";
import {
  checkPayment,
  getListingConfig,
  PAYMENT_RETURN_URL,
  startListingPayment,
} from "../lib/payments";

// Listing payments are online only (Paystack). The listing is activated by
// the server as soon as Paystack confirms the payment — no admin approval.
export function PaymentModal({
  visible,
  serviceId,
  userId,
  onClose,
  onSuccess,
}: {
  visible: boolean;
  serviceId: string;
  userId: string;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [error, setError] = useState("");
  // Paystack (online payment)
  const [paying, setPaying] = useState(false);
  const [checking, setChecking] = useState(false);
  const [lastRef, setLastRef] = useState("");
  // First payment ever from this account gets 2 months (server decides).
  const [firstPayment, setFirstPayment] = useState(false);
  useEffect(() => {
    if (!visible || !userId) return;
    const unsub = onValue(
      ref(database, `subscriptions/${userId}`),
      (snap) => setFirstPayment(!snap.exists()),
      () => setFirstPayment(false),
    );
    return () => unsub();
  }, [visible, userId]);

  // An admin can switch on free listings (2 months, once per account).
  const [freeMode, setFreeMode] = useState(false);
  useEffect(() => {
    if (!visible) return;
    getListingConfig().then((c) => setFreeMode(!!c.canUseFree));
  }, [visible]);

  async function verifyOnline(payRef: string) {
    setChecking(true);
    setError("");
    try {
      const r = await checkPayment(payRef);
      if (r.status === "success") {
        setLastRef("");
        onSuccess();
        const until = r.expiresAt
          ? ` until ${new Date(r.expiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`
          : "";
        Alert.alert(
          "Payment successful 🎉",
          `Your listing is live${until}.${(r as any).bonus ? " That includes your free bonus month!" : ""}`,
        );
      } else if (r.status === "failed") {
        setError("The payment failed. You haven't been charged — please try again.");
      } else {
        setError(
          "Payment not confirmed yet. If you just paid by transfer or USSD it can take a minute — tap \"Check payment\" again.",
        );
      }
    } catch (e: any) {
      setError(e.message || "Couldn't check the payment. Try again.");
    }
    setChecking(false);
  }

  async function payOnline() {
    setError("");
    setPaying(true);
    try {
      const started = await startListingPayment(serviceId);
      if (started.free) {
        setPaying(false);
        onSuccess();
        const until = started.expiresAt
          ? ` until ${new Date(started.expiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`
          : "";
        Alert.alert("Your listing is live 🎉", `It's free for 2 months${until}.`);
        return;
      }
      const { url, reference: payRef } = started;
      setLastRef(payRef);
      if (Platform.OS === "web") {
        // Paystack brings the payer back to /payment-complete afterwards.
        window.location.assign(url);
        return;
      }
      await WebBrowser.openAuthSessionAsync(url, PAYMENT_RETURN_URL);
      setPaying(false);
      await verifyOnline(payRef);
    } catch (e: any) {
      setError(e.message || "Couldn't start the payment. Try again.");
      setPaying(false);
    }
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="formSheet"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          style={payStyles.scroll}
          contentContainerStyle={payStyles.container}
          keyboardShouldPersistTaps="handled"
        >
          <View style={payStyles.handle} />

          <Text style={payStyles.title}>
            {firstPayment ? "Publish Your Listing" : "Renew Your Listing"}
          </Text>
          <Text style={payStyles.subtitle}>
            {firstPayment
              ? "Be visible to students for 2 months"
              : "Be visible to students for 30 more days"}
          </Text>

          <View style={payStyles.priceBox}>
            <Text style={payStyles.priceLabel}>
              {firstPayment ? "First payment bonus 🎁" : "Monthly subscription"}
            </Text>
            <Text style={payStyles.price}>
              {freeMode ? "FREE" : `₦${SUBSCRIPTION_FEE.toLocaleString()}`}
            </Text>
            <Text style={payStyles.priceSub}>
              {freeMode
                ? "2 months free — limited offer, one per account"
                : firstPayment
                  ? "2 months of visibility — 1 month free"
                  : "30 days of visibility"}
            </Text>
          </View>

          <View style={payStyles.methodsBox}>
            <ShieldCheck size={16} color={GREEN} strokeWidth={2.2} />
            <Text style={payStyles.methodsText}>
              Pay securely by card, bank transfer, USSD or your bank app.
              Payments are handled by Paystack.
            </Text>
          </View>

          {error ? <Text style={payStyles.error}>{error}</Text> : null}

          <TouchableOpacity
            style={[
              payStyles.payBtn,
              payStyles.rowBox,
              (paying || checking) && { opacity: 0.6 },
            ]}
            onPress={payOnline}
            disabled={paying || checking}
          >
            {paying ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <CreditCard size={16} color="#fff" strokeWidth={2.4} />
                <Text style={payStyles.payBtnText}>
                  {freeMode
                    ? "Publish free for 2 months"
                    : `Pay ₦${SUBSCRIPTION_FEE.toLocaleString()} online`}
                </Text>
              </>
            )}
          </TouchableOpacity>

          {lastRef ? (
            <TouchableOpacity
              style={payStyles.checkBtn}
              onPress={() => verifyOnline(lastRef)}
              disabled={checking}
            >
              {checking ? (
                <ActivityIndicator color={GREEN} />
              ) : (
                <Text style={payStyles.checkBtnText}>I've paid · Check payment</Text>
              )}
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity style={payStyles.cancelBtn} onPress={onClose}>
            <Text style={payStyles.cancelBtnText}>Not now</Text>
          </TouchableOpacity>

          <View style={payStyles.rowBox}>
            <CheckCircle2 size={12} color="#bbb" strokeWidth={2.2} />
            <Text style={payStyles.footnote}>
              Your listing goes live as soon as the payment is confirmed
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const payStyles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: "#fff" },
  container: {
    padding: 24,
    alignItems: "center",
    paddingTop: 16,
    paddingBottom: 48,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#ddd",
    marginBottom: 20,
  },
  title: {
    fontSize: 22,
    fontWeight: "800",
    color: "#1a1a1a",
    marginBottom: 6,
    textAlign: "center",
  },
  subtitle: { fontSize: 15, color: "#888", marginBottom: 20 },
  priceBox: {
    backgroundColor: "#f0f7f3",
    borderRadius: 16,
    borderWidth: 2,
    borderColor: "#c8e6d4",
    padding: 16,
    alignItems: "center",
    width: "100%",
    marginBottom: 20,
  },
  priceLabel: {
    fontSize: 13,
    color: "#4a8c63",
    fontWeight: "600",
    marginBottom: 4,
  },
  price: { fontSize: 36, fontWeight: "900", color: GREEN, marginBottom: 2 },
  priceSub: { fontSize: 12, color: "#888" },
  error: {
    alignSelf: "stretch",
    backgroundColor: "#fff1f1",
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: "#f5c2c2",
    color: "#c0392b",
    fontSize: 13,
    fontWeight: "600",
    padding: 12,
    marginBottom: 10,
  },
  payBtn: {
    backgroundColor: GREEN,
    borderRadius: 16,
    padding: 18,
    width: "100%",
    justifyContent: "center",
    marginTop: 8,
    marginBottom: 8,
  },
  rowBox: { flexDirection: "row", alignItems: "center", gap: 6 },
  payBtnText: { color: "#fff", fontSize: 16, fontWeight: "800" },
  cancelBtn: { padding: 12 },
  cancelBtnText: { color: "#888", fontSize: 14 },
  footnote: { fontSize: 11, color: "#bbb" },
  methodsBox: {
    width: "100%",
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    backgroundColor: "#EAF6EE",
    borderRadius: 12,
    padding: 14,
    marginBottom: 18,
  },
  methodsText: { flex: 1, fontSize: 13, color: "#2d4a39", lineHeight: 19 },
  checkBtn: {
    width: "100%",
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
    backgroundColor: "#EAF6EE",
    marginTop: 10,
  },
  checkBtnText: { color: GREEN, fontSize: 15, fontWeight: "800" },
});