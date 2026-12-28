import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import { router } from "expo-router";
import { signOut } from "firebase/auth";
import {
  equalTo,
  get,
  onValue,
  orderByChild,
  push,
  query,
  ref,
  remove,
  set,
  update,
} from "firebase/database";
import {
  AlertTriangle,
  Bus,
  Camera,
  Check,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  CreditCard,
  GraduationCap,
  Info,
  ShieldCheck,
  Mail,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Satellite,
  ImagePlus,
  Save,
  Search,
  Settings,
  Store,
  Trash2,
  User,
  Users,
  Utensils,
  X,
  XCircle,
} from "lucide-react-native";
import { ComponentType, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  ImageBackground,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { auth, database } from "../lib/firebase";
import { getListingConfig, setFreeListings } from "../lib/payments";
import { SUBSCRIPTION_DURATION_MS } from "../lib/serviceShared";
import { clearLiveLocation, syncPublicProfile } from "../lib/privacy";
import { shrinkToBase64 } from "../lib/imageResize";
import { describeEmailResult, emailAllUsers } from "../lib/email";
import { broadcastWebPush } from "../lib/webPush";
import {
  CampusPermission,
  logAdminAction,
  useMyCampusAdmin,
} from "../lib/campusAdmin";
import {
  belongsTo,
  DEFAULT_UNIVERSITY_ID,
  UNIVERSITIES,
  UniversityId,
  universityIdFromProfile,
} from "../lib/universities";
import { useMyUniversity } from "../lib/myUniversity";
import { facultiesFor } from "../lib/faculties";
import { useBuildings } from "../lib/placeOverrides";
import { reserveUsername, usernameProblem } from "../lib/username";

// ── Hardcoded campus buildings (same as map screen) ──────────────────────────
const BUILDINGS = [
  {
    id: "b1",
    name: "Independence Hall",
    latitude: 6.5178,
    longitude: 3.3912,
    category: "hostel",
  },
  {
    id: "b2",
    name: "Jaja Hostel",
    latitude: 6.5165,
    longitude: 3.3887,
    category: "hostel",
  },
  {
    id: "b3",
    name: "Mariere Hall",
    latitude: 6.519,
    longitude: 3.3906,
    category: "hostel",
  },
  {
    id: "b4",
    name: "Moremi Hall",
    latitude: 6.5182,
    longitude: 3.3894,
    category: "hostel",
  },
  {
    id: "b5",
    name: "Queen Idia Hall",
    latitude: 6.5184,
    longitude: 3.3899,
    category: "hostel",
  },
  {
    id: "b6",
    name: "Sultan Bello Hall",
    latitude: 6.5176,
    longitude: 3.389,
    category: "hostel",
  },
  {
    id: "b7",
    name: "Fabian Olusanya Hall",
    latitude: 6.518,
    longitude: 3.3886,
    category: "hostel",
  },
  {
    id: "b8",
    name: "Biobaku Hall",
    latitude: 6.5187,
    longitude: 3.39,
    category: "hostel",
  },
  {
    id: "b9",
    name: "Mellanbay Hostel",
    latitude: 6.5174,
    longitude: 3.3884,
    category: "hostel",
  },
  {
    id: "b10",
    name: "New Hall",
    latitude: 6.5192,
    longitude: 3.3909,
    category: "hostel",
  },
  {
    id: "b11",
    name: "Faculty of Arts",
    latitude: 6.517,
    longitude: 3.3918,
    category: "faculty",
  },
  {
    id: "b12",
    name: "Faculty of Business Admin.",
    latitude: 6.515,
    longitude: 3.3915,
    category: "faculty",
  },
  {
    id: "b13",
    name: "Faculty of Education",
    latitude: 6.5155,
    longitude: 3.3905,
    category: "faculty",
  },
  {
    id: "b14",
    name: "Faculty of Engineering",
    latitude: 6.5168,
    longitude: 3.394,
    category: "faculty",
  },
  {
    id: "b15",
    name: "Faculty of Environmental",
    latitude: 6.5162,
    longitude: 3.3933,
    category: "faculty",
  },
  {
    id: "b16",
    name: "Faculty of Law",
    latitude: 6.5161,
    longitude: 3.3921,
    category: "faculty",
  },
  {
    id: "b17",
    name: "Faculty of Medicine (CMS)",
    latitude: 6.5145,
    longitude: 3.3925,
    category: "faculty",
  },
  {
    id: "b18",
    name: "Faculty of Pharmacy",
    latitude: 6.5148,
    longitude: 3.393,
    category: "faculty",
  },
  {
    id: "b19",
    name: "Faculty of Science",
    latitude: 6.5176,
    longitude: 3.3931,
    category: "faculty",
  },
  {
    id: "b20",
    name: "Faculty of Social Sciences",
    latitude: 6.5158,
    longitude: 3.3917,
    category: "faculty",
  },
  {
    id: "b21",
    name: "Faculty of Dental Sciences",
    latitude: 6.5143,
    longitude: 3.3922,
    category: "faculty",
  },
  {
    id: "b22",
    name: "Faculty of Nursing",
    latitude: 6.5146,
    longitude: 3.3927,
    category: "faculty",
  },
  {
    id: "b23",
    name: "Computer Science Dept.",
    latitude: 6.51515,
    longitude: 3.39999,
    category: "faculty",
  },
  {
    id: "b24",
    name: "Postgraduate School",
    latitude: 6.5164,
    longitude: 3.3908,
    category: "faculty",
  },
  {
    id: "b25",
    name: "Quadrangle",
    latitude: 6.51528,
    longitude: 3.39964,
    category: "faculty",
  },
  {
    id: "b26",
    name: "Senate Building",
    latitude: 6.51722,
    longitude: 3.39028,
    category: "admin",
  },
  {
    id: "b27",
    name: "Registry",
    latitude: 6.5173,
    longitude: 3.3901,
    category: "admin",
  },
  {
    id: "b28",
    name: "Bursary",
    latitude: 6.5171,
    longitude: 3.39,
    category: "admin",
  },
  {
    id: "b29",
    name: "ICT Centre",
    latitude: 6.5166,
    longitude: 3.3928,
    category: "admin",
  },
  {
    id: "b30",
    name: "Student Union Building",
    latitude: 6.517,
    longitude: 3.391,
    category: "admin",
  },
  {
    id: "b31",
    name: "Vice-Chancellor's Office",
    latitude: 6.5174,
    longitude: 3.3904,
    category: "admin",
  },
  {
    id: "b32",
    name: "UNILAG Main Gate",
    latitude: 6.51395,
    longitude: 3.38795,
    category: "admin",
  },
  {
    id: "b33",
    name: "UNILAG Chapel",
    latitude: 6.5175,
    longitude: 3.3905,
    category: "admin",
  },
  {
    id: "b34",
    name: "UNILAG Mosque",
    latitude: 6.5177,
    longitude: 3.3907,
    category: "admin",
  },
  {
    id: "b35",
    name: "UNILAG Bookshop",
    latitude: 6.51695,
    longitude: 3.3911,
    category: "admin",
  },
  {
    id: "b36",
    name: "UNILAG Hotel (Lagoon)",
    latitude: 6.5205,
    longitude: 3.3935,
    category: "admin",
  },
  {
    id: "b37",
    name: "Security Post (Main Gate)",
    latitude: 6.514,
    longitude: 3.388,
    category: "admin",
  },
  {
    id: "b38",
    name: "Security Post (Akoka Gate)",
    latitude: 6.5204,
    longitude: 3.392,
    category: "admin",
  },
  {
    id: "b39",
    name: "Works & Physical Planning",
    latitude: 6.5168,
    longitude: 3.3896,
    category: "admin",
  },
  {
    id: "b40",
    name: "Amala Joint",
    latitude: 6.5169,
    longitude: 3.3908,
    category: "food",
  },
  {
    id: "b41",
    name: "Dangote Cafeteria",
    latitude: 6.5173,
    longitude: 3.392,
    category: "food",
  },
  {
    id: "b42",
    name: "Science Canteen",
    latitude: 6.5177,
    longitude: 3.3935,
    category: "food",
  },
  {
    id: "b43",
    name: "Engineering Canteen",
    latitude: 6.5165,
    longitude: 3.3942,
    category: "food",
  },
  {
    id: "b44",
    name: "Moremi Cafeteria",
    latitude: 6.5183,
    longitude: 3.3896,
    category: "food",
  },
  {
    id: "b45",
    name: "SUB Cafeteria",
    latitude: 6.51695,
    longitude: 3.39095,
    category: "food",
  },
  {
    id: "b46",
    name: "Food Kiosk Area",
    latitude: 6.5165,
    longitude: 3.3913,
    category: "food",
  },
  {
    id: "b47",
    name: "Main Library",
    latitude: 6.5168,
    longitude: 3.3915,
    category: "library",
  },
  {
    id: "b48",
    name: "Faculty of Law Library",
    latitude: 6.51615,
    longitude: 3.3922,
    category: "library",
  },
  {
    id: "b49",
    name: "Science Library",
    latitude: 6.51755,
    longitude: 3.393,
    category: "library",
  },
  {
    id: "b50",
    name: "Education Library",
    latitude: 6.51545,
    longitude: 3.3906,
    category: "library",
  },
  {
    id: "b51",
    name: "E-Library (ICT Centre)",
    latitude: 6.51665,
    longitude: 3.39275,
    category: "library",
  },
  {
    id: "b52",
    name: "University Health Centre",
    latitude: 6.516,
    longitude: 3.3905,
    category: "medical",
  },
  {
    id: "b53",
    name: "LASUTH (Teaching Hospital)",
    latitude: 6.5142,
    longitude: 3.3916,
    category: "medical",
  },
  {
    id: "b54",
    name: "CMS Pharmacy",
    latitude: 6.51475,
    longitude: 3.3929,
    category: "medical",
  },
  {
    id: "b55",
    name: "Dental Clinic",
    latitude: 6.5144,
    longitude: 3.3921,
    category: "medical",
  },
  {
    id: "b56",
    name: "Athletics Track",
    latitude: 6.5188,
    longitude: 3.3925,
    category: "sport",
  },
  {
    id: "b57",
    name: "Sport Centre",
    latitude: 6.5185,
    longitude: 3.392,
    category: "sport",
  },
  {
    id: "b58",
    name: "Swimming Pool",
    latitude: 6.5186,
    longitude: 3.3923,
    category: "sport",
  },
  {
    id: "b59",
    name: "Tennis Court",
    latitude: 6.5187,
    longitude: 3.3918,
    category: "sport",
  },
  {
    id: "b60",
    name: "Basketball Court",
    latitude: 6.5184,
    longitude: 3.3916,
    category: "sport",
  },
  {
    id: "b61",
    name: "Football Field",
    latitude: 6.519,
    longitude: 3.3922,
    category: "sport",
  },
  {
    id: "b62",
    name: "Multipurpose Hall",
    latitude: 6.5182,
    longitude: 3.3919,
    category: "sport",
  },
];

// ─── Robust date parser ───────────────────────────────────────────
function parseDateToTimestamp(dateStr: string): number | null {
  if (!dateStr || !dateStr.trim()) return null;
  const s = dateStr.trim();

  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    const ts = Date.UTC(
      parseInt(isoMatch[1]),
      parseInt(isoMatch[2]) - 1,
      parseInt(isoMatch[3]),
      12,
      0,
      0,
    );
    return isNaN(ts) ? null : ts;
  }

  const slashMatch = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slashMatch) {
    const a = parseInt(slashMatch[1]);
    const b = parseInt(slashMatch[2]);
    const y = parseInt(slashMatch[3]);
    if (a > 12) {
      const ts = Date.UTC(y, b - 1, a, 12, 0, 0);
      return isNaN(ts) ? null : ts;
    }
    const ts = Date.UTC(y, b - 1, a, 12, 0, 0);
    return isNaN(ts) ? null : ts;
  }

  const dashDMY = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (dashDMY) {
    const ts = Date.UTC(
      parseInt(dashDMY[3]),
      parseInt(dashDMY[2]) - 1,
      parseInt(dashDMY[1]),
      12,
      0,
      0,
    );
    return isNaN(ts) ? null : ts;
  }

  const MONTHS: Record<string, number> = {
    jan: 0,
    feb: 1,
    mar: 2,
    apr: 3,
    may: 4,
    jun: 5,
    jul: 6,
    aug: 7,
    sep: 8,
    oct: 9,
    nov: 10,
    dec: 11,
    january: 0,
    february: 1,
    march: 2,
    april: 3,
    june: 5,
    july: 6,
    august: 7,
    september: 8,
    october: 9,
    november: 10,
    december: 11,
  };
  const namedA = s.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/);
  if (namedA) {
    const m = MONTHS[namedA[1].toLowerCase()];
    if (m !== undefined) {
      const ts = Date.UTC(
        parseInt(namedA[3]),
        m,
        parseInt(namedA[2]),
        12,
        0,
        0,
      );
      return isNaN(ts) ? null : ts;
    }
  }
  const namedB = s.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/);
  if (namedB) {
    const m = MONTHS[namedB[2].toLowerCase()];
    if (m !== undefined) {
      const ts = Date.UTC(
        parseInt(namedB[3]),
        m,
        parseInt(namedB[1]),
        12,
        0,
        0,
      );
      return isNaN(ts) ? null : ts;
    }
  }

  const native = Date.parse(s);
  return isNaN(native) ? null : native;
}

function formatEventDate(dateStr?: string, timestamp?: number | null): string {
  const ts = timestamp ?? (dateStr ? parseDateToTimestamp(dateStr) : null);
  if (!ts) return dateStr || "Date TBD";
  const d = new Date(ts);
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

// ─── Types ────────────────────────────────────────────────────────
type AdminTab = "locations" | "events" | "users" | "payments";
type CoordMode = "search" | "gps" | "manual";

interface LocationDoc {
  id: string;
  name: string;
  description?: string;
  category?: string;
  status: "pending" | "approved" | "rejected";
  submittedByEmail?: string;
  submittedBy?: string;
  submitterName?: string;
  latitude?: number;
  longitude?: number;
  submittedAt?: number;
  createdAt?: number;
  _path?: string;
}
interface EventDoc {
  id: string;
  name: string;
  description?: string;
  category?: string;
  date?: string;
  time?: string;
  location?: string;
  latitude?: number;
  longitude?: number;
  dateTimestamp?: number | null;
  imageBase64?: string;
}
interface UserDoc {
  id: string;
  email?: string;
  fullName?: string;
  role?: string;
  faculty?: string;
}

// ─── Inline Error Banner ──────────────────────────────────────────
function ErrorBanner({ message }: { message: string }) {
  if (!message) return null;
  return (
    <View style={styles.errorBanner}>
      <AlertTriangle size={16} color="#c0392b" strokeWidth={2.2} style={{ marginRight: 8, marginTop: 1 }} />
      <Text style={styles.errorBannerText}>{message}</Text>
    </View>
  );
}

// ─── Main Component ───────────────────────────────────────────────
export default function AccountScreen() {
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);

  useEffect(() => {
    const user = auth.currentUser;
    if (!user) {
      setIsAdmin(false);
      return;
    }
    get(ref(database, `users/${user.uid}/role`)).then((snap) => {
      setIsAdmin(snap.exists() && snap.val() === "admin");
    });
  }, []);

  if (isAdmin === null) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#1a5c38" />
      </View>
    );
  }

  return isAdmin ? <AdminPanel /> : <UserAccount />;
}

// ═══════════════════════════════════════════════════════════════════
// ADMIN PANEL
// ═══════════════════════════════════════════════════════════════════
/** An ambassador's panel: one school, only the tabs they're allowed. */
export type AmbassadorScope = {
  universityId: UniversityId;
  name: string;
  permissions: Partial<Record<CampusPermission, boolean>>;
  /** The main admin looking through "View as ambassador" (not logged). */
  preview?: boolean;
  /** Whose panel is being previewed. */
  previewUid?: string;
};

export function AdminPanel({ scope }: { scope?: AmbassadorScope } = {}) {
  // Which university the admin is looking at ("all" = every school).
  // Ambassadors are locked to their own school.
  const [adminUni, setAdminUni] = useState<UniversityId | "all">(
    scope ? scope.universityId : "all",
  );
  // Tabs this person may use.
  const visibleTabs: AdminTab[] = scope
    ? [
        ...(scope.permissions.places ? (["locations"] as AdminTab[]) : []),
        ...(scope.permissions.events ? (["events"] as AdminTab[]) : []),
      ]
    : ["locations", "events", "payments", "users"];
  // Ambassador actions go into the activity log the main admin reads.
  const logIt = (action: string, target?: string) => {
    if (scope && !scope.preview) {
      logAdminAction({
        name: scope.name,
        universityId: scope.universityId,
        action,
        target,
      });
    }
  };
  const inAdminUni = (item: any) =>
    adminUni === "all" || belongsTo(item, adminUni);
  // New events and places go to the chosen school (UNILAG while "All").
  const targetUni: UniversityId =
    adminUni === "all" ? DEFAULT_UNIVERSITY_ID : adminUni;
  // Places of the school new events go to, for the event "Search Map".
  const uniPlaces = useBuildings(targetUni);
  const shortNameOf = (id: UniversityId) =>
    UNIVERSITIES.find((u) => u.id === id)?.shortName || id;
  // Who "Email all users" reaches, shown on the buttons.
  const emailAudience =
    adminUni === "all" ? "all users" : `${shortNameOf(adminUni)} students`;
  const [activeTab, setActiveTab] = useState<AdminTab>(
    visibleTabs[0] || "events",
  );
  const [allLocations, setLocations] = useState<LocationDoc[]>([]);
  const [allPending, setPendingLocations] = useState<LocationDoc[]>([]);
  const locations = allLocations.filter(inAdminUni);
  const pendingLocations = allPending.filter(inAdminUni);
  const [locFilter, setLocFilter] = useState<
    "all" | "pending" | "approved" | "rejected"
  >("pending");
  const [allEvents, setEvents] = useState<EventDoc[]>([]);
  const [allUsers, setUsers] = useState<UserDoc[]>([]);
  const events = allEvents.filter(inAdminUni);
  const users = useMemo(
    () =>
      adminUni === "all"
        ? allUsers
        : allUsers.filter((u) => universityIdFromProfile(u) === adminUni),
    [allUsers, adminUni],
  );
  const [userSearch, setUserSearch] = useState("");
  const [providersOnly, setProvidersOnly] = useState(false);
  // Who's in the app: presence/{uid} = { online, lastSeen }.
  const [presence, setPresence] = useState<Record<string, any>>({});
  const [onlineOnly, setOnlineOnly] = useState(false);
  // Who is an ambassador (campusAdmins/{uid}), for the Users tab.
  const [ambassadors, setAmbassadors] = useState<Record<string, any>>({});
  useEffect(
    () =>
      onValue(
        ref(database, "campusAdmins"),
        (s) => setAmbassadors(s.val() || {}),
        () => {},
      ),
    [],
  );
  const [payments, setPayments] = useState<any[]>([]);
  const [servicesMap, setServicesMap] = useState<Record<string, any>>({});
  const [payFilter, setPayFilter] = useState<"pending" | "approved" | "rejected">("pending");
  // Free listings switch (Payments tab).
  const [freeListings, setFreeListingsOn] = useState(false);
  const [freeBusy, setFreeBusy] = useState(false);
  useEffect(() => {
    getListingConfig().then((c) => setFreeListingsOn(!!c.freeListings));
  }, []);
  async function toggleFreeListings(v: boolean) {
    setFreeBusy(true);
    try {
      await setFreeListings(v);
      setFreeListingsOn(v);
    } catch (e: any) {
      Alert.alert("Couldn't change it", e?.message || "Please try again.");
    }
    setFreeBusy(false);
  }

  // ── Event modal state ──
  const [showEventModal, setShowEventModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState<EventDoc | null>(null);
  const [eventForm, setEventForm] = useState({
    name: "",
    description: "",
    category: "Academic",
    date: "",
    time: "",
    location: "",
    latitude: "",
    longitude: "",
  });
  const [eventError, setEventError] = useState("");
  const [eventImage, setEventImage] = useState<string>("");
  // Off-campus events: a venue + address instead of a campus place.
  const [eventOffCampus, setEventOffCampus] = useState(false);
  const [eventAddress, setEventAddress] = useState("");
  const [savingEvent, setSavingEvent] = useState(false);
  // Email: tick box on new events + "Email all users" composer
  const [emailNewEvent, setEmailNewEvent] = useState(true);
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [emailSubject, setEmailSubject] = useState("");
  const [emailMessage, setEmailMessage] = useState("");
  const [emailError, setEmailError] = useState("");
  const [sendingEmail, setSendingEmail] = useState(false);
  const [eventCoordMode, setEventCoordMode] = useState<CoordMode>("search");
  const [locationSearch, setLocationSearch] = useState("");
  // Admin Panel → Locations: search by name or description
  const [adminLocSearch, setAdminLocSearch] = useState("");
  const [gpsLoading, setGpsLoading] = useState(false);
  const [approvedCommunityLocations, setApprovedCommunityLocations] = useState<
    any[]
  >([]);

  // ── Location modal state ──
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [editingLocation, setEditingLocation] = useState<LocationDoc | null>(
    null,
  );
  const [locForm, setLocForm] = useState({
    name: "",
    description: "",
    category: "Academic",
    latitude: "",
    longitude: "",
  });
  const [locError, setLocError] = useState("");
  // Floor / level, e.g. "Lower ground" (GPS can't tell floors apart).
  const [locLevel, setLocLevel] = useState("");
  const [savingLoc, setSavingLoc] = useState(false);
  const [locCoordMode, setLocCoordMode] = useState<CoordMode>("gps");
  const [locGpsLoading, setLocGpsLoading] = useState(false);

  const EVENT_CATEGORIES = [
    "Clubs & Societies",
    "Academic",
    "Social",
    "Sports",
    "Cultural",
    "Career",
    "Health",
    "Other",
  ];
  const LOC_CATEGORIES = [
    "Academic",
    "Administrative",
    "Sports",
    "Food & Drink",
    "Health",
    "Library",
    "Hostel",
    "Other",
  ];

  useEffect(() => {
    // Ambassadors manage their school's places straight in approvedLocations.
    const unsubLoc = onValue(ref(database, scope ? "approvedLocations" : "locations"), (snap) => {
      const data = snap.val() || {};
      setLocations(
        Object.entries(data)
          .map(([id, v]: any) => ({
            id,
            ...v,
            status: v.status ?? "approved",
            _path: scope ? "approvedLocations" : "locations",
          }))
          .reverse(),
      );
    });
    // Ambassadors may only read their own school's suggestions.
    const pendingSource = scope
      ? query(
          ref(database, "pendingLocations"),
          orderByChild("universityId"),
          equalTo(scope.universityId),
        )
      : ref(database, "pendingLocations");
    const unsubPending = onValue(pendingSource, (snap) => {
      const data = snap.val() || {};
      setPendingLocations(
        Object.entries(data)
          .map(([id, v]: any) => ({
            id,
            ...v,
            status: v.status ?? "pending",
            _path: "pendingLocations",
          }))
          .reverse(),
      );
    });
    const unsubEv = onValue(ref(database, "events"), (snap) => {
      const data = snap.val() || {};
      const now = Date.now();
      setEvents(
        Object.entries(data)
          .map(([id, v]: any) => {
            const stored = v.dateTimestamp;
            const parsed =
              stored && !isNaN(stored) ? stored : parseDateToTimestamp(v.date);
            return { id, ...v, dateTimestamp: parsed };
          })
          .sort((a: any, b: any) => {
            const aTs = a.dateTimestamp;
            const bTs = b.dateTimestamp;
            const aFuture = aTs && aTs >= now;
            const bFuture = bTs && bTs >= now;
            if (aFuture && bFuture) return aTs - bTs;
            if (aFuture) return -1;
            if (bFuture) return 1;
            return (bTs ?? 0) - (aTs ?? 0);
          }),
      );
    });
    const unsubUsers = onValue(ref(database, "users"), (snap) => {
      const data = snap.val() || {};
      // Newest accounts first, so people who just signed up are at the top.
      setUsers(
        Object.entries(data)
          .map(([id, v]: any) => ({ id, ...v }))
          .sort((a: any, b: any) => (b.createdAt || 0) - (a.createdAt || 0)),
      );
    });
    const unsubApproved = onValue(
      ref(database, "approvedLocations"),
      (snap) => {
        const data = snap.val() || {};
        setApprovedCommunityLocations(
          Object.entries(data).map(([id, v]: any) => ({
            id: `comm_${id}`,
            universityId: v.universityId ?? null,
            name: v.name,
            category: v.category ?? "other",
            latitude: v.latitude,
            longitude: v.longitude,
            source: "community" as const,
          })),
        );
      },
    );
    const unsubPay = onValue(ref(database, "paymentRequests"), (snap) => {
      const data = snap.val() || {};
      setPayments(
        Object.entries(data)
          .map(([id, v]: any) => ({ id, ...v }))
          .sort((a: any, b: any) => (b.createdAt || 0) - (a.createdAt || 0)),
      );
    });
    const unsubSvc = onValue(ref(database, "services"), (snap) => {
      setServicesMap(snap.val() || {});
    });
    const unsubPresence = onValue(
      ref(database, "presence"),
      (snap) => setPresence(snap.val() || {}),
      () => setPresence({}),
    );
    return () => {
      unsubPay();
      unsubSvc();
      unsubPresence();
      unsubLoc();
      unsubPending();
      unsubEv();
      unsubUsers();
      unsubApproved();
    };
  }, []);

  // ── Location actions ──
  const approveLocation = async (id: string) => {
    const loc = [...locations, ...pendingLocations].find((l) => l.id === id);
    if (!loc) return;
    const sourcePath = loc._path || "pendingLocations";
    try {
      await update(ref(database, `${sourcePath}/${id}`), {
        status: "approved",
      });
      await set(ref(database, `approvedLocations/${id}`), {
        name: loc.name ?? "",
        description: loc.description ?? "",
        category: loc.category ?? "",
        latitude: loc.latitude ?? null,
        longitude: loc.longitude ?? null,
        submittedBy: loc.submittedBy ?? "",
        // submittedByEmail deliberately NOT copied: approvedLocations is public.
        submitterName: (loc as any).submitterName ?? "",
        icon: (loc as any).icon ?? "📍",
        // Keep the place with the university it was suggested for.
        universityId: (loc as any).universityId ?? null,
        approvedAt: Date.now(),
        status: "approved",
      });
      logIt("approved place", loc.name);
    } catch (e: any) {
      Alert.alert("Error", e.message || "Failed to approve location.");
    }
  };

  const rejectLocation = async (id: string) => {
    const loc = [...locations, ...pendingLocations].find((l) => l.id === id);
    const sourcePath = loc?._path || "locations";
    await update(ref(database, `${sourcePath}/${id}`), { status: "rejected" });
    await remove(ref(database, `approvedLocations/${id}`));
    logIt("rejected place", loc?.name);
  };

  const deleteLocation = (id: string) =>
    Alert.alert("Delete", "Delete this location?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          const loc = [...locations, ...pendingLocations].find(
            (l) => l.id === id,
          );
          const sourcePath = loc?._path || "locations";
          await remove(ref(database, `${sourcePath}/${id}`));
          await remove(ref(database, `approvedLocations/${id}`));
          logIt("deleted place", loc?.name);
        },
      },
    ]);

  // ── Payment actions ──
  const approvePayment = (p: any) =>
    Alert.alert(
      "Approve payment",
      `Confirm you received ₦${Number(p.amountPaid || p.amount).toLocaleString()} from ${p.senderName} (${p.senderBank}) with reference ${p.reference}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Approve",
          onPress: async () => {
            try {
              const svcRef = ref(database, `services/${p.serviceId}`);
              const svc = (await get(svcRef)).val() || {};
              const now = Date.now();
              const expiresAt =
                Math.max(now, svc.expiresAt || 0) + SUBSCRIPTION_DURATION_MS;
              await update(svcRef, { active: true, isTrial: false, expiresAt });
              await set(ref(database, `subscriptions/${p.userId}`), {
                serviceId: p.serviceId,
                status: "active",
                paidAt: now,
                expiresAt,
                amount: p.amount,
                reference: p.reference,
              });
              await update(ref(database, `paymentRequests/${p.serviceId}`), {
                status: "approved",
                approvedAt: now,
              });
              await set(push(ref(database, `paymentHistory/${p.serviceId}`)), {
                event: "approved",
                userId: p.userId,
                reference: p.reference ?? null,
                amount: p.amount ?? null,
                expiresAt,
                adminId: auth.currentUser?.uid ?? null,
                at: now,
              });
            } catch (e: any) {
              Alert.alert("Error", e.message || "Failed to approve payment.");
            }
          },
        },
      ],
    );

  const rejectPayment = (p: any) =>
    Alert.alert("Reject payment", "Mark this payment as not received?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Reject",
        style: "destructive",
        onPress: async () => {
          await update(ref(database, `paymentRequests/${p.serviceId}`), {
            status: "rejected",
            rejectedAt: Date.now(),
          });
          await set(push(ref(database, `paymentHistory/${p.serviceId}`)), {
            event: "rejected",
            userId: p.userId,
            reference: p.reference ?? null,
            adminId: auth.currentUser?.uid ?? null,
            at: Date.now(),
          }).catch(() => {});
        },
      },
    ]);

  // ── GPS helpers ──
  async function getGPS(
    setCoords: (lat: string, lng: string) => void,
    setLoading: (v: boolean) => void,
    setError: (v: string) => void,
  ) {
    setLoading(true);
    setError("");
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        setError(
          "Location permission denied. Please allow location access and try again.",
        );
        setLoading(false);
        return;
      }
      const loc = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      setCoords(
        loc.coords.latitude.toFixed(6),
        loc.coords.longitude.toFixed(6),
      );
    } catch {
      setError("Could not get your location. Make sure GPS is enabled.");
    }
    setLoading(false);
  }

  // ── All searchable locations ──
  const allSearchableLocations = useMemo(() => {
    const fromDB = locations
      .filter((l) => !!l.name)
      .map((l) => ({
        id: l.id,
        name: l.name,
        category: l.category ?? "",
        latitude: l.latitude,
        longitude: l.longitude,
        source: "db" as const,
      }));

    const fromBuildings = uniPlaces.map((b: any) => ({
      id: String(b.id),
      name: b.name,
      category: b.category,
      latitude: b.latitude,
      longitude: b.longitude,
      source: "map" as const,
    }));

    const fromCommunity = approvedCommunityLocations
      .filter((c) => belongsTo(c, targetUni))
      .map((c) => ({
      id: c.id,
      name: c.name,
      category: c.category ?? "other",
      latitude: c.latitude,
      longitude: c.longitude,
      source: "community" as const,
    }));

    const existingNames = new Set(fromDB.map((l) => l.name.toLowerCase()));
    const uniqueBuildings = fromBuildings.filter(
      (b) => !existingNames.has(b.name.toLowerCase()),
    );

    // Add building names before filtering community
    uniqueBuildings.forEach((b) => existingNames.add(b.name.toLowerCase()));

    const uniqueCommunity = fromCommunity.filter(
      (c) => !existingNames.has(c.name.toLowerCase()),
    );

    return [...fromDB, ...uniqueBuildings, ...uniqueCommunity];
  }, [locations, approvedCommunityLocations, uniPlaces, targetUni]);

  const searchResults = useMemo(() => {
    const q = locationSearch.trim().toLowerCase();
    if (!q) return allSearchableLocations;
    return allSearchableLocations.filter((l) =>
      l.name.toLowerCase().includes(q),
    );
  }, [locationSearch, allSearchableLocations]);

  // ── Event modal ──
  async function pickEventImage() {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      setEventError("Please allow photo library access to upload an event image.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [16, 9],
      quality: 0.4,
      base64: true,
    });
    if (result.canceled || !result.assets?.[0]?.base64) return;
    setEventError("");
    setEventImage(result.assets[0].base64);
  }

  function openAddEvent() {
    setEditingEvent(null);
    setEventImage("");
    setEventOffCampus(false);
    setEventAddress("");
    setEventForm({
      name: "",
      description: "",
      category: "Academic",
      date: "",
      time: "",
      location: "",
      latitude: "",
      longitude: "",
    });
    setEventError("");
    setLocationSearch("");
    setEventCoordMode("search");
    setShowEventModal(true);
  }
  function openEditEvent(ev: EventDoc) {
    setEditingEvent(ev);
    setEventImage(ev.imageBase64 ?? "");
    setEventOffCampus(!!(ev as any).offCampus);
    setEventAddress((ev as any).address ?? "");
    setEventForm({
      name: ev.name ?? "",
      description: ev.description ?? "",
      category: ev.category ?? "Academic",
      date: ev.date ?? "",
      time: ev.time ?? "",
      location: ev.location ?? "",
      latitude: ev.latitude?.toString() ?? "",
      longitude: ev.longitude?.toString() ?? "",
    });
    setEventError("");
    setLocationSearch(ev.location ?? "");
    setEventCoordMode(ev.latitude ? "manual" : "search");
    setShowEventModal(true);
  }

  async function notifyUsersOfNewEvent(
    name: string,
    date: string,
    place: string,
    uniId: UniversityId,
  ) {
    // Home-screen / web app users (most people) get it through web push.
    // Only students of the event's university are notified.
    broadcastWebPush(
      "New campus event 🎉",
      `${name} · ${date}${place ? ` · ${place}` : ""}`,
      "/events",
      uniId,
    );
    try {
      const me = auth.currentUser?.uid;
      const tokens = Array.from(
        new Set(
          allUsers
            .filter((u) => u.id !== me && universityIdFromProfile(u) === uniId)
            // Skip people who switched notifications off in Settings
            .filter((u) => (u as any).settings?.notificationsEnabled !== false)
            .map((u) => (u as any).expoPushToken as string | undefined)
            .filter(
              (t): t is string =>
                !!t && /^Expo(nent)?PushToken\[/.test(t),
            ),
        ),
      );
      for (let i = 0; i < tokens.length; i += 100) {
        const batch = tokens.slice(i, i + 100).map((to) => ({
          to,
          sound: "default",
          title: "New campus event 🎉",
          body: `${name} · ${date}${place ? ` · ${place}` : ""}`,
          data: { type: "event" },
          channelId: "default",
        }));
        await fetch("https://exp.host/--/api/v2/push/send", {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify(batch),
        });
      }
    } catch (e) {
      console.log("Event notification failed:", e);
    }
  }

  async function saveEvent() {
    setEventError("");
    if (!eventForm.name.trim()) {
      setEventError("Event name is required.");
      return;
    }
    if (!eventForm.date.trim()) {
      setEventError("Please enter a date for the event.");
      return;
    }
    const dateTimestamp = parseDateToTimestamp(eventForm.date.trim());
    if (!dateTimestamp) {
      setEventError(
        `"${eventForm.date}" isn't a recognised date format. Try: 2026-06-15, 15/06/2026, or June 15, 2026`,
      );
      return;
    }
    if (eventOffCampus && !eventAddress.trim()) {
      setEventError("Please add the address of the off-campus venue.");
      return;
    }
    setSavingEvent(true);
    const payload: any = {
      name: eventForm.name.trim(),
      description: eventForm.description.trim(),
      category: eventForm.category,
      date: eventForm.date.trim(),
      time: eventForm.time.trim(),
      location: eventForm.location.trim(),
      latitude: eventForm.latitude ? parseFloat(eventForm.latitude) : null,
      longitude: eventForm.longitude ? parseFloat(eventForm.longitude) : null,
      dateTimestamp,
      imageBase64: eventImage || null,
      offCampus: eventOffCampus,
      address: eventOffCampus ? eventAddress.trim() : null,
      updatedAt: Date.now(),
    };
    try {
      if (editingEvent) {
        await update(ref(database, `events/${editingEvent.id}`), payload);
        logIt("edited event", payload.name);
      } else {
        payload.createdAt = Date.now();
        payload.universityId = targetUni;
        await set(push(ref(database, "events")), payload);
        logIt("added event", payload.name);
        notifyUsersOfNewEvent(
          payload.name,
          payload.date,
          payload.location,
          targetUni,
        );
        // Emails to students are the main admin's only.
        if (emailNewEvent && !scope) {
          const when = `${formatEventDate(payload.date, dateTimestamp)}${payload.time ? ` at ${payload.time}` : ""}`;
          emailAllUsers({
            subject: `New event: ${payload.name}`,
            message:
              `${payload.name}\n\n` +
              `When: ${when}\n` +
              (payload.location ? `Where: ${payload.location}\n` : "") +
              (payload.description ? `\n${payload.description}` : ""),
            path: "/events",
            buttonText: "See the event",
            universityId: targetUni,
          })
            .then((r) => Alert.alert("Event emailed", describeEmailResult(r)))
            .catch((e) => Alert.alert("Event saved, but email failed", e.message));
        }
      }
      setShowEventModal(false);
    } catch (e: any) {
      setEventError(e.message || "Failed to save event. Please try again.");
    }
    setSavingEvent(false);
  }

  const deleteEvent = (id: string) =>
    Alert.alert("Delete", "Delete this event?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          const ev = allEvents.find((e) => e.id === id);
          remove(ref(database, `events/${id}`)).then(() =>
            logIt("deleted event", ev?.name),
          );
        },
      },
    ]);

  // ── Location modal ──
  function openAddLocation() {
    setEditingLocation(null);
    setLocForm({
      name: "",
      description: "",
      category: "Academic",
      latitude: "",
      longitude: "",
    });
    setLocLevel("");
    setLocError("");
    setLocCoordMode("gps");
    setShowLocationModal(true);
  }
  function openEditLocation(loc: LocationDoc) {
    setEditingLocation(loc);
    setLocForm({
      name: loc.name ?? "",
      description: loc.description ?? "",
      category: loc.category ?? "Academic",
      latitude: loc.latitude?.toString() ?? "",
      longitude: loc.longitude?.toString() ?? "",
    });
    setLocLevel((loc as any).level ?? "");
    setLocError("");
    setLocCoordMode(loc.latitude ? "manual" : "gps");
    setShowLocationModal(true);
  }
  async function saveLocation() {
    setLocError("");
    if (!locForm.name.trim()) {
      setLocError("Location name is required.");
      return;
    }
    if (!locForm.latitude || !locForm.longitude) {
      setLocError("Coordinates are required. Use GPS or enter them manually.");
      return;
    }
    const lat = parseFloat(locForm.latitude);
    const lng = parseFloat(locForm.longitude);
    if (isNaN(lat) || isNaN(lng)) {
      setLocError("Invalid coordinates. Please check the values entered.");
      return;
    }
    setSavingLoc(true);
    const user = auth.currentUser;
    const payload: any = {
      name: locForm.name.trim(),
      description: locForm.description.trim(),
      category: locForm.category,
      latitude: lat,
      longitude: lng,
      status: "approved",
      level: locLevel.trim() || null,
      submittedByEmail: user?.email ?? "admin",
      updatedAt: Date.now(),
    };
    try {
      if (editingLocation) {
        if (!scope) {
          await update(ref(database, `locations/${editingLocation.id}`), payload);
        }
        const { submittedByEmail: _e1, ...publicPayload } = payload;
        await update(
          ref(database, `approvedLocations/${editingLocation.id}`),
          { ...publicPayload, submittedByEmail: null },
        );
        logIt("edited place", payload.name);
      } else {
        payload.createdAt = Date.now();
        payload.universityId = targetUni;
        const newRef = push(
          ref(database, scope ? "approvedLocations" : "locations"),
        );
        if (!scope) await set(newRef, payload);
        const { submittedByEmail: _e2, ...publicPayload } = payload;
        await set(ref(database, `approvedLocations/${newRef.key}`), {
          ...publicPayload,
          approvedAt: Date.now(),
        });
        logIt("added place", payload.name);
      }
      setShowLocationModal(false);
    } catch (e: any) {
      setLocError(e.message || "Failed to save location. Please try again.");
    }
    setSavingLoc(false);
  }

  async function sendEmailToAll() {
    setEmailError("");
    if (!emailSubject.trim() || !emailMessage.trim()) {
      setEmailError("Please write a subject and a message.");
      return;
    }
    setSendingEmail(true);
    try {
      const r = await emailAllUsers({
        subject: emailSubject.trim(),
        message: emailMessage.trim(),
        path: "/home",
        // "All" emails everyone; a chosen school emails only its students.
        universityId: adminUni === "all" ? undefined : adminUni,
      });
      setShowEmailModal(false);
      setEmailSubject("");
      setEmailMessage("");
      Alert.alert("Email sent", describeEmailResult(r));
    } catch (e: any) {
      setEmailError(e.message || "Sending failed. Please try again.");
    }
    setSendingEmail(false);
  }

  function handleSignOut() {
    Alert.alert("Sign Out", "Sign out?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign Out",
        style: "destructive",
        onPress: async () => {
          await signOut(auth);
          router.replace("/login");
        },
      },
    ]);
  }

  const allAdminLocations = useMemo(() => {
    const locMap = new Map<string, LocationDoc>();
    locations.filter((l) => !!l.name).forEach((l) => locMap.set(l.id, l));
    pendingLocations
      .filter((p) => !!p.name)
      .forEach((p) => {
        if (!locMap.has(p.id)) locMap.set(p.id, p);
      });
    return Array.from(locMap.values()).sort(
      (a, b) =>
        (b.submittedAt || b.createdAt || 0) -
        (a.submittedAt || a.createdAt || 0),
    );
  }, [locations, pendingLocations]);

  const adminLocQ = adminLocSearch.trim().toLowerCase();
  const filteredLocations = (
    locFilter === "all"
      ? allAdminLocations
      : allAdminLocations.filter((l) => l.status === locFilter)
  ).filter(
    (l) =>
      !adminLocQ ||
      (l.name || "").toLowerCase().includes(adminLocQ) ||
      (l.description || "").toLowerCase().includes(adminLocQ),
  );
  // Which users have a service listing (userId → their listings).
  const servicesByUser = useMemo(() => {
    const map: Record<string, { name: string; live: boolean }[]> = {};
    const now = Date.now();
    for (const s of Object.values(servicesMap || {}) as any[]) {
      if (!s?.userId) continue;
      const live = !!s.active && Number(s.expiresAt || 0) > now;
      if (!map[s.userId]) map[s.userId] = [];
      map[s.userId].push({ name: String(s.name || "Listing"), live });
    }
    return map;
  }, [servicesMap]);
  const providerCount = useMemo(
    () => users.filter((u) => servicesByUser[u.id]).length,
    [users, servicesByUser],
  );

  // "16 Dec 2026, 4:26 AM" (or "Today, 4:26 AM" / "Yesterday, …").
  function formatWhen(ts?: number) {
    if (!ts) return "";
    const d = new Date(ts);
    const time = d.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true });
    const today = new Date();
    const yest = new Date(Date.now() - 86400000);
    const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
    if (same(d, today)) return `Today, ${time}`;
    if (same(d, yest)) return `Yesterday, ${time}`;
    const date = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
    return `${date}, ${time}`;
  }

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    const base = (providersOnly ? users.filter((u) => servicesByUser[u.id]) : users).filter(
      (u) => !onlineOnly || presence[u.id]?.online === true,
    );
    if (!q) return base;
    return base.filter((u) =>
      [
        u.fullName,
        u.email,
        u.faculty,
        u.role,
        (u as any).matricNo,
        (u as any).phone,
      ].some((v) => typeof v === "string" && v.toLowerCase().includes(q)),
    );
  }, [users, userSearch, providersOnly, servicesByUser, onlineOnly, presence]);

  // When each person was last in the app (presence, or the time saved on open).
  function lastSeenOf(u: any) {
    const p = presence[u.id];
    if (p?.online === true) return Date.now();
    return Math.max(Number(p?.lastSeen) || 0, Number(u.lastActiveAt) || 0);
  }
  const activity = useMemo(() => {
    const now = Date.now();
    let online = 0, day = 0, week = 0;
    for (const u of users) {
      if (presence[u.id]?.online === true) online++;
      const t = lastSeenOf(u);
      if (t >= now - 24 * 3600e3) day++;
      if (t >= now - 7 * 24 * 3600e3) week++;
    }
    return { online, day, week };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [users, presence]);

  const pendingCount = pendingLocations.filter(
    (l) => l.status === "pending",
  ).length;
  const pendingPayCount = payments.filter((p) => p.status === "pending").length;

  return (
    <View style={styles.root}>
      {/* Header */}
      <View style={styles.adminHeader}>
        <View style={styles.adminHeaderTop}>
          <View style={{ flex: 1 }}>
            <Text style={styles.adminHeaderSub}>
              {scope?.preview ? "Viewing as ambassador" : "CampusNav"}
            </Text>
            <Text style={styles.adminHeaderTitle}>
              {scope
                ? `${UNIVERSITIES.find((u) => u.id === scope.universityId)?.shortName} Ambassador`
                : "Admin Panel"}
            </Text>
            {scope ? (
              <Text style={styles.uniTarget}>
                {UNIVERSITIES.find((u) => u.id === scope.universityId)?.name}
              </Text>
            ) : null}
          </View>
          <TouchableOpacity
            style={styles.adminSignOut}
            onPress={scope ? () => router.back() : handleSignOut}
          >
            <Text style={styles.adminSignOutText}>{scope ? "Back" : "Sign Out"}</Text>
          </TouchableOpacity>
        </View>
        {/* Ambassadors with the Reports permission */}
        {scope?.permissions.reports ? (
          <TouchableOpacity
            style={[styles.adminEmailBtn, { marginBottom: 8 }]}
            activeOpacity={0.85}
            onPress={() =>
              router.push(
                (scope.preview && scope.previewUid
                  ? `/campus-reports?preview=${scope.previewUid}`
                  : "/campus-reports") as any,
              )
            }
          >
            <ShieldCheck size={16} color="#1a5c38" strokeWidth={2.4} />
            <Text style={styles.adminEmailBtnText}>Reports from my school</Text>
          </TouchableOpacity>
        ) : null}
        {!scope && (
        <>
        {/* University switcher */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.uniChips}
        >
          {[
            { id: "all" as const, label: "All schools" },
            ...UNIVERSITIES.map((u) => ({ id: u.id, label: u.shortName })),
          ].map((c) => (
            <TouchableOpacity
              key={c.id}
              style={[styles.uniChip, adminUni === c.id && styles.uniChipOn]}
              onPress={() => setAdminUni(c.id)}
            >
              <Text
                style={[
                  styles.uniChipText,
                  adminUni === c.id && styles.uniChipTextOn,
                ]}
              >
                {c.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
        <Text style={styles.uniTarget}>
          New events and places go to{" "}
          {UNIVERSITIES.find((u) => u.id === targetUni)?.shortName}
          {adminUni === "all" ? " (pick a school above to change)" : ""}
        </Text>

        {/* Admin tools */}
        <View style={styles.adminTools}>
          <TouchableOpacity
            style={styles.adminTool}
            activeOpacity={0.85}
            onPress={() => router.push("/admin-places" as any)}
          >
            <View style={styles.adminToolIcon}>
              <MapPin size={18} color="#1a5c38" strokeWidth={2.4} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.adminToolTitle}>All Places</Text>
              <Text style={styles.adminToolSub}>Search & edit every place</Text>
            </View>
            <ChevronRight size={16} color="rgba(255,255,255,0.7)" strokeWidth={2.4} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.adminTool}
            activeOpacity={0.85}
            onPress={() => router.push("/moderation" as any)}
          >
            <View style={styles.adminToolIcon}>
              <ShieldCheck size={18} color="#1a5c38" strokeWidth={2.4} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.adminToolTitle}>Moderation</Text>
              <Text style={styles.adminToolSub}>Reports & support</Text>
            </View>
            <ChevronRight size={16} color="rgba(255,255,255,0.7)" strokeWidth={2.4} />
          </TouchableOpacity>
        </View>
        {/* Campus admins (ambassadors) */}
        <TouchableOpacity
          style={[styles.adminEmailBtn, { marginBottom: 8 }]}
          activeOpacity={0.85}
          onPress={() => router.push("/campus-admins" as any)}
        >
          <ShieldCheck size={16} color="#1a5c38" strokeWidth={2.4} />
          <Text style={styles.adminEmailBtnText}>Ambassadors</Text>
        </TouchableOpacity>
        {/* Map Builder (best on a laptop) */}
        <TouchableOpacity
          style={[styles.adminEmailBtn, { marginBottom: 8 }]}
          activeOpacity={0.85}
          onPress={() => router.push("/map-builder" as any)}
        >
          <MapPin size={16} color="#1a5c38" strokeWidth={2.4} />
          <Text style={styles.adminEmailBtnText}>Map Builder</Text>
        </TouchableOpacity>
        {/* Email every user */}
        <TouchableOpacity
          style={styles.adminEmailBtn}
          activeOpacity={0.85}
          onPress={() => {
            setEmailError("");
            setShowEmailModal(true);
          }}
        >
          <Mail size={16} color="#1a5c38" strokeWidth={2.4} />
          <Text style={styles.adminEmailBtnText}>Email {emailAudience}</Text>
        </TouchableOpacity>
        </>
        )}
      </View>

      {/* Tabs */}
      <View style={styles.tabBar}>
        {visibleTabs.map((tab) => {
          const TabIcon =
            tab === "locations"
              ? MapPin
              : tab === "events"
                ? Calendar
                : tab === "payments"
                  ? CreditCard
                  : Users;
          const tabLabel =
            tab === "locations"
              ? `Locations${pendingCount > 0 ? ` (${pendingCount})` : ""}`
              : tab === "events"
                ? "Events"
                : tab === "payments"
                  ? `Payments${pendingPayCount > 0 ? ` (${pendingPayCount})` : ""}`
                  : "Users";
          return (
            <TouchableOpacity
              key={tab}
              style={[styles.tab, activeTab === tab && styles.tabActive]}
              onPress={() => setActiveTab(tab)}
            >
              <View style={styles.tabInner}>
                <TabIcon
                  size={14}
                  color={activeTab === tab ? "#1a5c38" : "#999"}
                  strokeWidth={2.4}
                />
                <Text
                  style={[
                    styles.tabText,
                    activeTab === tab && styles.tabTextActive,
                  ]}
                >
                  {tabLabel}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* ── LOCATIONS TAB ── */}
      {activeTab === "locations" && (
        <View style={{ flex: 1 }}>
          <View style={styles.tabToolbar}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterRowContent}
            >
              {(["pending", "approved", "rejected", "all"] as const).map(
                (f) => (
                  <TouchableOpacity
                    key={f}
                    style={[styles.chip, locFilter === f && styles.chipActive]}
                    onPress={() => setLocFilter(f)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        locFilter === f && styles.chipTextActive,
                      ]}
                    >
                      {f.charAt(0).toUpperCase() + f.slice(1)}
                      {f === "pending" && pendingCount > 0
                        ? ` • ${pendingCount}`
                        : ""}
                    </Text>
                  </TouchableOpacity>
                ),
              )}
            </ScrollView>
            <TouchableOpacity
              style={styles.toolbarAddBtn}
              onPress={openAddLocation}
            >
              <Plus size={14} color="#fff" strokeWidth={2.6} />
              <Text style={styles.toolbarAddText}>Add</Text>
            </TouchableOpacity>
          </View>
          {/* Search locations */}
          <View style={styles.adminSearch}>
            <Search size={16} color="#888" strokeWidth={2.2} />
            <TextInput
              style={styles.adminSearchInput}
              placeholder="Search locations by name…"
              placeholderTextColor="#aaa"
              value={adminLocSearch}
              onChangeText={setAdminLocSearch}
            />
            {adminLocSearch ? (
              <TouchableOpacity onPress={() => setAdminLocSearch("")}>
                <X size={16} color="#888" strokeWidth={2.4} />
              </TouchableOpacity>
            ) : null}
          </View>
          {!scope ? (
            <TouchableOpacity
              style={styles.adminPlacesHint}
              onPress={() => router.push("/admin-places" as any)}
            >
              <Text style={styles.adminPlacesHintText}>
                Looking for a built-in campus place (faculties, hostels, cafeterias)? Open All Places →
              </Text>
            </TouchableOpacity>
          ) : null}
          <ScrollView contentContainerStyle={styles.listContent}>
            {filteredLocations.length === 0 ? (
              <View style={styles.emptyState}>
                <MapPin size={40} color="#ccc" strokeWidth={1.8} />
                <Text style={styles.emptyText}>
                  No {locFilter === "all" ? "" : locFilter} locations
                </Text>
              </View>
            ) : (
              filteredLocations.map((loc) => (
                <View key={loc.id} style={styles.card}>
                  <View style={styles.cardHeader}>
                    <Text style={styles.cardTitle}>{loc.name}</Text>
                    <View
                      style={[
                        styles.badge,
                        loc.status === "approved"
                          ? styles.badgeGreen
                          : loc.status === "rejected"
                            ? styles.badgeRed
                            : styles.badgeOrange,
                      ]}
                    >
                      <Text style={styles.badgeText}>{loc.status}</Text>
                    </View>
                  </View>
                  {loc.description ? (
                    <Text style={styles.cardDesc}>{loc.description}</Text>
                  ) : null}
                  {loc.category ? (
                    <Text style={styles.cardMeta}>
                      Category: {loc.category}
                    </Text>
                  ) : null}
                  {loc.submittedByEmail ? (
                    <Text style={styles.cardMeta}>
                      By: {loc.submittedByEmail}
                    </Text>
                  ) : null}
                  {(loc as any).submitterName ? (
                    <View style={styles.cardMetaRow}>
                      <User size={12} color="#888" strokeWidth={2.2} />
                      <Text style={styles.cardMeta}>
                        {(loc as any).submitterName}
                      </Text>
                    </View>
                  ) : null}
                  {loc.latitude ? (
                    <View style={styles.cardMetaRow}>
                      <MapPin size={12} color="#888" strokeWidth={2.2} />
                      <Text style={styles.cardMeta}>
                        {loc.latitude?.toFixed(5)}, {loc.longitude?.toFixed(5)}
                      </Text>
                    </View>
                  ) : null}
                  <View style={styles.cardActions}>
                    <TouchableOpacity
                      style={[styles.actionBtn, styles.editBtn]}
                      onPress={() => openEditLocation(loc)}
                    >
                      <Pencil size={13} color="#fff" strokeWidth={2.4} />
                      <Text style={styles.actionBtnText}>Edit</Text>
                    </TouchableOpacity>
                    {loc.status !== "approved" && (
                      <TouchableOpacity
                        style={[styles.actionBtn, styles.approveBtn]}
                        onPress={() => approveLocation(loc.id)}
                      >
                        <CheckCircle2
                          size={13}
                          color="#fff"
                          strokeWidth={2.4}
                        />
                        <Text style={styles.actionBtnText}>Approve</Text>
                      </TouchableOpacity>
                    )}
                    {loc.status !== "rejected" && (
                      <TouchableOpacity
                        style={[styles.actionBtn, styles.rejectBtn]}
                        onPress={() => rejectLocation(loc.id)}
                      >
                        <XCircle size={13} color="#fff" strokeWidth={2.4} />
                        <Text style={styles.actionBtnText}>Reject</Text>
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity
                      style={[styles.actionBtn, styles.deleteBtn]}
                      onPress={() => deleteLocation(loc.id)}
                    >
                      <Trash2 size={13} color="#fff" strokeWidth={2.4} />
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            )}
          </ScrollView>
        </View>
      )}

      {/* ── EVENTS TAB ── */}
      {activeTab === "events" && (
        <View style={{ flex: 1 }}>
          <TouchableOpacity style={styles.addBtn} onPress={openAddEvent}>
            <Plus size={16} color="#fff" strokeWidth={2.6} />
            <Text style={styles.addBtnText}>Add New Event</Text>
          </TouchableOpacity>
          <ScrollView contentContainerStyle={styles.listContent}>
            {events.length === 0 ? (
              <View style={styles.emptyState}>
                <Calendar size={40} color="#ccc" strokeWidth={1.8} />
                <Text style={styles.emptyText}>No events yet</Text>
              </View>
            ) : (
              events.map((ev) => {
                const ts = ev.dateTimestamp;
                const isUpcoming = ts ? ts >= Date.now() : false;
                return (
                  <View key={ev.id} style={styles.card}>
                    <View style={styles.cardHeader}>
                      <Text style={styles.cardTitle}>{ev.name}</Text>
                      <View
                        style={{
                          flexDirection: "row",
                          gap: 6,
                          alignItems: "center",
                        }}
                      >
                        {ev.category ? (
                          <View style={styles.badgeBlue}>
                            <Text style={styles.badgeText}>{ev.category}</Text>
                          </View>
                        ) : null}
                        {ts ? (
                          isUpcoming ? (
                            <View style={styles.badgeGreen}>
                              <Text style={styles.badgeText}>upcoming</Text>
                            </View>
                          ) : (
                            <View style={styles.badgeGrey}>
                              <Text style={styles.badgeText}>past</Text>
                            </View>
                          )
                        ) : null}
                      </View>
                    </View>
                    {ev.description ? (
                      <Text style={styles.cardDesc}>{ev.description}</Text>
                    ) : null}
                    <View style={styles.cardMetaRow}>
                      <Calendar size={12} color="#888" strokeWidth={2.2} />
                      <Text style={styles.cardMeta}>
                        {formatEventDate(ev.date, ts)}
                        {ev.time ? ` at ${ev.time}` : ""}
                      </Text>
                    </View>
                    {ev.location || (ev as any).address ? (
                      <View style={styles.cardMetaRow}>
                        <MapPin size={12} color="#888" strokeWidth={2.2} />
                        <Text style={styles.cardMeta}>
                          {(ev as any).offCampus ? "Off campus · " : ""}
                          {[ev.location, (ev as any).address].filter(Boolean).join(", ")}
                        </Text>
                      </View>
                    ) : null}
                    {ev.latitude ? (
                      <View style={styles.cardMetaRow}>
                        <MapPin size={12} color="#888" strokeWidth={2.2} />
                        <Text style={styles.cardMeta}>
                          {ev.latitude?.toFixed(5)}, {ev.longitude?.toFixed(5)}
                        </Text>
                      </View>
                    ) : null}
                    <View style={styles.cardActions}>
                      <TouchableOpacity
                        style={[styles.actionBtn, styles.editBtn]}
                        onPress={() => openEditEvent(ev)}
                      >
                        <Pencil size={13} color="#fff" strokeWidth={2.4} />
                        <Text style={styles.actionBtnText}>Edit</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.actionBtn, styles.deleteBtn]}
                        onPress={() => deleteEvent(ev.id)}
                      >
                        <Trash2 size={13} color="#fff" strokeWidth={2.4} />
                        <Text style={styles.actionBtnText}>Delete</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })
            )}
          </ScrollView>
        </View>
      )}

      {/* ── PAYMENTS TAB ── */}
      {activeTab === "payments" && (
        <View style={{ flex: 1 }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              marginHorizontal: 12,
              marginTop: 12,
              marginBottom: 4,
              padding: 14,
              borderRadius: 14,
              backgroundColor: freeListings ? "#EAF6EE" : "#fff",
              borderWidth: 1,
              borderColor: freeListings ? "#2ECC71" : "#E1E8E3",
            }}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontWeight: "800", color: "#0f2e1d" }}>
                Free listings: {freeListings ? "ON" : "OFF"}
              </Text>
              <Text style={{ fontSize: 12.5, color: "#4a6b58", marginTop: 2 }}>
                {freeListings
                  ? "Providers publish free for 2 months (once per account). No payment."
                  : "Providers pay ₦1,000 (first payment = 2 months)."}
              </Text>
            </View>
            {freeBusy ? (
              <ActivityIndicator color="#1a5c38" />
            ) : (
              <Switch
                value={freeListings}
                onValueChange={toggleFreeListings}
                trackColor={{ false: "#ddd", true: "#4a8c63" }}
                thumbColor={freeListings ? "#1a5c38" : "#aaa"}
              />
            )}
          </View>
          <View style={styles.tabToolbar}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterRowContent}
            >
              {(["pending", "approved", "rejected"] as const).map((f) => (
                <TouchableOpacity
                  key={f}
                  style={[styles.chip, payFilter === f && styles.chipActive]}
                  onPress={() => setPayFilter(f)}
                >
                  <Text
                    style={[styles.chipText, payFilter === f && styles.chipTextActive]}
                  >
                    {f.charAt(0).toUpperCase() + f.slice(1)}
                    {f === "pending" && pendingPayCount > 0 ? ` • ${pendingPayCount}` : ""}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
          <ScrollView contentContainerStyle={styles.listContent}>
            {payments.filter((p) => p.status === payFilter).length === 0 ? (
              <View style={styles.emptyState}>
                <CreditCard size={40} color="#ccc" strokeWidth={1.8} />
                <Text style={styles.emptyText}>No {payFilter} payments</Text>
              </View>
            ) : (
              payments
                .filter((p) => p.status === payFilter)
                .map((p) => {
                  const svc = servicesMap[p.serviceId] || {};
                  return (
                    <View key={p.id} style={styles.card}>
                      <View style={styles.cardHeader}>
                        <Text style={styles.cardTitle}>
                          {svc.name || "Listing removed"}
                        </Text>
                        <View
                          style={[
                            styles.badge,
                            p.status === "approved"
                              ? styles.badgeGreen
                              : p.status === "rejected"
                                ? styles.badgeRed
                                : styles.badgeOrange,
                          ]}
                        >
                          <Text style={styles.badgeText}>{p.status}</Text>
                        </View>
                      </View>
                      <Text style={styles.cardDesc}>
                        ₦{Number(p.amountPaid || p.amount).toLocaleString()} · Ref{" "}
                        {p.reference}
                      </Text>
                      <Text style={styles.cardMeta}>
                        From: {p.senderName} ({p.senderBank})
                      </Text>
                      {svc.providerName ? (
                        <Text style={styles.cardMeta}>Provider: {svc.providerName}</Text>
                      ) : null}
                      {svc.phone ? (
                        <Text style={styles.cardMeta}>Phone: {svc.phone}</Text>
                      ) : null}
                      {p.note ? <Text style={styles.cardMeta}>Note: {p.note}</Text> : null}
                      <Text style={styles.cardMeta}>
                        Submitted: {new Date(p.createdAt).toLocaleString("en-GB")}
                      </Text>
                      {p.status === "pending" && (
                        <View style={styles.cardActions}>
                          <TouchableOpacity
                            style={[styles.actionBtn, styles.approveBtn]}
                            onPress={() => approvePayment(p)}
                          >
                            <CheckCircle2 size={13} color="#fff" strokeWidth={2.4} />
                            <Text style={styles.actionBtnText}>Approve</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[styles.actionBtn, styles.rejectBtn]}
                            onPress={() => rejectPayment(p)}
                          >
                            <XCircle size={13} color="#fff" strokeWidth={2.4} />
                            <Text style={styles.actionBtnText}>Reject</Text>
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>
                  );
                })
            )}
          </ScrollView>
        </View>
      )}

      {/* ── USERS TAB ── */}
      {activeTab === "users" && (
        <View style={{ flex: 1 }}>
          {/* Who's using the app */}
          <View style={{ flexDirection: "row", gap: 8, marginHorizontal: 16, marginTop: 14 }}>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => setOnlineOnly((v) => !v)}
              style={{
                flex: 1, borderRadius: 14, padding: 12,
                backgroundColor: onlineOnly ? "#1a5c38" : "#ffffff",
                borderWidth: 1.5, borderColor: onlineOnly ? "#1a5c38" : "#d9efe1",
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: "#22c55e" }} />
                <Text style={{ fontSize: 22, fontWeight: "800", color: onlineOnly ? "#fff" : "#0f2e1d" }}>
                  {activity.online}
                </Text>
              </View>
              <Text style={{ fontSize: 11.5, fontWeight: "700", color: onlineOnly ? "#d6f0df" : "#4a6b58", marginTop: 2 }}>
                {onlineOnly ? "Online now · tap to show all" : "Online now · tap to see"}
              </Text>
            </TouchableOpacity>
            <View style={{ flex: 1, borderRadius: 14, padding: 12, backgroundColor: "#ffffff", borderWidth: 1.5, borderColor: "#eef1ef" }}>
              <Text style={{ fontSize: 22, fontWeight: "800", color: "#0f2e1d" }}>{activity.day}</Text>
              <Text style={{ fontSize: 11.5, fontWeight: "700", color: "#4a6b58", marginTop: 2 }}>Last 24 hours</Text>
            </View>
            <View style={{ flex: 1, borderRadius: 14, padding: 12, backgroundColor: "#ffffff", borderWidth: 1.5, borderColor: "#eef1ef" }}>
              <Text style={{ fontSize: 22, fontWeight: "800", color: "#0f2e1d" }}>{activity.week}</Text>
              <Text style={{ fontSize: 11.5, fontWeight: "700", color: "#4a6b58", marginTop: 2 }}>Last 7 days</Text>
            </View>
          </View>
          <View style={styles.userSearchBar}>
            <Search size={16} color="#64748B" strokeWidth={2.2} />
            <TextInput
              style={styles.userSearchInput}
              placeholder="Search users by name, email, faculty…"
              placeholderTextColor="#999"
              value={userSearch}
              onChangeText={setUserSearch}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
            />
            {userSearch.length > 0 && (
              <TouchableOpacity
                onPress={() => setUserSearch("")}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <X size={16} color="#64748B" strokeWidth={2.4} />
              </TouchableOpacity>
            )}
          </View>
          <View style={styles.providerFilterRow}>
            <Text style={[styles.sectionCount, { flex: 1 }]}>
              {userSearch.trim() || providersOnly
                ? `${filteredUsers.length} of ${users.length} users`
                : `${users.length} registered user${users.length !== 1 ? "s" : ""}`}
            </Text>
            <TouchableOpacity
              style={[styles.providerChip, providersOnly && styles.providerChipOn]}
              onPress={() => setProvidersOnly((v) => !v)}
              activeOpacity={0.85}
            >
              <Store size={13} color={providersOnly ? "#fff" : "#7c3aed"} strokeWidth={2.4} />
              <Text style={[styles.providerChipText, providersOnly && { color: "#fff" }]}>
                Providers ({providerCount})
              </Text>
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.listContent}>
            {filteredUsers.map((u) => (
              <View key={u.id} style={styles.card}>
                <View style={styles.cardHeader}>
                  <Text style={styles.cardTitle}>
                    {u.fullName || u.email || "Unknown"}
                  </Text>
                  <View style={{ flexDirection: "row", gap: 6 }}>
                    {servicesByUser[u.id] ? (
                      <View style={[styles.badge, styles.badgeProvider]}>
                        <Text style={styles.badgeText}>Provider</Text>
                      </View>
                    ) : null}
                    <View
                      style={[
                        styles.badge,
                        u.role === "admin" ? styles.badgeGreen : styles.badgeGrey,
                      ]}
                    >
                      <Text style={styles.badgeText}>{u.role || "user"}</Text>
                    </View>
                  </View>
                </View>
                {(servicesByUser[u.id] || []).map((s, i) => (
                  <View key={i} style={styles.cardMetaRow}>
                    <Store size={12} color="#7c3aed" strokeWidth={2.2} />
                    <Text style={[styles.cardMeta, { color: "#5b21b6", fontWeight: "600" }]}>
                      {s.name} · {s.live ? "Live" : "Not live"}
                    </Text>
                  </View>
                ))}
                {u.email ? (
                  <View style={styles.cardMetaRow}>
                    <Mail size={12} color="#888" strokeWidth={2.2} />
                    <Text style={styles.cardMeta}>{u.email}</Text>
                  </View>
                ) : null}
                {u.faculty ? (
                  <View style={styles.cardMetaRow}>
                    <GraduationCap size={12} color="#888" strokeWidth={2.2} />
                    <Text style={styles.cardMeta}>{u.faculty}</Text>
                  </View>
                ) : null}
                <View style={styles.cardMetaRow}>
                  <Calendar size={12} color="#1a5c38" strokeWidth={2.2} />
                  <Text style={[styles.cardMeta, { color: "#1a5c38", fontWeight: "600" }]}>
                    Signed up: {formatWhen((u as any).createdAt) || "before dates were saved"}
                  </Text>
                </View>
                {presence[u.id]?.online === true ? (
                  <View style={styles.cardMetaRow}>
                    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: "#22c55e" }} />
                    <Text style={[styles.cardMeta, { color: "#15803d", fontWeight: "700" }]}>Online now</Text>
                  </View>
                ) : lastSeenOf(u) ? (
                  <View style={styles.cardMetaRow}>
                    <User size={12} color="#888" strokeWidth={2.2} />
                    <Text style={styles.cardMeta}>Last seen: {formatWhen(lastSeenOf(u))}</Text>
                  </View>
                ) : null}
                {u.role !== "admin" ? (
                  <TouchableOpacity
                    style={styles.ambBtn}
                    onPress={() => router.push(`/campus-admins?uid=${u.id}` as any)}
                  >
                    <ShieldCheck size={13} color="#1a5c38" strokeWidth={2.4} />
                    <Text style={styles.ambBtnText}>
                      {ambassadors[u.id]
                        ? `Ambassador · ${
                            UNIVERSITIES.find((x) => x.id === ambassadors[u.id].universityId)
                              ?.shortName || ""
                          } · Manage`
                        : "Make ambassador"}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ))}
          </ScrollView>
        </View>
      )}

      {/* ════════════════════════════════════════════
          EVENT MODAL
      ════════════════════════════════════════════ */}
      <Modal
        visible={showEventModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowEventModal(false)}
      >
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <View style={styles.modalHeader}>
            <TouchableOpacity
              onPress={() => setShowEventModal(false)}
              disabled={savingEvent}
            >
              <Text
                style={[
                  styles.modalCancel,
                  savingEvent && styles.modalCancelDisabled,
                ]}
              >
                Cancel
              </Text>
            </TouchableOpacity>
            <Text style={styles.modalTitle}>
              {editingEvent ? "Edit Event" : "New Event"}
            </Text>
            <TouchableOpacity onPress={saveEvent} disabled={savingEvent}>
              {savingEvent ? (
                <ActivityIndicator color="#1a5c38" />
              ) : (
                <Text style={styles.modalSave}>Save</Text>
              )}
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.modalBody}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: 40 }}
          >
            <ErrorBanner message={eventError} />

            {!editingEvent && !scope && (
              <TouchableOpacity
                style={styles.emailTick}
                activeOpacity={0.8}
                onPress={() => setEmailNewEvent((v) => !v)}
              >
                <View style={[styles.emailTickBox, emailNewEvent && styles.emailTickBoxOn]}>
                  {emailNewEvent ? <Check size={14} color="#fff" strokeWidth={3} /> : null}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.emailTickTitle}>
                    Also email {shortNameOf(targetUni)} students
                  </Text>
                  <Text style={styles.emailTickSub}>
                    Sends the event details to everyone with email updates on
                  </Text>
                </View>
              </TouchableOpacity>
            )}

            <Text style={styles.fieldLabel}>Event Image</Text>
            <TouchableOpacity
              style={styles.imagePickerBox}
              onPress={pickEventImage}
              activeOpacity={0.8}
            >
              {eventImage ? (
                <Image
                  source={{ uri: `data:image/jpeg;base64,${eventImage}` }}
                  style={styles.imagePickerPreview}
                  resizeMode="cover"
                />
              ) : (
                <View style={styles.imagePickerEmpty}>
                  <ImagePlus size={28} color="#1a5c38" strokeWidth={2} />
                  <Text style={styles.imagePickerText}>Tap to upload event poster</Text>
                  <Text style={styles.imagePickerSub}>16:9 works best</Text>
                </View>
              )}
            </TouchableOpacity>
            {eventImage ? (
              <TouchableOpacity
                style={styles.imageRemoveBtn}
                onPress={() => setEventImage("")}
              >
                <Trash2 size={13} color="#fff" strokeWidth={2.4} />
                <Text style={styles.actionBtnText}>Remove image</Text>
              </TouchableOpacity>
            ) : null}

            <Text style={styles.fieldLabel}>Event Name *</Text>
            <TextInput
              style={styles.fieldInput}
              placeholder="e.g. Faculty Orientation"
              value={eventForm.name}
              onChangeText={(t) => {
                setEventError("");
                setEventForm((p) => ({ ...p, name: t }));
              }}
            />

            <Text style={styles.fieldLabel}>Description</Text>
            <TextInput
              style={[styles.fieldInput, styles.fieldTextarea]}
              placeholder="What is this event about?"
              value={eventForm.description}
              onChangeText={(t) =>
                setEventForm((p) => ({ ...p, description: t }))
              }
              multiline
              numberOfLines={3}
            />

            <Text style={styles.fieldLabel}>Category</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginBottom: 16 }}
            >
              {EVENT_CATEGORIES.map((cat) => (
                <TouchableOpacity
                  key={cat}
                  style={[
                    styles.chip,
                    eventForm.category === cat && styles.chipActive,
                    { marginRight: 8 },
                  ]}
                  onPress={() => setEventForm((p) => ({ ...p, category: cat }))}
                >
                  <Text
                    style={[
                      styles.chipText,
                      eventForm.category === cat && styles.chipTextActive,
                    ]}
                  >
                    {cat}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <View style={styles.row}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <Text style={styles.fieldLabel}>Date *</Text>
                <TextInput
                  style={styles.fieldInput}
                  placeholder="e.g. 2026-06-15"
                  value={eventForm.date}
                  onChangeText={(t) => {
                    setEventError("");
                    setEventForm((p) => ({ ...p, date: t }));
                  }}
                />
                <Text style={styles.fieldHint}>
                  YYYY-MM-DD, DD/MM/YYYY, or "June 15, 2026"
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Time</Text>
                <TextInput
                  style={styles.fieldInput}
                  placeholder="e.g. 10:00 AM"
                  value={eventForm.time}
                  onChangeText={(t) => setEventForm((p) => ({ ...p, time: t }))}
                />
              </View>
            </View>

            {eventForm.date.trim()
              ? (() => {
                  const ts = parseDateToTimestamp(eventForm.date.trim());
                  return ts ? (
                    <View style={[styles.dateParsedBox, styles.dateBoxRow]}>
                      <Calendar size={14} color="#1a5c38" strokeWidth={2.2} />
                      <Text style={styles.dateParsedText}>
                        Parsed as:{" "}
                        {new Date(ts).toLocaleDateString("en-GB", {
                          weekday: "long",
                          day: "numeric",
                          month: "long",
                          year: "numeric",
                        })}
                        {ts >= Date.now() ? "  · upcoming" : "  · in the past"}
                      </Text>
                    </View>
                  ) : (
                    <View style={[styles.dateUnparsedBox, styles.dateBoxRow]}>
                      <AlertTriangle
                        size={14}
                        color="#b07d00"
                        strokeWidth={2.2}
                      />
                      <Text style={styles.dateUnparsedText}>
                        Date not recognised — try: 2026-06-15
                      </Text>
                    </View>
                  );
                })()
              : null}

            {/* On campus / Off campus */}
            <Text style={styles.fieldLabel}>Where is it?</Text>
            <View style={[styles.coordModeRow, { marginBottom: 12 }]}>
              {[
                { off: false, label: "On campus" },
                { off: true, label: "Off campus" },
              ].map((o) => (
                <TouchableOpacity
                  key={o.label}
                  style={[styles.coordModeBtn, eventOffCampus === o.off && styles.coordModeBtnActive]}
                  onPress={() => {
                    setEventOffCampus(o.off);
                    setEventError("");
                    if (o.off) setEventCoordMode("manual");
                  }}
                >
                  <Text style={[styles.coordModeBtnText, eventOffCampus === o.off && styles.coordModeBtnTextActive]}>
                    {o.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            {eventOffCampus ? (
              <View style={[styles.coordSectionBox, { marginBottom: 12 }]}>
                <Text style={styles.fieldLabel}>Venue name *</Text>
                <TextInput
                  style={styles.fieldInput}
                  placeholder="e.g. Eko Hotel & Suites"
                  value={eventForm.location}
                  onChangeText={(t) => {
                    setEventError("");
                    setEventForm((p) => ({ ...p, location: t }));
                  }}
                />
                <Text style={styles.fieldLabel}>Address *</Text>
                <TextInput
                  style={styles.fieldInput}
                  placeholder="e.g. Adetokunbo Ademola St, Victoria Island, Lagos"
                  value={eventAddress}
                  onChangeText={(t) => {
                    setEventError("");
                    setEventAddress(t);
                  }}
                  maxLength={200}
                />
                <Text style={styles.fieldHint}>
                  Students get an &quot;Open in Google Maps&quot; button for this address.
                </Text>
              </View>
            ) : null}

            <View style={styles.coordSectionBox}>
              <View style={styles.coordSectionTitleRow}>
                <MapPin size={15} color="#222" strokeWidth={2.2} />
                <Text style={styles.coordSectionTitle}>
                  {eventOffCampus ? "Map pin (optional)" : "Event Location & Coordinates"}
                </Text>
              </View>
              <Text style={styles.coordSectionSub}>
                {eventOffCampus
                  ? "Add coordinates only if you want the event pinned on the map"
                  : "Choose how to set the event location"}
              </Text>

              <View style={styles.coordModeRow}>
                {(
                  [
                    { key: "search", label: "Search Map", Icon: Search },
                    { key: "gps", label: "GPS", Icon: Satellite },
                    { key: "manual", label: "Manual", Icon: Pencil },
                  ] as {
                    key: CoordMode;
                    label: string;
                    Icon: ComponentType<any>;
                  }[]
                ).map((m) => (
                  <TouchableOpacity
                    key={m.key}
                    style={[
                      styles.coordModeBtn,
                      eventCoordMode === m.key && styles.coordModeBtnActive,
                    ]}
                    onPress={() => {
                      setEventCoordMode(m.key);
                      setEventError("");
                    }}
                  >
                    <m.Icon
                      size={13}
                      color={eventCoordMode === m.key ? "#fff" : "#555"}
                      strokeWidth={2.3}
                    />
                    <Text
                      style={[
                        styles.coordModeBtnText,
                        eventCoordMode === m.key &&
                          styles.coordModeBtnTextActive,
                      ]}
                    >
                      {m.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {eventCoordMode === "search" && (
                <View>
                  <TextInput
                    style={styles.fieldInput}
                    placeholder="Type to search campus locations…"
                    value={locationSearch}
                    onChangeText={(t) => {
                      setLocationSearch(t);
                      if (eventForm.location && t !== eventForm.location) {
                        setEventForm((p) => ({
                          ...p,
                          location: "",
                          latitude: "",
                          longitude: "",
                        }));
                      }
                    }}
                  />
                  {allSearchableLocations.length === 0 ? (
                    <View style={styles.noResultsBox}>
                      <Text style={styles.noResultsText}>
                        No campus locations found.
                      </Text>
                    </View>
                  ) : searchResults.length === 0 &&
                    locationSearch.trim() !== "" ? (
                    <View style={styles.noResultsBox}>
                      <Text style={styles.noResultsText}>
                        No locations match "{locationSearch}"
                      </Text>
                    </View>
                  ) : (
                    <View>
                      {searchResults.map((loc) => (
                        <TouchableOpacity
                          key={loc.id}
                          style={[
                            styles.searchResult,
                            eventForm.location === loc.name &&
                              styles.searchResultSelected,
                          ]}
                          onPress={() => {
                            setEventForm((p) => ({
                              ...p,
                              location: loc.name,
                              latitude: loc.latitude?.toString() ?? "",
                              longitude: loc.longitude?.toString() ?? "",
                            }));
                            setLocationSearch(loc.name);
                          }}
                        >
                          <View style={styles.searchResultInner}>
                            <View
                              style={{
                                flexDirection: "row",
                                alignItems: "center",
                                gap: 6,
                                marginBottom: 2,
                              }}
                            >
                              <Text style={styles.searchResultName}>
                                {loc.name}
                              </Text>
                              <View
                                style={[
                                  styles.sourceTag,
                                  loc.source === "map"
                                    ? styles.sourceTagMap
                                    : loc.source === "community"
                                      ? { backgroundColor: "#ede9fe" }
                                      : styles.sourceTagDB,
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.sourceTagText,
                                    loc.source === "community"
                                      ? { color: "#7c3aed" }
                                      : {},
                                  ]}
                                >
                                  {loc.source === "map"
                                    ? "map"
                                    : loc.source === "community"
                                      ? "community"
                                      : "added"}
                                </Text>
                              </View>
                            </View>
                            <Text style={styles.searchResultMeta}>
                              {loc.category ?? ""}
                              {loc.latitude
                                ? `  ·  ${loc.latitude.toFixed(4)}, ${loc.longitude?.toFixed(4)}`
                                : "  ·  no coords"}
                            </Text>
                          </View>
                          {eventForm.location === loc.name && (
                            <Check size={18} color="#1a5c38" strokeWidth={2.6} />
                          )}
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}
                  {eventForm.latitude && eventForm.longitude ? (
                    <View
                      style={[styles.coordConfirmed, styles.coordConfirmedRow]}
                    >
                      <CheckCircle2
                        size={14}
                        color="#1a5c38"
                        strokeWidth={2.2}
                      />
                      <Text style={styles.coordConfirmedText}>
                        {eventForm.location} —{" "}
                        {parseFloat(eventForm.latitude).toFixed(5)},{" "}
                        {parseFloat(eventForm.longitude).toFixed(5)}
                      </Text>
                    </View>
                  ) : (
                    <Text style={styles.coordHint}>
                      Tap a location to auto-fill its coordinates
                    </Text>
                  )}
                </View>
              )}

              {eventCoordMode === "gps" && (
                <View>
                  <Text style={styles.fieldLabel}>Location Name</Text>
                  <TextInput
                    style={styles.fieldInput}
                    placeholder="e.g. Main Auditorium"
                    value={eventForm.location}
                    onChangeText={(t) =>
                      setEventForm((p) => ({ ...p, location: t }))
                    }
                  />
                  <TouchableOpacity
                    style={[styles.gpsBtn, gpsLoading && styles.gpsBtnDisabled]}
                    disabled={gpsLoading}
                    onPress={() =>
                      getGPS(
                        (lat, lng) =>
                          setEventForm((p) => ({
                            ...p,
                            latitude: lat,
                            longitude: lng,
                          })),
                        setGpsLoading,
                        setEventError,
                      )
                    }
                  >
                    {gpsLoading ? (
                      <>
                        <ActivityIndicator color="#fff" size="small" />
                        <Text style={styles.gpsBtnText}>
                          {" "}
                          Getting location…
                        </Text>
                      </>
                    ) : (
                      <>
                        <Satellite size={15} color="#fff" strokeWidth={2.2} />
                        <Text style={styles.gpsBtnText}>
                          {" "}
                          Generate Coordinates from GPS
                        </Text>
                      </>
                    )}
                  </TouchableOpacity>
                  {eventForm.latitude && eventForm.longitude ? (
                    <View
                      style={[styles.coordConfirmed, styles.coordConfirmedRow]}
                    >
                      <CheckCircle2
                        size={14}
                        color="#1a5c38"
                        strokeWidth={2.2}
                      />
                      <Text style={styles.coordConfirmedText}>
                        Captured: {parseFloat(eventForm.latitude).toFixed(6)},{" "}
                        {parseFloat(eventForm.longitude).toFixed(6)}
                      </Text>
                    </View>
                  ) : null}
                </View>
              )}

              {eventCoordMode === "manual" && (
                <View>
                  <Text style={styles.fieldLabel}>Location Name</Text>
                  <TextInput
                    style={styles.fieldInput}
                    placeholder="e.g. Main Auditorium"
                    value={eventForm.location}
                    onChangeText={(t) =>
                      setEventForm((p) => ({ ...p, location: t }))
                    }
                  />
                  <View style={styles.row}>
                    <View style={{ flex: 1, marginRight: 8 }}>
                      <Text style={styles.fieldLabel}>Latitude</Text>
                      <TextInput
                        style={styles.fieldInput}
                        placeholder="e.g. 6.5158"
                        value={eventForm.latitude}
                        onChangeText={(t) =>
                          setEventForm((p) => ({ ...p, latitude: t }))
                        }
                        keyboardType="decimal-pad"
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.fieldLabel}>Longitude</Text>
                      <TextInput
                        style={styles.fieldInput}
                        placeholder="e.g. 3.3864"
                        value={eventForm.longitude}
                        onChangeText={(t) =>
                          setEventForm((p) => ({ ...p, longitude: t }))
                        }
                        keyboardType="decimal-pad"
                      />
                    </View>
                  </View>
                </View>
              )}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      {/* ════════════════════════════════════════════
          LOCATION MODAL
      ════════════════════════════════════════════ */}
      <Modal
        visible={showLocationModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowLocationModal(false)}
      >
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <View style={styles.modalHeader}>
            <TouchableOpacity
              onPress={() => setShowLocationModal(false)}
              disabled={savingLoc}
            >
              <Text
                style={[
                  styles.modalCancel,
                  savingLoc && styles.modalCancelDisabled,
                ]}
              >
                Cancel
              </Text>
            </TouchableOpacity>
            <Text style={styles.modalTitle}>
              {editingLocation ? "Edit Location" : "Add Location"}
            </Text>
            <TouchableOpacity onPress={saveLocation} disabled={savingLoc}>
              {savingLoc ? (
                <ActivityIndicator color="#1a5c38" />
              ) : (
                <Text style={styles.modalSave}>Save</Text>
              )}
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.modalBody}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: 40 }}
          >
            <ErrorBanner message={locError} />

            <Text style={styles.fieldLabel}>Location Name *</Text>
            <TextInput
              style={styles.fieldInput}
              placeholder="e.g. Faculty of Science Building"
              value={locForm.name}
              onChangeText={(t) => {
                setLocError("");
                setLocForm((p) => ({ ...p, name: t }));
              }}
            />

            <Text style={styles.fieldLabel}>Description</Text>
            <TextInput
              style={[styles.fieldInput, styles.fieldTextarea]}
              placeholder="What is at this location?"
              value={locForm.description}
              onChangeText={(t) =>
                setLocForm((p) => ({ ...p, description: t }))
              }
              multiline
              numberOfLines={3}
            />

            <Text style={styles.fieldLabel}>Floor / level (optional)</Text>
            <TextInput
              style={styles.fieldInput}
              placeholder="e.g. Lower ground, 1st floor"
              value={locLevel}
              onChangeText={setLocLevel}
              maxLength={40}
            />
            <Text style={styles.fieldHint}>
              For rooms inside or under another building, like LT 026 under the Quadrangle.
            </Text>

            <Text style={styles.fieldLabel}>Category</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginBottom: 16 }}
            >
              {LOC_CATEGORIES.map((cat) => (
                <TouchableOpacity
                  key={cat}
                  style={[
                    styles.chip,
                    locForm.category === cat && styles.chipActive,
                    { marginRight: 8 },
                  ]}
                  onPress={() => setLocForm((p) => ({ ...p, category: cat }))}
                >
                  <Text
                    style={[
                      styles.chipText,
                      locForm.category === cat && styles.chipTextActive,
                    ]}
                  >
                    {cat}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <View style={styles.coordSectionBox}>
              <View style={styles.coordSectionTitleRow}>
                <MapPin size={15} color="#222" strokeWidth={2.2} />
                <Text style={styles.coordSectionTitle}>Coordinates *</Text>
              </View>
              <Text style={styles.coordSectionSub}>
                Required for map directions
              </Text>

              <View style={styles.coordModeRow}>
                {(
                  [
                    { key: "gps", label: "GPS", Icon: Satellite },
                    { key: "manual", label: "Manual", Icon: Pencil },
                  ] as {
                    key: CoordMode;
                    label: string;
                    Icon: ComponentType<any>;
                  }[]
                ).map((m) => (
                  <TouchableOpacity
                    key={m.key}
                    style={[
                      styles.coordModeBtn,
                      locCoordMode === m.key && styles.coordModeBtnActive,
                    ]}
                    onPress={() => {
                      setLocCoordMode(m.key);
                      setLocError("");
                    }}
                  >
                    <m.Icon
                      size={13}
                      color={locCoordMode === m.key ? "#fff" : "#555"}
                      strokeWidth={2.3}
                    />
                    <Text
                      style={[
                        styles.coordModeBtnText,
                        locCoordMode === m.key && styles.coordModeBtnTextActive,
                      ]}
                    >
                      {m.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {locCoordMode === "gps" && (
                <View>
                  <TouchableOpacity
                    style={[
                      styles.gpsBtn,
                      locGpsLoading && styles.gpsBtnDisabled,
                    ]}
                    disabled={locGpsLoading}
                    onPress={() =>
                      getGPS(
                        (lat, lng) =>
                          setLocForm((p) => ({
                            ...p,
                            latitude: lat,
                            longitude: lng,
                          })),
                        setLocGpsLoading,
                        setLocError,
                      )
                    }
                  >
                    {locGpsLoading ? (
                      <>
                        <ActivityIndicator color="#fff" size="small" />
                        <Text style={styles.gpsBtnText}>
                          {" "}
                          Getting location…
                        </Text>
                      </>
                    ) : (
                      <>
                        <Satellite size={15} color="#fff" strokeWidth={2.2} />
                        <Text style={styles.gpsBtnText}>
                          {" "}
                          Generate Coordinates from GPS
                        </Text>
                      </>
                    )}
                  </TouchableOpacity>
                  {locForm.latitude && locForm.longitude ? (
                    <View
                      style={[styles.coordConfirmed, styles.coordConfirmedRow]}
                    >
                      <CheckCircle2
                        size={14}
                        color="#1a5c38"
                        strokeWidth={2.2}
                      />
                      <Text style={styles.coordConfirmedText}>
                        Captured: {parseFloat(locForm.latitude).toFixed(6)},{" "}
                        {parseFloat(locForm.longitude).toFixed(6)}
                      </Text>
                    </View>
                  ) : (
                    <Text style={styles.coordHint}>
                      Stand at the location and tap the button to capture exact
                      coordinates
                    </Text>
                  )}
                </View>
              )}

              {locCoordMode === "manual" && (
                <View style={styles.row}>
                  <View style={{ flex: 1, marginRight: 8 }}>
                    <Text style={styles.fieldLabel}>Latitude</Text>
                    <TextInput
                      style={styles.fieldInput}
                      placeholder="e.g. 6.5158"
                      value={locForm.latitude}
                      onChangeText={(t) => {
                        setLocError("");
                        setLocForm((p) => ({ ...p, latitude: t }));
                      }}
                      keyboardType="decimal-pad"
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fieldLabel}>Longitude</Text>
                    <TextInput
                      style={styles.fieldInput}
                      placeholder="e.g. 3.3864"
                      value={locForm.longitude}
                      onChangeText={(t) => {
                        setLocError("");
                        setLocForm((p) => ({ ...p, longitude: t }));
                      }}
                      keyboardType="decimal-pad"
                    />
                  </View>
                </View>
              )}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      {/* ════════════════════════════════════════════
          EMAIL ALL USERS MODAL
      ════════════════════════════════════════════ */}
      <Modal
        visible={showEmailModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowEmailModal(false)}
      >
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <View style={styles.modalHeader}>
            <TouchableOpacity
              onPress={() => setShowEmailModal(false)}
              disabled={sendingEmail}
            >
              <Text style={[styles.modalCancel, sendingEmail && styles.modalCancelDisabled]}>
                Cancel
              </Text>
            </TouchableOpacity>
            <Text style={styles.modalTitle}>Email {emailAudience}</Text>
            <TouchableOpacity onPress={sendEmailToAll} disabled={sendingEmail}>
              {sendingEmail ? (
                <ActivityIndicator color="#1a5c38" />
              ) : (
                <Text style={styles.modalSave}>Send</Text>
              )}
            </TouchableOpacity>
          </View>
          <ScrollView
            style={styles.modalBody}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: 40 }}
          >
            <ErrorBanner message={emailError} />
            <View style={styles.emailInfo}>
              <Mail size={16} color="#1a5c38" strokeWidth={2.2} />
              <Text style={styles.emailInfoText}>
                Goes to every user who has email updates on. Each email has an
                &quot;Open CampusNav&quot; button and tells them how to turn emails off.
              </Text>
            </View>
            <Text style={styles.fieldLabel}>Subject *</Text>
            <TextInput
              style={styles.fieldInput}
              placeholder="e.g. New feature: find friends faster"
              value={emailSubject}
              onChangeText={(t) => {
                setEmailError("");
                setEmailSubject(t);
              }}
              maxLength={150}
            />
            <Text style={styles.fieldLabel}>Message *</Text>
            <TextInput
              style={[styles.fieldInput, styles.emailBody]}
              placeholder="Write your announcement…"
              value={emailMessage}
              onChangeText={(t) => {
                setEmailError("");
                setEmailMessage(t);
              }}
              multiline
              maxLength={5000}
            />
            <Text style={styles.fieldHint}>
              Brevo's free plan sends about 300 emails a day (app emails included). Larger lists finish the next day.
            </Text>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

// ═══════════════════════════════════════════════════════════════════
// REGULAR USER ACCOUNT
// ═══════════════════════════════════════════════════════════════════
function UserAccount() {
  const user = auth.currentUser;
  const { university: myUni } = useMyUniversity();
  const isUnilag = myUni.id === "unilag";
  const myAmbassador = useMyCampusAdmin();
  const [userData, setUserData] = useState<any>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [form, setForm] = useState({
    fullName: "",
    faculty: "",
    matricNo: "",
    phone: "",
  });

  const [infoPanel, setInfoPanel] = useState<{
    title: string;
    Icon: ComponentType<any>;
    body: string;
  } | null>(null);

  // The faculties of the student's own university.
  const FACULTIES = facultiesFor(myUni.id);

  useEffect(() => {
    if (!user) return;
    const unsubscribe = onValue(ref(database, `users/${user.uid}`), (snap) => {
      if (snap.exists()) {
        const d = snap.val();
        setUserData(d);
        setForm({
          fullName: d.fullName ?? "",
          faculty: d.faculty ?? "",
          matricNo: d.matricNo ?? "",
          phone: d.phone ?? "",
        });
      }
    });
    return () => unsubscribe();
  }, []);

  async function handleSave() {
    if (!form.fullName.trim()) {
      Alert.alert("Required", "Please enter a username.");
      return;
    }
    // Changing the name? It must be a valid, unused username.
    const nameChanged = form.fullName.trim() !== (userData?.fullName ?? "");
    if (nameChanged) {
      const problem = usernameProblem(form.fullName);
      if (problem) {
        Alert.alert("Username", problem);
        return;
      }
    }
    setSaving(true);
    try {
      let usernameKey = userData?.username ?? null;
      if (nameChanged) {
        usernameKey = await reserveUsername(user!.uid, form.fullName, userData?.username);
      }
      await update(ref(database, `users/${user!.uid}`), {
        username: usernameKey,
        fullName: form.fullName.trim(),
        faculty: form.faculty.trim(),
        matricNo: form.matricNo.trim(),
        phone: form.phone.trim(),
        updatedAt: Date.now(),
      });
      // Only name + photo are visible to other users (publicProfiles).
      await syncPublicProfile(user!.uid);
      setSaveSuccess(true);
      setEditing(false);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (e: any) {
      Alert.alert("Error", e.message || "Failed to save. Try again.");
    }
    setSaving(false);
  }

  async function handlePickPhoto() {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      Alert.alert(
        "Permission needed",
        "Please allow photo library access to set a profile picture.",
      );
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.5,
      base64: true,
    });
    if (result.canceled || !result.assets?.[0]?.base64) return;
    setUploadingPhoto(true);
    try {
      // Resized to 512 px so the public profile photo stays small.
      const small = await shrinkToBase64(result.assets[0], 512);
      await update(ref(database, `users/${user!.uid}`), {
        photoBase64: small ?? result.assets[0].base64,
        updatedAt: Date.now(),
      });
      await syncPublicProfile(user!.uid);
    } catch (e: any) {
      Alert.alert("Error", e.message || "Failed to update photo. Try again.");
    }
    setUploadingPhoto(false);
  }

  function handleSignOut() {
    Alert.alert("Sign Out", "Are you sure you want to sign out?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign Out",
        style: "destructive",
        onPress: async () => {
          await signOut(auth);
          router.replace("/login");
        },
      },
    ]);
  }

  const initials = userData?.fullName
    ? userData.fullName
        .split(" ")
        .map((w: string) => w[0])
        .slice(0, 2)
        .join("")
        .toUpperCase()
    : "U";

  const CAMPUS_TOOLS: {
    Icon: ComponentType<any>;
    label: string;
    sub: string;
    route?: string;
    action?: () => void;
    info?: { title: string; Icon: ComponentType<any>; body: string };
  }[] = [
    {
      Icon: MapPin,
      label: "Submit a Location",
      sub: "Add a new campus spot to the map",
      route: "/submit-location",
    },

    {
      Icon: Utensils,
      label: "Find a Cafeteria",
      sub: `Food spots at ${myUni.shortName}`,
      route: "/cafeteria",
    },
    {
      Icon: Bus,
      label: "Shuttle Routes",
      sub: isUnilag ? "Schedules, stops & directions" : "Coming soon",
      route: "/shuttle",
    },
  ];

  // Moved here from the Home screen's old "Services" tab, plus the
  // additional account-level items requested for this section. Items
  // with a `route` navigate to an existing screen; items with `info`
  // open a lightweight in-app panel (there's no dedicated screen/data
  // source for these yet — see the handover notes).
  const FEATURES: {
    Icon: ComponentType<any>;
    label: string;
    sub: string;
    route?: string;
    action?: () => void;
    info?: { title: string; Icon: ComponentType<any>; body: string };
  }[] = [
    {
      Icon: Store,
      label: "Campus Services",
      sub: "Directory of services around campus",
      route: "/service",
    },
    {
      Icon: ClipboardList,
      label: "Manage My Listing",
      sub: "Edit or renew your business listing",
      route: "/my-services",
    },
    {
      Icon: AlertTriangle,
      label: "Emergency Contacts",
      sub: isUnilag ? "Security, health centre & wardens" : "Coming soon · call 112 in an emergency",
      route: "/emergency",
    },
    {
      Icon: Search,
      label: "Lost & Found",
      sub: "Report or search for lost items",
      route: "/lostfound",
    },
    {
      Icon: MessageCircle,
      label: "Help & Support",
      sub: "Get help, report abuse or make a privacy request",
      route: "/help-support",
    },
    {
      Icon: Info,
      label: "About CampusNav",
      sub: "App info & version",
      route: "/about",
    },
    {
      Icon: ShieldCheck,
      label: "Legal & Privacy",
      sub: "Privacy Policy, Terms, Community Guidelines",
      route: "/legal",
    },
    {
      Icon: Settings,
      label: "Settings",
      sub: "Notifications & privacy",
      route: "/settings",
    },
  ];

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.userContent}>
      {/* ── HERO TOP ── */}
      <ImageBackground
        // The campus photo is UNILAG's, so only UNILAG students see it.
        source={isUnilag ? require("../assets/images/Unilag.jpg") : (null as any)}
        style={styles.profileHeader}
        imageStyle={styles.profileHeaderImage}
        resizeMode="cover"
      >
        {/* green tint so the photo reads as a subtle backdrop */}
        <View style={styles.profileHeaderOverlay} pointerEvents="none" />
        <View style={styles.heroBubble1} />

        {/* Back */}
        <TouchableOpacity
          style={styles.heroBackBtn}
          onPress={() => router.back()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <ChevronLeft size={22} color="#fff" strokeWidth={2.6} />
        </TouchableOpacity>

        {/* Edit / Save button */}
        <TouchableOpacity
          style={styles.heroEditBtn}
          onPress={() => (editing ? handleSave() : setEditing(true))}
          disabled={saving}
        >
          {saving ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 5 }}
            >
              {editing ? (
                <Save size={13} color="#fff" strokeWidth={2.4} />
              ) : (
                <Pencil size={13} color="#fff" strokeWidth={2.4} />
              )}
              <Text style={styles.heroEditBtnText}>
                {editing ? "Save" : "Edit"}
              </Text>
            </View>
          )}
        </TouchableOpacity>

        {/* Avatar */}
        <TouchableOpacity
          style={styles.avatarRing}
          onPress={handlePickPhoto}
          disabled={uploadingPhoto}
          activeOpacity={0.8}
        >
          <View style={styles.avatar}>
            {uploadingPhoto ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : userData?.photoBase64 ? (
              <Image
                source={{ uri: `data:image/jpeg;base64,${userData.photoBase64}` }}
                style={styles.avatarImg}
              />
            ) : (
              <Text style={styles.avatarText}>{initials}</Text>
            )}
          </View>
          <View style={styles.avatarCameraBadge}>
            <Camera size={13} color="#1a5c38" strokeWidth={2.4} />
          </View>
        </TouchableOpacity>

        {/* Name — editable inline */}
        {editing ? (
          <TextInput
            style={styles.nameEditInput}
            value={form.fullName}
            onChangeText={(t) => setForm((p) => ({ ...p, fullName: t }))}
            placeholder="Username"
            placeholderTextColor="rgba(255,255,255,0.5)"
            autoFocus
          />
        ) : (
          <Text style={styles.profileName}>{userData?.fullName ?? "—"}</Text>
        )}

        <Text style={styles.profileEmail}>{user?.email}</Text>

        {/* Faculty / Matric / Phone — single quiet meta line */}
        {(userData?.faculty || userData?.matricNo || userData?.phone) && (
          <View style={styles.heroMetaRow}>
            {userData?.faculty ? (
              <View style={styles.heroMetaItem}>
                <GraduationCap
                  size={12}
                  color="rgba(255,255,255,0.7)"
                  strokeWidth={2.2}
                />
                <Text style={styles.heroMetaText}>{userData.faculty}</Text>
              </View>
            ) : null}
            {userData?.matricNo ? (
              <View style={styles.heroMetaItem}>
                <CreditCard
                  size={12}
                  color="rgba(255,255,255,0.7)"
                  strokeWidth={2.2}
                />
                <Text style={styles.heroMetaText}>{userData.matricNo}</Text>
              </View>
            ) : null}
            {userData?.phone ? (
              <View style={styles.heroMetaItem}>
                <Phone
                  size={12}
                  color="rgba(255,255,255,0.7)"
                  strokeWidth={2.2}
                />
                <Text style={styles.heroMetaText}>{userData.phone}</Text>
              </View>
            ) : null}
          </View>
        )}

        {saveSuccess && (
          <View style={styles.heroSuccessToast}>
            <CheckCircle2 size={13} color="#fff" strokeWidth={2.4} />
            <Text style={styles.heroSuccessText}>Profile updated!</Text>
          </View>
        )}

      </ImageBackground>

      {/* Ambassadors: open their school's panel. */}
      {myAmbassador.record ? (
        <TouchableOpacity
          style={styles.ambCard}
          activeOpacity={0.85}
          onPress={() => router.push("/ambassador" as any)}
        >
          <ShieldCheck size={20} color="#fff" strokeWidth={2.4} />
          <View style={{ flex: 1 }}>
            <Text style={styles.ambCardTitle}>
              {UNIVERSITIES.find((u) => u.id === myAmbassador.record?.universityId)?.shortName}{" "}
              Ambassador panel
            </Text>
            <Text style={styles.ambCardSub}>Manage your school's events and places</Text>
          </View>
          <ChevronRight size={18} color="#fff" strokeWidth={2.4} />
        </TouchableOpacity>
      ) : null}

      {/* ── EDIT FORM (appears below hero when editing) ── */}
      {editing && (
        <View style={styles.editCard}>
          <Text style={styles.editCardTitle}>Edit Your Details</Text>

          <Text style={styles.fieldLabel}>Faculty</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginBottom: 14 }}
          >
            {FACULTIES.map((f) => (
              <TouchableOpacity
                key={f}
                style={[
                  styles.chip,
                  form.faculty === f && styles.chipActive,
                  { marginRight: 8 },
                ]}
                onPress={() => setForm((p) => ({ ...p, faculty: f }))}
              >
                <Text
                  style={[
                    styles.chipText,
                    form.faculty === f && styles.chipTextActive,
                  ]}
                >
                  {f}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <Text style={styles.fieldLabel}>Matric Number</Text>
          <TextInput
            style={styles.fieldInput}
            value={form.matricNo}
            onChangeText={(t) => setForm((p) => ({ ...p, matricNo: t }))}
            placeholder="e.g. 190404001"
            placeholderTextColor="#bbb"
          />

          <Text style={styles.fieldLabel}>Phone Number</Text>
          <TextInput
            style={styles.fieldInput}
            value={form.phone}
            onChangeText={(t) => setForm((p) => ({ ...p, phone: t }))}
            placeholder="e.g. 08012345678"
            placeholderTextColor="#bbb"
            keyboardType="phone-pad"
          />

          <TouchableOpacity
            style={styles.cancelEditBtn}
            onPress={() => setEditing(false)}
          >
            <Text style={styles.cancelEditBtnText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* ── CAMPUS TOOLS (merged with the old Features section below — ── */}
      {/* one header, one continuous list). CAMPUS_TOOLS items only ever */}
      {/* carry a `route`, so the shared onPress logic below still works. */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>CAMPUS TOOLS</Text>
        <View style={styles.featureListCard}>
          {[...CAMPUS_TOOLS, ...FEATURES].map((item, idx, arr) => (
            <TouchableOpacity
              key={item.label}
              style={[
                styles.featureRow,
                idx === arr.length - 1 && styles.featureRowLast,
              ]}
              activeOpacity={0.7}
              onPress={() => {
                if (item.route) router.push(item.route as any);
                else if (item.action) item.action();
                else if (item.info) setInfoPanel(item.info);
              }}
            >
              <View style={styles.featureIconWrap}>
                <item.Icon size={20} color="#1a5c38" strokeWidth={2.2} />
              </View>
              <View style={styles.featureLabelWrap}>
                <Text style={styles.featureLabel}>{item.label}</Text>
                <Text style={styles.featureSub}>{item.sub}</Text>
              </View>
              <ChevronRight size={18} color="#ccc" strokeWidth={2.2} />
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* Sign Out and Delete Account now live in Settings → Account. */}
      <View style={{ height: 24 }} />



      {/* Simple info panel for the placeholder Features items */}
      <Modal
        visible={!!infoPanel}
        transparent
        animationType="fade"
        onRequestClose={() => setInfoPanel(null)}
      >
        <View style={styles.infoOverlay}>
          <View style={styles.infoCard}>
            {infoPanel?.Icon && (
              <View style={styles.infoIconBox}>
                <infoPanel.Icon size={24} color="#1a5c38" strokeWidth={2.2} />
              </View>
            )}
            <Text style={styles.infoTitle}>{infoPanel?.title}</Text>
            <Text style={styles.infoBody}>{infoPanel?.body}</Text>
            <TouchableOpacity
              style={styles.infoCloseBtn}
              onPress={() => setInfoPanel(null)}
            >
              <Text style={styles.infoCloseText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

// ═══════════════════════════════════════════════════════════════════
// STYLES
// ═══════════════════════════════════════════════════════════════════
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#f5f5f5" },
  loadingContainer: { flex: 1, justifyContent: "center", alignItems: "center" },
  row: { flexDirection: "row" },

  errorBanner: {
    backgroundColor: "#fff1f1",
    borderWidth: 1.5,
    borderColor: "#f5c2c2",
    borderRadius: 10,
    padding: 12,
    marginBottom: 16,
    flexDirection: "row",
    alignItems: "flex-start",
  },
  errorBannerText: {
    color: "#c0392b",
    fontSize: 13,
    fontWeight: "600",
    flex: 1,
    lineHeight: 20,
  },

  adminHeader: {
    backgroundColor: "#1a5c38",
    paddingTop: 56,
    paddingBottom: 18,
    paddingHorizontal: 18,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  adminHeaderTop: { flexDirection: "row", alignItems: "center", marginBottom: 14 },
  adminHeaderTitle: { color: "#fff", fontSize: 26, fontWeight: "800", letterSpacing: -0.3 },
  adminHeaderSub: {
    color: "rgba(255,255,255,0.7)",
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  adminSignOut: {
    backgroundColor: "rgba(255,255,255,0.15)",
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.25)",
  },
  adminSignOutText: { color: "#fff", fontSize: 13, fontWeight: "700" },
  adminTools: { flexDirection: "row", gap: 10 },
  uniChips: { gap: 8, paddingBottom: 6 },
  uniChip: {
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  uniChipOn: { backgroundColor: "#fff" },
  uniChipText: { color: "#fff", fontSize: 12.5, fontWeight: "800" },
  uniChipTextOn: { color: "#1a5c38" },
  ambCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#1a5c38",
    borderRadius: 16,
    padding: 16,
    marginHorizontal: 16,
    marginTop: 14,
  },
  ambCardTitle: { color: "#fff", fontSize: 15.5, fontWeight: "800" },
  ambCardSub: { color: "rgba(255,255,255,0.8)", fontSize: 12.5, marginTop: 2 },
  ambBtn: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    marginTop: 10,
    borderWidth: 1.5,
    borderColor: "#d7e6dc",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  ambBtnText: { fontSize: 12.5, fontWeight: "800", color: "#1a5c38" },
  uniTarget: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 11.5,
    marginBottom: 12,
  },
  adminTool: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "rgba(255,255,255,0.12)",
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
  },
  adminToolIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  adminToolTitle: { color: "#fff", fontSize: 14, fontWeight: "800" },
  adminToolSub: { color: "rgba(255,255,255,0.75)", fontSize: 11, marginTop: 1 },
  adminSearch: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#fff",
    marginHorizontal: 12,
    marginTop: 10,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: "#e6ece8",
  },
  adminSearchInput: { flex: 1, fontSize: 14, color: "#222", padding: 0 },
  adminPlacesHint: { marginHorizontal: 12, marginTop: 8 },
  adminPlacesHintText: { fontSize: 12, color: "#1a5c38", fontWeight: "600" },
  adminEmailBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#fff",
    borderRadius: 14,
    paddingVertical: 12,
    marginTop: 10,
  },
  adminEmailBtnText: { color: "#1a5c38", fontSize: 14, fontWeight: "800" },
  emailTick: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#f0faf4",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#b7e4c7",
    padding: 12,
    marginBottom: 16,
  },
  emailTickBox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: "#9bbfa9",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fff",
  },
  emailTickBoxOn: { backgroundColor: "#1a5c38", borderColor: "#1a5c38" },
  emailTickTitle: { fontSize: 14, fontWeight: "700", color: "#1a5c38" },
  emailTickSub: { fontSize: 12, color: "#4a6b58", marginTop: 2 },
  emailInfo: {
    flexDirection: "row",
    gap: 10,
    backgroundColor: "#f0faf4",
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
    alignItems: "flex-start",
  },
  emailInfoText: { flex: 1, fontSize: 12.5, color: "#2d4a39", lineHeight: 18 },
  emailBody: { minHeight: 160, textAlignVertical: "top" },
  signOutBtn: {
    backgroundColor: "rgba(255,255,255,0.15)",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  signOutText: { color: "#fff", fontSize: 13, fontWeight: "600" },

  tabBar: {
    flexDirection: "row",
    backgroundColor: "#fff",
    borderBottomWidth: 1,
    borderBottomColor: "#e8e8e8",
  },
  tab: { flex: 1, paddingVertical: 13, alignItems: "center" },
  tabInner: { flexDirection: "row", alignItems: "center", gap: 5 },
  tabActive: { borderBottomWidth: 2.5, borderBottomColor: "#1a5c38" },
  tabText: { fontSize: 11, color: "#999", fontWeight: "600" },
  tabTextActive: { color: "#1a5c38" },
  // ── Improved profile hero ──────────────────────────────────────
  heroBubble1: {
    position: "absolute",
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: "rgba(255,255,255,0.045)",
    top: -100,
    right: -90,
  },
  heroBackBtn: {
    position: "absolute",
    top: 54,
    left: 16,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(255,255,255,0.16)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2,
  },
  heroEditBtn: {
    position: "absolute",
    top: 58,
    right: 20,
    backgroundColor: "rgba(255,255,255,0.16)",
    borderRadius: 10,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  heroEditBtnText: { color: "#fff", fontSize: 13, fontWeight: "700" },
  avatarRing: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.3)",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 14,
    position: "relative",
  },
  avatarImg: {
    width: 76,
    height: 76,
    borderRadius: 38,
  },
  avatarCameraBadge: {
    position: "absolute",
    bottom: -2,
    right: -2,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "#fff",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: "#1a5c38",
  },
  nameEditInput: {
    color: "#fff",
    fontSize: 20,
    fontWeight: "bold",
    borderBottomWidth: 1.5,
    borderBottomColor: "rgba(255,255,255,0.5)",
    paddingBottom: 4,
    marginBottom: 6,
    minWidth: 180,
    textAlign: "center",
  },
  heroMetaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    alignItems: "center",
    gap: 14,
    marginTop: 12,
    paddingHorizontal: 24,
  },
  heroMetaItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  heroMetaText: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 12.5,
    fontWeight: "600",
  },
  heroSuccessToast: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.2)",
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 7,
    marginTop: 12,
  },
  heroSuccessText: { color: "#fff", fontSize: 13, fontWeight: "600" },

  // ── Edit form card ──────────────────────────────────────────
  editCard: {
    margin: 16,
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 18,
    shadowColor: "#000",
    shadowOpacity: 0.07,
    shadowRadius: 8,
    elevation: 3,
  },
  editCardTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#1a5c38",
    marginBottom: 16,
  },
  cancelEditBtn: {
    marginTop: 4,
    padding: 13,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: "#eee",
    alignItems: "center",
  },
  cancelEditBtnText: { color: "#888", fontSize: 14, fontWeight: "600" },

  tabToolbar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fff",
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
  },
  filterRowContent: { paddingHorizontal: 12, paddingVertical: 10, gap: 8 },
  toolbarAddBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#1a5c38",
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginRight: 12,
    marginVertical: 8,
  },
  toolbarAddText: { color: "#fff", fontSize: 13, fontWeight: "700" },

  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: "#ddd",
    backgroundColor: "#fff",
  },
  chipActive: { backgroundColor: "#1a5c38", borderColor: "#1a5c38" },
  chipText: { fontSize: 13, color: "#555", fontWeight: "600" },
  chipTextActive: { color: "#fff" },

  listContent: { padding: 16, gap: 12 },
  emptyState: { alignItems: "center", paddingTop: Platform.OS === "web" ? 16 : 60, gap: 12 },
  emptyText: { color: "#999", fontSize: 15 },
  sectionCount: { paddingHorizontal: 14, paddingVertical: 10, color: "#666", fontSize: 13 },
  userSearchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#fff",
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#e0e0e0",
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginHorizontal: 16,
    marginTop: 14,
  },
  userSearchInput: { flex: 1, fontSize: 14, color: "#222", padding: 0 },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    margin: 16,
    backgroundColor: "#1a5c38",
    borderRadius: 10,
    padding: 14,
  },
  addBtnText: { color: "#fff", fontSize: 15, fontWeight: "bold" },

  card: {
    backgroundColor: "#fff",
    borderRadius: 12,
    padding: 16,
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 6,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#222",
    flex: 1,
    marginRight: 8,
  },
  cardDesc: { fontSize: 13, color: "#555", marginBottom: 6 },
  cardMeta: { fontSize: 12, color: "#888" },
  cardMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginBottom: 3,
  },
  cardActions: {
    flexDirection: "row",
    gap: 8,
    marginTop: 12,
    flexWrap: "wrap",
  },
  actionBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  dateParsedText: {
    color: "#1a5c38",
    fontSize: 12,
    fontWeight: "600",
    flex: 1,
  },
  dateBoxRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  actionBtnText: { fontSize: 13, fontWeight: "600", color: "#fff" },
  approveBtn: { backgroundColor: "#1a5c38" },
  rejectBtn: { backgroundColor: "#d97706" },
  deleteBtn: { backgroundColor: "#cc2222" },
  editBtn: { backgroundColor: "#1e6fad" },

  badge: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#fff",
    textTransform: "uppercase",
  },
  badgeGreen: {
    backgroundColor: "#1a5c38",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeRed: {
    backgroundColor: "#cc2222",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeOrange: {
    backgroundColor: "#d97706",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeBlue: {
    backgroundColor: "#1e6fad",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeProvider: { backgroundColor: "#7c3aed" },
  providerFilterRow: { flexDirection: "row", alignItems: "center", paddingRight: 14 },
  providerChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderWidth: 1.5,
    borderColor: "#7c3aed",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  providerChipOn: { backgroundColor: "#7c3aed" },
  providerChipText: { fontSize: 12, fontWeight: "700", color: "#7c3aed" },
  badgeGrey: {
    backgroundColor: "#888",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },

  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
    backgroundColor: "#fff",
  },
  modalTitle: { fontSize: 17, fontWeight: "700", color: "#222" },
  modalCancel: { color: "#888", fontSize: 15 },
  modalCancelDisabled: { color: "#ccc" },
  modalSave: { color: "#1a5c38", fontSize: 15, fontWeight: "700" },
  modalBody: { flex: 1, backgroundColor: "#f5f5f5", padding: 16 },
  fieldLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: "#555",
    marginBottom: 6,
    marginTop: 4,
  },
  fieldInput: {
    backgroundColor: "#fff",
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: "#e0e0e0",
    padding: 13,
    fontSize: 14,
    color: "#333",
    marginBottom: 12,
  },
  fieldTextarea: { minHeight: 80, textAlignVertical: "top" },
  imagePickerBox: {
    backgroundColor: "#fff",
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#e0e0e0",
    borderStyle: "dashed",
    height: 170,
    overflow: "hidden",
    marginBottom: 12,
    justifyContent: "center",
    alignItems: "center",
  },
  imagePickerPreview: { width: "100%", height: "100%" },
  imagePickerEmpty: { alignItems: "center", gap: 6 },
  imagePickerText: { fontSize: 13, fontWeight: "700", color: "#1a5c38" },
  imagePickerSub: { fontSize: 11, color: "#aaa" },
  imageRemoveBtn: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 5,
    backgroundColor: "#cc2222",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginTop: -4,
    marginBottom: 12,
  },
  fieldHint: {
    fontSize: 11,
    color: "#aaa",
    marginTop: -8,
    marginBottom: 10,
    fontStyle: "italic",
  },

  dateParsedBox: {
    backgroundColor: "#f0faf4",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#b7e4c7",
    padding: 10,
    marginBottom: 12,
  },
  dateUnparsedBox: {
    backgroundColor: "#fffbec",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#f0d070",
    padding: 10,
    marginBottom: 12,
  },
  dateUnparsedText: { color: "#b07d00", fontSize: 12, fontWeight: "600" },

  coordSectionBox: {
    backgroundColor: "#fff",
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#e8e8e8",
    padding: 14,
    marginBottom: 12,
  },
  coordSectionTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#222",
  },
  coordSectionTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 2,
  },
  coordSectionSub: { fontSize: 12, color: "#888", marginBottom: 14 },
  coordModeRow: { flexDirection: "row", gap: 8, marginBottom: 14 },
  coordModeBtn: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 9,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: "#ddd",
    alignItems: "center",
    backgroundColor: "#f9f9f9",
  },
  coordModeBtnActive: { backgroundColor: "#1a5c38", borderColor: "#1a5c38" },
  coordModeBtnText: { fontSize: 12, fontWeight: "700", color: "#555" },
  coordModeBtnTextActive: { color: "#fff" },
  gpsBtn: {
    backgroundColor: "#1a5c38",
    borderRadius: 10,
    padding: 14,
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "center",
    marginBottom: 10,
  },
  gpsBtnDisabled: { opacity: 0.6 },
  gpsBtnText: { color: "#fff", fontSize: 14, fontWeight: "700" },
  coordConfirmed: {
    backgroundColor: "#f0faf4",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#b7e4c7",
    padding: 10,
    marginTop: 4,
  },
  coordConfirmedText: {
    color: "#1a5c38",
    fontSize: 13,
    fontWeight: "600",
    flex: 1,
  },
  coordConfirmedRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  coordHint: { color: "#aaa", fontSize: 12, marginTop: 4, fontStyle: "italic" },

  searchResult: {
    backgroundColor: "#f9f9f9",
    borderRadius: 8,
    padding: 12,
    marginBottom: 6,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#eee",
  },
  searchResultInner: { flex: 1 },
  searchResultName: { fontSize: 14, fontWeight: "600", color: "#222" },
  searchResultMeta: { fontSize: 12, color: "#888", marginTop: 2 },
  noResultsBox: {
    backgroundColor: "#fffbec",
    borderRadius: 8,
    padding: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#f0d070",
  },
  noResultsText: { color: "#b07d00", fontSize: 13 },
  searchListHeader: {
    fontSize: 11,
    fontWeight: "700",
    color: "#aaa",
    letterSpacing: 0.5,
    marginBottom: 6,
    textTransform: "uppercase",
  },
  searchResultSelected: { backgroundColor: "#f0faf4", borderColor: "#b7e4c7" },
  sourceTag: { borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1 },
  sourceTagMap: { backgroundColor: "#e8f5ee" },
  sourceTagDB: { backgroundColor: "#eff6ff" },
  sourceTagText: {
    fontSize: 9,
    fontWeight: "700",
    color: "#555",
    textTransform: "uppercase",
  },

  // ── User Account ──────────────────────────────────────────────
  userContent: { paddingBottom: 40 },
  profileHeader: {
    backgroundColor: "#1a5c38",
    paddingTop: 58,
    paddingBottom: 26,
    alignItems: "center",
    position: "relative",
    overflow: "hidden",
  },
  profileHeaderImage: { width: "100%", height: "100%" },
  profileHeaderOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(18, 74, 44, 0.82)",
  },
  avatar: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: "rgba(255,255,255,0.25)",
    justifyContent: "center",
    alignItems: "center",
  },
  avatarText: { color: "#fff", fontSize: 26, fontWeight: "bold" },
  profileName: { color: "#fff", fontSize: 20, fontWeight: "bold" },
  profileEmail: { color: "rgba(255,255,255,0.75)", fontSize: 13, marginTop: 4 },
  profileFaculty: {
    color: "rgba(255,255,255,0.75)",
    fontSize: 13,
    marginTop: 4,
  },
  profileMatric: { color: "rgba(255,255,255,0.6)", fontSize: 12, marginTop: 2 },

  section: { margin: 16 },
  sectionTitle: {
    fontSize: 11,
    fontWeight: "700",
    color: "#999",
    letterSpacing: 1,
    marginBottom: 8,
  },

  featureRow: {
    backgroundColor: "#fff",
    paddingVertical: 14,
    paddingHorizontal: 4,
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "#f0f0f0",
  },
  featureListCard: {
    backgroundColor: "#fff",
    borderRadius: 14,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: "#f0f0f0",
  },
  featureRowLast: { borderBottomWidth: 0 },
  featureIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: "#f0faf4",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 14,
  },
  featureLabelWrap: { flex: 1 },
  featureLabel: { fontSize: 15, color: "#222", fontWeight: "600" },
  featureSub: { fontSize: 12, color: "#aaa", marginTop: 2 },

  servicesModalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 18,
    paddingHorizontal: 18,
    paddingBottom: 16,
    backgroundColor: "#1a5c38",
  },
  servicesModalHeaderLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  servicesModalIconBox: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: "rgba(255,255,255,0.16)",
    alignItems: "center",
    justifyContent: "center",
  },
  servicesModalHeaderTitle: { color: "#fff", fontSize: 17, fontWeight: "700" },
  servicesModalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  servicesModalCloseText: { color: "#fff", fontSize: 16, fontWeight: "700" },

  infoOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 28,
  },
  infoCard: {
    backgroundColor: "#fff",
    borderRadius: 18,
    padding: 24,
    width: "100%",
    alignItems: "center",
  },
  infoIconBox: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: "#f0faf4",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 14,
  },
  infoTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: "#1a1a1a",
    marginBottom: 8,
    textAlign: "center",
  },
  infoBody: {
    fontSize: 13,
    color: "#666",
    lineHeight: 19,
    textAlign: "center",
    marginBottom: 18,
  },
  infoCloseBtn: {
    paddingVertical: 11,
    paddingHorizontal: 28,
  },
  infoCloseText: { color: "#1a5c38", fontSize: 14, fontWeight: "700" },

  signOutFullBtn: {
    marginHorizontal: 16,
    marginTop: 4,
    marginBottom: 16,
    paddingVertical: 14,
    alignItems: "center",
  },
  signOutFullText: { color: "#cc2222", fontSize: 14, fontWeight: "600" },
});
