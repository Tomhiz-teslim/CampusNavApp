import { useEffect, useRef } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Image,
  Linking,
  Animated,
} from "react-native";
import { useRouter } from "expo-router";
import { CONTACT as LEGAL_CONTACT, UNILAG_DISCLAIMER } from "../lib/legal";
import { UNIVERSITIES } from "../lib/universities";
import { ComponentType } from "react";
import {
  AtSign,
  Bus,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Flag,
  Footprints,
  GraduationCap,
  Link2,
  Map,
  MapPin,
  Mail,
  Search,
  ShoppingBag,
  Sparkles,
  Target,
  Utensils,
} from "lucide-react-native";

// Bump this with each release — there's no auto-versioning wired up yet.
const APP_VERSION = "1.0.0";

const FEATURES: { icon: ComponentType<any>; label: string; sub: string }[] = [
  { icon: Map, label: "Interactive Campus Map", sub: "Explore your campus visually, in real time" },
  { icon: Compass, label: "Smart Navigation", sub: "Turn-by-turn directions to any spot" },
  { icon: Calendar, label: "Campus Events", sub: "Never miss what's happening on campus" },
  { icon: Search, label: "Lost & Found", sub: "Report or search for lost items" },
  { icon: ShoppingBag, label: "Campus Services", sub: "Discover services offered by students" },
  { icon: Utensils, label: "Cafeteria Info", sub: "Find food spots near you" },
  { icon: Bus, label: "Shuttle Info", sub: "Routes, stops & schedules" },
  { icon: MapPin, label: "Key Campus Locations", sub: "Halls, faculties, offices & more" },
  { icon: Sparkles, label: "Student-Friendly Design", sub: "Simple, fast, and built for you" },
];

const WHY_US: { icon: ComponentType<any>; text: string }[] = [
  { icon: Clock, text: "Saves time finding locations" },
  { icon: GraduationCap, text: "Helps new students settle in quickly" },
  { icon: Footprints, text: "Makes campus exploration easier" },
  { icon: Link2, text: "Connects students with campus services" },
  { icon: Flag, text: "Built specifically for Nigerian universities" },
];

const CONTACT: { icon: ComponentType<any>; label: string; value: string; url: string }[] = [
    { icon: Mail, label: "Email", value: LEGAL_CONTACT.supportEmail, url: `mailto:${LEGAL_CONTACT.supportEmail}` },
  { icon: AtSign, label: "Instagram", value: "@campusnav", url: "https://instagram.com/campusnav" },
  { icon: Link2, label: "LinkedIn", value: "Even Tech", url: "https://linkedin.com/company/eventech" },
];

export default function AboutScreen() {
  const router = useRouter();

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(16)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 420,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 420,
        useNativeDriver: true,
      }),
    ]).start();
  }, []);

  const openLink = (url: string) => {
    Linking.openURL(url).catch(() => {});
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ChevronLeft size={20} color="#fff" strokeWidth={2.4} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>About CampusNav</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Animated.View
          style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}
        >
          {/* Logo / Identity */}
          <View style={styles.logoWrap}>
            <View style={styles.logoRing}>
              <Image
                source={require("../assets/images/app_logo.png")}
                style={styles.logo}
                resizeMode="contain"
              />
            </View>
            <Text style={styles.appName}>CampusNav</Text>
            <Text style={styles.appTagline}>Your guide to campus</Text>
            <View style={styles.versionBadge}>
              <Text style={styles.versionText}>Version {APP_VERSION}</Text>
            </View>
          </View>

          {/* 1. App Introduction */}
          <View style={styles.card}>
            <Text style={styles.cardText}>
              CampusNav helps university students easily find lecture halls, faculties,
              departments, hostels, offices, libraries, cafeterias, banks, ATMs, shuttle
              stops, and other important locations on campus — while also giving access
              to useful campus services at universities across Nigeria:{" "}
              {UNIVERSITIES.map((u) => u.shortName).join(", ")}.
            </Text>
          </View>

          {/* 2. Our Mission */}
          <Text style={styles.sectionTitle}>OUR MISSION</Text>
          <View style={[styles.card, styles.missionCard]}>
            <Target size={22} color={GREEN} strokeWidth={2} style={{ marginTop: 1 }} />
            <Text style={[styles.cardText, { flex: 1 }]}>
              CampusNav exists to make campus life easier — helping students navigate
              confidently, discover campus services, and stay connected with useful
              information, all in one place.
            </Text>
          </View>

          {/* 3. Key Features */}
          <Text style={styles.sectionTitle}>KEY FEATURES</Text>
          <View style={styles.featuresGrid}>
            {FEATURES.map((f) => (
              <View key={f.label} style={styles.featureCard}>
                <View style={styles.featureIconWrap}>
                  <f.icon size={19} color={GREEN} strokeWidth={2.1} />
                </View>
                <Text style={styles.featureLabel}>{f.label}</Text>
                <Text style={styles.featureSub}>{f.sub}</Text>
              </View>
            ))}
          </View>

          {/* 4. Why CampusNav */}
          <Text style={styles.sectionTitle}>WHY CAMPUSNAV?</Text>
          <View style={styles.card}>
            {WHY_US.map((w, i) => (
              <View
                key={w.text}
                style={[
                  styles.whyRow,
                  i === WHY_US.length - 1 && { borderBottomWidth: 0, marginBottom: 0, paddingBottom: 0 },
                ]}
              >
                <w.icon size={17} color={GREEN} strokeWidth={2.1} style={{ width: 24 }} />
                <Text style={styles.whyText}>{w.text}</Text>
              </View>
            ))}
          </View>

          {/* 5. Version Information */}
          <Text style={styles.sectionTitle}>VERSION INFORMATION</Text>
          <View style={styles.card}>
            <View style={styles.infoLine}>
              <Text style={styles.infoLineLabel}>Version</Text>
              <Text style={styles.infoLineValue}>{APP_VERSION}</Text>
            </View>
            <View style={styles.infoLine}>
              <Text style={styles.infoLineLabel}>Developed by</Text>
              <Text style={styles.infoLineValue}>Even Tech</Text>
            </View>
            <View style={[styles.infoLine, { borderBottomWidth: 0 }]}>
              <Text style={styles.infoLineLabel}>Built with</Text>
              <Text style={styles.infoLineValue}>Expo React Native & Firebase</Text>
            </View>
          </View>

          {/* 6. Contact & Support */}
          <Text style={styles.sectionTitle}>CONTACT & SUPPORT</Text>
          <View style={styles.card}>
            {CONTACT.map((c, i) => (
              <TouchableOpacity
                key={c.label}
                onPress={() => openLink(c.url)}
                style={[
                  styles.contactRow,
                  i === CONTACT.length - 1 && { borderBottomWidth: 0, marginBottom: 0, paddingBottom: 0 },
                ]}
                activeOpacity={0.7}
              >
                <View style={styles.contactIconWrap}>
                  <c.icon size={17} color={GREEN} strokeWidth={2.1} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.contactLabel}>{c.label}</Text>
                  <Text style={styles.contactValue}>{c.value}</Text>
                </View>
                <ChevronRight size={18} color="#ccc" strokeWidth={2.2} />
              </TouchableOpacity>
            ))}
          </View>

          {/* 7. Independence statement (required on About + in the Terms) */}
          <Text style={styles.sectionTitle}>INDEPENDENCE</Text>
          <View style={[styles.card, { borderLeftWidth: 4, borderLeftColor: "#2ECC71" }]}>
            <Text style={styles.cardText}>{UNILAG_DISCLAIMER}</Text>
          </View>

          {/* 8. Legal */}
          <Text style={styles.sectionTitle}>LEGAL</Text>
          <View style={styles.card}>
            {[
              ["Privacy Policy", "/legal/privacy"],
              ["Terms and Conditions", "/legal/terms"],
              ["Community Guidelines", "/legal/community"],
              ["Location & Navigation Disclaimer", "/legal/disclaimer"],
              ["Copyright & Content Policy", "/legal/copyright"],
            ].map(([label, to], i, arr) => (
              <TouchableOpacity
                key={to}
                onPress={() => router.push(to as any)}
                style={[
                  styles.contactRow,
                  i === arr.length - 1 && { borderBottomWidth: 0, marginBottom: 0, paddingBottom: 0 },
                ]}
                activeOpacity={0.7}
              >
                <Text style={[styles.contactLabel, { flex: 1 }]}>{label}</Text>
                <ChevronRight size={18} color="#ccc" strokeWidth={2.2} />
              </TouchableOpacity>
            ))}
          </View>

          {/* 9. Footer */}
          <Text style={styles.footerNote}>CampusNav © 2026 • Built by Even Tech</Text>

          <View style={{ height: 32 }} />
        </Animated.View>
      </ScrollView>
    </View>
  );
}

const GREEN = "#1a5c38";
const GREEN_LIGHT = "#e8f5ee";

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F5F7F5" },

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: GREEN,
    paddingTop: 56,
    paddingBottom: 16,
    paddingHorizontal: 16,
  },
  backBtn: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.15)",
    alignItems: "center", justifyContent: "center",
  },
  backIcon: { color: "#fff", fontSize: 18, fontWeight: "bold" },
  headerTitle: { color: "#fff", fontSize: 20, fontWeight: "700" },

  content: { padding: 16 },

  logoWrap: { alignItems: "center", marginVertical: 24 },
  logoRing: {
    width: 108,
    height: 108,
    borderRadius: 28,
    backgroundColor: GREEN_LIGHT,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  logo: { width: 72, height: 72 },
  appName: { fontSize: 24, fontWeight: "800", color: GREEN },
  appTagline: { fontSize: 13, color: "#888", marginTop: 3, marginBottom: 12 },
  versionBadge: {
    backgroundColor: GREEN_LIGHT,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  versionText: { fontSize: 12, fontWeight: "700", color: GREEN },

  sectionTitle: {
    fontSize: 11,
    fontWeight: "700",
    color: "#999",
    letterSpacing: 1,
    marginBottom: 10,
    marginTop: 22,
  },

  card: {
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "#f0f0f0",
    shadowColor: "#000",
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  cardText: { fontSize: 14, color: "#555", lineHeight: 21 },

  missionCard: { flexDirection: "row", alignItems: "flex-start", gap: 12 },

  // Feature cards grid
  featuresGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  featureCard: {
    width: "48%",
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#f0f0f0",
    shadowColor: "#000",
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  featureIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: GREEN_LIGHT,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  featureLabel: { fontSize: 13.5, fontWeight: "700", color: "#222", marginBottom: 3 },
  featureSub: { fontSize: 11.5, color: "#999", lineHeight: 15 },

  whyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
    marginBottom: 2,
    borderBottomWidth: 1,
    borderBottomColor: "#f5f5f5",
  },
  whyText: { fontSize: 14, color: "#333", fontWeight: "500", flex: 1 },

  infoLine: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: "#f5f5f5",
  },
  infoLineLabel: { fontSize: 13.5, color: "#888", fontWeight: "500" },
  infoLineValue: { fontSize: 13.5, color: "#222", fontWeight: "700" },

  contactRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
    marginBottom: 2,
    borderBottomWidth: 1,
    borderBottomColor: "#f5f5f5",
  },
  contactIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: GREEN_LIGHT,
    alignItems: "center",
    justifyContent: "center",
  },
  contactLabel: { fontSize: 12, color: "#999", fontWeight: "600" },
  contactValue: { fontSize: 14, color: "#222", fontWeight: "600", marginTop: 1 },

  footerNote: {
    fontSize: 12,
    color: "#aaa",
    textAlign: "center",
    marginTop: 28,
    lineHeight: 18,
    paddingHorizontal: 12,
  },
});