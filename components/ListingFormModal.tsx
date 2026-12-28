import React, { useEffect, useState } from "react";
import {
  ActivityIndicator, Modal, Platform, ScrollView, StyleSheet,
  Text, TextInput, TouchableOpacity, View,
} from "react-native";
import * as ExpoLocation from "expo-location";
import { push, ref, set, update } from "firebase/database";
import { auth, database } from "../lib/firebase";
import { useMyUniversity } from "../lib/myUniversity";
import { AlertTriangle, CheckCircle2, Lightbulb, Satellite } from "lucide-react-native";
import { CategoryChip } from "./CategoryChip";
import { PhotoPicker } from "./ServicePhotos";
import { ChipInput } from "./ChipInput";
import { Checkbox } from "./ConsentControls";
import { POLICY_VERSIONS, recordProviderAgreement } from "../lib/legal";
import { LEGAL_DOCS } from "../lib/legalContent";
import {
  HoursEditor, defaultDraft, draftFromHours, draftToHours, validateDraft,
  type HoursDraft,
} from "./HoursEditor";
import {
  GREEN, GREEN_TINT, BG, SUBSCRIPTION_FEE, TRIAL_DURATION_MS,
  ServiceListing, SERVICE_CATEGORIES,
} from "../lib/serviceShared";

function parsePrice(v: string): number | null {
  const n = parseInt(v.replace(/[^0-9]/g, ""), 10);
  return Number.isFinite(n) ? n : null;
}

export function ListingFormModal({
  visible, existing, userName, onClose, onSaved,
}: {
  visible: boolean;
  existing: ServiceListing | null;
  userName: string;
  onClose: () => void;
  onSaved: (isNew: boolean) => void;
}) {
  const [form, setForm] = useState({
    name: "", category: "food", description: "",
    phone: "", whatsapp: "", instagram: "", location: "",
  });
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  // Businesses outside the campus can list too (address instead of a campus spot).
  const [offCampus, setOffCampus] = useState(false);
  const { university: myUni } = useMyUniversity();
  const [deliversToCampus, setDeliversToCampus] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [photosBusy, setPhotosBusy] = useState(false);
  const [priceMin, setPriceMin] = useState("");
  const [priceMax, setPriceMax] = useState("");
  const [servicesOffered, setServicesOffered] = useState<string[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [hoursDraft, setHoursDraft] = useState<HoursDraft | null>(null);
  // Service Provider Agreement — must be accepted (current version) to publish.
  const [agreed, setAgreed] = useState(false);
  const [showAgreement, setShowAgreement] = useState(false);
  const agreementCurrent =
    (existing as any)?.providerAgreementVersion === POLICY_VERSIONS.serviceProvider;

  useEffect(() => {
    if (existing) {
      setForm({
        name: existing.name,
        category: existing.category,
        description: existing.description,
        phone: existing.phone,
        whatsapp: existing.whatsapp,
        instagram: existing.instagram,
        location: existing.location,
      });
      setOffCampus(!!existing.offCampus);
      setDeliversToCampus(!!existing.deliversToCampus);
      setPhotos(existing.photos ?? []);
      setPriceMin(existing.priceMin != null ? String(existing.priceMin) : "");
      setPriceMax(existing.priceMax != null ? String(existing.priceMax) : "");
      setServicesOffered(existing.servicesOffered ?? []);
      setTags(existing.tags ?? []);
      setHoursDraft(draftFromHours(existing.hours));
      setCoords(
        existing.latitude != null && existing.longitude != null
          ? { lat: existing.latitude, lng: existing.longitude }
          : null
      );
    } else {
      setForm({ name: "", category: "food", description: "", phone: "", whatsapp: "", instagram: "", location: "" });
      setCoords(null);
      setOffCampus(false);
      setDeliversToCampus(false);
      setPhotos([]);
      setPriceMin("");
      setPriceMax("");
      setServicesOffered([]);
      setTags([]);
      setHoursDraft(null);
    }
    setError("");
    setAgreed((existing as any)?.providerAgreementVersion === POLICY_VERSIONS.serviceProvider);
    setShowAgreement(false);
  }, [visible, existing]);

  async function handleGetGPS() {
    setGpsLoading(true);
    try {
      const { status } = await ExpoLocation.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        setError("Enable location access to add your GPS position.");
        setGpsLoading(false);
        return;
      }
      const loc = await ExpoLocation.getCurrentPositionAsync({ accuracy: ExpoLocation.Accuracy.BestForNavigation });
      setCoords({ lat: loc.coords.latitude, lng: loc.coords.longitude });
    } catch {
      setError("Could not get your location. Try again.");
    }
    setGpsLoading(false);
  }

  async function handleSave() {
    setError("");
    if (photosBusy) { setError("Photos are still uploading. Wait a moment."); return; }
    if (!form.name.trim()) { setError("Service name is required."); return; }
    const pMin = parsePrice(priceMin);
    const pMax = parsePrice(priceMax);
    if (pMin != null && pMax != null && pMin > pMax) {
      setError("Minimum price can't be higher than the maximum.");
      return;
    }
    if (hoursDraft) {
      const hoursError = validateDraft(hoursDraft);
      if (hoursError) { setError(hoursError); return; }
    }
    if (!form.description.trim()) { setError("Please add a short description."); return; }
    if (offCampus && !form.location.trim()) {
      setError("Add your address or area so students can find you.");
      return;
    }
    if (!agreed) {
      setError("Please read and accept the Service Provider Agreement to publish your listing.");
      return;
    }
    if (!form.phone.trim() && !form.whatsapp.trim()) {
      setError("Add at least one contact method (phone or WhatsApp).");
      return;
    }

    setSaving(true);
    const user = auth.currentUser;
    if (!user) { setError("You must be logged in."); setSaving(false); return; }

    const payload: any = {
      userId: user.uid,
      providerName: userName || user.email || "Provider",
      name: form.name.trim(),
      category: form.category,
      description: form.description.trim(),
      phone: form.phone.trim(),
      whatsapp: form.whatsapp.trim() || form.phone.trim(),
      instagram: form.instagram.trim(),
      location: form.location.trim(),
      offCampus,
      deliversToCampus: offCampus ? deliversToCampus : false,
      latitude: coords?.lat ?? null,
      longitude: coords?.lng ?? null,
      photos,
      priceMin: pMin,
      priceMax: pMax,
      servicesOffered,
      tags,
      hours: hoursDraft ? draftToHours(hoursDraft) : null,
      updatedAt: Date.now(),
      providerAgreementVersion: POLICY_VERSIONS.serviceProvider,
      providerAgreementAcceptedAt: agreementCurrent
        ? (existing as any)?.providerAgreementAcceptedAt ?? Date.now()
        : Date.now(),
    };

    try {
      const isNew = !existing;
      if (existing) {
        await update(ref(database, `services/${existing.id}`), payload);
      } else {
        const now = Date.now();
        // Saved but not shown to students until the first payment.
        payload.active = false;
        payload.isTrial = false;
        payload.expiresAt = 0;
        payload.verified = false;
        payload.createdAt = now;
        payload.universityId = myUni.id;
        await set(push(ref(database, "services")), payload);
      }
      if (!agreementCurrent) await recordProviderAgreement(user.uid).catch(() => {});
      onSaved(isNew);
      onClose();
    } catch (e: any) {
      setError(e.message || "Failed to save. Try again.");
    }
    setSaving(false);
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={formStyles.header}>
        <TouchableOpacity onPress={onClose}>
          <Text style={formStyles.cancel}>Cancel</Text>
        </TouchableOpacity>
        <Text style={formStyles.title}>{existing ? "Edit Listing" : "New Listing"}</Text>
        <TouchableOpacity onPress={handleSave} disabled={saving}>
          {saving ? <ActivityIndicator color={GREEN} /> : <Text style={formStyles.save}>Save</Text>}
        </TouchableOpacity>
      </View>

      <ScrollView style={formStyles.body} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 40 }}>
        {error ? (
          <View style={[formStyles.errorBox, formStyles.rowBox]}>
            <AlertTriangle size={15} color="#c0392b" strokeWidth={2.2} />
            <Text style={formStyles.errorText}>{error}</Text>
          </View>
        ) : null}

        <Text style={formStyles.label}>Business Name *</Text>
        <TextInput
          style={formStyles.input}
          placeholder="e.g. Kemi's Kitchen / John's Barbing"
          placeholderTextColor="#bbb"
          value={form.name}
          onChangeText={(t) => { setError(""); setForm((p) => ({ ...p, name: t })); }}
        />

        <Text style={formStyles.label}>Category *</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}>
          {SERVICE_CATEGORIES.filter((c) => c.key !== "all").map((cat) => (
            <CategoryChip
              key={cat.key}
              icon={cat.icon}
              label={cat.label}
              active={form.category === cat.key}
              onPress={() => setForm((p) => ({ ...p, category: cat.key }))}
            />
          ))}
        </ScrollView>

        <Text style={formStyles.label}>Description *</Text>
        <TextInput
          style={[formStyles.input, { minHeight: 80, textAlignVertical: "top" }]}
          placeholder="One line about what you offer"
          placeholderTextColor="#bbb"
          value={form.description}
          onChangeText={(t) => setForm((p) => ({ ...p, description: t }))}
          multiline
          numberOfLines={3}
        />

        <View style={{ marginBottom: 16 }}>
          <PhotoPicker photos={photos} onChange={setPhotos} onUploadingChange={setPhotosBusy} />
        </View>

        <Text style={formStyles.label}>Price range (₦, optional)</Text>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <TextInput
            style={[formStyles.input, { flex: 1 }]}
            placeholder="From e.g. 2000"
            placeholderTextColor="#bbb"
            value={priceMin}
            onChangeText={setPriceMin}
            keyboardType="number-pad"
          />
          <TextInput
            style={[formStyles.input, { flex: 1 }]}
            placeholder="To e.g. 15000"
            placeholderTextColor="#bbb"
            value={priceMax}
            onChangeText={setPriceMax}
            keyboardType="number-pad"
          />
        </View>

        <ChipInput
          label="Services you offer (optional)"
          placeholder="e.g. Laptop Repair"
          values={servicesOffered}
          onChange={setServicesOffered}
        />

        <ChipInput
          label="Highlights (optional)"
          placeholder="e.g. Fast Service"
          values={tags}
          onChange={setTags}
          suggestions={["Fast Service", "Student Friendly", "Affordable", "Delivery", "Open Late"]}
        />

        <HoursEditor draft={hoursDraft} onChange={setHoursDraft} />

        <Text style={formStyles.label}>Phone Number</Text>
        <TextInput
          style={formStyles.input}
          placeholder="e.g. 08012345678"
          placeholderTextColor="#bbb"
          value={form.phone}
          onChangeText={(t) => setForm((p) => ({ ...p, phone: t }))}
          keyboardType="phone-pad"
        />

        <Text style={formStyles.label}>WhatsApp Number</Text>
        <TextInput
          style={formStyles.input}
          placeholder="e.g. 08012345678 (can be same as phone)"
          placeholderTextColor="#bbb"
          value={form.whatsapp}
          onChangeText={(t) => setForm((p) => ({ ...p, whatsapp: t }))}
          keyboardType="phone-pad"
        />

        <Text style={formStyles.label}>Instagram (optional)</Text>
        <TextInput
          style={formStyles.input}
          placeholder="@yourhandle"
          placeholderTextColor="#bbb"
          value={form.instagram}
          onChangeText={(t) => setForm((p) => ({ ...p, instagram: t }))}
          autoCapitalize="none"
        />

        <Text style={formStyles.label}>Where do you offer this service?</Text>
        <View style={formStyles.segRow}>
          <TouchableOpacity
            style={[formStyles.seg, !offCampus && formStyles.segOn]}
            onPress={() => setOffCampus(false)}
            activeOpacity={0.85}
          >
            <Text style={[formStyles.segText, !offCampus && formStyles.segTextOn]}>On campus</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[formStyles.seg, offCampus && formStyles.segOn]}
            onPress={() => setOffCampus(true)}
            activeOpacity={0.85}
          >
            <Text style={[formStyles.segText, offCampus && formStyles.segTextOn]}>Off campus</Text>
          </TouchableOpacity>
        </View>
        {offCampus && (
          <TouchableOpacity
            style={formStyles.deliverRow}
            onPress={() => setDeliversToCampus((v) => !v)}
            activeOpacity={0.85}
          >
            <View style={[formStyles.tick, deliversToCampus && formStyles.tickOn]}>
              {deliversToCampus ? <CheckCircle2 size={16} color="#fff" strokeWidth={2.6} /> : null}
            </View>
            <Text style={formStyles.deliverText}>
              I deliver to campus or serve students on campus
            </Text>
          </TouchableOpacity>
        )}

        <Text style={formStyles.label}>
          {offCampus ? "Address or area *" : "Location description (optional)"}
        </Text>
        <TextInput
          style={formStyles.input}
          placeholder={offCampus ? "e.g. Shop 4, the street outside the main gate" : "e.g. Beside the main library"}
          placeholderTextColor="#bbb"
          value={form.location}
          onChangeText={(t) => setForm((p) => ({ ...p, location: t }))}
        />

        <Text style={formStyles.label}>
          {offCampus ? "GPS location of your shop (optional)" : "Campus GPS Location (optional)"}
        </Text>
        <TouchableOpacity style={formStyles.gpsBtn} onPress={handleGetGPS} disabled={gpsLoading}>
          {gpsLoading ? (
            <ActivityIndicator color={GREEN} size="small" />
          ) : coords ? (
            <CheckCircle2 size={20} color={GREEN} strokeWidth={2.2} />
          ) : (
            <Satellite size={20} color={GREEN} strokeWidth={2.2} />
          )}
          <View style={{ flex: 1 }}>
            <Text style={formStyles.gpsBtnTitle}>
              {coords ? "Location captured" : "Use My Current Location"}
            </Text>
            {coords && (
              <Text style={formStyles.gpsBtnCoords}>{coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}</Text>
            )}
          </View>
        </TouchableOpacity>
        <Text style={formStyles.gpsNote}>
          Lets students tap "Directions" to walk straight to you. Stand at your spot when capturing.
        </Text>

        <View style={formStyles.noticeBox}>
          <View style={formStyles.rowBox}>
            <Lightbulb size={15} color={GREEN} strokeWidth={2.2} />
            <Text style={formStyles.noticeTitle}>How it works</Text>
          </View>
          <Text style={formStyles.noticeText}>
            {existing
              ? "Editing your listing keeps its current active/trial status — no need to pay again."
              : `Pay ₦${SUBSCRIPTION_FEE.toLocaleString()} to publish your listing. Your first payment gives you 2 months (1 month free!). After that, it's ₦${SUBSCRIPTION_FEE.toLocaleString()} for each month.`}
          </Text>
        </View>

        {/* ── Service Provider Agreement (required before publishing) ── */}
        <View style={formStyles.agreeBox}>
          <Text style={formStyles.noticeTitle}>Service Provider Agreement</Text>
          <Text style={formStyles.agreeText}>
            Listings must be accurate and lawful. CampusNav connects students with providers but
            doesn't guarantee any provider or transaction. Fake listings, fraud and prohibited
            services lead to removal and a ban.
          </Text>
          <TouchableOpacity onPress={() => setShowAgreement((v) => !v)}>
            <Text style={formStyles.agreeLink}>
              {showAgreement ? "Hide the full agreement" : "Read the full agreement"}
            </Text>
          </TouchableOpacity>
          {showAgreement &&
            LEGAL_DOCS.provider.sections.map((sec) => (
              <View key={sec.h} style={{ marginTop: 10 }}>
                <Text style={formStyles.agreeH}>{sec.h}</Text>
                {sec.p.map((para, i) => (
                  <Text key={i} style={formStyles.agreeP}>{para}</Text>
                ))}
              </View>
            ))}
          <View style={{ marginTop: 12 }}>
            <Checkbox checked={agreed} onToggle={() => { setAgreed((v) => !v); setError(""); }}>
              <Text style={formStyles.agreeText}>
                I have read and agree to the Service Provider Agreement (version{" "}
                {POLICY_VERSIONS.serviceProvider}).
              </Text>
            </Checkbox>
          </View>
        </View>
        {error ? (
          <View style={[formStyles.errorBox, formStyles.rowBox, { marginTop: 16, marginBottom: 0 }]}>
            <AlertTriangle size={15} color="#c0392b" strokeWidth={2.2} />
            <Text style={formStyles.errorText}>{error}</Text>
          </View>
        ) : null}

        <TouchableOpacity
          style={[formStyles.bigSave, saving && { opacity: 0.7 }]}
          onPress={handleSave}
          disabled={saving}
          activeOpacity={0.85}
        >
          {saving ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={formStyles.bigSaveText}>
              {existing ? "Save Changes" : "Save Listing"}
            </Text>
          )}
        </TouchableOpacity>
        <View style={{ height: 40 }} />
      </ScrollView>
    </Modal>
  );
}

const formStyles = StyleSheet.create({
  header: {
    flexDirection: "row", justifyContent: "space-between", alignItems: "center",
    padding: 16, borderBottomWidth: 1, borderBottomColor: "#eee",
    backgroundColor: "#fff",
    paddingTop: Platform.OS === "ios" ? 20 : 16,
  },
  title: { fontSize: 17, fontWeight: "700", color: "#222" },
  cancel: { color: "#888", fontSize: 15 },
  save: { color: GREEN, fontSize: 15, fontWeight: "700" },
  bigSave: {
    backgroundColor: GREEN, borderRadius: 16, paddingVertical: 17,
    alignItems: "center", justifyContent: "center", marginTop: 20,
  },
  bigSaveText: { color: "#fff", fontSize: 17, fontWeight: "800" },
  body: { flex: 1, backgroundColor: BG, padding: 16 },
  errorBox: { backgroundColor: "#fff1f1", borderRadius: 10, borderWidth: 1.5, borderColor: "#f5c2c2", padding: 12, marginBottom: 16 },
  errorText: { color: "#c0392b", fontSize: 13, fontWeight: "600" },
  label: { fontSize: 13, fontWeight: "600", color: "#555", marginBottom: 6, marginTop: 4 },
  input: {
    backgroundColor: "#fff", borderRadius: 10, borderWidth: 1.5, borderColor: "#e0e0e0",
    padding: 13, fontSize: 14, color: "#333", marginBottom: 12,
  },
  gpsBtn: {
    flexDirection: "row", alignItems: "center", gap: 12,
    backgroundColor: "#f0f7f3", borderRadius: 12, padding: 14,
    borderWidth: 1.5, borderColor: "#c8e6d4", marginBottom: 8,
  },
  gpsBtnTitle: { fontSize: 14, fontWeight: "600", color: GREEN },
  gpsBtnCoords: { fontSize: 11, color: "#4a8c63", marginTop: 2 },
  gpsNote: { fontSize: 12, color: "#888", marginBottom: 12, lineHeight: 17 },
  segRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  seg: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#e0e0e0",
    backgroundColor: "#fff",
    alignItems: "center",
  },
  segOn: { backgroundColor: GREEN, borderColor: GREEN },
  segText: { fontSize: 14, fontWeight: "700", color: "#555" },
  segTextOn: { color: "#fff" },
  deliverRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#fff",
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#e0e0e0",
    padding: 12,
    marginBottom: 12,
  },
  tick: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: "#bbb",
    alignItems: "center",
    justifyContent: "center",
  },
  tickOn: { backgroundColor: GREEN, borderColor: GREEN },
  deliverText: { flex: 1, fontSize: 13.5, color: "#333", fontWeight: "600" },
  noticeBox: { backgroundColor: GREEN_TINT, borderRadius: 12, borderWidth: 1.5, borderColor: "#c8e6d4", padding: 14, marginTop: 8 },
  noticeTitle: { fontSize: 14, fontWeight: "700", color: GREEN },
  noticeText: { fontSize: 13, color: "#2d6a4f", lineHeight: 19, marginTop: 6 },
  rowBox: { flexDirection: "row", alignItems: "center", gap: 6 },
  agreeBox: { backgroundColor: "#fff", borderRadius: 12, borderWidth: 1.5, borderColor: "#e0e0e0", padding: 14, marginTop: 12 },
  agreeText: { fontSize: 13, color: "#333", lineHeight: 19, marginTop: 4 },
  agreeLink: { color: GREEN, fontWeight: "700", fontSize: 13, marginTop: 8 },
  agreeH: { fontSize: 13, fontWeight: "800", color: GREEN, marginBottom: 4 },
  agreeP: { fontSize: 12.5, color: "#444", lineHeight: 18, marginBottom: 4 },
});