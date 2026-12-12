import { get, onValue, ref, update } from "firebase/database";
import { BellRing, CheckCircle2, Clock, CreditCard, ShieldCheck } from "lucide-react-native";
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
import { sendPush } from "../lib/notifications";
import { GREEN, SUBSCRIPTION_FEE } from "../lib/serviceShared";
import { checkPayment, PAYMENT_RETURN_URL, startListingPayment } from "../lib/payments";

const REMIND_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes

async function notifyAdmins(title: string, body: string, serviceId: string) {
  try {
    // adminUids/{uid}: true — maintained by administrators. Ordinary users can
    // no longer read the whole users list (it contains private data).
    const snap = await get(ref(database, "adminUids"));
    const admins = snap.val() || {};
    await Promise.all(
      Object.keys(admins)
        .filter((uid) => admins[uid] === true)
        .map((uid) =>
          sendPush(uid, title, body, { type: "payment", serviceId }),
        ),
    );
  } catch (e) {
    console.log("Admin notify failed:", e);
  }
}

function formatCountdown(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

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
  const [reminding, setReminding] = useState(false);
  const [request, setRequest] = useState<any>(null);
  const [now, setNow] = useState(Date.now());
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
      const { url, reference: payRef } = await startListingPayment(serviceId);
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

  // Live status of this listing's payment request
  useEffect(() => {
    if (!visible || !serviceId) return;
    const unsub = onValue(
      ref(database, `paymentRequests/${serviceId}`),
      (snap) => {
        setRequest(snap.val());
      },
    );
    return () => unsub();
  }, [visible, serviceId]);

  const isPending = request?.status === "pending";
  const wasRejected = request?.status === "rejected";

  // Tick every second while waiting, to drive the countdown
  useEffect(() => {
    if (!visible || !isPending) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [visible, isPending]);

  const lastBase = Math.max(
    request?.createdAt || 0,
    request?.lastRemindedAt || 0,
  );
  const remainingMs = lastBase + REMIND_COOLDOWN_MS - now;
  const canRemind = isPending && remainingMs <= 0;

  async function handleRemind() {
    if (!canRemind || !request) return;
    setReminding(true);
    try {
      await update(ref(database, `paymentRequests/${serviceId}`), {
        lastRemindedAt: Date.now(),
      });
      await notifyAdmins(
        "Payment waiting for confirmation",
        `${request.senderName} is waiting · ₦${Number(request.amountPaid || request.amount).toLocaleString()} · ${request.reference}`,
        serviceId,
      );
      Alert.alert(
        "Reminder sent",
        "The admin has been notified. You can remind again in 10 minutes.",
      );
    } catch (e: any) {
      Alert.alert("Error", e.message || "Could not send reminder. Try again.");
    }
    setReminding(false);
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

          {isPending ? (
            <>
              <View style={payStyles.waitIcon}>
                <Clock size={34} color={GREEN} strokeWidth={2} />
              </View>
              <Text style={payStyles.title}>Waiting for confirmation</Text>
              <Text style={payStyles.waitText}>
                Payment submitted. Please give the admin some time to confirm
                your payment. Your listing goes live as soon as it's confirmed.
              </Text>

              <View style={payStyles.summaryBox}>
                <Text style={payStyles.summaryLine}>
                  Amount: ₦
                  {Number(
                    request.amountPaid || request.amount,
                  ).toLocaleString()}
                </Text>
                <Text style={payStyles.summaryLine}>
                  From: {request.senderName} ({request.senderBank})
                </Text>
                <Text style={payStyles.summaryLine}>
                  Reference: {request.reference}
                </Text>
              </View>

              <TouchableOpacity
                style={[
                  payStyles.payBtn,
                  payStyles.rowBox,
                  (!canRemind || reminding) && { opacity: 0.5 },
                ]}
                onPress={handleRemind}
                disabled={!canRemind || reminding}
              >
                {reminding ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <>
                    <BellRing size={16} color="#fff" strokeWidth={2.4} />
                    <Text style={payStyles.payBtnText}>
                      {canRemind
                        ? "Remind admin now"
                        : `Remind admin in ${formatCountdown(remainingMs)}`}
                    </Text>
                  </>
                )}
              </TouchableOpacity>
              <Text style={payStyles.remindNote}>
                You can send a reminder every 10 minutes. It sends the admin a
                notification.
              </Text>

              {/* Don't want to wait? Pay online and go live straight away. */}
              {error ? <Text style={payStyles.error}>{error}</Text> : null}
              <TouchableOpacity
                style={[payStyles.checkBtn, (paying || checking) && { opacity: 0.6 }]}
                onPress={payOnline}
                disabled={paying || checking}
              >
                {paying ? (
                  <ActivityIndicator color={GREEN} />
                ) : (
                  <Text style={payStyles.checkBtnText}>
                    Pay ₦{SUBSCRIPTION_FEE.toLocaleString()} online instead
                  </Text>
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
                <Text style={payStyles.cancelBtnText}>Close</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <Text style={payStyles.title}>
                {firstPayment ? "Publish Your Listing" : "Renew Your Listing"}
              </Text>
              <Text style={payStyles.subtitle}>
                {firstPayment
                  ? "Be visible to students for 2 months"
                  : "Be visible to students for 30 more days"}
              </Text>

              {wasRejected ? (
                <Text style={payStyles.error}>
                  Your last transfer couldn't be confirmed. Please pay online
                  below.
                </Text>
              ) : null}

              <View style={payStyles.priceBox}>
                <Text style={payStyles.priceLabel}>
                  {firstPayment ? "First payment bonus 🎁" : "Monthly subscription"}
                </Text>
                <Text style={payStyles.price}>
                  ₦{SUBSCRIPTION_FEE.toLocaleString()}
                </Text>
                <Text style={payStyles.priceSub}>
                  {firstPayment ? "2 months of visibility — 1 month free" : "30 days of visibility"}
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
                      Pay ₦{SUBSCRIPTION_FEE.toLocaleString()} online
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
            </>
          )}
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
  waitIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#f0f7f3",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
    marginTop: 8,
  },
  waitText: {
    fontSize: 14,
    color: "#666",
    textAlign: "center",
    lineHeight: 21,
    marginBottom: 20,
  },
  summaryBox: {
    width: "100%",
    backgroundColor: "#fafafa",
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: "#eee",
    padding: 14,
    marginBottom: 20,
    gap: 4,
  },
  summaryLine: { fontSize: 13, color: "#444", fontWeight: "600" },
  waitNotice: { width: "100%", flexDirection: "row", alignItems: "flex-start", gap: 10, backgroundColor: "#FEF3C7", borderRadius: 12, borderWidth: 1, borderColor: "#FCD34D", padding: 14, marginBottom: 20 },
  waitNoticeText: { flex: 1, fontSize: 13, color: "#92400E", fontWeight: "600", lineHeight: 19 },
  remindNote: {
    fontSize: 12,
    color: "#999",
    textAlign: "center",
    lineHeight: 17,
    marginBottom: 6,
  },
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
  stepLabel: {
    alignSelf: "flex-start",
    fontSize: 12,
    fontWeight: "800",
    color: "#9aa39a",
    letterSpacing: 0.6,
    marginBottom: 10,
    marginTop: 4,
  },
  bankBox: {
    width: "100%",
    backgroundColor: "#fafafa",
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: "#eee",
    padding: 16,
    alignItems: "center",
    marginBottom: 22,
  },
  bankLine: { fontSize: 14, color: "#555", fontWeight: "600" },
  bankNumber: {
    fontSize: 28,
    fontWeight: "900",
    color: "#111",
    letterSpacing: 2,
    marginVertical: 6,
  },
  refBox: {
    marginTop: 12,
    backgroundColor: "#FEF3C7",
    borderRadius: 10,
    padding: 10,
    alignItems: "center",
    width: "100%",
  },
  refLabel: { fontSize: 11, color: "#92400E", fontWeight: "600" },
  refValue: {
    fontSize: 20,
    fontWeight: "900",
    color: "#92400E",
    marginTop: 2,
    letterSpacing: 1,
  },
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
  fieldLabel: {
    alignSelf: "flex-start",
    fontSize: 13,
    fontWeight: "600",
    color: "#555",
    marginBottom: 6,
  },
  input: {
    alignSelf: "stretch",
    backgroundColor: "#fff",
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: "#e0e0e0",
    padding: 13,
    fontSize: 14,
    color: "#333",
    marginBottom: 12,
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