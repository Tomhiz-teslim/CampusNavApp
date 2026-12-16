import { router } from "expo-router";
import { createUserWithEmailAndPassword, updateProfile } from "firebase/auth";
import { push, ref, set } from "firebase/database";
import {
  ChevronLeft,
  Eye,
  EyeOff,
  Lock,
  Mail,
  User,
  UserPlus
} from "lucide-react-native";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ImageBackground,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TouchableOpacity,
  View,
} from "react-native";
import { Checkbox, PolicyLinks } from "../components/ConsentControls";
import { auth, database } from "../lib/firebase";
import {
  currentConsent,
  setRegistrationInProgress,
  UNILAG_DISCLAIMER_SHORT,
} from "../lib/legal";
import { signInWithGoogleNative } from "../lib/nativeGoogleSignIn";
import { syncPublicProfile } from "../lib/privacy";
import { isUsernameFree, reserveUsername, usernameProblem } from "../lib/username";
import { signInWithGoogleWeb } from "../lib/webGoogleSignIn";

const GREEN = "#0f5c36";
const MUTED = "#6b7f99";

const FACULTIES = [
  "Arts",
  "Business Administration",
  "Education",
  "Engineering",
  "Environmental Sciences",
  "Law",
  "Medicine",
  "Pharmacy",
  "Sciences",
  "Social Sciences",
  "Veterinary Medicine",
];

function Field({
  icon,
  right,
  ...props
}: { icon: React.ReactNode; right?: React.ReactNode } & TextInputProps) {
  return (
    <View style={styles.field}>
      {icon}
      <TextInput
        style={styles.fieldInput}
        placeholderTextColor="#7b8ea8"
        {...props}
      />
      {right}
    </View>
  );
}

export default function RegisterScreen() {
  const [fullName, setFullName] = useState("");
  const [matricNo, setMatricNo] = useState("");
  const [email, setEmail] = useState("");
  const [faculty, setFaculty] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showFaculties, setShowFaculties] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [ageConfirmed, setAgeConfirmed] = useState(false);

  async function handleRegister() {
    setErrorMsg("");

    if (!fullName || !email || !password || !confirmPassword) {
      setErrorMsg("Please fill in all fields");
      return;
    }
    // Username: what friends see. No real name needed. Must be unique.
    const nameProblem = usernameProblem(fullName);
    if (nameProblem) {
      setErrorMsg(nameProblem);
      return;
    }
    try {
      if (!(await isUsernameFree(fullName))) {
        setErrorMsg("That username is taken. Try another.");
        return;
      }
    } catch {
      // Couldn't check (connection): it's checked again when the account is made.
    }
    if (password !== confirmPassword) {
      setErrorMsg("Passwords do not match");
      return;
    }
    if (password.length < 6) {
      setErrorMsg("Password must be at least 6 characters");
      return;
    }

    if (!acceptedTerms || !ageConfirmed) {
      setErrorMsg(
        "Please accept the Terms and Privacy Policy and confirm your age to continue",
      );
      return;
    }

    setLoading(true);
    setRegistrationInProgress(true);

    try {
      const { user } = await createUserWithEmailAndPassword(
        auth,
        email.trim().toLowerCase(),
        password,
      );

      await updateProfile(user, { displayName: fullName });

      // Consent is stored with the profile (current state) and appended to
      // consentLog/{uid} (audit trail). Versions come from lib/legal.ts.
      const consents = currentConsent(ageConfirmed);
      // Claim the username (null if someone grabbed it in the last second).
      const username = await reserveUsername(user.uid, fullName).catch(() => null);
      const profile = {
        fullName: fullName.trim(),
        username,
        matricNo,
        email: email.trim().toLowerCase(),
        faculty,
        createdAt: Date.now(),
        consents,
        settings: { locationSharingEnabled: false, notificationsEnabled: true },
        // New accounts pick their university next (app/choose-university.tsx).
        needsUniversity: true,
      };
      await set(ref(database, "users/" + user.uid), profile);
      await set(push(ref(database, `consentLog/${user.uid}`)), {
        ...consents,
        type: "platform",
      });
      await syncPublicProfile(user.uid, profile);
      setRegistrationInProgress(false);

      setLoading(false);
      Alert.alert("Account Created!", "You can now use the app.", [
        {
          text: "Continue",
          onPress: () => router.replace("/choose-university" as any),
        },
      ]);
    } catch (error: any) {
      setLoading(false);
      setRegistrationInProgress(false);
      if (error.code === "auth/email-already-in-use") {
        setErrorMsg("An account with this email already exists");
      } else if (error.code === "auth/invalid-email") {
        setErrorMsg("Please enter a valid email address");
      } else {
        setErrorMsg(error.message);
      }
    }
  }

  // Google: new accounts accept the policies on the next screen (/consent).
  async function handleGoogleSignUp() {
    setErrorMsg("");
    try {
      if (Platform.OS === "web") {
        await signInWithGoogleWeb();
      } else {
        await signInWithGoogleNative();
      }
      // _layout.tsx moves them on (policies → university → Home).
    } catch (e: any) {
      setErrorMsg(e.message || "Google sign-up failed. Please try again.");
    }
  }

  const iconProps = { size: 20, color: GREEN, strokeWidth: 2 };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.scroll}
        keyboardDismissMode="on-drag"
        overScrollMode="always"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* ── Header ── */}
        <ImageBackground
          source={require("../assets/images/loginbck.jpg")}
          style={styles.header}
          imageStyle={styles.headerImage}
          resizeMode="cover"
        >
          <View style={styles.headerOverlay} pointerEvents="none" />
          <View style={styles.headerShine} />
          <TouchableOpacity
            onPress={() => router.replace("/login")}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            style={styles.backBtn}
          >
            <ChevronLeft size={26} color="#fff" strokeWidth={2.4} />
          </TouchableOpacity>
          <Text style={styles.title}>Create Account</Text>
          <Text style={styles.subtitle}>Join Campus Navigator</Text>
          <View style={styles.stepsRow}>
            <View style={[styles.step, styles.stepActive]} />
            <View style={styles.step} />
            <View style={styles.step} />
          </View>
        </ImageBackground>

        {/* ── Form card ── */}
        <View style={styles.card}>
          {errorMsg ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>⚠️ {errorMsg}</Text>
            </View>
          ) : null}

                    <Field
            icon={<User {...iconProps} />}
            placeholder="Username (e.g. tomiwa_23)"
            value={fullName}
            onChangeText={(t) => { setFullName(t.replace(/\s/g, "")); setErrorMsg(""); }}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={20}
          />
          <Text style={{ fontSize: 12, color: MUTED, marginTop: -6, marginBottom: 12, marginLeft: 4 }}>
            This is the name friends see. You don't need to use your real name.
          </Text>

          <Field
            icon={<Mail {...iconProps} />}
            placeholder="Email address"
            value={email}
            onChangeText={(t) => {
              setEmail(t);
              setErrorMsg("");
            }}
            keyboardType="email-address"
            autoCapitalize="none"
          />

          <Field
            icon={<Lock {...iconProps} />}
            placeholder="Password (min 6 characters)"
            value={password}
            onChangeText={(t) => {
              setPassword(t);
              setErrorMsg("");
            }}
            secureTextEntry={!showPassword}
            autoCapitalize="none"
            right={
              <TouchableOpacity
                onPress={() => setShowPassword((v) => !v)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                {showPassword ? (
                  <Eye size={22} color="#4b5563" strokeWidth={2.2} />
                ) : (
                  <EyeOff size={22} color="#4b5563" strokeWidth={2.2} />
                )}
              </TouchableOpacity>
            }
          />

          <Field
            icon={<Lock {...iconProps} />}
            placeholder="Confirm password"
            value={confirmPassword}
            onChangeText={(t) => {
              setConfirmPassword(t);
              setErrorMsg("");
            }}
            secureTextEntry={!showConfirm}
            autoCapitalize="none"
            right={
              <TouchableOpacity
                onPress={() => setShowConfirm((v) => !v)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                {showConfirm ? (
                  <Eye size={22} color="#4b5563" strokeWidth={2.2} />
                ) : (
                  <EyeOff size={22} color="#4b5563" strokeWidth={2.2} />
                )}
              </TouchableOpacity>
            }
          />

          {/* ── Policies: must be readable and accepted before the account exists ── */}
          <View style={styles.consentBox}>
            <PolicyLinks onOpen={(d) => router.push(`/legal/${d}` as any)} />
            <Checkbox
              checked={acceptedTerms}
              onToggle={() => {
                setAcceptedTerms((v) => !v);
                setErrorMsg("");
              }}
            >
              <Text style={styles.consentText}>
                I have read and agree to the Terms and Conditions, Privacy
                Policy and Community Guidelines.
              </Text>
            </Checkbox>
            <Checkbox
              checked={ageConfirmed}
              onToggle={() => {
                setAgeConfirmed((v) => !v);
                setErrorMsg("");
              }}
            >
              <Text style={styles.consentText}>
                I am 18 or older, or I have my parent's or guardian's permission
                to use CampusNav.
              </Text>
            </Checkbox>
            <Text style={styles.consentNote}>
              While you use CampusNav, your location is shared with your
              accepted friends only. You can switch it off at any time.
            </Text>
          </View>

          <TouchableOpacity
            style={[
              styles.btn,
              (!acceptedTerms || !ageConfirmed) && { opacity: 0.6 },
            ]}
            onPress={handleRegister}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <UserPlus size={20} color="#86efac" strokeWidth={2.2} />
                <Text style={styles.btnText}>Create Account</Text>
              </>
            )}
          </TouchableOpacity>

          <View style={styles.dividerRow}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>OR</Text>
            <View style={styles.dividerLine} />
          </View>

          <TouchableOpacity
            style={styles.googleBtn}
            activeOpacity={0.85}
            onPress={handleGoogleSignUp}
          >
            <Text style={styles.googleG}>G</Text>
            <Text style={styles.googleText}>Continue with Google</Text>
          </TouchableOpacity>

          <View style={styles.loginRow}>
            <Text style={styles.loginText}>Already have an account? </Text>
            <TouchableOpacity onPress={() => router.replace("/login")}>
              <Text style={styles.loginLink}>Log In</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.footerTag}>Explore · Navigate · Discover</Text>
          <Text style={styles.independence}>{UNILAG_DISCLAIMER_SHORT}</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: GREEN },
  scroll: { flexGrow: 1, backgroundColor: "#fff" },

  header: {
    backgroundColor: GREEN,
    paddingTop: Platform.OS === "ios" ? 56 : 40,
    paddingHorizontal: 22,
    paddingBottom: 38,
    overflow: "hidden",
  },
  headerImage: { width: "100%", height: "100%" },
  headerOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(12,84,48,0.75)",
  },
  headerShine: {
    position: "absolute",
    right: -60,
    top: -80,
    width: 160,
    height: 360,
    backgroundColor: "rgba(255,255,255,0.07)",
    transform: [{ rotate: "28deg" }],
  },
  backBtn: { alignSelf: "flex-start", marginBottom: 14, marginLeft: -6 },
  title: { fontSize: 28, fontWeight: "800", color: "#fff" },
  subtitle: {
    fontSize: 15,
    color: "rgba(255,255,255,0.78)",
    marginTop: 4,
    fontWeight: "500",
  },
  stepsRow: { flexDirection: "row", gap: 8, marginTop: 16 },
  step: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.35)",
  },
  stepActive: { backgroundColor: "#22c55e" },

  card: {
    flex: 1,
    backgroundColor: "#fff",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    marginTop: -26,
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 48,
  },

  errorBox: {
    backgroundColor: "#fff0f0",
    borderWidth: 1,
    borderColor: "#ffcccc",
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
  },
  errorText: { color: "#cc0000", fontSize: 12, textAlign: "center" },

  field: {
    flexDirection: "row",
    alignItems: "center",
    height: 50,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#d6e0ea",
    backgroundColor: "#f8fafc",
    paddingHorizontal: 14,
    marginBottom: 12,
    gap: 12,
  },
  fieldInput: { flex: 1, fontSize: 15, color: "#1f2937", height: "100%" },
  facultyText: { flex: 1, fontSize: 15, color: "#1f2937" },

  dropdown: {
    borderWidth: 1,
    borderColor: "#d6e0ea",
    borderRadius: 14,
    marginTop: -4,
    marginBottom: 12,
    overflow: "hidden",
    backgroundColor: "#fff",
  },
  dropdownItem: {
    paddingVertical: 11,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#f0f3f6",
  },
  dropdownText: { fontSize: 14, color: "#1f2937" },

  btn: {
    height: 50,
    borderRadius: 14,
    backgroundColor: GREEN,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    marginTop: 6,
  },
  btnText: { color: "#fff", fontSize: 16, fontWeight: "700" },

  dividerRow: {
    flexDirection: "row",
    alignItems: "center",
    marginVertical: 16,
  },
  dividerLine: { flex: 1, height: 1, backgroundColor: "#d6e0ea" },
  dividerText: {
    marginHorizontal: 12,
    color: MUTED,
    fontSize: 12,
    fontWeight: "600",
  },
  googleBtn: {
    height: 50,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#d6e0ea",
    backgroundColor: "#fff",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  googleG: { fontSize: 20, fontWeight: "800", color: "#4285F4" },
  googleText: { fontSize: 15, fontWeight: "700", color: "#0f3a5f" },
  loginRow: { flexDirection: "row", justifyContent: "center", marginTop: 18 },
  loginText: { color: MUTED, fontSize: 14 },
  loginLink: { color: GREEN, fontSize: 14, fontWeight: "800" },

  footerTag: {
    textAlign: "center",
    color: GREEN,
    fontSize: 11,
    marginTop: 28,
    opacity: 0.7,
  },
  independence: {
    textAlign: "center",
    color: MUTED,
    fontSize: 10,
    marginTop: 8,
  },
  consentBox: {
    backgroundColor: "#f6faf7",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#dcebe1",
    padding: 14,
    marginTop: 4,
    marginBottom: 14,
  },
  consentText: { fontSize: 13, color: "#1f2937", lineHeight: 19 },
  consentNote: { fontSize: 11, color: MUTED, marginTop: -2 },
});

const oldStyles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#fff" },
  scroll: { flexGrow: 1 },

  header: {
    backgroundColor: GREEN,
    paddingTop: Platform.OS === "ios" ? 64 : 46,
    paddingHorizontal: 24,
    paddingBottom: 44,
    overflow: "hidden",
  },
  headerShine: {
    position: "absolute",
    right: -60,
    top: -80,
    width: 200,
    height: 460,
    backgroundColor: "rgba(255,255,255,0.07)",
    transform: [{ rotate: "28deg" }],
  },
  backBtn: { alignSelf: "flex-start", marginBottom: 22, marginLeft: -6 },
  title: { fontSize: 38, fontWeight: "800", color: "#fff" },
  subtitle: {
    fontSize: 20,
    color: "rgba(255,255,255,0.78)",
    marginTop: 6,
    fontWeight: "500",
  },
  stepsRow: { flexDirection: "row", gap: 12, marginTop: 22 },
  step: {
    width: 52,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.35)",
  },
  stepActive: { backgroundColor: "#22c55e" },

  card: {
    flex: 1,
    backgroundColor: "#fff",
    borderTopLeftRadius: 34,
    borderTopRightRadius: 34,
    marginTop: -30,
    paddingHorizontal: 22,
    paddingTop: 26,
    paddingBottom: 36,
  },

  errorBox: {
    backgroundColor: "#fff0f0",
    borderWidth: 1,
    borderColor: "#ffcccc",
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  errorText: { color: "#cc0000", fontSize: 13, textAlign: "center" },

  field: {
    flexDirection: "row",
    alignItems: "center",
    height: 60,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#d6e0ea",
    backgroundColor: "#f8fafc",
    paddingHorizontal: 18,
    marginBottom: 14,
    gap: 16,
  },
  fieldInput: { flex: 1, fontSize: 16, color: "#1f2937", height: "100%" },
  facultyText: { flex: 1, fontSize: 16, color: "#1f2937" },

  dropdown: {
    borderWidth: 1,
    borderColor: "#d6e0ea",
    borderRadius: 16,
    marginTop: -6,
    marginBottom: 14,
    overflow: "hidden",
    backgroundColor: "#fff",
  },
  dropdownItem: {
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderBottomWidth: 1,
    borderBottomColor: "#f0f3f6",
  },
  dropdownText: { fontSize: 15, color: "#1f2937" },

  btn: {
    height: 62,
    borderRadius: 16,
    backgroundColor: GREEN,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    marginTop: 6,
  },
  btnText: { color: "#fff", fontSize: 19, fontWeight: "700" },

  loginRow: { flexDirection: "row", justifyContent: "center", marginTop: 22 },
  loginText: { color: MUTED, fontSize: 15 },
  loginLink: { color: GREEN, fontSize: 15, fontWeight: "800" },

  footerTag: {
    textAlign: "right",
    color: GREEN,
    fontSize: 12,
    marginTop: 44,
  },
});
