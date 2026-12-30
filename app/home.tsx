import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import { router, useLocalSearchParams } from "expo-router";
import * as Speech from "expo-speech";
import { signOut } from "firebase/auth";
import {
  get,
  onDisconnect,
  onValue,
  ref,
  remove,
  serverTimestamp,
  set,
  update,
} from "firebase/database";
import {
  AlertTriangle,
  ArrowUp,
  ArrowUpLeft,
  ArrowUpRight,
  Bell,
  Briefcase,
  Building2,
  Calendar,
  Camera,
  Car,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Compass,
  CornerUpLeft,
  CornerUpRight,
  EyeOff,
  Flag,
  Footprints,
  GraduationCap,
  Heart,
  History,
  Home,
  LayoutGrid,
  LocateFixed,
  LogOut,
  MapPin,
  MessageCircle,
  Music,
  Navigation,
  Palette,
  Play,
  RotateCw,
  Route,
  Search,
  Trash2,
  Trophy,
  Undo2,
  User,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
} from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  Image,
  Keyboard,
  Modal,
  PanResponder,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  UIManager,
  View,
} from "react-native";
import MapView from "react-native-map-clustering";
import { Marker, Polyline, PROVIDER_GOOGLE } from "react-native-maps";
import ChatScreen, {
  chatIdFor,
  purgeExpiredChat,
} from "../components/ChatScreen";
import CompassPointer from "../components/CompassPointer";
import { EventDetailsModal } from "../components/EventDetailsModal";
import {
  BuildingMarker,
  CATEGORY_ICON,
  FriendGroupMarker,
  FriendMarker,
  groupFriends,
  mStyles,
} from "../components/mapMarkers";
import { MarketplaceFab } from "../components/MarketplaceFab";
import { SelectedLocationCard } from "../components/SelectedLocationCard";
import { TabSkeleton } from "../components/tabSkele";
import { CATEGORY_COLORS } from "../lib/campusData";
import { useCampusConfigs } from "../lib/campusLive";
import { DirectionsResult, fetchDirections } from "../lib/directions";
import { DUMMY_EVENTS, SHOW_DUMMY_EVENTS } from "../lib/dummyEvents";
import { isEventOver } from "../lib/eventExpiry";
import { auth, database } from "../lib/firebase";
import { requestCompassAccess, watchHeading } from "../lib/headingWatch";
import { keepAwake } from "../lib/keepAwake";
import { ensureLocationReady } from "../lib/locationPermission";
import { useMyUniversity } from "../lib/myUniversity";
import {
  distanceToPolylineMetres,
  getDirectionLabel,
  hasPassedWaypoint,
  haversineMetres,
  kalmanFilter,
  KalmanState,
  snapToRoute,
} from "../lib/navUtils";
import { sendPush } from "../lib/notifications";
import {
  clearPendingDestination,
  peekPendingDestination,
  setPendingDestination,
} from "../lib/pendingAuth";
import { useBuildings } from "../lib/placeOverrides";
import {
  LIVE_LOCATION_STALE_MS,
  LIVE_LOCATIONS,
  LIVE_SHARE_MIN_INTERVAL_MS,
  setLocationSharingPreference,
  syncPublicProfile,
} from "../lib/privacy";
import {
  belongsTo,
  Campus,
  COVERAGE_LABEL,
  DEFAULT_UNIVERSITY_ID,
  getCampus,
  getUniversity,
  isOnCampus as isOnCampusOf,
  UNIVERSITIES,
} from "../lib/universities";
import { refreshWebPush, setAppBadge } from "../lib/webPush";
import { StyledModal, useStyledModal } from "./StyledModal";

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get("window");
// The search sheet, top bar and navigation panels stretch across the full
// screen width on every device (phones, tablets and desktop web).
const PANEL_MAX_WIDTH = 100000;
// 5 equal nav slots (sheet has 16px padding each side)
const CENTER_GAP = 84; // empty space left for the floating button
const NAV_LEFT = [
  { tab: "home", Icon: Home, label: "Home" },
  { tab: "buildings", Icon: MapPin, label: "Places" },
];
const NAV_RIGHT = [
  { tab: "events", Icon: Calendar, label: "Events" },
  { tab: "friends", Icon: Users, label: "Friends" },
];

// Old LayoutAnimation calls now do nothing; the sheet uses its own animation
const LayoutAnimation = {
  configureNext: (_config?: any) => {},
  Presets: { easeInEaseOut: null as any },
};

if (
  Platform.OS === "android" &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

// ── Selected Location Card ────────────────────────────────────────────────────

// ── Marker components ─────────────────────────────────────────────────────────

const CATEGORIES = [
  "all",
  "faculty",
  "hostel",
  "food",
  "library",
  "medical",
  "sport",
  "admin",
];

const MONTH_ABBR = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
];
function getEventDateBadge(
  dateStr?: string,
): { day: string; month: string } | null {
  if (!dateStr) return null;
  const iso = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    const m = parseInt(iso[2], 10) - 1;
    return { day: iso[3], month: MONTH_ABBR[m] ?? "" };
  }
  const parsed = new Date(dateStr);
  if (!isNaN(parsed.getTime())) {
    return {
      day: String(parsed.getDate()),
      month: MONTH_ABBR[parsed.getMonth()],
    };
  }
  return null;
}

// ── AR gate ──────────────────────────────────────────────────────────────────
// AR features almost always depend on native camera/motion modules that
// Expo Go's fixed runtime doesn't include (it only ships the native modules
// Expo bundled at build time). A plain top-level `import ARNavigation from
// "../components/ARNavigation"` gets evaluated the instant this file loads —
// i.e. right after every login — so if that component references an
// unsupported native module, it can crash the whole app before AR mode is
// ever toggled on. Routing it through `require()` inside this gate means
// Expo Go never touches that module at all; a standalone/dev-client build
// (Constants.appOwnership !== "expo") still gets the real thing.
const isExpoGo = Constants.appOwnership === "expo";

// Throttle compass-driven re-renders (see watchHeading callback).
let lastHeadingSetAt = 0;
let lastHeadingSet = -999;

function ARNavigationGate(props: any) {
  if (isExpoGo) {
    return (
      <View style={arGateStyles.wrap}>
        <Text style={arGateStyles.title}>
          AR mode isn't available in Expo Go
        </Text>
        <Text style={arGateStyles.body}>
          Run this from a development or standalone build to use AR navigation.
        </Text>
        <TouchableOpacity style={arGateStyles.btn} onPress={props.onExit}>
          <Text style={arGateStyles.btnText}>Back to map</Text>
        </TouchableOpacity>
      </View>
    );
  }
  const ARNavigation = require("../components/ARNavigation").default;
  return <ARNavigation {...props} />;
}

const arGateStyles = StyleSheet.create({
  wrap: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0,0,0,0.9)",
    alignItems: "center",
    justifyContent: "center",
    padding: 32,
  },
  title: {
    color: "#fff",
    fontSize: 17,
    fontWeight: "700",
    textAlign: "center",
    marginBottom: 8,
  },
  body: { color: "#ccc", fontSize: 13, textAlign: "center", marginBottom: 20 },
  btn: {
    backgroundColor: "#1a5c38",
    borderRadius: 10,
    paddingVertical: 11,
    paddingHorizontal: 24,
  },
  btnText: { color: "#fff", fontSize: 14, fontWeight: "700" },
});

Notifications.setNotificationHandler({
  handleNotification: async () =>
    ({
      shouldShowAlert: true,
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }) as any,
});

async function registerForPushNotifications(uid: string) {
  try {
    // Respect Settings → Notifications: no token is stored while it's off.
    const pref = (
      await get(ref(database, `users/${uid}/settings/notificationsEnabled`))
    ).val();
    if (pref === false) return;
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "default",
        importance: Notifications.AndroidImportance.MAX,
      });
    }
    const existing = await Notifications.getPermissionsAsync();
    let status = existing.status;
    if (status !== "granted") {
      status = (await Notifications.requestPermissionsAsync()).status;
    }
    if (status !== "granted") return;
    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ??
      Constants.easConfig?.projectId;
    const token = (
      await Notifications.getExpoPushTokenAsync(
        projectId ? { projectId } : undefined,
      )
    ).data;
    await update(ref(database, `users/${uid}`), { expoPushToken: token });
  } catch (e) {
    console.log("Push registration failed:", e);
  }
}

const REROUTE_THRESHOLD_M = 25;
const ARRIVAL_THRESHOLD_M = 18;
const STEP_ADVANCE_WALKING_M = 20;
const STEP_ADVANCE_DRIVING_M = 60;

// Default map density: with ~94 buildings + community locations, showing
// everything at once (the old behaviour) buries the map in pins regardless
// of where the user actually is. In the default "all categories, no search"
// view we only show what's within this radius of the user — tapping a
// category chip or typing a search term bypasses this entirely (see
// isDefaultView in visibleBuildings below), since those are explicit asks
// to see a full set, not a default we should be limiting.
const DEFAULT_VISIBILITY_RADIUS_M = 700;
// Used as the distance-from center before userLocation resolves (cold
// start / permission not yet granted), so density behaves consistently
// instead of jumping from "nothing" to "everything" once GPS comes in.
// Matches the centroid your category-chip handler already re-centers to.
// The signed-in student's campus. Set by HomeScreen on every render, so the
// helpers below always check against the right university.
let ACTIVE_CAMPUS: Campus = getCampus(getUniversity(DEFAULT_UNIVERSITY_ID));

// ── Navigation text helpers ───────────────────────────────────────────────────
function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

// Google sends: Head <b>east</b> on <b>X St</b><div>Pass by Y (on the right)</div>
// main = the instruction, hint = the <div> part
function splitInstruction(html: string = ""): { main: string; hint: string } {
  const i = html.search(/<div/i);
  const mainHtml = i === -1 ? html : html.slice(0, i);
  const hintHtml = i === -1 ? "" : html.slice(i);
  const clean = (h: string) =>
    decodeEntities(h.replace(/<[^>]*>/g, " "))
      .replace(/\s+/g, " ")
      .trim();
  return { main: clean(mainHtml), hint: clean(hintHtml) };
}

function stripHtml(html: string = ""): string {
  return splitInstruction(html).main;
}

function formatTurnDistance(m: number): string {
  if (m < 15) return "Now";
  if (m < 1000) return `${Math.round(m / 10) * 10} m`;
  return `${(m / 1000).toFixed(1)} km`;
}

function formatRemaining(m: number): string {
  if (m < 1000) return `${Math.round(m)} m`;
  return `${(m / 1000).toFixed(1)} km`;
}

function parseDurationMins(s: string = ""): number | null {
  const h = s.match(/(\d+)\s*h/i);
  const m = s.match(/(\d+)\s*min/i);
  const total =
    (h ? parseInt(h[1], 10) * 60 : 0) + (m ? parseInt(m[1], 10) : 0);
  return total > 0 ? total : null;
}

function arrivalFromNow(mins: number): string {
  return new Date(Date.now() + mins * 60000).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
}

function ManeuverIcon({
  maneuver,
  instruction,
  size = 22,
  color = "#222",
}: {
  maneuver?: string;
  instruction?: string;
  size?: number;
  color?: string;
}) {
  const m = (maneuver || "").toLowerCase();
  const key =
    m || stripHtml(instruction).toLowerCase().split(" ").slice(0, 3).join(" ");
  const p = { size, color, strokeWidth: 2.6 };
  const left = key.includes("left");
  const right = key.includes("right");
  const soft = /slight|keep|fork|ramp|merge/.test(key);
  if (key.includes("uturn") || key.includes("u-turn")) return <Undo2 {...p} />;
  if (key.includes("roundabout")) return <RotateCw {...p} />;
  if (left && soft) return <ArrowUpLeft {...p} />;
  if (right && soft) return <ArrowUpRight {...p} />;
  if (left) return <CornerUpLeft {...p} />;
  if (right) return <CornerUpRight {...p} />;
  return <ArrowUp {...p} />;
}

function isOnCampus(lat?: number, lng?: number): boolean {
  if (typeof lat !== "number" || typeof lng !== "number") return false;
  return isOnCampusOf(ACTIVE_CAMPUS, lat, lng);
}

// ── Tab skeleton loader ───────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────────────────────
// Android-only fix: react-native-maps snapshots custom View markers into a
// bitmap. If tracksViewChanges is false from the very first render, and that
// first render fires before the View (emoji/colors) has actually painted —
// which happens here because `loc` streams in asynchronously from Firebase —
// the marker gets frozen as a blank bitmap forever. Keeping tracksViewChanges
// true for one short window after mount lets it snapshot for real, then we
// freeze it off so we don't pay the perf cost long-term. iOS doesn't need
// this (no snapshotting there) so it's skipped on that platform.
function CommunityLocationMarker({
  loc,
  onPress,
}: {
  loc: any;
  onPress: () => void;
}) {
  const [tracks, setTracks] = useState(Platform.OS === "android");

  useEffect(() => {
    if (Platform.OS !== "android") return;
    const t = setTimeout(() => setTracks(false), 600);
    return () => clearTimeout(t);
  }, []);

  return (
    <Marker
      coordinate={{ latitude: loc.latitude, longitude: loc.longitude }}
      onPress={onPress}
      anchor={{ x: 0.5, y: 1 }}
      tracksViewChanges={tracks}
    >
      <View
        style={[
          mStyles.pin,
          { backgroundColor: "#7c3aed", borderColor: "#ede9fe" },
        ]}
      >
        <MapPin size={14} color="#fff" strokeWidth={2.4} />
      </View>
      <View style={[mStyles.pinTail, { borderTopColor: "#7c3aed" }]} />
    </Marker>
  );
}

function SwipeToDeleteRow({
  children,
  onDelete,
}: {
  children: React.ReactNode;
  onDelete: () => void;
}) {
  const translateX = useRef(new Animated.Value(0)).current;
  const onDeleteRef = useRef(onDelete);
  onDeleteRef.current = onDelete;

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) =>
        g.dx > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderMove: (_, g) => {
        if (g.dx > 0) translateX.setValue(g.dx);
      },
      onPanResponderRelease: (_, g) => {
        if (g.dx > SCREEN_WIDTH * 0.3 || g.vx > 0.8) {
          Animated.timing(translateX, {
            toValue: SCREEN_WIDTH,
            duration: 180,
            useNativeDriver: true,
          }).start(() => onDeleteRef.current());
        } else {
          Animated.spring(translateX, {
            toValue: 0,
            useNativeDriver: true,
          }).start();
        }
      },
      onPanResponderTerminate: () => {
        Animated.spring(translateX, {
          toValue: 0,
          useNativeDriver: true,
        }).start();
      },
    }),
  ).current;

  return (
    <View style={{ overflow: "hidden" }}>
      <View
        style={{
          ...StyleSheet.absoluteFillObject,
          backgroundColor: "#e74c3c",
          justifyContent: "center",
          alignItems: "flex-start",
          paddingLeft: 20,
        }}
      >
        <Trash2 size={18} color="#fff" strokeWidth={2.4} />
      </View>
      <Animated.View
        style={{ transform: [{ translateX }], backgroundColor: "#fff" }}
        {...pan.panHandlers}
      >
        {children}
      </Animated.View>
    </View>
  );
}

function HighlightMatch({
  text,
  query,
  textStyle,
  matchStyle,
}: {
  text: string;
  query: string;
  textStyle: any;
  matchStyle: any;
}) {
  if (!query) return <Text style={textStyle}>{text}</Text>;
  const idx = text.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1) return <Text style={textStyle}>{text}</Text>;
  return (
    <Text style={textStyle}>
      {text.slice(0, idx)}
      <Text style={matchStyle}>{text.slice(idx, idx + query.length)}</Text>
      {text.slice(idx + query.length)}
    </Text>
  );
}

export default function HomeScreen() {
  // Built-in places with the admin's edits applied (lib/placeOverrides.ts).
  // Same name as before, so every existing use below picks up the edits.
  // The student's university (UNILAG for existing accounts and guests).
  const { university: myUni, campus: myCampus } = useMyUniversity();
  ACTIVE_CAMPUS = myCampus;
  // "Still being mapped" note for universities that aren't complete yet.
  const [coverageNoteHidden, setCoverageNoteHidden] = useState(false);
  const BUILDINGS = useBuildings(myUni.id);
  // Official names not on the map yet (Map Builder → "Ask students to help").
  const campusConfigs = useCampusConfigs();
  const [userName, setUserName] = useState("");
  const [userId, setUserId] = useState("");
  const [search, setSearch] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [recentSearches, setRecentSearches] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [activeTab, setActiveTab] = useState("home");
  const [filterCat, setFilterCat] = useState("all");
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  // Directions / navigation
  const [directions, setDirections] = useState<DirectionsResult | null>(null);
  const [loadingDirs, setLoadingDirs] = useState(false);
  const [activeStep, setActiveStep] = useState(0);
  const [navigating, setNavigating] = useState(false);
  const [userLocation, setUserLocationRaw] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [displayUserLocation, setDisplayUserLocation] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const interpolationFrameRef = useRef<ReturnType<typeof setInterval> | null>(
    null,
  );
  const [travelMode, setTravelMode] = useState<"walking" | "driving">(
    "walking",
  );
  const [rerouting, setRerouting] = useState(false);
  const [followUser, setFollowUser] = useState(true);
  // Google-Maps style: tap "my location" once = follow me (north up),
  // tap again = compass mode (map turns with the way you face).
  const [compassMode, setCompassMode] = useState(false);
  const [muted, setMuted] = useState(false);
  const [friendsLoaded, setFriendsLoaded] = useState(false);
  const [eventsLoaded, setEventsLoaded] = useState(false);
  const [communityLoaded, setCommunityLoaded] = useState(false);
  const [arMode, setArMode] = useState(false);
  const [stepsExpanded, setStepsExpanded] = useState(false);
  const [distanceToTurn, setDistanceToTurn] = useState<number | null>(null);
  const [remainingM, setRemainingM] = useState<number | null>(null);
  const [liveArrival, setLiveArrival] = useState("");

  // Friends sheet
  const [friendsExpanded, setFriendsExpanded] = useState(false);
  const [friendsFilter, setFriendsFilter] = useState<
    "all" | "nearby" | "online"
  >("all");
  const [showAddFriend, setShowAddFriend] = useState(false);
  const [friendSearchOpen, setFriendSearchOpen] = useState(false);
  const [chatWith, setChatWith] = useState<any>(null);
  const [unreadByFriend, setUnreadByFriend] = useState<Record<string, number>>(
    {},
  );
  const totalUnread = Object.values(unreadByFriend).reduce((a, b) => a + b, 0);

  // Opening a chat (or receiving a message while it's open) clears its unread count
  useEffect(() => {
    if (!chatWith || !userId) return;
    if ((unreadByFriend[chatWith.uid] || 0) > 0)
      remove(ref(database, `unread/${userId}/${chatWith.uid}`));
  }, [chatWith, unreadByFriend, userId]);

  const friendsExpandedRef = useRef(false);
  const [eventsExpanded, setEventsExpanded] = useState(false);
  const eventsExpandedRef = useRef(false);
  const [eventFilter, setEventFilter] = useState("all");
  const [eventSearch, setEventSearch] = useState("");
  const [eventSearchOpen, setEventSearchOpen] = useState(false);
  const activeTabRef = useRef("home");
  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  const [sheetKey, setSheetKey] = useState(0);
  const closeTab = useCallback(() => {
    setSheetKey((k) => k + 1);
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    friendsExpandedRef.current = false;
    eventsExpandedRef.current = false;
    setEventsExpanded(false);
    setFriendsExpanded(false);
    setActiveTab("home");
  }, []);
  useEffect(() => {
    friendsExpandedRef.current = friendsExpanded;
  }, [friendsExpanded]);

  const toggleFriendsSheet = useCallback((expand: boolean) => {
    if (friendsExpandedRef.current === expand) return;
    friendsExpandedRef.current = expand;
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setFriendsExpanded(expand);
  }, []);

  const toggleEventsSheet = useCallback((expand: boolean) => {
    if (eventsExpandedRef.current === expand) return;
    eventsExpandedRef.current = expand;
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setEventsExpanded(expand);
  }, []);

  const HALF_H = Math.round(SCREEN_HEIGHT * 0.55);
  const sheetHeightAnim = useRef(new Animated.Value(HALF_H)).current;

  useEffect(() => {
    if (activeTab !== "friends" && activeTab !== "events") {
      sheetHeightAnim.setValue(HALF_H);
      return;
    }
    const expanded = activeTab === "friends" ? friendsExpanded : eventsExpanded;
    const fullH =
      SCREEN_HEIGHT - keyboardHeight - (Platform.OS === "ios" ? 54 : 32);
    Animated.spring(sheetHeightAnim, {
      toValue: expanded ? fullH : HALF_H,
      useNativeDriver: false,
      tension: 70,
      friction: 14,
      overshootClamping: true,
    }).start();
  }, [activeTab, friendsExpanded, eventsExpanded, keyboardHeight]);

  const sheetScrollYRef = useRef(0);
  const sheetScrollRef = useRef<ScrollView>(null);
  useEffect(() => {
    sheetScrollRef.current?.scrollTo({ y: 0, animated: false });
    sheetScrollYRef.current = 0;
  }, [activeTab]);
  const placesScrollYRef = useRef(0);
  const placesTouchStartYRef = useRef(0);
  const placesStartedAtTopRef = useRef(false);
  const gestureStartedAtTopRef = useRef(false);

  const sheetBodyPan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onStartShouldSetPanResponderCapture: () => {
        gestureStartedAtTopRef.current =
          sheetScrollYRef.current <= 2 &&
          !(
            activeTabRef.current === "buildings" && placesScrollYRef.current > 2
          );
        return false;
      },
      onMoveShouldSetPanResponderCapture: (_, g) => {
        if (!gestureStartedAtTopRef.current) return false;
        const tab = activeTabRef.current;
        if (tab === "home") return false;
        if (g.dy < 20 || Math.abs(g.dy) < Math.abs(g.dx) * 1.5) return false;
        if (sheetScrollYRef.current > 2) return false;
        if (tab === "buildings" && placesScrollYRef.current > 2) return false;
        return true;
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_, g) => {
        if (g.dy < 40 && g.vy < 0.5) return;
        const tab = activeTabRef.current;
        if (tab !== "home") closeTab();
      },
    }),
  ).current;

  const placesListPan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponderCapture: (_, g) =>
        activeTabRef.current === "buildings" &&
        placesScrollYRef.current <= 2 &&
        g.dy > 12 &&
        Math.abs(g.dy) > Math.abs(g.dx) * 1.5,
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_, g) => {
        if (g.dy > 60 || g.vy > 0.8) closeTab();
      },
    }),
  ).current;

  const sheetPan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, g) =>
        Math.abs(g.dy) > 8 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderRelease: (_, g) => {
        if (g.dy < -30) {
          if (activeTabRef.current === "friends") toggleFriendsSheet(true);
          else if (activeTabRef.current === "events") toggleEventsSheet(true); // swipe up → full
        } else if (g.dy > 30) {
          // full → half → closed (Places / Friends / Events)
          if (activeTabRef.current !== "home") closeTab();
        }
      },
    }),
  ).current;

  // ── Swipe down to close search ──
  const searchActiveRef = useRef(false);
  const searchScrollYRef = useRef(0);
  const searchPan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) =>
        searchActiveRef.current &&
        searchScrollYRef.current <= 2 &&
        g.dy > 20 &&
        Math.abs(g.dy) > Math.abs(g.dx) * 1.5,
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_, g) => {
        if (g.dy > 50) {
          setSearch("");
          setSearchFocused(false);
          Keyboard.dismiss();
        }
      },
    }),
  ).current;
  useEffect(() => {
    searchActiveRef.current = searchFocused || search.length > 0;
    if (!searchActiveRef.current) searchScrollYRef.current = 0;
  }, [searchFocused, search]);

  // ── NEW: distance to destination for CompassPointer ──
  const [distanceToDestination, setDistanceToDestination] =
    useState<number>(9999);

  // ETA live update
  const [liveEta, setLiveEta] = useState<string>("");
  const [heading, setHeading] = useState(0);
  const headingHistoryRef = useRef<number[]>([]);
  const speedHistoryRef = useRef<number[]>([]);
  const kalmanRef = useRef<KalmanState | null>(null);
  // How accurate the last GPS fix was (metres), for "You're at …".
  const lastAccuracyRef = useRef(30);

  const panelAnim = useRef(new Animated.Value(0)).current;
  const reroutingAnim = useRef(new Animated.Value(0)).current;

  const [allEvents, setEvents] = useState<any[]>([]);
  const [allCommunity, setCommunityLocations] = useState<any[]>([]);
  // Only the student's own university's events and added places.
  const events = useMemo(
    () => allEvents.filter((e) => belongsTo(e, myUni.id)),
    [allEvents, myUni.id],
  );
  const communityLocations = useMemo(
    () => allCommunity.filter((l) => belongsTo(l, myUni.id)),
    [allCommunity, myUni.id],
  );
  const [selectedEvent, setSelectedEvent] = useState<any>(null);
  // Event whose details pop-up is open (tap an event → details → directions).
  const [eventDetails, setEventDetails] = useState<any>(null);
  // Set just before choosing a place, so its route is fetched straight away.
  const autoRouteRef = useRef(false);

  const [friends, setFriends] = useState<any[]>([]);
  const [friendRequests, setFriendRequests] = useState<any[]>([]);
  // Red number on the app icon: one per PERSON with unread messages,
  // plus pending friend requests. Clears itself when everything is read.
  useEffect(() => {
    setAppBadge(Object.keys(unreadByFriend).length + friendRequests.length);
  }, [unreadByFriend, friendRequests]);
  // Keep this phone registered for notifications if they're already allowed.
  useEffect(() => {
    if (userId) refreshWebPush();
  }, [userId]);
  const [sentRequests, setSentRequests] = useState<any[]>([]);
  const prevFriendStatusRef = useRef<Record<string, string>>({});
  const [friendUsername, setFriendUsername] = useState("");
  const [addingFriend, setAddingFriend] = useState(false);
  const [friendLocations, setFriendLocations] = useState<any[]>([]);
  // Map zoom, so friends who are close together can be grouped / spread out.
  const [mapZoom, setMapZoom] = useState(17);
  const friendGroups = useMemo(
    () => groupFriends(friendLocations, mapZoom),
    [friendLocations, mapZoom],
  );
  const [allUsersCache, setAllUsersCache] = useState<Record<string, any>>({});
  // A person's university, shown when adding friends (avoids mix-ups).
  const schoolOf = (uid: string) =>
    UNIVERSITIES.find((u) => u.id === allUsersCache[uid]?.universityId)?.name || "";
  const [userSuggestions, setUserSuggestions] = useState<any[]>([]);
  const [friendPhotos, setFriendPhotos] = useState<
    Record<string, string | null>
  >({});
  // As in the original app: sharing with accepted friends is ON whenever the
  // app opens. Switching it off lasts until the app is opened again.
  const [sharingLocation, setSharingLocation] = useState(true);
  // Who can see my live location: all friends, or only the ones I choose.
  const [shareMode, setShareMode] = useState<"all" | "selected">("all");
  const [shareAllow, setShareAllow] = useState<Record<string, boolean>>({});
  const [shareWhoOpen, setShareWhoOpen] = useState(false);
  // Shown under the Sharing switch so you can see if your position was saved.
  const [shareStatus, setShareStatus] = useState("");

  const { config: modal, confirm, alert: showAlert } = useStyledModal();

  // Only commit a new location if the user actually moved. Stops GPS jitter
  // from re-rendering the whole screen every ~800ms.
  function setUserLocation(next: { latitude: number; longitude: number }) {
    setUserLocationRaw((prev) => {
      if (
        prev &&
        haversineMetres(
          prev.latitude,
          prev.longitude,
          next.latitude,
          next.longitude,
        ) < (navigatingRef.current ? 1.5 : 4)
      )
        return prev;
      return next;
    });
  }

  const params = useLocalSearchParams<{
    eventLat?: string;
    eventLng?: string;
    eventName?: string;
    eventIcon?: string;
    eventDesc?: string;
    shared?: string;
    openTab?: string;
    t?: string;
  }>();

  // Opened from Settings > Manage Friends: jump straight to the Friends sheet.
  useEffect(() => {
    if (params.openTab !== "friends") return;
    if (!requireAccount("Sign in to manage your friends.")) return;
    setSelectedEvent(null);
    setFriendsExpanded(false);
    setActiveTab("friends");
  }, [params.openTab, params.t]);

  const sharingLocationRef = useRef(true);
  const sharingInitRef = useRef(false);
  const lastSharedAtRef = useRef(0);
  // uids I've blocked, plus uids who've blocked me
  const blockedRef = useRef<Record<string, any>>({});
  const mapRef = useRef<any>(null);
  const stepsScrollRef = useRef<ScrollView>(null);
  const locationWatchRef = useRef<any>(null);
  const directionsRef = useRef<DirectionsResult | null>(null);
  const selectedRef = useRef<any>(null);
  const navigatingRef = useRef(false);
  const arrivedRef = useRef(false);
  const mutedRef = useRef(false);
  const isReroutingRef = useRef(false);
  const activeStepRef = useRef(0);
  const rerouteCountRef = useRef<number>(0);
  const consecutiveOffRouteRef = useRef<number>(0);
  const lastRerouteTimeRef = useRef<number>(0);
  const lastSpokenStepRef = useRef<number>(-1);
  const handleLiveNavigationRef = useRef<any>(() => {});
  const arrivalCountRef = useRef(0);
  const lastCameraUpdateRef = useRef(0);
  const lastLocationTimestampRef = useRef<number>(0);
  const speakTimeoutRef = useRef<any>(null);
  const headingWatchRef = useRef<any>(null);
  const pendingDestinationRef = useRef<any>(peekPendingDestination());
  const userLocationRef = useRef<{
    latitude: number;
    longitude: number;
  } | null>(null);

  const selectedVoiceRef = useRef<string | undefined>(undefined);

  // Web (iPhone Safari): React Native's Keyboard events don't fire in a
  // browser, so read the keyboard height from the visual viewport instead.
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const vv = (window as any).visualViewport;
    if (!vv) return;
    // Only count a keyboard while someone is actually typing. iOS can leave
    // the screen measured short after the keyboard closes (e.g. after logging
    // in), which used to lift the whole bottom panel and leave a gap under it.
    const isTyping = () => {
      const a = document.activeElement as any;
      return (
        !!a &&
        (a.tagName === "INPUT" ||
          a.tagName === "TEXTAREA" ||
          a.isContentEditable)
      );
    };
    const update = () => {
      const kb = isTyping()
        ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop)
        : 0;
      setKeyboardHeight(kb > 100 ? Math.round(kb) : 0);
    };
    const onResize = () => {
      update();
      window.scrollTo(0, 0);
    };
    const onBlur = () => setTimeout(update, 250);
    vv.addEventListener("resize", onResize);
    vv.addEventListener("scroll", update);
    document.addEventListener("focusout", onBlur);
    document.addEventListener("visibilitychange", onBlur);
    update();
    return () => {
      vv.removeEventListener("resize", onResize);
      vv.removeEventListener("scroll", update);
      document.removeEventListener("focusout", onBlur);
      document.removeEventListener("visibilitychange", onBlur);
    };
  }, []);

  useEffect(() => {
    async function pickBestVoice() {
      const voices = await Speech.getAvailableVoicesAsync();

      // Priority list — first match wins
      const preferred = [
        "com.apple.ttsbundle.Samantha-premium",
        "com.apple.ttsbundle.siri_female_en-US_compact",
        "com.apple.ttsbundle.Karen-premium",
        "com.apple.ttsbundle.Daniel-premium",
        "com.apple.voice.compact.en-US.Samantha",
        "en-us-x-sfg#female_1-local",
        "en-us-x-tpc-local",
        "en-au-x-aud#female_1-local",
      ];

      for (const id of preferred) {
        if (voices.find((v) => v.identifier === id)) {
          selectedVoiceRef.current = id;
          return;
        }
      }

      // Fallback: any premium/enhanced en-US female voice
      const premiumUS = voices.find(
        (v) =>
          v.language?.startsWith("en") &&
          (v.quality === Speech.VoiceQuality.Enhanced ||
            v.identifier?.includes("premium")),
      );
      if (premiumUS) {
        selectedVoiceRef.current = premiumUS.identifier;
        return;
      }

      // Last resort: any English voice
      const anyEnglish = voices.find((v) => v.language?.startsWith("en"));
      if (anyEnglish) selectedVoiceRef.current = anyEnglish.identifier;
    }

    pickBestVoice();
  }, []);

  function speakInstruction(text: string, muted: boolean) {
    if (muted) return;
    if (speakTimeoutRef.current) clearTimeout(speakTimeoutRef.current);
    speakTimeoutRef.current = setTimeout(() => {
      Speech.stop();
      Speech.speak(stripHtml(text), {
        language: "en-US",
        rate: 0.88,
        pitch: 1.05,
        voice: selectedVoiceRef.current,
      });
    }, 300);
  }

  useEffect(() => {
    const showEvent =
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent =
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const showSub = Keyboard.addListener(showEvent, (e) => {
      setKeyboardHeight(e.endCoordinates?.height ?? 0);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    directionsRef.current = directions;
  }, [directions]);
  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);
  useEffect(() => {
    navigatingRef.current = navigating;
  }, [navigating]);

  // Web: keep the screen awake while navigating
  useEffect(() => {
    if (!navigating) return;
    return keepAwake();
  }, [navigating]);
  useEffect(() => {
    activeStepRef.current = activeStep;
  }, [activeStep]);
  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  // CHANGE 9: Smooth marker interpolation loop — runs at ~30 fps.
  // Each tick lerps displayUserLocation 25% of the way toward the real
  // GPS userLocation. This gives a smooth "glide" instead of teleport jumps.
  useEffect(() => {
    if (interpolationFrameRef.current)
      clearInterval(interpolationFrameRef.current);

    interpolationFrameRef.current = setInterval(() => {
      const target = userLocationRef.current;
      if (!target) return;

      setDisplayUserLocation((prev) => {
        if (!prev) return target;
        const LERP = navigatingRef.current ? 0.25 : 0.4; // faster when navigating
        const newLat = prev.latitude + LERP * (target.latitude - prev.latitude);
        const newLng =
          prev.longitude + LERP * (target.longitude - prev.longitude);
        // Stop updating when within 0.00001 deg (~1m) to avoid infinite micro-updates
        const delta =
          Math.abs(newLat - target.latitude) +
          Math.abs(newLng - target.longitude);
        if (delta < 0.000005) return target;
        return { latitude: newLat, longitude: newLng };
      });
    }, 66); // ~15 fps

    return () => {
      if (interpolationFrameRef.current)
        clearInterval(interpolationFrameRef.current);
    };
  }, []); // runs once; reads navigatingRef live via ref

  const smoothedHeading = useMemo(() => {
    const sinSum = headingHistoryRef.current.reduce(
      (acc, h) => acc + Math.sin((h * Math.PI) / 180),
      0,
    );
    const cosSum = headingHistoryRef.current.reduce(
      (acc, h) => acc + Math.cos((h * Math.PI) / 180),
      0,
    );
    return headingHistoryRef.current.length
      ? ((Math.atan2(sinSum, cosSum) * 180) / Math.PI + 360) % 360
      : heading;
  }, [heading]);

  // Looking at something else (a place, an event, a route preview, a list)
  // stops the camera from following you, like Google Maps.
  useEffect(() => {
    if (navigating) return;
    if (
      (selected && selected.id !== "__me__") ||
      selectedEvent ||
      directions ||
      activeTab !== "home"
    ) {
      setFollowUser(false);
      setCompassMode(false);
    }
  }, [selected, selectedEvent, directions, activeTab, navigating]);

  useEffect(() => {
    if (!followUser || !userLocation) return;
    const now = Date.now();
    if (now - lastCameraUpdateRef.current < 300) return; // was 800ms
    lastCameraUpdateRef.current = now;

    if (!navigating) {
      // Follow me: keep me in the middle as I move, keep the zoom I chose.
      mapRef.current?.animateCamera(
        {
          center: {
            latitude: userLocation.latitude,
            longitude: userLocation.longitude,
          },
          ...(compassMode ? { heading: smoothedHeading } : {}),
        },
        { duration: 450 },
      );
      return;
    }

    const avgSpeed =
      speedHistoryRef.current.length > 0
        ? speedHistoryRef.current.reduce((a, b) => a + b, 0) /
          speedHistoryRef.current.length
        : 0;

    const zoom =
      travelMode === "driving"
        ? avgSpeed > 13
          ? 15
          : avgSpeed > 6
            ? 16
            : 17
        : 19;

    mapRef.current?.animateCamera(
      {
        center: {
          latitude: userLocation.latitude,
          longitude: userLocation.longitude,
        },
        heading: smoothedHeading,
        pitch: travelMode === "driving" ? 55 : 65,
        zoom,
      },
      { duration: 350 },
    );
  }, [
    smoothedHeading,
    navigating,
    followUser,
    compassMode,
    userLocation,
    travelMode,
  ]);

  useEffect(() => {
    if (params.eventLat && params.eventLng && params.eventName) {
      const dest = {
        name: params.eventName,
        latitude: parseFloat(params.eventLat),
        longitude: parseFloat(params.eventLng),
        icon: params.eventIcon || "📌",
        description: params.eventDesc || "",
        // A link from "Share my location" is a person's spot, not an event.
        // (Older shared links have no "shared" flag, so the text is checked too.)
        category:
          params.shared === "1" || params.eventDesc === "Shared location"
            ? "shared"
            : "event",
      };

      setSelected(dest);
      setDirections(null);
      setNavigating(false);
      setActiveTab("home");

      // Guest arriving from Events/Shuttle/Directory: show the place on the
      // map, then ask them to sign in before any routing happens.
      if (!auth.currentUser) {
        setTimeout(() => {
          mapRef.current?.animateToRegion(
            {
              latitude: dest.latitude,
              longitude: dest.longitude,
              latitudeDelta: 0.004,
              longitudeDelta: 0.004,
            },
            800,
          );
          requireAccount(
            "Create a free account or sign in to get directions and start navigation.",
            dest,
          );
        }, 500);
        return;
      }

      const loc = userLocationRef.current;
      if (loc) {
        setLoadingDirs(true);
        fetchDirections(
          loc.latitude,
          loc.longitude,
          dest.latitude,
          dest.longitude,
          travelMode,
        ).then((result) => {
          setLoadingDirs(false);
          if (!result) {
            showAlert("No route found", "Could not calculate a route.", Route);
            return;
          }
          setDirections(result);
          setTimeout(() => {
            mapRef.current?.fitToCoordinates(
              [
                loc,
                ...result.polylinePoints,
                { latitude: dest.latitude, longitude: dest.longitude },
              ],
              {
                edgePadding: { top: 120, right: 40, bottom: 380, left: 40 },
                animated: true,
              },
            );
          }, 400);
        });
      } else {
        pendingDestinationRef.current = dest;
        setTimeout(() => {
          mapRef.current?.animateToRegion(
            {
              latitude: dest.latitude,
              longitude: dest.longitude,
              latitudeDelta: 0.004,
              longitudeDelta: 0.004,
            },
            800,
          );
        }, 500);
      }
    }
  }, [params.eventLat, params.eventName]);

  useEffect(() => {
    if (directions || loadingDirs) {
      Animated.spring(panelAnim, {
        toValue: 1,
        useNativeDriver: true,
        tension: 65,
        friction: 10,
      }).start();
    } else {
      Animated.spring(panelAnim, {
        toValue: 0,
        useNativeDriver: true,
        tension: 65,
        friction: 10,
      }).start();
    }
  }, [directions, loadingDirs]);

  useEffect(() => {
    Animated.timing(reroutingAnim, {
      toValue: rerouting ? 1 : 0,
      duration: rerouting ? 200 : 350,
      useNativeDriver: true,
    }).start();
  }, [rerouting]);

  useEffect(() => {
    const dbUnsubscribers: (() => void)[] = [];
    const friendUnsubscribers: (() => void)[] = [];

    async function setup() {
      // Known straight away — chat and friends must not wait for GPS.
      if (auth.currentUser) setUserId(auth.currentUser.uid);
      // Location runs in the background: a slow or refused GPS (common on
      // laptops) must never stop friends, chat and events from loading.
      (async () => {
        try {
          // Uses location straight away if already allowed; asks only once.
          if (await ensureLocationReady()) {
            const loc = await Location.getCurrentPositionAsync({
              accuracy: Location.Accuracy.BestForNavigation,
            });
            const pos = {
              latitude: loc.coords.latitude,
              longitude: loc.coords.longitude,
            };
            setUserLocation(pos);
            userLocationRef.current = pos;

            if (pendingDestinationRef.current) {
              const dest = pendingDestinationRef.current;
              pendingDestinationRef.current = null;
              setSelected(dest);
              setLoadingDirs(true);
              fetchDirections(
                pos.latitude,
                pos.longitude,
                dest.latitude,
                dest.longitude,
                "walking",
              ).then((result) => {
                setLoadingDirs(false);
                if (!result) {
                  showAlert(
                    "No route found",
                    "Could not calculate a route.",
                    Route,
                  );
                  return;
                }
                setDirections(result);
                mapRef.current?.fitToCoordinates(
                  [
                    pos,
                    ...result.polylinePoints,
                    { latitude: dest.latitude, longitude: dest.longitude },
                  ],
                  {
                    edgePadding: { top: 120, right: 40, bottom: 380, left: 40 },
                    animated: true,
                  },
                );
              });
            }

            locationWatchRef.current = await Location.watchPositionAsync(
              {
                accuracy: Location.Accuracy.BestForNavigation,
                distanceInterval: 1,
                timeInterval: 1000,
              },
              (loc) => {
                const accuracy = loc.coords.accuracy ?? 999;
                const accuracyLimit = navigatingRef.current ? 180 : 120;
                const now = Date.now();
                const timeSinceLast = now - lastLocationTimestampRef.current;
                // Never get stuck: if no good fix has come in for a while,
                // take the next one anyway.
                const forceAccept =
                  timeSinceLast > (navigatingRef.current ? 2000 : 5000);
                if (accuracy > accuracyLimit && !forceAccept) return;
                lastAccuracyRef.current = accuracy;
                // After a gap (app was in the background), start fresh so the
                // dot jumps straight to where you are instead of drifting there.
                if (timeSinceLast > 15000) kalmanRef.current = null;
                lastLocationTimestampRef.current = now;
                kalmanRef.current = kalmanFilter(
                  loc.coords.latitude,
                  loc.coords.longitude,
                  accuracy,
                  loc.coords.speed ?? 0,
                  kalmanRef.current,
                );
                const pos = {
                  latitude: kalmanRef.current.lat,
                  longitude: kalmanRef.current.lng,
                };
                if (
                  loc.coords.speed != null &&
                  loc.coords.speed > 0.5 &&
                  loc.coords.heading != null &&
                  loc.coords.heading >= 0
                ) {
                  setHeading(loc.coords.heading);
                }

                setUserLocation(pos);
                const user = auth.currentUser;
                // Upload only while sharing is ON, and at most every 15 s —
                // not on every GPS tick. Nothing is uploaded when sharing is OFF.
                if (
                  user &&
                  sharingLocationRef.current &&
                  now - lastSharedAtRef.current >= LIVE_SHARE_MIN_INTERVAL_MS
                ) {
                  lastSharedAtRef.current = now;
                  set(ref(database, `${LIVE_LOCATIONS}/${user.uid}`), {
                    ...pos,
                    updatedAt: Date.now(),
                  })
                    .then(() => setShareStatus(""))
                    .catch((e) =>
                      setShareStatus(`Not saved: ${e?.message || "error"}`),
                    );
                }
                userLocationRef.current = pos;
                handleLiveNavigationRef.current(pos, loc.coords.speed ?? 0);

                if (pendingDestinationRef.current) {
                  const dest = pendingDestinationRef.current;
                  pendingDestinationRef.current = null;
                  setSelected(dest);
                  setLoadingDirs(true);
                  fetchDirections(
                    pos.latitude,
                    pos.longitude,
                    dest.latitude,
                    dest.longitude,
                    "walking",
                  ).then((result) => {
                    setLoadingDirs(false);
                    if (!result) {
                      showAlert(
                        "No route found",
                        "Could not calculate a route.",
                        Route,
                      );
                      return;
                    }
                    setDirections(result);
                    mapRef.current?.fitToCoordinates(
                      [
                        pos,
                        ...result.polylinePoints,
                        { latitude: dest.latitude, longitude: dest.longitude },
                      ],
                      {
                        edgePadding: {
                          top: 120,
                          right: 40,
                          bottom: 380,
                          left: 40,
                        },
                        animated: true,
                      },
                    );
                  });
                }
              },
            );

            headingWatchRef.current = await watchHeading((h) => {
              const raw = h.trueHeading >= 0 ? h.trueHeading : h.magHeading;
              headingHistoryRef.current = [
                ...headingHistoryRef.current.slice(-4),
                raw,
              ];
              const sinSum = headingHistoryRef.current.reduce(
                (acc, h) => acc + Math.sin((h * Math.PI) / 180),
                0,
              );
              const cosSum = headingHistoryRef.current.reduce(
                (acc, h) => acc + Math.cos((h * Math.PI) / 180),
                0,
              );
              const smoothed =
                ((Math.atan2(sinSum, cosSum) * 180) / Math.PI + 360) % 360;
              const nowMs = Date.now();
              const delta = Math.abs(
                ((smoothed - lastHeadingSet + 540) % 360) - 180,
              );
              if (nowMs - lastHeadingSetAt < 120 || delta < 2) return;
              lastHeadingSetAt = nowMs;
              lastHeadingSet = smoothed;
              setHeading(smoothed);
            });
          } // closes: if (status === "granted")
        } catch (e) {
          console.warn("Location setup failed", e);
        }
      })();

      const user = auth.currentUser;
      if (user) {
        setUserId(user.uid);

        const presRef = ref(database, `presence/${user.uid}`);
        const unsubConn = onValue(ref(database, ".info/connected"), (s) => {
          if (s.val() !== true) return;
          onDisconnect(presRef).set({
            online: false,
            lastSeen: serverTimestamp(),
          });
          set(presRef, { online: true, lastSeen: serverTimestamp() });
        });
        dbUnsubscribers.push(unsubConn);

        // My "who can see my location" choice.
        const unsubShareWho = onValue(
          ref(database, `locationShare/${user.uid}`),
          (s) => {
            const v = s.val() || {};
            setShareMode(v.mode === "selected" ? "selected" : "all");
            setShareAllow(v.allow || {});
          },
          () => {},
        );
        dbUnsubscribers.push(unsubShareWho);

        const unsubUserProfile = onValue(
          ref(database, `users/${user.uid}`),
          (snap) => {
            const d = snap.val();
            if (d) setUserName(d.fullName || d.name || "");
            if (!sharingInitRef.current) {
              // App just opened: switch sharing on (as the original app did).
              // The choice is saved first because the database only accepts
              // live-location uploads while it is on.
              sharingInitRef.current = true;
              setLocationSharingPreference(user.uid, true)
                .then(() => {
                  setSharingLocation(true);
                  shareMyLocationNow(false);
                })
                .catch(() => setSharingLocation(true));
            } else {
              // Later changes (e.g. the switch in Settings) keep Home in step.
              setSharingLocation(d?.settings?.locationSharingEnabled === true);
            }
          },
        );
        // Keep the public part of the profile (name + photo) up to date. Other
        // users can no longer read users/{uid}, which holds email, phone, etc.
        syncPublicProfile(user.uid);
        const unsubAllUsers = onValue(
          ref(database, "publicProfiles"),
          (snap) => {
            const data = snap.val() || {};
            setAllUsersCache(data);
            const photos: Record<string, string | null> = {};
            Object.entries(data).forEach(([uid, v]: any) => {
              photos[uid] = v.photoBase64 || null;
            });
            setFriendPhotos(photos);
          },
        );
        const unsubFriends = onValue(
          ref(database, `friends/${user.uid}`),
          (snap) => {
            setFriendsLoaded(true);
            friendUnsubscribers.forEach((u) => u());
            friendUnsubscribers.length = 0;

            const data = snap.val() || {};
            const accepted = Object.entries(data)
              .filter(([, v]: any) => v.status === "accepted")
              .map(([uid, v]: any) => ({ uid, ...v }));
            setFriends(accepted);

            setSentRequests(
              Object.entries(data)
                .filter(([, v]: any) => v.status === "pending_sent")
                .map(([uid, v]: any) => ({ uid, ...v })),
            );
            const prevStatus = prevFriendStatusRef.current;
            Object.entries(data).forEach(([uid, v]: any) => {
              if (
                prevStatus[uid] === "pending_sent" &&
                v.status === "accepted"
              ) {
                showAlert(
                  "Just added you back",
                  `${v.name || "Someone"} just added you. You can now chat!`,
                  Users,
                );
              }
            });
            prevFriendStatusRef.current = Object.fromEntries(
              Object.entries(data).map(([uid, v]: any) => [uid, v.status]),
            );

            accepted.forEach((f: any) => {
              // Deletes messages that were seen more than 24 hours ago.
              purgeExpiredChat(chatIdFor(user.uid, f.uid));
              const unsub = onValue(
                ref(database, `${LIVE_LOCATIONS}/${f.uid}`),
                (locSnap) => {
                  const loc = locSnap.val();
                  const fresh =
                    loc &&
                    Date.now() - (loc.updatedAt || 0) < LIVE_LOCATION_STALE_MS;
                  if (fresh)
                    setFriendLocations((prev) => [
                      ...prev.filter((fl) => fl.uid !== f.uid),
                      { uid: f.uid, name: f.name, ...loc },
                    ]);
                  else
                    setFriendLocations((prev) =>
                      prev.filter((fl) => fl.uid !== f.uid),
                    );
                },
                () => {
                  // Not allowed to see this friend's location (they share
                  // only with chosen friends): treat it as hidden.
                  setFriendLocations((prev) =>
                    prev.filter((fl) => fl.uid !== f.uid),
                  );
                },
              );
              friendUnsubscribers.push(unsub);
            });
          },
        );

        const unsubRequests = onValue(
          ref(database, `friendRequests/${user.uid}`),
          (snap) => {
            const data = snap.val() || {};
            const pending = Object.entries(data)
              .filter(
                ([uid, v]: any) =>
                  v.status === "pending" && !blockedRef.current[uid],
              )
              .map(([uid, v]: any) => ({ uid, ...v }));
            setFriendRequests(pending);
          },
        );
        const unsubUnread = onValue(
          ref(database, `unread/${user.uid}`),
          (snap) => {
            const data = snap.val() || {};
            const counts: Record<string, number> = {};
            Object.entries(data).forEach(([uid, n]: any) => {
              if (typeof n === "number" && n > 0) counts[uid] = n;
            });
            setUnreadByFriend(counts);
          },
        );
        let myBlocks: Record<string, any> = {};
        let blockedMe: Record<string, any> = {};
        const syncBlocked = () => {
          blockedRef.current = { ...blockedMe, ...myBlocks };
        };
        const unsubBlocks = onValue(
          ref(database, `blocks/${user.uid}`),
          (s) => {
            myBlocks = s.val() || {};
            syncBlocked();
          },
        );
        const unsubBlockedBy = onValue(
          ref(database, `blockedBy/${user.uid}`),
          (s) => {
            blockedMe = s.val() || {};
            syncBlocked();
          },
        );
        dbUnsubscribers.push(
          unsubUserProfile,
          unsubAllUsers,
          unsubFriends,
          unsubRequests,
          unsubUnread,
          unsubBlocks,
          unsubBlockedBy,
        );
      }

      const unsubEvents = onValue(ref(database, "events"), (snap) => {
        setEventsLoaded(true);
        const data = snap.val() || {};
        setEvents(
          [
            ...Object.entries(data)
              .map(([id, v]: any) => ({ id, ...v }))
              .sort((a: any, b: any) => b.createdAt - a.createdAt),
            ...(SHOW_DUMMY_EVENTS ? DUMMY_EVENTS : []),
          ].filter((e: any) => !isEventOver(e)), // hide events whose day has passed
        );
      });
      const unsubApproved = onValue(
        ref(database, "approvedLocations"),
        (snap) => {
          setCommunityLoaded(true);
          const data = snap.val() || {};
          setCommunityLocations(
            Object.entries(data).map(([id, v]: any) => ({
              id: `comm_${id}`,
              ...v,
              isCommunity: true,
            })),
          );
        },
      );
      dbUnsubscribers.push(unsubEvents, unsubApproved);
    }

    setup();
    return () => {
      // expo-location's web build throws from remove() after the watch has
      // already stopped; catching it keeps the screen from crashing.
      try {
        locationWatchRef.current?.remove();
      } catch {}
      try {
        headingWatchRef.current?.remove();
      } catch {}
      dbUnsubscribers.forEach((u) => u());
      friendUnsubscribers.forEach((u) => u());
      Speech.stop();
      if (speakTimeoutRef.current) clearTimeout(speakTimeoutRef.current);
      // CHANGE 9: Clean up interpolation loop
      if (interpolationFrameRef.current)
        clearInterval(interpolationFrameRef.current);
    };
  }, []);

  // true once the first GPS position is known (used to share it straight away).
  const hasLocation = !!userLocation;
  useEffect(() => {
    sharingLocationRef.current = sharingLocation;
    const user = auth.currentUser;
    if (!user) return;
    const liveRef = ref(database, `${LIVE_LOCATIONS}/${user.uid}`);
    // Clears any "remove when offline" rule left by an earlier version, so
    // friends keep seeing the last shared position (as the app originally did).
    onDisconnect(liveRef)
      .cancel()
      .catch(() => {});
    if (!sharingLocation) {
      // Nothing to delete here: the shared position is only removed when the
      // user switches sharing off themselves (that also clears it). This keeps
      // friends able to locate them at their last position, as originally.
    } else {
      lastSharedAtRef.current = Date.now();
      if (userLocation)
        set(liveRef, { ...userLocation, updatedAt: Date.now() }).catch(
          () => {},
        );
    }
    // Re-runs when the first GPS fix arrives, so a phone or laptop that isn't
    // moving still shares its position as soon as it's known.
  }, [sharingLocation, hasLocation]);

  // While sharing, re-send the position every minute even if the device isn't
  // moving, so friends keep seeing you as "Online" until you switch it off.
  useEffect(() => {
    if (!sharingLocation) return;
    const id = setInterval(() => shareMyLocationNow(false), 60_000);
    return () => clearInterval(id);
  }, [sharingLocation]);

  // Keep my position exact: phones pause GPS while the app is in the
  // background, so on coming back (and every 20 s) take a fresh
  // high-accuracy fix and move the blue dot straight there.
  useEffect(() => {
    let cancelled = false;
    async function refreshPosition() {
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        if (perm.status !== "granted") return;
        const l = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.BestForNavigation,
        });
        if (cancelled || (l.coords.accuracy ?? 999) > 150) return;
        kalmanRef.current = null;
        const pos = {
          latitude: l.coords.latitude,
          longitude: l.coords.longitude,
        };
        userLocationRef.current = pos;
        lastLocationTimestampRef.current = Date.now();
        setUserLocation(pos);
      } catch {}
    }
    const onVisible = () => {
      if (document.visibilityState === "visible") refreshPosition();
    };
    const isWebDoc = Platform.OS === "web" && typeof document !== "undefined";
    if (isWebDoc) document.addEventListener("visibilitychange", onVisible);
    const id = setInterval(refreshPosition, 20_000);
    return () => {
      cancelled = true;
      clearInterval(id);
      if (isWebDoc) document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  // Sends my current position to my friends right now. If the app doesn't have
  // a GPS fix yet, it asks the device for one first. Used when sharing is
  // switched on, when the app opens, and once a minute while sharing.
  async function shareMyLocationNow(showErrors: boolean) {
    const user = auth.currentUser;
    if (!user) return;
    let pos = userLocationRef.current;
    if (!pos) {
      try {
        const l = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        pos = { latitude: l.coords.latitude, longitude: l.coords.longitude };
        userLocationRef.current = pos;
        setUserLocation(pos);
      } catch {
        setShareStatus("No GPS position on this device yet");
        if (showErrors)
          showAlert(
            "Location unavailable",
            "Allow location for CampusNav in your browser or phone settings so friends can see you.",
            MapPin,
          );
        return;
      }
    }
    try {
      await set(ref(database, `${LIVE_LOCATIONS}/${user.uid}`), {
        latitude: pos.latitude,
        longitude: pos.longitude,
        updatedAt: Date.now(),
      });
      setShareStatus("");
    } catch (e: any) {
      setShareStatus(`Not saved: ${e?.message || "error"}`);
      if (showErrors)
        showAlert(
          "Couldn't share your location",
          e?.message || "Please try again.",
          AlertTriangle,
        );
    }
  }

  // One handler for every sharing switch. Flips instantly (as originally) and
  // remembers the choice, which Settings shows too.
  function handleSharingToggle(val: boolean) {
    const user = auth.currentUser;
    if (!user) return;
    setSharingLocation(val);
    setLocationSharingPreference(user.uid, val)
      .then(() => {
        // The database accepts uploads once the choice is saved, so send the
        // current position straight away instead of waiting for the next move.
        if (val) shareMyLocationNow(true);
      })
      .catch(() => {
        setSharingLocation(!val);
        showAlert(
          "Couldn't change sharing",
          "Check your connection and try again.",
          AlertTriangle,
        );
      });
    if (!val)
      showAlert("Location hidden", "Friends can no longer see you.", EyeOff);
  }

  // Who can see my live location (saved in locationShare/{uid}).
  function changeShareMode(mode: "all" | "selected") {
    const user = auth.currentUser;
    if (!user) return;
    const prev = shareMode;
    setShareMode(mode);
    set(ref(database, `locationShare/${user.uid}/mode`), mode).catch(() => {
      setShareMode(prev);
      showAlert(
        "Couldn't save",
        "Check your connection and try again.",
        AlertTriangle,
      );
    });
  }

  function toggleShareFriend(friendUid: string, allow: boolean) {
    const user = auth.currentUser;
    if (!user) return;
    const flip = (on: boolean) =>
      setShareAllow((p) => {
        const n = { ...p };
        if (on) n[friendUid] = true;
        else delete n[friendUid];
        return n;
      });
    flip(allow);
    const r = ref(database, `locationShare/${user.uid}/allow/${friendUid}`);
    (allow ? set(r, true) : remove(r)).catch(() => {
      flip(!allow);
      showAlert(
        "Couldn't save",
        "Check your connection and try again.",
        AlertTriangle,
      );
    });
  }

  // ── Live navigation ────────────────────────────────────────────────────────
  const handleLiveNavigation = useCallback(
    async (pos: { latitude: number; longitude: number }, speed: number = 0) => {
      const _sinSum = headingHistoryRef.current.reduce(
        (acc, h) => acc + Math.sin((h * Math.PI) / 180),
        0,
      );
      const _cosSum = headingHistoryRef.current.reduce(
        (acc, h) => acc + Math.cos((h * Math.PI) / 180),
        0,
      );
      const smoothedHeading = headingHistoryRef.current.length
        ? ((Math.atan2(_sinSum, _cosSum) * 180) / Math.PI + 360) % 360
        : heading;
      const dirs = directionsRef.current;
      const dest = selectedRef.current;
      if (!navigatingRef.current || !dirs || !dest) return;

      // CHANGE 6: snapToRoute now returns null when user is outside 12-20 m
      // snap radius. In that case we show the real (Kalman-filtered) GPS
      // position so the marker reflects where the user actually is, not a
      // projected point on a road they've left. This matches Google Maps
      // behaviour: snap when close, show real position when off-route.
      const snapped = snapToRoute(
        pos,
        dirs.polylinePoints,
        smoothedHeading,
        speed,
      );
      const distFromRoute = distanceToPolylineMetres(pos, dirs.polylinePoints);
      const displayPos = snapped ?? pos; // real GPS when snapped is null
      const navPos = displayPos;

      // ── NEW: update distance state for CompassPointer ──
      const distToDest = haversineMetres(
        navPos.latitude,
        navPos.longitude,
        dest.latitude,
        dest.longitude,
      );
      setDistanceToDestination(distToDest);

      // Upcoming turn voice warning
      const currentStep = dirs.steps[activeStepRef.current] as any;
      if (currentStep?.endLocation) {
        const distToTurn = haversineMetres(
          pos.latitude,
          pos.longitude,
          currentStep.endLocation.lat,
          currentStep.endLocation.lng,
        );
        setDistanceToTurn(distToTurn);
        const WARN_500_KEY = activeStepRef.current * 10 + 1;
        const WARN_200_KEY = activeStepRef.current * 10 + 2;

        if (
          distToTurn < 520 &&
          distToTurn > 450 &&
          lastSpokenStepRef.current !== WARN_500_KEY
        ) {
          lastSpokenStepRef.current = WARN_500_KEY;
          speakInstruction(
            `In 500 metres, ${stripHtml(currentStep.instruction)}`,
            mutedRef.current,
          );
        }
        if (
          distToTurn < 220 &&
          distToTurn > 150 &&
          lastSpokenStepRef.current !== WARN_200_KEY
        ) {
          lastSpokenStepRef.current = WARN_200_KEY;
          speakInstruction(
            `In 200 metres, ${stripHtml(currentStep.instruction)}`,
            mutedRef.current,
          );
        }
      }

      const totalDist =
        (dirs.steps as any[])?.reduce(
          (acc: number, s: any) => acc + (s.distanceValue || 0),
          0,
        ) ?? 999;
      const dynamicArrivalThreshold =
        totalDist < 200 ? 22 : ARRIVAL_THRESHOLD_M;

      // Require N consecutive readings inside the threshold before declaring arrival
      const ARRIVAL_CONSEC_REQUIRED = 4;
      if (distToDest < dynamicArrivalThreshold) {
        arrivalCountRef.current += 1;
        if (
          arrivedRef.current ||
          arrivalCountRef.current < ARRIVAL_CONSEC_REQUIRED
        )
          return;
        arrivedRef.current = true;
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setNavigating(false);
        setDirections(null);
        Speech.stop();
        mapRef.current?.animateCamera(
          {
            center: { latitude: dest.latitude, longitude: dest.longitude },
            zoom: 20,
            pitch: 0,
            heading: 0,
          },
          { duration: 1000 },
        );
        setTimeout(() => {
          const who = String(dest.name || "").trim();
          if (dest.category === "friend") {
            showAlert("You found them!", `You're now with ${who}.`, Users);
          } else {
            showAlert("Arrived!", `You have reached ${who}.`, Flag);
          }
        }, 800);
        return;
      } else {
        arrivalCountRef.current = 0;
      }

      const steps = dirs.steps as any[];

      if (steps.length > 0) {
        let nextStep = activeStepRef.current;

        while (nextStep < steps.length - 1) {
          const s = steps[nextStep] as any;
          if (!s?.endLocation) break;

          const distToEnd = haversineMetres(
            pos.latitude,
            pos.longitude,
            s.endLocation.lat,
            s.endLocation.lng,
          );

          const nextS = steps[nextStep + 1] as any;
          const passed = nextS?.startLocation
            ? hasPassedWaypoint(
                pos,
                s.endLocation.lat,
                s.endLocation.lng,
                nextS.startLocation.lat,
                nextS.startLocation.lng,
                speed,
              )
            : false;

          const threshold =
            travelMode === "driving"
              ? STEP_ADVANCE_DRIVING_M
              : STEP_ADVANCE_WALKING_M;

          if (distToEnd < threshold || passed) {
            nextStep++;
          } else {
            break;
          }
        }

        if (nextStep !== activeStepRef.current) {
          setActiveStep(nextStep);
          setDistanceToTurn(null);
          activeStepRef.current = nextStep;
          stepsScrollRef.current?.scrollTo({
            y: nextStep * 80,
            animated: true,
          });
          const STEP_SPOKEN_KEY = nextStep * 10 + 9;
          if (lastSpokenStepRef.current !== STEP_SPOKEN_KEY) {
            lastSpokenStepRef.current = STEP_SPOKEN_KEY;
            const upcomingStep = steps[nextStep] as any;
            speakInstruction(
              `Now, ${stripHtml(upcomingStep.instruction)}`,
              mutedRef.current,
            );
          }
          if (followUser) {
            const zoom =
              travelMode === "driving"
                ? speed > 13
                  ? 15
                  : speed > 6
                    ? 16
                    : 17
                : 19;
            mapRef.current?.animateCamera(
              {
                center: { latitude: pos.latitude, longitude: pos.longitude },
                zoom,
                pitch: travelMode === "driving" ? 55 : 65,
                heading: smoothedHeading,
              },
              { duration: 700 },
            );
          }
          return;
        }
      }

      const currentStepEndDist = currentStep?.endLocation
        ? haversineMetres(
            pos.latitude,
            pos.longitude,
            currentStep.endLocation.lat,
            currentStep.endLocation.lng,
          )
        : 0;
      const remainingDist =
        currentStepEndDist +
        (steps as any[])
          .slice(activeStepRef.current + 1)
          .reduce((acc: number, s: any) => acc + (s.distanceValue || 0), 0);

      const GPS_SPEED_THRESHOLD = 0.5;
      const WALKING_DEFAULT = 1.4;
      const DRIVING_DEFAULT = 8.3;

      speedHistoryRef.current = [...speedHistoryRef.current.slice(-4), speed];
      const avgSpeed =
        speedHistoryRef.current.reduce((a, b) => a + b, 0) /
        speedHistoryRef.current.length;
      const effectiveSpeed =
        avgSpeed > GPS_SPEED_THRESHOLD
          ? avgSpeed
          : travelMode === "walking"
            ? WALKING_DEFAULT
            : DRIVING_DEFAULT;

      const etaSecs = remainingDist / effectiveSpeed;
      const etaMins = Math.round(etaSecs / 60);
      setLiveEta(etaMins < 1 ? "< 1 min" : `${etaMins} min`);
      setRemainingM(remainingDist);
      setLiveArrival(
        new Date(Date.now() + etaSecs * 1000).toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit",
        }),
      );

      // CHANGE 10: distFromRoute already computed above after snap decision.
      // Re-use it here instead of calling distanceToPolylineMetres twice.
      const distToRoute = distFromRoute; // removed duplicate computation
      const now = Date.now();

      // CHANGE 10: Debug logging — only in __DEV__ builds so it doesn't
      // affect production performance. Shows the 4 pipeline stages:
      // raw GPS → Kalman filtered → snap decision → distance from route.
      if (__DEV__) {
        console.log(
          `[NAV] raw=(${pos.latitude.toFixed(6)},${pos.longitude.toFixed(6)})` +
            ` filtered=(same as pos — Kalman runs in watchPosition callback)` +
            ` snapped=${snapped ? `(${snapped.latitude.toFixed(6)},${snapped.longitude.toFixed(6)})` : "NULL(using raw)"}` +
            ` distFromRoute=${distToRoute.toFixed(1)}m` +
            ` distToDest=${distToDest.toFixed(1)}m` +
            ` speed=${speed.toFixed(2)}m/s`,
        );
      }
      const cooldown = Math.min(
        5000 * Math.pow(2, rerouteCountRef.current),
        40000,
      );
      const gpsIsReliable = (kalmanRef.current?.variance ?? 999) < 100;

      if (
        distToRoute > REROUTE_THRESHOLD_M &&
        gpsIsReliable &&
        distToDest > 40
      ) {
        consecutiveOffRouteRef.current += 1;
        const shouldReroute =
          consecutiveOffRouteRef.current >= 3 &&
          now - lastRerouteTimeRef.current > cooldown;

        if (shouldReroute && !isReroutingRef.current) {
          isReroutingRef.current = true;
          lastRerouteTimeRef.current = now;
          rerouteCountRef.current += 1;
          consecutiveOffRouteRef.current = 0;

          setRerouting(true);

          const rerouteMessage =
            rerouteCountRef.current === 1
              ? "Recalculating route."
              : rerouteCountRef.current === 2
                ? "Off route. Finding new path."
                : "Route updated.";
          speakInstruction(rerouteMessage, mutedRef.current);

          const bothOnCampus =
            isOnCampus(pos.latitude, pos.longitude) &&
            isOnCampus(dest.latitude, dest.longitude);

          // Keep the user's chosen mode (Walk or Drive) when recalculating.
          const rerouteMode = travelMode;

          const result = await fetchDirections(
            pos.latitude,
            pos.longitude,
            dest.latitude,
            dest.longitude,
            rerouteMode,
          );
          isReroutingRef.current = false;
          setRerouting(false);

          if (result) {
            rerouteCountRef.current = 0;
            setDirections(result);
            directionsRef.current = result;
            setActiveStep(0);
            activeStepRef.current = 0;
            lastSpokenStepRef.current = -1;

            const firstStep = result?.steps[0] as any;
            if (firstStep) {
              lastSpokenStepRef.current = 9;
              speakInstruction(
                `Starting navigation. ${stripHtml(firstStep.instruction)}`,
                muted,
              );
            }

            mapRef.current?.fitToCoordinates(
              [
                pos,
                ...result.polylinePoints,
                { latitude: dest.latitude, longitude: dest.longitude },
              ],
              {
                edgePadding: { top: 160, right: 40, bottom: 360, left: 40 },
                animated: true,
              },
            );
          } else {
            speakInstruction(
              "Could not find a new route. Continue if possible.",
              mutedRef.current,
            );
          }
        }
      } else {
        consecutiveOffRouteRef.current = 0;

        if (followUser && navigatingRef.current) {
          const zoom =
            travelMode === "driving"
              ? speed > 13
                ? 15
                : speed > 6
                  ? 16
                  : 17
              : 19;
          mapRef.current?.animateCamera(
            {
              center: { latitude: pos.latitude, longitude: pos.longitude },
              zoom,
              pitch: travelMode === "driving" ? 55 : 65,
              heading: smoothedHeading,
            },
            { duration: 300 },
          );
        }
      }
    },
    [travelMode, followUser],
  );

  useEffect(() => {
    handleLiveNavigationRef.current = handleLiveNavigation;
  }, [handleLiveNavigation]);

  // ── Friends helpers ────────────────────────────────────────────────────────
  function getUserDisplayName(v: any): string {
    return v.fullName || v.name || v.displayName || v.username || "";
  }
  function formatFriendDistance(metres: number): string {
    if (metres < 50) return "Right nearby";
    if (metres < 1000) return `${Math.round(metres)}m away`;
    return `${(metres / 1000).toFixed(1)}km away`;
  }
  function getUserSearchTokens(v: any): string[] {
    return [v.fullName, v.name, v.displayName, v.username, v.email]
      .filter(Boolean)
      .map((s: string) => s.toLowerCase());
  }
  function handleUsernameChange(text: string) {
    setFriendUsername(text);
    const q = text.trim().toLowerCase();
    if (q.length < 2) {
      setUserSuggestions([]);
      return;
    }
    const results = Object.entries(allUsersCache)
      .filter(
        ([uid, v]: any) =>
          uid !== userId &&
          !blockedRef.current[uid] &&
          getUserSearchTokens(v).some((t) => t.includes(q)),
      )
      .map(([uid, v]: any) => ({
        uid,
        displayName: getUserDisplayName(v),
        username: v.username || v.email || "",
        initials: (getUserDisplayName(v) || "?")[0].toUpperCase(),
      }))
      .slice(0, 6);
    setUserSuggestions(results);
  }
  async function handleSendRequest(
    targetUid: string,
    targetDisplayName: string,
    targetUsername: string,
  ) {
    setAddingFriend(true);
    try {
      if (blockedRef.current[targetUid]) {
        showAlert(
          "Can't send request",
          "You can't send a friend request to this person.",
          AlertTriangle,
        );
        setAddingFriend(false);
        return;
      }
      const existing = await get(
        ref(database, `friends/${userId}/${targetUid}`),
      );
      if (existing.exists()) {
        showAlert(
          "Already added",
          "Already friends or request pending.",
          Users,
        );
        setAddingFriend(false);
        return;
      }
      await update(ref(database, `friendRequests/${targetUid}/${userId}`), {
        name: userName,
        status: "pending",
        sentAt: Date.now(),
      });
      await update(ref(database, `friends/${userId}/${targetUid}`), {
        name: targetDisplayName,
        username: targetUsername,
        status: "pending_sent",
        sentAt: Date.now(),
      });
      showAlert(
        "Request sent!",
        `Friend request sent to ${targetDisplayName}.`,
        Check,
      );
      setFriendUsername("");
      setUserSuggestions([]);
    } catch {
      showAlert("Error", "Something went wrong. Try again.", AlertTriangle);
    }
    setAddingFriend(false);
  }
  async function handleAcceptRequest(
    fromUid: string,
    fromName: string,
    fromUsername: string,
  ) {
    await update(ref(database, `friends/${userId}/${fromUid}`), {
      name: fromName,
      username: fromUsername,
      status: "accepted",
      acceptedAt: Date.now(),
    });
    await update(ref(database, `friends/${fromUid}/${userId}`), {
      name: userName,
      username: "",
      status: "accepted",
      acceptedAt: Date.now(),
    });
    await remove(ref(database, `friendRequests/${userId}/${fromUid}`));
    sendPush(
      fromUid,
      userName || "New friend",
      "just added you back. You can now chat!",
      { fromUid: userId, fromName: userName, kind: "friend" },
    );
    showAlert("Friends!", `You and ${fromName} are now friends.`, Check);
  }
  async function handleDeclineRequest(fromUid: string) {
    await remove(ref(database, `friendRequests/${userId}/${fromUid}`));
  }
  async function handleRemoveFriend(friendUid: string, friendName: string) {
    confirm(
      "Remove Friend",
      `Remove ${friendName} from your friends list?`,
      async () => {
        await remove(ref(database, `friends/${userId}/${friendUid}`));
        await remove(ref(database, `friends/${friendUid}/${userId}`));
        setFriendLocations((prev) => prev.filter((f) => f.uid !== friendUid));
      },
      "Remove",
      User,
      true,
    );
  }

  // ── Search: recent searches persistence ────────────────────────────────────
  async function addRecentSearch(building: any) {
    const entry = {
      id: building.id,
      name: building.name,
      category: building.category,
      latitude: building.latitude,
      longitude: building.longitude,
      description: building.description,
      icon: building.icon,
    };
    const next = [
      entry,
      ...recentSearches.filter((r) => r.id !== entry.id),
    ].slice(0, 3);
    setRecentSearches(next);
    AsyncStorage.setItem("recentSearches", JSON.stringify(next));
  }

  function removeRecentSearch(id: any) {
    const next = recentSearches.filter((r) => r.id !== id);
    setRecentSearches(next);
    AsyncStorage.setItem("recentSearches", JSON.stringify(next));
  }

  function handleSelectBuilding(b: any) {
    if (!isOnCampus(b.latitude, b.longitude)) {
      setSearch("");
      setSearchFocused(false);
      Keyboard.dismiss();
      showAlert(
        "Not in school",
        `${b.name} is not on the school campus.`,
        MapPin,
      );
      return;
    }
    addRecentSearch(b);
    setSelected(b);
    setSearch("");
    setSearchFocused(false);
    Keyboard.dismiss();
    mapRef.current?.animateToRegion(
      {
        latitude: b.latitude,
        longitude: b.longitude,
        latitudeDelta: 0.005,
        longitudeDelta: 0.005,
      },
      600,
    );
  }

  // ── Google Maps POI tap → behaves like one of our own markers ─────────────
  async function handlePoiClick(e: any) {
    const { coordinate, name, placeId } = e.nativeEvent;
    if (!coordinate) return;
    const cleanName = (name || "Place").replace(/\n/g, " ");

    const poi = {
      id: `poi_${placeId || `${coordinate.latitude},${coordinate.longitude}`}`,
      name: cleanName,
      latitude: coordinate.latitude,
      longitude: coordinate.longitude,
      icon: "📍",
      description: "Place on Google Maps",
      category: "other",
      isGooglePoi: true,
    };

    if (searchFocused) {
      setSearchFocused(false);
      Keyboard.dismiss();
    }
    setSelectedEvent(null);
    setDirections(null);
    setNavigating(false);
    setSelected(poi);

    mapRef.current?.animateToRegion(
      {
        latitude: poi.latitude,
        longitude: poi.longitude,
        latitudeDelta: 0.004,
        longitudeDelta: 0.004,
      },
      500,
    );

    // Optional: enrich the description with a street address
    try {
      const [addr] = await Location.reverseGeocodeAsync(coordinate);
      if (addr) {
        const line = [addr.street, addr.district, addr.city]
          .filter(Boolean)
          .join(", ");
        if (line)
          setSelected((prev: any) =>
            prev?.id === poi.id ? { ...prev, description: line } : prev,
          );
      }
    } catch {}
  }

  // ── Directions actions ─────────────────────────────────────────────────────
  // Guests can browse the map freely. Anything account-based calls this
  // first: if nobody is signed in it asks them to sign in / sign up, and
  // remembers the place they picked so it's routed to after they log in.
  function requireAccount(message: string, dest?: any): boolean {
    if (auth.currentUser) return true;
    confirm(
      "Sign in to continue",
      message,
      () => {
        const d = dest ?? selectedRef.current;
        if (d) setPendingDestination(d);
        // Guests always go to Sign Up (Register).
        router.replace("/register");
      },
      "Sign in",
      User,
      false,
    );
    return false;
  }

  useEffect(() => {
    clearPendingDestination();
  }, []);

  async function handleGetDirections() {
    if (!selected) return;
    if (
      !requireAccount(
        "Create a free account or sign in to get directions and start navigation.",
      )
    )
      return;

    let location = userLocation;

    if (!location) {
      if (!(await ensureLocationReady())) {
        showAlert(
          "Location unavailable",
          "Please enable location services.",
          MapPin,
        );
        return;
      }
      try {
        setLoadingDirs(true);
        const loc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        location = {
          latitude: loc.coords.latitude,
          longitude: loc.coords.longitude,
        };
        setUserLocation(location);
      } catch {
        setLoadingDirs(false);
        showAlert(
          "Location unavailable",
          "Could not get your position. Try again.",
          MapPin,
        );
        return;
      }
    }

    setLoadingDirs(true);
    setDirections(null);
    setActiveStep(0);
    setNavigating(false);
    setRerouting(false);
    setLiveEta("");

    const originOnCampus = isOnCampus(location.latitude, location.longitude);
    const destOnCampus = isOnCampus(selected.latitude, selected.longitude);
    // Use whatever the user picked (Walk or Drive), on or off campus.
    const effectiveMode = travelMode;

    const result = await fetchDirections(
      location.latitude,
      location.longitude,
      selected.latitude,
      selected.longitude,
      effectiveMode,
    );

    setLoadingDirs(false);
    if (!result) {
      showAlert("No route found", "Could not calculate a route.", Route);
      return;
    }

    setDirections(result);
    mapRef.current?.fitToCoordinates(
      [
        location,
        ...result.polylinePoints,
        { latitude: selected.latitude, longitude: selected.longitude },
      ],
      {
        edgePadding: { top: 120, right: 40, bottom: 380, left: 40 },
        animated: true,
      },
    );
  }

  useEffect(() => {
    if (selected && userLocation && auth.currentUser) {
      handleGetDirections();
    }
  }, [travelMode]);

  // When the student's university is known (or changes), open the map on
  // their campus. UNILAG accounts already start there, so nothing moves.
  const lastCampusRef = useRef(myCampus.id);
  useEffect(() => {
    if (lastCampusRef.current === myCampus.id) return;
    lastCampusRef.current = myCampus.id;
    mapRef.current?.animateToRegion(
      {
        latitude: myCampus.centre.latitude,
        longitude: myCampus.centre.longitude,
        latitudeDelta: 0.008,
        longitudeDelta: 0.008,
      },
      600,
    );
  }, [myCampus.id]);

  // "Get Directions" in an event's details: route as soon as it's selected.
  useEffect(() => {
    if (selected && autoRouteRef.current) {
      autoRouteRef.current = false;
      handleGetDirections();
    }
  }, [selected]);

  useEffect(() => {
    AsyncStorage.getItem("travelMode").then((saved) => {
      if (saved === "walking" || saved === "driving") setTravelMode(saved);
    });
  }, []);

  useEffect(() => {
    AsyncStorage.getItem("recentSearches").then((saved) => {
      if (saved) {
        try {
          setRecentSearches(JSON.parse(saved).slice(0, 3));
        } catch {}
      }
    });
  }, []);

  useEffect(() => {
    AsyncStorage.setItem("travelMode", travelMode);
  }, [travelMode]);

  function handleStartNavigation() {
    // iPhone browser: ask for compass access only now, when it's needed.
    requestCompassAccess();
    if (
      userLocation &&
      selected &&
      haversineMetres(
        userLocation.latitude,
        userLocation.longitude,
        selected.latitude,
        selected.longitude,
      ) < 25
    ) {
      const who = String(selected.name || "").trim();
      if (selected.category === "friend") {
        showAlert("You're together", `You're already with ${who}.`, Users);
      } else {
        showAlert("You're here", `You're already at ${who}.`, Flag);
      }
      return;
    }
    speedHistoryRef.current = [];
    rerouteCountRef.current = 0;
    consecutiveOffRouteRef.current = 0;
    lastRerouteTimeRef.current = 0;
    arrivedRef.current = false;
    isReroutingRef.current = false;
    setDistanceToDestination(9999); // ── NEW: reset on start

    setNavigating(true);
    setStepsExpanded(false);
    setDistanceToTurn(null);
    setRemainingM(null);
    setLiveArrival("");
    setActiveStep(0);
    setFollowUser(true);
    lastSpokenStepRef.current = -1;
    arrivalCountRef.current = 0;
    const firstStep = directions?.steps[0] as any;
    if (firstStep) {
      speakInstruction(`Starting navigation. ${firstStep.instruction}`, muted);
    }
    if (userLocation) {
      mapRef.current?.animateCamera(
        {
          center: {
            latitude: userLocation.latitude,
            longitude: userLocation.longitude,
          },
          zoom: 18,
          pitch: 65,
          heading: heading,
        },
        { duration: 800 },
      );
    }
  }

  // Split the route polyline into "already walked" vs "remaining" so the
  // map can shade them differently. This used to run inline in JSX (an
  // O(n) scan over every route point) on every single render of the
  // screen — including renders triggered by unrelated state like friend
  // location updates or event list refreshes — and allocated brand new
  // coordinate arrays each time, which forces react-native-maps to tear
  // down and rebuild the native polyline layer repeatedly. Memoizing it
  // ties the work to the values that actually matter.
  const routeSplit = useMemo(() => {
    if (!directions || !userLocation) {
      return {
        traveled: [] as { latitude: number; longitude: number }[],
        remaining: [] as { latitude: number; longitude: number }[],
      };
    }
    let closestIdx = 0;
    let minDist = Infinity;
    directions.polylinePoints.forEach((pt, i) => {
      const d = haversineMetres(
        userLocation.latitude,
        userLocation.longitude,
        pt.latitude,
        pt.longitude,
      );
      if (d < minDist) {
        minDist = d;
        closestIdx = i;
      }
    });
    return {
      traveled: directions.polylinePoints.slice(0, closestIdx + 1),
      remaining: directions.polylinePoints.slice(closestIdx),
    };
  }, [directions, userLocation]);

  function handleStopNavigation() {
    setNavigating(false);
    setFollowUser(false);
    setDistanceToDestination(9999); // ── NEW: reset on stop
    Speech.stop();
    setLiveEta("");
    mapRef.current?.animateCamera(
      { heading: 0, pitch: 0, zoom: 16 },
      { duration: 600 },
    );
    if (directions && userLocation && selected) {
      mapRef.current?.fitToCoordinates(
        [
          userLocation,
          ...directions.polylinePoints,
          { latitude: selected.latitude, longitude: selected.longitude },
        ],
        {
          edgePadding: { top: 100, right: 40, bottom: 380, left: 40 },
          animated: true,
        },
      );
    }
  }

  async function handleRecenter() {
    const loc = userLocationRef.current ?? userLocation;
    if (!loc) {
      showAlert(
        "Location unavailable",
        "Your location isn't ready yet.",
        MapPin,
      );
      return;
    }
    // Second tap while already following me: switch compass mode on/off.
    if (followUser && !navigating && selected?.id === "__me__") {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const next = !compassMode;
      setCompassMode(next);
      if (next) requestCompassAccess();
      mapRef.current?.animateCamera(
        {
          center: { latitude: loc.latitude, longitude: loc.longitude },
          heading: next ? smoothedHeading : 0,
          pitch: 0,
        },
        { duration: 500 },
      );
      return;
    }
    if (activeTab !== "home") closeTab();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setCompassMode(false);
    setFollowUser(true);
    mapRef.current?.animateCamera(
      {
        center: { latitude: loc.latitude, longitude: loc.longitude },
        zoom: 18,
        heading: 0,
        pitch: 0,
      },
      { duration: 600 },
    );

    // Show "You are here" immediately, then enrich it
    const base = {
      id: "__me__",
      name: "Your location",
      latitude: loc.latitude,
      longitude: loc.longitude,
      icon: "📍",
      description: "Your location",
      category: "me",
    };
    // The card is shown below, once the place name is worked out.

    // Nearest campus building within 120m
    // Name the closest place on the map: "You're at …" when within 40 m,
    // "Close to …" within 300 m, otherwise the nearest campus place and how far.
    // (No street-address lookup — it hung on some phones.)
    let nearest: any = null;
    let nearestDist = Infinity;
    for (const b of visibleBuildings as any[]) {
      if (typeof b?.latitude !== "number" || typeof b?.longitude !== "number")
        continue;
      const d = haversineMetres(
        loc.latitude,
        loc.longitude,
        b.latitude,
        b.longitude,
      );
      if (d < nearestDist) {
        nearestDist = d;
        nearest = b;
      }
    }
    const far =
      nearestDist >= 1000
        ? `${(nearestDist / 1000).toFixed(1)} km`
        : `${Math.round(nearestDist)} m`;
    // GPS can't tell floors apart, and is often off by 10–30 m. So when more
    // than one place is within that range (LT 026 under the Quadrangle, lecture
    // theatres side by side), name them all instead of guessing one.
    const acc = Math.min(Math.max(lastAccuracyRef.current || 25, 15), 60);
    const label = (b: any) => (b?.level ? `${b.name} (${b.level})` : b?.name);
    const around = (visibleBuildings as any[])
      .filter(
        (b) =>
          typeof b?.latitude === "number" && typeof b?.longitude === "number",
      )
      .map((b) => ({
        b,
        d: haversineMetres(
          loc.latitude,
          loc.longitude,
          b.latitude,
          b.longitude,
        ),
      }))
      .filter((x) => x.d <= Math.max(40, acc) && x.d - nearestDist <= acc)
      .sort((a, b) => a.d - b.d);
    const description = !nearest
      ? "Somewhere on the map"
      : around.length >= 2
        ? `You're around ${around
            .slice(0, 2)
            .map((x) => label(x.b))
            .join(" or ")}${
            around.length > 2 ? ` (+${around.length - 2} more)` : ""
          }`
        : nearestDist <= 40
          ? `You're at ${label(nearest)}`
          : nearestDist <= 300
            ? `Close to ${label(nearest)} · ${far} away`
            : `Nearest campus place: ${label(nearest)} · ${far} away`;
    setSelectedEvent(null);
    setSelected({ ...base, description });
  }

  function handleCancelDirections() {
    setDirections(null);
    setNavigating(false);
    setActiveStep(0);
    setRerouting(false);
    setFollowUser(false);
    setDistanceToDestination(9999); // ── NEW: reset on cancel
    Speech.stop();
    setLiveEta("");
  }

  async function handleLogout() {
    confirm(
      "Log out?",
      "You'll need to sign in again to use the app.",
      async () => {
        await signOut(auth);
        router.replace("/login");
      },
      "Log Out",
      LogOut,
      true,
    );
  }

  async function handleShareLocation() {
    if (!userLocation) {
      showAlert(
        "Location unavailable",
        "Your location isn't ready yet.",
        MapPin,
      );
      return;
    }
    const sharerName = userName || "A friend";
    // Always a link to the CampusNav website, so it opens for anyone —
    // in the browser, or straight on the map if they're signed in.
    const site = (
      process.env.EXPO_PUBLIC_SITE_URL || "https://campusnav.com.ng"
    ).replace(/\/$/, "");
    const qs = [
      ["eventLat", String(userLocation.latitude)],
      ["eventLng", String(userLocation.longitude)],
      ["eventName", `${sharerName}'s location`],
      ["eventIcon", "📍"],
      ["eventDesc", "Shared location"],
      ["shared", "1"],
    ]
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
      .join("&");
    const url = `${site}/home?${qs}`;
    const message = `${sharerName} shared their location with you on CampusNav.\n\nOpen it on the map:\n${url}`;
    try {
      if (Platform.OS === "web") {
        const nav: any = typeof navigator !== "undefined" ? navigator : null;
        if (nav?.share) {
          await nav.share({
            title: "My location on CampusNav",
            text: message,
            url,
          });
        } else {
          await nav?.clipboard?.writeText(url);
          showAlert(
            "Link copied",
            "Paste it into WhatsApp or any chat to share your location.",
            MapPin,
          );
        }
      } else {
        await Share.share({ message, title: "Share My Location" });
      }
    } catch {
      // Closing the share sheet without sharing is not an error.
    }
  }

  // Community/admin locations with duplicates removed: a place whose name
  // matches a built-in place, or one already listed, within 300 m is the
  // same place added twice, so it's shown only once.
  const uniqueCommunity = useMemo(() => {
    const key = (n: string) =>
      (n || "")
        .toLowerCase()
        .replace(/lecture\s*theat(re|er)/g, "lt")
        .replace(/[^a-z0-9]/g, "");
    const kept: { k: string; latitude: number; longitude: number }[] =
      BUILDINGS.map((b) => ({
        k: key(b.name),
        latitude: b.latitude,
        longitude: b.longitude,
      }));
    const out: any[] = [];
    for (const loc of communityLocations) {
      if (!loc?.name || !loc.latitude || !loc.longitude) continue;
      const k = key(loc.name);
      const dup = kept.some(
        (p) =>
          p.k === k &&
          haversineMetres(
            p.latitude,
            p.longitude,
            loc.latitude,
            loc.longitude,
          ) < 300,
      );
      if (dup) continue;
      kept.push({ k, latitude: loc.latitude, longitude: loc.longitude });
      out.push(loc);
    }
    return out;
  }, [BUILDINGS, communityLocations]);

  const eventOccupiedCoords = useMemo(
    () =>
      new Set(
        events
          .filter((ev) => ev.latitude && ev.longitude)
          .map(
            (ev) => `${ev.latitude?.toFixed(4)},${ev.longitude?.toFixed(4)}`,
          ),
      ),
    [events],
  );

  const visibleBuildings = useMemo(() => {
    const build = (gate: boolean) => [
      ...BUILDINGS,
      ...uniqueCommunity.map((loc) => ({
        id: loc.id,
        name: loc.name,
        latitude: loc.latitude,
        longitude: loc.longitude,
        icon: loc.icon || "📍",
        description: (loc as any).level
          ? `${(loc as any).level} · ${loc.description || "Community location"}`
          : loc.description || "Community location",
        category: loc.category || "other",
        level: (loc as any).level || null,
      })),
    ]
      .filter((b) => {
        const coordKey = `${b.latitude?.toFixed(4)},${b.longitude?.toFixed(4)}`;
        if (eventOccupiedCoords.has(coordKey)) return false;
        const matchesCategory =
          search.length > 0 || filterCat === "all" || b.category === filterCat;
        const matchesSearch =
          b.name.toLowerCase().includes(search.toLowerCase()) ||
          b.description.toLowerCase().includes(search.toLowerCase()) ||
          b.category.toLowerCase().includes(search.toLowerCase());
        if (!matchesCategory || !matchesSearch) return false;

        // Proximity gate — only for the default browse state (no search,
        // no category chip selected). A chip tap or a search term is an
        // explicit request to see a full set, so it skips this cutoff.
        const isDefaultView = search.length === 0 && filterCat === "all";
        if (gate && isDefaultView) {
          // Off campus (e.g. at home, or looking at another school), the
          // user's own spot would hide every pin, so use the campus centre.
          const center =
            userLocation &&
            isOnCampus(userLocation.latitude, userLocation.longitude)
              ? userLocation
              : myCampus.centre;
          const distFromCenter = haversineMetres(
            center.latitude,
            center.longitude,
            b.latitude,
            b.longitude,
          );
          if (distFromCenter > DEFAULT_VISIBILITY_RADIUS_M) return false;
        }

        return true;
      })
      .sort((a, b) => {
        if (!userLocation) return 0;
        return (
          haversineMetres(
            userLocation.latitude,
            userLocation.longitude,
            a.latitude,
            a.longitude,
          ) -
          haversineMetres(
            userLocation.latitude,
            userLocation.longitude,
            b.latitude,
            b.longitude,
          )
        );
      });
    // Few places near the centre (a big campus, or one whose buildings are
    // away from its middle)? Show them all rather than an empty map.
    const near = build(true);
    return near.length >= 5 ? near : build(false);
  }, [
    BUILDINGS,
    uniqueCommunity,
    eventOccupiedCoords,
    search,
    filterCat,
    userLocation,
    myCampus,
  ]);

  // Searched for a place that isn't on the map yet? Ask the student to add it.
  const notMappedYet = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q.length < 3) return [];
    const onMap = new Set(
      visibleBuildings.map((b) => b.name.trim().toLowerCase()),
    );
    return (campusConfigs[myUni.id]?.unplaced || [])
      .filter(
        (n) =>
          n.toLowerCase().includes(q) && !onMap.has(n.trim().toLowerCase()),
      )
      .slice(0, 3);
  }, [search, visibleBuildings, campusConfigs, myUni.id]);

  const matchingEvents = useMemo(() => {
    if (search.length === 0) return [];
    const q = search.toLowerCase();
    return events.filter(
      (ev) =>
        ev.name?.toLowerCase().includes(q) ||
        ev.locationName?.toLowerCase().includes(q) ||
        ev.description?.toLowerCase().includes(q),
    );
  }, [events, search]);

  // Independent of search/category filters — always "closest 5", used only
  // in the focused-empty search state.
  const nearbyPlaces = useMemo(() => {
    if (!userLocation) return [];
    return [...BUILDINGS]
      .sort(
        (a, b) =>
          haversineMetres(
            userLocation.latitude,
            userLocation.longitude,
            a.latitude,
            a.longitude,
          ) -
          haversineMetres(
            userLocation.latitude,
            userLocation.longitude,
            b.latitude,
            b.longitude,
          ),
      )
      .slice(0, 5);
  }, [userLocation, BUILDINGS]);

  // ── Google Maps style top instruction banner ───────────────────────────────
  function renderNavBanner() {
    if (!navigating || !directions) return null;
    const step = directions.steps[activeStep] as any;
    if (!step) return null;
    const nextStep = directions.steps[activeStep + 1] as any;
    const { main, hint } = splitInstruction(step.instruction);
    const distLabel =
      distanceToTurn != null
        ? formatTurnDistance(distanceToTurn)
        : step.distance;

    return (
      <View style={styles.navBannerContainer} pointerEvents="box-none">
        <Animated.View
          pointerEvents="none"
          style={[
            styles.reroutingOverlay,
            {
              opacity: reroutingAnim,
              transform: [
                {
                  translateY: reroutingAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [-16, 0],
                  }),
                },
              ],
            },
          ]}
        >
          <ActivityIndicator color="#fff" size="small" />
          <Text style={styles.reroutingOverlayText}> Rerouting…</Text>
        </Animated.View>

        <View style={styles.navBannerCard}>
          <View
            style={[
              styles.navArrowBox,
              { width: 64, height: 64, borderRadius: 16 },
            ]}
          >
            <ManeuverIcon
              maneuver={step.maneuver}
              instruction={step.instruction}
              size={38}
              color="#fff"
            />
          </View>
          <View style={styles.navInstructionBox}>
            <Text style={styles.navDistBig}>{distLabel}</Text>
            <Text style={styles.navInstructionText} numberOfLines={2}>
              {main}
            </Text>
            {hint && /^destination/i.test(hint) ? (
              <Text style={styles.navHint} numberOfLines={1}>
                {hint}
              </Text>
            ) : null}
          </View>
        </View>

        {nextStep && (
          <View style={styles.navNextStrip}>
            <Text style={styles.navNextLabel}>Then </Text>
            <ManeuverIcon
              maneuver={nextStep.maneuver}
              instruction={nextStep.instruction}
              size={16}
              color="#fff"
            />
            <Text
              style={[styles.navNextText, { marginLeft: 8 }]}
              numberOfLines={1}
            >
              {stripHtml(nextStep.instruction)}
            </Text>
            <Text style={styles.navNextDist}>{nextStep.distance}</Text>
          </View>
        )}

        <View style={styles.navFabRow} pointerEvents="box-none">
          <TouchableOpacity
            style={styles.navFab}
            activeOpacity={0.85}
            onPress={() => setMuted((v) => !v)}
          >
            {muted ? (
              <VolumeX size={20} color="#888" strokeWidth={2.4} />
            ) : (
              <Volume2 size={20} color="#1A73E8" strokeWidth={2.4} />
            )}
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.navFab}
            activeOpacity={0.85}
            onPress={() => setArMode(true)}
          >
            <Camera size={20} color="#1A73E8" strokeWidth={2.4} />
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  function renderNavBannerOld() {
    if (!navigating || !directions) return null;
    const step = directions.steps[activeStep] as any;
    if (!step) return null;
    const nextStep = directions.steps[activeStep + 1] as any;
    const arrow = getDirectionLabel(step.maneuver);

    return (
      <View style={styles.navBannerContainer}>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.reroutingOverlay,
            {
              opacity: reroutingAnim,
              transform: [
                {
                  translateY: reroutingAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [-16, 0],
                  }),
                },
              ],
            },
          ]}
        >
          <ActivityIndicator color="#fff" size="small" />
          <Text style={styles.reroutingOverlayText}> Rerouting…</Text>
        </Animated.View>
        <View style={styles.navBannerCard}>
          <View style={styles.navArrowBox}>
            <Text style={styles.navArrowText}>{arrow}</Text>
          </View>
          <View style={styles.navInstructionBox}>
            <Text style={styles.navInstructionText} numberOfLines={2}>
              {stripHtml(step.instruction)}
            </Text>
            <Text style={styles.navInstructionDist}>In {step.distance}</Text>
          </View>
          <TouchableOpacity
            style={styles.muteBtn}
            onPress={() => setMuted((v) => !v)}
          >
            {muted ? (
              <VolumeX size={13} color="#fff" strokeWidth={2.4} />
            ) : (
              <Volume2 size={13} color="#fff" strokeWidth={2.4} />
            )}
            <Text style={styles.arBtnText}>{muted ? "Muted" : "Sound"}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.arBtn}
            onPress={() => setArMode(true)}
          >
            <Camera size={13} color="#fff" strokeWidth={2.4} />
            <Text style={styles.arBtnText}>AR</Text>
          </TouchableOpacity>
        </View>
        {nextStep && (
          <View style={styles.navNextStrip}>
            <Text style={styles.navNextLabel}>Then </Text>
            <Text style={styles.navNextArrow}>
              {getDirectionLabel(nextStep.maneuver)}
            </Text>
            <Text style={styles.navNextText} numberOfLines={1}>
              {stripHtml(nextStep.instruction)}
            </Text>
            <Text style={styles.navNextDist}>{nextStep.distance}</Text>
          </View>
        )}
      </View>
    );
  }

  // ── ETA bar ────────────────────────────────────────────────────────────────
  function renderNavEtaBar() {
    if (!navigating || !directions) return null;
    const distLabel =
      remainingM != null
        ? formatRemaining(remainingM)
        : directions.totalDistance;

    return (
      <View style={styles.nbBar}>
        <TouchableOpacity
          activeOpacity={0.8}
          style={{ alignSelf: "center", paddingVertical: 4 }}
          onPress={() => setStepsExpanded((v) => !v)}
        >
          <View style={styles.nbHandle} />
        </TouchableOpacity>

        {stepsExpanded && (
          <View style={styles.nbSteps}>{renderDirectionsPanel()}</View>
        )}

        <View style={styles.nbRow}>
          <TouchableOpacity
            style={styles.nbEnd}
            activeOpacity={0.85}
            onPress={handleStopNavigation}
          >
            <X size={22} color="#fff" strokeWidth={2.8} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.nbCenter}
            activeOpacity={0.8}
            onPress={() => setStepsExpanded((v) => !v)}
          >
            <Text style={styles.nbMain}>
              {liveEta || directions.totalDuration}
            </Text>
            <Text style={styles.nbSub}>
              {distLabel}
              {liveArrival ? ` · ${liveArrival}` : ""}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.nbToggle}
            activeOpacity={0.85}
            onPress={() => setStepsExpanded((v) => !v)}
          >
            {stepsExpanded ? (
              <ChevronDown size={22} color="#444" strokeWidth={2.6} />
            ) : (
              <ChevronUp size={22} color="#444" strokeWidth={2.6} />
            )}
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  function renderNavEtaBarOld() {
    if (!navigating || !directions) return null;

    const avgSpeed =
      speedHistoryRef.current.length > 0
        ? speedHistoryRef.current.reduce((a, b) => a + b, 0) /
          speedHistoryRef.current.length
        : 0;
    const speedKmh = Math.round(avgSpeed * 3.6);
    const speedLabel = speedKmh > 1 ? `${speedKmh} km/h` : "–";

    const distanceNum = parseFloat(directions.totalDistance);
    const stepsLabel = !isNaN(distanceNum)
      ? `~${Math.round((distanceNum * 1000) / 0.762)} steps`
      : "steps";

    return (
      <View style={styles.etaBar}>
        <View style={styles.etaItem}>
          <Text style={styles.etaValue}>
            {liveEta || directions.totalDuration}
          </Text>
          <Text style={styles.etaLabel}>ETA</Text>
        </View>
        <View style={styles.etaDivider} />
        <View style={styles.etaItem}>
          <Text style={styles.etaValue}>{directions.totalDistance}</Text>
          <Text style={styles.etaLabel}>
            {travelMode === "walking" ? stepsLabel : "Distance"}
          </Text>
        </View>
        <View style={styles.etaDivider} />
        <View style={styles.etaItem}>
          <Text style={styles.etaValue}>{speedLabel}</Text>
          <Text style={styles.etaLabel}>Speed</Text>
        </View>
        <View style={styles.etaDivider} />
        <View style={styles.etaItem}>
          {travelMode === "walking" ? (
            <Footprints size={18} color="#222" strokeWidth={2.2} />
          ) : (
            <Car size={18} color="#222" strokeWidth={2.2} />
          )}
          <Text style={styles.etaLabel}>{travelMode}</Text>
        </View>
        <TouchableOpacity
          style={styles.etaEndBtn}
          onPress={handleStopNavigation}
        >
          <Text style={styles.etaEndText}>End</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // ── Directions panel ───────────────────────────────────────────────────────
  function renderDirectionsPanel() {
    if (loadingDirs)
      return (
        <View style={styles.loadingRow}>
          <ActivityIndicator color="#1a5c38" size="large" />
          <View style={{ marginLeft: 14 }}>
            <Text style={styles.loadingTitle}>Calculating route…</Text>
            <Text style={styles.loadingSubtitle}>to {selected?.name}</Text>
          </View>
        </View>
      );
    if (!directions) return null;

    const mins = parseDurationMins(directions.totalDuration);

    return (
      <>
        {!navigating && (
          <>
            <View style={styles.dirSummaryRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.dirDurationNew}>
                  {liveEta || directions.totalDuration}
                </Text>
                <Text style={styles.dirMeta}>
                  {directions.totalDistance} ·{" "}
                  {travelMode === "walking" ? "Walking" : "Driving"}
                  {mins ? ` · Arrive ${arrivalFromNow(mins)}` : ""}
                </Text>
                {selected?.name ? (
                  <Text style={styles.dirDest} numberOfLines={1}>
                    to {selected.name}
                  </Text>
                ) : null}
              </View>
              <View style={styles.dirActions}>
                <TouchableOpacity
                  style={styles.startNavBtn}
                  onPress={handleStartNavigation}
                >
                  <Play size={14} color="#fff" strokeWidth={2.4} fill="#fff" />
                  <Text style={styles.startNavBtnText}>Start</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.cancelBtn}
                  onPress={handleCancelDirections}
                >
                  <X size={16} color="#555" strokeWidth={2.4} />
                </TouchableOpacity>
              </View>
            </View>
            <View style={styles.modeRow}>
              <TouchableOpacity
                style={[
                  styles.modeBtn,
                  travelMode === "walking" && styles.modeBtnActive,
                ]}
                onPress={() => setTravelMode("walking")}
              >
                <Footprints
                  size={16}
                  color={travelMode === "walking" ? "#1A73E8" : "#555"}
                  strokeWidth={2.2}
                />
                <Text
                  style={[
                    styles.modeBtnText,
                    travelMode === "walking" && styles.modeBtnTextActive,
                  ]}
                >
                  Walk
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.modeBtn,
                  travelMode === "driving" && styles.modeBtnActive,
                ]}
                onPress={() => setTravelMode("driving")}
              >
                <Car
                  size={16}
                  color={travelMode === "driving" ? "#1A73E8" : "#555"}
                  strokeWidth={2.2}
                />
                <Text
                  style={[
                    styles.modeBtnText,
                    travelMode === "driving" && styles.modeBtnTextActive,
                  ]}
                >
                  Drive
                </Text>
              </TouchableOpacity>
            </View>
          </>
        )}
        <ScrollView
          ref={stepsScrollRef}
          style={styles.stepsList}
          showsVerticalScrollIndicator={false}
        >
          {(directions.steps as any[]).map((step, i) => {
            const isDone = navigating && i < activeStep;
            const isActive = navigating && i === activeStep;
            const { main, hint } = splitInstruction(step.instruction);
            return (
              <View
                key={i}
                style={[
                  styles.stepRow,
                  isActive && styles.stepRowActive,
                  isDone && styles.stepRowDone,
                ]}
              >
                <View
                  style={[
                    styles.stepBullet,
                    isActive && styles.stepBulletActive,
                    isDone && styles.stepBulletDone,
                  ]}
                >
                  {isDone ? (
                    <Check size={18} color="#fff" strokeWidth={3} />
                  ) : (
                    <ManeuverIcon
                      maneuver={step.maneuver}
                      instruction={step.instruction}
                      size={18}
                      color={isActive ? "#fff" : "#444"}
                    />
                  )}
                </View>
                <View style={styles.stepBody}>
                  <Text
                    style={[
                      styles.stepInstruction,
                      isActive && styles.stepInstructionActive,
                      isDone && styles.stepInstructionDone,
                    ]}
                  >
                    {main}
                  </Text>
                  {hint ? (
                    <Text style={styles.stepHint} numberOfLines={1}>
                      {hint}
                    </Text>
                  ) : null}
                  <Text style={styles.stepMeta}>{step.distance}</Text>
                </View>
                {isActive && <View style={styles.stepActivePip} />}
              </View>
            );
          })}
        </ScrollView>
      </>
    );
  }

  function renderDirectionsPanelOld() {
    if (loadingDirs)
      return (
        <View style={styles.loadingRow}>
          <ActivityIndicator color="#1a5c38" size="large" />
          <View style={{ marginLeft: 14 }}>
            <Text style={styles.loadingTitle}>Calculating route…</Text>
            <Text style={styles.loadingSubtitle}>to {selected?.name}</Text>
          </View>
        </View>
      );
    if (!directions) return null;

    return (
      <>
        {!navigating && (
          <>
            <View style={styles.dirSummaryRow}>
              <View>
                <Text style={styles.dirDuration}>
                  {liveEta || directions.totalDuration}
                </Text>
                <Text style={styles.dirDistMode}>
                  {directions.totalDistance} · {travelMode}
                </Text>
              </View>
              <View style={styles.dirActions}>
                <TouchableOpacity
                  style={styles.startNavBtn}
                  onPress={handleStartNavigation}
                >
                  <Play size={14} color="#fff" strokeWidth={2.4} fill="#fff" />
                  <Text style={styles.startNavBtnText}>Start</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.cancelBtn}
                  onPress={handleCancelDirections}
                >
                  <X size={16} color="#555" strokeWidth={2.4} />
                </TouchableOpacity>
              </View>
            </View>
            <View style={styles.modeRow}>
              <TouchableOpacity
                style={[
                  styles.modeBtn,
                  travelMode === "walking" && styles.modeBtnActive,
                ]}
                onPress={() => setTravelMode("walking")}
              >
                <Footprints
                  size={16}
                  color={travelMode === "walking" ? "#1A73E8" : "#555"}
                  strokeWidth={2.2}
                />
                <Text
                  style={[
                    styles.modeBtnText,
                    travelMode === "walking" && styles.modeBtnTextActive,
                  ]}
                >
                  Walk
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.modeBtn,
                  travelMode === "driving" && styles.modeBtnActive,
                ]}
                onPress={() => setTravelMode("driving")}
              >
                <Car
                  size={16}
                  color={travelMode === "driving" ? "#1A73E8" : "#555"}
                  strokeWidth={2.2}
                />
                <Text
                  style={[
                    styles.modeBtnText,
                    travelMode === "driving" && styles.modeBtnTextActive,
                  ]}
                >
                  Drive
                </Text>
              </TouchableOpacity>
            </View>
          </>
        )}
        <ScrollView
          ref={stepsScrollRef}
          style={styles.stepsList}
          showsVerticalScrollIndicator={false}
        >
          {(directions.steps as any[]).map((step, i) => {
            const isDone = navigating && i < activeStep;
            const isActive = navigating && i === activeStep;
            return (
              <View
                key={i}
                style={[
                  styles.stepRow,
                  isActive && styles.stepRowActive,
                  isDone && styles.stepRowDone,
                ]}
              >
                <View
                  style={[
                    styles.stepBullet,
                    isActive && styles.stepBulletActive,
                    isDone && styles.stepBulletDone,
                  ]}
                >
                  <Text
                    style={[
                      styles.stepBulletText,
                      (isActive || isDone) && styles.stepBulletTextLight,
                    ]}
                  >
                    {getDirectionLabel(step.maneuver)}
                  </Text>
                </View>
                <View style={styles.stepBody}>
                  <Text
                    style={[
                      styles.stepInstruction,
                      isActive && styles.stepInstructionActive,
                      isDone && styles.stepInstructionDone,
                    ]}
                  >
                    {stripHtml(step.instruction)}
                  </Text>
                  <Text style={styles.stepMeta}>{step.distance}</Text>
                </View>
                {isActive && <View style={styles.stepActivePip} />}
              </View>
            );
          })}
        </ScrollView>
      </>
    );
  }

  // ── Friends tab ────────────────────────────────────────────────────────────
  function renderSheetHandle() {
    return (
      <View {...sheetPan.panHandlers} style={styles.fHandleZone}>
        <View style={styles.fHandle} />
      </View>
    );
  }

  function formatLastSeen(ts?: number) {
    if (!ts) return "Location hidden";
    const mins = Math.max(1, Math.round((Date.now() - ts) / 60000));
    if (mins < 60) return `Last seen ${mins}m ago`;
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return `Last seen ${hrs}h ago`;
    return `Last seen ${Math.round(hrs / 24)}d ago`;
  }

  // Names the place a friend is at: "At Senate Building" when within 40 m of a
  // place on the map, "Near Senate Building" for the closest place within
  // 300 m, otherwise nothing.
  function friendPlaceLabel(lat: number, lng: number): string | null {
    let best: any = null;
    let bestDist = Infinity;
    for (const p of visibleBuildings as any[]) {
      if (typeof p?.latitude !== "number" || typeof p?.longitude !== "number")
        continue;
      const d = haversineMetres(lat, lng, p.latitude, p.longitude);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    if (!best || bestDist > 300) return null;
    return bestDist <= 40 ? `At ${best.name}` : `Near ${best.name}`;
  }

  // Opens the phone's share sheet (WhatsApp, Instagram, X, SMS…) with a link to
  // sign up. On a computer without a share sheet, the invite is copied.
  // Full-screen friend search (keeps the keyboard from hiding the box).
  function closeFriendSearch() {
    Keyboard.dismiss();
    setFriendSearchOpen(false);
    setFriendUsername("");
    setUserSuggestions([]);
  }

  async function handleInviteFriends() {
    const site = (
      process.env.EXPO_PUBLIC_SITE_URL || "https://campusnav.com.ng"
    ).replace(/\/$/, "");
    const url = `${site}/register`;
    const first = (userName || "").split(" ")[0];
    const text = `${first ? `${first} invited you to` : "Join me on"} CampusNav — find any place on campus, get directions, see where your friends are and chat.`;
    try {
      if (Platform.OS === "web") {
        const nav: any = typeof navigator !== "undefined" ? navigator : null;
        if (nav?.share) {
          await nav.share({ title: "Join me on CampusNav", text, url });
        } else {
          await nav?.clipboard?.writeText(`${text} Sign up here: ${url}`);
          showAlert(
            "Invite copied",
            "Paste it into WhatsApp, Instagram, X or any chat.",
            UserPlus,
          );
        }
      } else {
        await Share.share({
          title: "Join me on CampusNav",
          message: `${text}\n\nSign up here: ${url}`,
        });
      }
    } catch {
      // Closing the share sheet without sharing is not an error.
    }
  }

  function renderFriendsTab() {
    const now = Date.now();
    const enriched: any[] = friends.map((f: any) => {
      const loc = friendLocations.find((fl) => fl.uid === f.uid);
      const online = !!loc && now - (loc.updatedAt || 0) < 5 * 60 * 1000;
      const dist =
        loc && userLocation
          ? haversineMetres(
              userLocation.latitude,
              userLocation.longitude,
              loc.latitude,
              loc.longitude,
            )
          : null;
      const place = loc ? friendPlaceLabel(loc.latitude, loc.longitude) : null;
      return { ...f, loc, online, dist, place };
    });
    const onlineList = enriched.filter((f) => f.online);
    const nearbyList = onlineList
      .filter((f) => f.dist !== null && f.dist <= 800)
      .sort((a, b) => a.dist - b.dist);
    const source =
      friendsFilter === "nearby"
        ? nearbyList
        : friendsFilter === "online"
          ? onlineList
          : enriched;
    const list = [...source].sort((a, b) => {
      if (a.online !== b.online) return a.online ? -1 : 1;
      return (a.dist ?? 1e9) - (b.dist ?? 1e9);
    });
    const allowedCount = friends.filter((f: any) => shareAllow[f.uid]).length;

    function avatar(uid: string, name: string, size: number) {
      const photo = friendPhotos[uid];
      return photo ? (
        <Image
          source={{ uri: `data:image/jpeg;base64,${photo}` }}
          style={{ width: size, height: size, borderRadius: size / 2 }}
        />
      ) : (
        <View
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: "#1a5c38",
            justifyContent: "center",
            alignItems: "center",
          }}
        >
          <Text
            style={{ color: "#fff", fontWeight: "700", fontSize: size * 0.4 }}
          >
            {(name || "?")[0].toUpperCase()}
          </Text>
        </View>
      );
    }

    async function locateFriend(f: any) {
      const loc = f.loc;
      if (!loc) return;
      // Off campus: still show where they are, just without a walking route.
      if (!isOnCampus(loc.latitude, loc.longitude)) {
        setSelected({
          name: f.name,
          latitude: loc.latitude,
          longitude: loc.longitude,
          icon: "👤",
          description: `${f.name} is not in school right now`,
          category: "friend",
        });
        setDirections(null);
        setNavigating(false);
        setFriendsExpanded(false);
        setActiveTab("home");
        mapRef.current?.animateToRegion(
          {
            latitude: loc.latitude,
            longitude: loc.longitude,
            latitudeDelta: 0.02,
            longitudeDelta: 0.02,
          },
          800,
        );
        return;
      }
      const dest = {
        name: f.name,
        latitude: loc.latitude,
        longitude: loc.longitude,
        icon: "👤",
        description: "Friend's live location",
        category: "friend",
      };
      setSelected(dest);
      setDirections(null);
      setActiveStep(0);
      setNavigating(false);
      setFriendsExpanded(false);
      setActiveTab("home");

      const location = userLocationRef.current;
      if (!location) {
        mapRef.current?.animateToRegion(
          {
            latitude: loc.latitude,
            longitude: loc.longitude,
            latitudeDelta: 0.005,
            longitudeDelta: 0.005,
          },
          800,
        );
        return;
      }
      setLoadingDirs(true);
      const result = await fetchDirections(
        location.latitude,
        location.longitude,
        loc.latitude,
        loc.longitude,
        travelMode,
      );
      setLoadingDirs(false);
      if (!result) {
        showAlert(
          "No route found",
          "Could not calculate a route to your friend.",
          Route,
        );
        return;
      }
      setDirections(result);
      mapRef.current?.fitToCoordinates(
        [
          location,
          ...result.polylinePoints,
          { latitude: loc.latitude, longitude: loc.longitude },
        ],
        {
          edgePadding: { top: 120, right: 40, bottom: 380, left: 40 },
          animated: true,
        },
      );
    }

    const tabs = [
      { key: "all", label: "All", count: enriched.length },
      { key: "nearby", label: "Nearby", count: nearbyList.length },
      { key: "online", label: "Online", count: onlineList.length },
    ] as const;

    return (
      <View>
        {/* drag handle: swipe up = full screen, down = half */}
        <View {...sheetPan.panHandlers} style={styles.fHandleZone}>
          <View style={styles.fHandle} />
        </View>

        <View {...sheetPan.panHandlers} style={styles.fHeaderRow}>
          <View style={styles.fHeaderIcon}>
            <Users size={20} color="#fff" strokeWidth={2.4} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.fTitle}>Friends</Text>
            <Text style={styles.fSubtitle}>
              See who's around, stay connected.
            </Text>
          </View>
          <View style={{ alignItems: "center" }}>
            <Switch
              value={sharingLocation}
              onValueChange={handleSharingToggle}
              trackColor={{ false: "#ddd", true: "#4a8c63" }}
              thumbColor={sharingLocation ? "#1a5c38" : "#aaa"}
              style={{ transform: [{ scale: 0.85 }] }}
            />
            <Text style={styles.fShareLabel}>
              {sharingLocation ? "Sharing" : "Hidden"}
            </Text>
            {sharingLocation && shareStatus ? (
              <Text
                style={{
                  fontSize: 9,
                  color: "#c0392b",
                  maxWidth: 110,
                  textAlign: "center",
                }}
              >
                {shareStatus}
              </Text>
            ) : null}
          </View>
        </View>

        {/* Who can see my location: all friends or only chosen ones. */}
        {sharingLocation ? (
          <TouchableOpacity
            style={styles.fWhoRow}
            activeOpacity={0.8}
            onPress={() => setShareWhoOpen(true)}
          >
            <MapPin size={15} color="#1a5c38" strokeWidth={2.4} />
            <Text style={styles.fWhoText} numberOfLines={1}>
              {shareMode === "all"
                ? "Visible to all friends"
                : `Visible to ${allowedCount} chosen friend${allowedCount === 1 ? "" : "s"}`}
            </Text>
            <Text style={styles.fWhoChange}>Change</Text>
          </TouchableOpacity>
        ) : null}

        <Modal
          visible={shareWhoOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setShareWhoOpen(false)}
        >
          <View style={styles.fWhoBackdrop}>
            <View style={styles.fWhoSheet}>
              <View style={styles.fWhoHead}>
                <Text style={styles.fWhoTitle}>Who can see my location</Text>
                <TouchableOpacity
                  onPress={() => setShareWhoOpen(false)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <X size={20} color="#555" strokeWidth={2.4} />
                </TouchableOpacity>
              </View>

              {(
                [
                  ["all", "All my friends"],
                  ["selected", "Only friends I choose"],
                ] as const
              ).map(([mode, label]) => (
                <TouchableOpacity
                  key={mode}
                  style={[
                    styles.fWhoOption,
                    shareMode === mode && styles.fWhoOptionOn,
                  ]}
                  activeOpacity={0.8}
                  onPress={() => changeShareMode(mode)}
                >
                  <View
                    style={[
                      styles.fWhoRadio,
                      shareMode === mode && styles.fWhoRadioOn,
                    ]}
                  >
                    {shareMode === mode ? (
                      <Check size={12} color="#fff" strokeWidth={3.2} />
                    ) : null}
                  </View>
                  <Text style={styles.fWhoOptionText}>{label}</Text>
                </TouchableOpacity>
              ))}

              {shareMode === "selected" ? (
                <>
                  <Text style={styles.fWhoHint}>
                    Only the friends you switch on can see you on the map.
                  </Text>
                  <ScrollView style={{ maxHeight: 320 }}>
                    {friends.length === 0 ? (
                      <Text style={styles.emptyText}>No friends yet.</Text>
                    ) : (
                      friends.map((f: any) => (
                        <View key={`who-${f.uid}`} style={styles.fWhoFriend}>
                          {avatar(f.uid, f.name, 36)}
                          <Text style={styles.fWhoFriendName} numberOfLines={1}>
                            {f.name}
                          </Text>
                          <Switch
                            value={!!shareAllow[f.uid]}
                            onValueChange={(v) => toggleShareFriend(f.uid, v)}
                            trackColor={{ false: "#ddd", true: "#4a8c63" }}
                            thumbColor={shareAllow[f.uid] ? "#1a5c38" : "#aaa"}
                          />
                        </View>
                      ))
                    )}
                  </ScrollView>
                </>
              ) : null}

              <TouchableOpacity
                style={styles.fWhoDone}
                onPress={() => setShareWhoOpen(false)}
              >
                <Text style={styles.fWhoDoneText}>Done</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        <TouchableOpacity
          style={styles.fFindBox}
          activeOpacity={0.8}
          onPress={() => setFriendSearchOpen(true)}
        >
          <Search size={16} color="#64748B" strokeWidth={2.2} />
          <Text style={[styles.fFindInput, { color: "#999" }]}>
            Find friends by name or username…
          </Text>
        </TouchableOpacity>

        <Modal
          visible={friendSearchOpen}
          animationType="slide"
          onRequestClose={closeFriendSearch}
        >
          <View style={styles.fsWrap}>
            <View style={styles.fsHeader}>
              <TouchableOpacity
                onPress={closeFriendSearch}
                style={styles.fsBack}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <X size={20} color="#1a5c38" strokeWidth={2.6} />
              </TouchableOpacity>
              <View style={[styles.fFindBox, styles.fsInputBox]}>
                <Search size={16} color="#64748B" strokeWidth={2.2} />
                <TextInput
                  style={styles.fFindInput}
                  placeholder="Find friends by name or username…"
                  placeholderTextColor="#999"
                  value={friendUsername}
                  onChangeText={handleUsernameChange}
                  autoFocus
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="search"
                />
                {friendUsername.length > 0 && (
                  <TouchableOpacity
                    onPress={() => {
                      setFriendUsername("");
                      setUserSuggestions([]);
                    }}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <X size={16} color="#999" strokeWidth={2.4} />
                  </TouchableOpacity>
                )}
              </View>
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              contentContainerStyle={styles.fsContent}
            >
              {friendUsername.length < 2 && (
                <Text style={styles.fsHint}>
                  Type at least 2 letters of a name or username.
                </Text>
              )}
              {userSuggestions.length > 0 && (
                <View style={styles.suggestionsBox}>
                  {userSuggestions.map((s) => (
                    <TouchableOpacity
                      key={s.uid}
                      style={styles.suggestionRow}
                      onPress={() =>
                        handleSendRequest(s.uid, s.displayName, s.username)
                      }
                      disabled={addingFriend}
                    >
                      <View style={{ marginRight: 10 }}>
                        {avatar(s.uid, s.displayName, 36)}
                      </View>
                      <View style={styles.suggestionInfo}>
                        <Text style={styles.suggestionName}>
                          {s.displayName}
                        </Text>
                        {s.username ? (
                          <Text style={styles.suggestionSub}>
                            @{s.username}
                          </Text>
                        ) : null}
                      </View>
                      <View style={styles.sendRequestBtn}>
                        {addingFriend ? (
                          <ActivityIndicator color="#fff" size="small" />
                        ) : (
                          <Text style={styles.sendRequestText}>Add +</Text>
                        )}
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
              {friendUsername.length >= 2 && userSuggestions.length === 0 && (
                <View style={styles.fNoResults}>
                  <Text style={styles.fNoResultsText}>
                    No one called &quot;{friendUsername}&quot; on CampusNav yet.
                  </Text>
                  <TouchableOpacity
                    style={styles.fNoResultsBtn}
                    onPress={handleInviteFriends}
                    activeOpacity={0.85}
                  >
                    <UserPlus size={15} color="#fff" strokeWidth={2.4} />
                    <Text style={styles.fNoResultsBtnText}>
                      Invite them to CampusNav
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
              {friendUsername.length < 2 || userSuggestions.length > 0 ? (
                <TouchableOpacity
                  style={[styles.fInviteBtn, { marginTop: 8 }]}
                  onPress={handleInviteFriends}
                  activeOpacity={0.85}
                >
                  <View style={styles.fInviteIcon}>
                    <UserPlus size={16} color="#fff" strokeWidth={2.4} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fInviteTitle}>
                      Friend not on CampusNav?
                    </Text>
                    <Text style={styles.fInviteSub}>
                      Invite them on WhatsApp, Instagram, X and more
                    </Text>
                  </View>
                  <ChevronRight size={18} color="#1a5c38" strokeWidth={2.4} />
                </TouchableOpacity>
              ) : null}
            </ScrollView>
          </View>
        </Modal>

        {/* Invite friends who aren't on CampusNav yet */}
        <TouchableOpacity
          style={styles.fInviteBtn}
          onPress={handleInviteFriends}
          activeOpacity={0.85}
        >
          <View style={styles.fInviteIcon}>
            <UserPlus size={16} color="#fff" strokeWidth={2.4} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.fInviteTitle}>Invite friends to CampusNav</Text>
            <Text style={styles.fInviteSub}>
              Share a link on WhatsApp, Instagram, X and more
            </Text>
          </View>
          <ChevronRight size={18} color="#1a5c38" strokeWidth={2.4} />
        </TouchableOpacity>

        <View {...sheetPan.panHandlers} style={styles.fTabs}>
          {tabs.map((t) => {
            const active = friendsFilter === t.key;
            return (
              <TouchableOpacity
                key={t.key}
                style={[styles.fTab, active && styles.fTabActive]}
                onPress={() => setFriendsFilter(t.key)}
              >
                {t.key === "all" && (
                  <Users
                    size={14}
                    color={active ? "#fff" : "#555"}
                    strokeWidth={2.4}
                  />
                )}
                {t.key === "nearby" && (
                  <MapPin
                    size={14}
                    color={active ? "#fff" : "#555"}
                    strokeWidth={2.4}
                  />
                )}
                {t.key === "online" && <View style={styles.fLiveDot} />}
                <Text
                  style={[styles.fTabText, active && styles.fTabTextActive]}
                >
                  {t.label}
                </Text>
                <View
                  style={[styles.fTabCount, active && styles.fTabCountActive]}
                >
                  <Text
                    style={[styles.fTabCountText, active && { color: "#fff" }]}
                  >
                    {t.count}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        {friendRequests.length > 0 && (
          <>
            <View style={styles.fSectionRow}>
              <Text style={styles.fSectionTitle}>Requests</Text>
              <View style={[styles.tabCountBadge, styles.tabCountBadgeAmber]}>
                <Text
                  style={[
                    styles.tabCountBadgeText,
                    styles.tabCountBadgeTextAmber,
                  ]}
                >
                  {friendRequests.length}
                </Text>
              </View>
            </View>
            {friendRequests.map((req) => (
              <View key={req.uid} style={styles.requestCard}>
                <View style={{ marginRight: 11 }}>
                  {avatar(req.uid, req.name, 42)}
                </View>
                <View style={styles.friendInfo}>
                  <Text style={styles.friendName}>{req.name}</Text>
                  <Text style={styles.friendEmail}>
                    {req.username || req.email}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.acceptBtn}
                  onPress={() =>
                    handleAcceptRequest(
                      req.uid,
                      req.name,
                      req.username || req.email || "",
                    )
                  }
                >
                  <Check size={15} color="#fff" strokeWidth={2.6} />
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.declineBtn}
                  onPress={() => handleDeclineRequest(req.uid)}
                >
                  <X size={15} color="#888" strokeWidth={2.6} />
                </TouchableOpacity>
              </View>
            ))}
          </>
        )}

        {friendsFilter === "all" && nearbyList.length > 0 && (
          <>
            <View style={styles.fSectionRow}>
              <Text style={styles.fSectionTitle}>Friends Nearby</Text>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginBottom: 16 }}
              keyboardShouldPersistTaps="handled"
            >
              {nearbyList.map((f) => (
                <TouchableOpacity
                  key={`nb-${f.uid}`}
                  style={styles.fNearbyCard}
                  onPress={() => locateFriend(f)}
                  activeOpacity={0.8}
                >
                  <View>
                    {avatar(f.uid, f.name, 56)}
                    <View style={styles.fOnlineBadge} />
                  </View>
                  <Text style={styles.fNearbyName} numberOfLines={1}>
                    {(f.name || "").split(" ")[0]}
                  </Text>
                  <Text style={styles.fNearbyDist}>
                    {Math.round(f.dist)} m away
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </>
        )}

        <View style={styles.fSectionRow}>
          <Text style={styles.fSectionTitle}>My Friends</Text>
          <View style={styles.tabCountBadge}>
            <Text style={styles.tabCountBadgeText}>{list.length}</Text>
          </View>
        </View>

        {!friendsLoaded ? (
          <TabSkeleton rows={3} />
        ) : list.length === 0 ? (
          <Text style={styles.emptyText}>
            {friends.length === 0
              ? "No friends yet. Tap Add Friend below!"
              : friendsFilter === "nearby"
                ? "No friends within 800m right now."
                : "No friends online right now."}
          </Text>
        ) : (
          list.map((f) => (
            <TouchableOpacity
              key={f.uid}
              style={styles.fRow}
              activeOpacity={0.7}
              onPress={() => setChatWith(f)}
              onLongPress={() => handleRemoveFriend(f.uid, f.name)}
            >
              <View style={{ marginRight: 12 }}>
                {avatar(f.uid, f.name, 46)}
                {f.online && <View style={styles.fOnlineBadge} />}
              </View>
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.fRowName,
                    (unreadByFriend[f.uid] || 0) > 0 && { color: "#1a5c38" },
                  ]}
                  numberOfLines={1}
                >
                  {f.name}
                </Text>
                <Text style={styles.fRowSub} numberOfLines={1}>
                  {f.online
                    ? "Online now"
                    : f.loc
                      ? f.place
                        ? `Last seen ${f.place.charAt(0).toLowerCase()}${f.place.slice(1)} · ${formatLastSeen(f.loc.updatedAt).replace("Last seen ", "")}`
                        : formatLastSeen(f.loc.updatedAt)
                      : "Location hidden"}
                  {f.loc && f.dist !== null
                    ? ` · ${formatFriendDistance(f.dist)}`
                    : ""}
                </Text>
                {f.place && f.online ? (
                  <Text style={styles.fRowPlace} numberOfLines={1}>
                    📍 {f.place}
                  </Text>
                ) : null}
              </View>
              <TouchableOpacity
                style={styles.fCircleBtn}
                onPress={() => setChatWith(f)}
              >
                <MessageCircle size={17} color="#1a5c38" strokeWidth={2.4} />
                {(unreadByFriend[f.uid] || 0) > 0 && (
                  <View style={styles.fMsgBadge}>
                    <Text style={styles.fMsgBadgeText}>
                      {unreadByFriend[f.uid] > 9 ? "9+" : unreadByFriend[f.uid]}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
              {/* Locate: always shown next to Message. Works when the friend is
                  sharing; otherwise explains why there's nothing to show. */}
              <TouchableOpacity
                style={[styles.fCircleBtn, !f.loc && { opacity: 0.45 }]}
                onPress={() =>
                  f.loc
                    ? locateFriend(f)
                    : showAlert(
                        "Location hidden",
                        `${(f.name || "Your friend").split(" ")[0]} isn't sharing their location right now. They can turn on Share My Location in the Friends tab.`,
                        EyeOff,
                      )
                }
                accessibilityLabel={`Locate ${f.name}`}
              >
                <Navigation size={17} color="#1a5c38" strokeWidth={2.4} />
              </TouchableOpacity>
            </TouchableOpacity>
          ))
        )}

        {sentRequests.length > 0 && (
          <>
            <View style={[styles.fSectionRow, { marginTop: 14 }]}>
              <Text style={styles.fSectionTitle}>Sent Requests</Text>
              <View style={styles.tabCountBadge}>
                <Text style={styles.tabCountBadgeText}>
                  {sentRequests.length}
                </Text>
              </View>
            </View>
            {sentRequests.map((r) => (
              <View key={`sent-${r.uid}`} style={styles.fRow}>
                <View style={{ marginRight: 12 }}>
                  {avatar(r.uid, r.name, 46)}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fRowName} numberOfLines={1}>
                    {r.name}
                  </Text>
                  <Text style={styles.fRowSub}>
                    Waiting for them to add you back
                  </Text>
                </View>
              </View>
            ))}
          </>
        )}
      </View>
    );
  }

  function renderFriendsTabOld() {
    return (
      <ScrollView
        style={styles.friendsScroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <View style={styles.tabTitleRow}>
          <Users size={16} color="#1a5c38" strokeWidth={2.4} />
          <Text style={styles.tabTitleText}>Friends</Text>
        </View>
        <View style={styles.sharingCard}>
          <View style={styles.sharingLeft}>
            <View style={styles.sharingIconBox}>
              {sharingLocation ? (
                <MapPin size={18} color="#1a5c38" strokeWidth={2.2} />
              ) : (
                <EyeOff size={18} color="#1a5c38" strokeWidth={2.2} />
              )}
            </View>
            <View>
              <Text style={styles.sharingTitle}>Share My Location</Text>
              <Text style={styles.sharingSub}>
                {sharingLocation
                  ? "Visible to friends on map"
                  : "Hidden from friends"}
              </Text>
            </View>
          </View>
          <Switch
            value={sharingLocation}
            onValueChange={handleSharingToggle}
            trackColor={{ false: "#ddd", true: "#4a8c63" }}
            thumbColor={sharingLocation ? "#1a5c38" : "#aaa"}
          />
        </View>

        <View style={styles.tabTitleRow}>
          <UserPlus size={14} color="#888" strokeWidth={2.4} />
          <Text style={styles.sectionLabelText}>Add Friend</Text>
        </View>
        <View style={styles.addFriendCard}>
          <View style={styles.addFriendRow}>
            <TextInput
              style={styles.addFriendInput}
              placeholder="Type a name or username…"
              placeholderTextColor="#999"
              value={friendUsername}
              onChangeText={handleUsernameChange}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {friendUsername.length > 0 && (
              <TouchableOpacity
                style={styles.clearSearchBtn}
                onPress={() => {
                  setFriendUsername("");
                  setUserSuggestions([]);
                }}
              >
                <X size={14} color="#999" strokeWidth={2.4} />
              </TouchableOpacity>
            )}
          </View>
        </View>
        {userSuggestions.length > 0 && (
          <View style={styles.suggestionsBox}>
            {userSuggestions.map((s) => (
              <TouchableOpacity
                key={s.uid}
                style={styles.suggestionRow}
                onPress={() =>
                  handleSendRequest(s.uid, s.displayName, s.username)
                }
                disabled={addingFriend}
              >
                <View style={styles.suggestionAvatar}>
                  {friendPhotos[s.uid] ? (
                    <Image
                      source={{
                        uri: `data:image/jpeg;base64,${friendPhotos[s.uid]}`,
                      }}
                      style={styles.suggestionAvatarImg}
                    />
                  ) : (
                    <Text style={styles.suggestionAvatarText}>
                      {s.initials}
                    </Text>
                  )}
                </View>
                <View style={styles.suggestionInfo}>
                  <Text style={styles.suggestionName}>{s.displayName}</Text>
                  {s.username || schoolOf(s.uid) ? (
                    <Text style={styles.suggestionSub} numberOfLines={1}>
                      {[s.username ? `@${s.username}` : "", schoolOf(s.uid)]
                        .filter(Boolean)
                        .join(" · ")}
                    </Text>
                  ) : null}
                </View>
                <View style={styles.sendRequestBtn}>
                  {addingFriend ? (
                    <ActivityIndicator color="#fff" size="small" />
                  ) : (
                    <Text style={styles.sendRequestText}>Add +</Text>
                  )}
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}
        {friendUsername.length >= 2 && userSuggestions.length === 0 && (
          <Text style={styles.noResultsText}>
            No users found for "{friendUsername}"
          </Text>
        )}

        {/* People you may know: shown when not searching. People with a
            profile photo first, then the most recently active. */}
        {friendUsername.trim().length < 2 &&
          (() => {
            const taken = new Set<string>([
              userId,
              ...friends.map((f: any) => f.uid),
              ...sentRequests.map((r: any) => r.uid),
              ...friendRequests.map((r: any) => r.uid),
            ]);
            const people = Object.entries(allUsersCache)
              .filter(
                ([uid, v]: any) =>
                  !taken.has(uid) &&
                  !blockedRef.current[uid] &&
                  !!getUserDisplayName(v),
              )
              .map(([uid, v]: any) => ({
                uid,
                displayName: getUserDisplayName(v),
                username: v.username || "",
                initials: (getUserDisplayName(v) || "?")[0].toUpperCase(),
                hasPhoto: !!v.photoBase64,
                active: v.updatedAt || 0,
              }))
              .sort(
                (a, b) =>
                  Number(b.hasPhoto) - Number(a.hasPhoto) ||
                  b.active - a.active,
              )
              .slice(0, 8);
            if (!people.length) return null;
            return (
              <>
                <View style={[styles.tabTitleRow, { marginTop: 14 }]}>
                  <UserPlus size={14} color="#888" strokeWidth={2.4} />
                  <Text style={styles.sectionLabelText}>
                    People you may know
                  </Text>
                </View>
                <View style={styles.suggestionsBox}>
                  {people.map((s) => (
                    <TouchableOpacity
                      key={`pymk-${s.uid}`}
                      style={styles.suggestionRow}
                      onPress={() =>
                        handleSendRequest(s.uid, s.displayName, s.username)
                      }
                      disabled={addingFriend}
                    >
                      <View style={styles.suggestionAvatar}>
                        {friendPhotos[s.uid] ? (
                          <Image
                            source={{
                              uri: `data:image/jpeg;base64,${friendPhotos[s.uid]}`,
                            }}
                            style={styles.suggestionAvatarImg}
                          />
                        ) : (
                          <Text style={styles.suggestionAvatarText}>
                            {s.initials}
                          </Text>
                        )}
                      </View>
                      <View style={styles.suggestionInfo}>
                        <Text style={styles.suggestionName}>
                          {s.displayName}
                        </Text>
                        <Text style={styles.suggestionSub} numberOfLines={1}>
                          {schoolOf(s.uid) || "On CampusNav"}
                        </Text>
                      </View>
                      <View style={styles.sendRequestBtn}>
                        <Text style={styles.sendRequestText}>Add +</Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            );
          })()}

        {friendRequests.length > 0 && (
          <>
            <View style={styles.tabTitleRow}>
              <Bell size={14} color="#d97706" strokeWidth={2.4} />
              <Text style={styles.sectionLabelText}>Requests</Text>
              <View style={[styles.tabCountBadge, styles.tabCountBadgeAmber]}>
                <Text
                  style={[
                    styles.tabCountBadgeText,
                    styles.tabCountBadgeTextAmber,
                  ]}
                >
                  {friendRequests.length}
                </Text>
              </View>
            </View>
            {friendRequests.map((req) => (
              <View key={req.uid} style={styles.requestCard}>
                <View style={styles.friendAvatar}>
                  {friendPhotos[req.uid] ? (
                    <Image
                      source={{
                        uri: `data:image/jpeg;base64,${friendPhotos[req.uid]}`,
                      }}
                      style={styles.friendAvatarImg}
                    />
                  ) : (
                    <Text style={styles.friendAvatarText}>
                      {(req.name || "?")[0].toUpperCase()}
                    </Text>
                  )}
                </View>
                <View style={styles.friendInfo}>
                  <Text style={styles.friendName}>{req.name}</Text>
                  <Text style={styles.friendEmail}>
                    {req.username || req.email}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.acceptBtn}
                  onPress={() =>
                    handleAcceptRequest(
                      req.uid,
                      req.name,
                      req.username || req.email || "",
                    )
                  }
                >
                  <Check size={15} color="#fff" strokeWidth={2.6} />
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.declineBtn}
                  onPress={() => handleDeclineRequest(req.uid)}
                >
                  <X size={15} color="#888" strokeWidth={2.6} />
                </TouchableOpacity>
              </View>
            ))}
          </>
        )}

        <View style={styles.tabTitleRow}>
          <View style={styles.onlineDot} />
          <Text style={styles.sectionLabelText}>My Friends</Text>
          {friends.length > 0 && (
            <View style={styles.tabCountBadge}>
              <Text style={styles.tabCountBadgeText}>{friends.length}</Text>
            </View>
          )}
        </View>
        {!friendsLoaded ? (
          <TabSkeleton rows={3} />
        ) : friends.length === 0 ? (
          <Text style={styles.emptyText}>
            No friends yet. Search by username above!
          </Text>
        ) : (
          [...friends]
            .sort((a, b) => {
              const locA = friendLocations.find((fl) => fl.uid === a.uid);
              const locB = friendLocations.find((fl) => fl.uid === b.uid);
              if (locA && !locB) return -1;
              if (!locA && locB) return 1;
              if (!locA || !locB || !userLocation) return 0;
              return (
                haversineMetres(
                  userLocation.latitude,
                  userLocation.longitude,
                  locA.latitude,
                  locA.longitude,
                ) -
                haversineMetres(
                  userLocation.latitude,
                  userLocation.longitude,
                  locB.latitude,
                  locB.longitude,
                )
              );
            })
            .map((f) => {
              const loc = friendLocations.find((fl) => fl.uid === f.uid);
              return (
                <View key={f.uid} style={styles.friendCard}>
                  <View style={styles.friendAvatarWrap}>
                    <View style={styles.friendAvatar}>
                      {friendPhotos[f.uid] ? (
                        <Image
                          source={{
                            uri: `data:image/jpeg;base64,${friendPhotos[f.uid]}`,
                          }}
                          style={styles.friendAvatarImg}
                        />
                      ) : (
                        <Text style={styles.friendAvatarText}>
                          {(f.name || "?")[0].toUpperCase()}
                        </Text>
                      )}
                    </View>
                    {loc && <View style={styles.friendOnlineDot} />}
                  </View>
                  <View style={styles.friendInfo}>
                    <Text style={styles.friendName}>{f.name}</Text>
                    <View style={styles.friendMetaRow}>
                      <View
                        style={[
                          styles.friendStatusDot,
                          loc
                            ? styles.friendStatusDotLive
                            : styles.friendStatusDotHidden,
                        ]}
                      />
                      <Text style={styles.friendEmail}>
                        {loc && userLocation
                          ? formatFriendDistance(
                              haversineMetres(
                                userLocation.latitude,
                                userLocation.longitude,
                                loc.latitude,
                                loc.longitude,
                              ),
                            )
                          : loc
                            ? "Sharing location"
                            : "Location hidden"}
                      </Text>
                    </View>
                  </View>
                  {loc && (
                    <TouchableOpacity
                      style={styles.locateBtn}
                      onPress={async () => {
                        const dest = {
                          name: f.name,
                          latitude: loc.latitude,
                          longitude: loc.longitude,
                          icon: "👤",
                          description: f.place
                            ? `${f.place} · live location`
                            : "Friend's live location",
                          category: "friend",
                        };
                        setSelected(dest);
                        setDirections(null);
                        setActiveStep(0);
                        setNavigating(false);
                        setActiveTab("home");

                        const location = userLocationRef.current;
                        if (!location) {
                          mapRef.current?.animateToRegion(
                            {
                              latitude: loc.latitude,
                              longitude: loc.longitude,
                              latitudeDelta: 0.005,
                              longitudeDelta: 0.005,
                            },
                            800,
                          );
                          return;
                        }

                        setLoadingDirs(true);
                        const result = await fetchDirections(
                          location.latitude,
                          location.longitude,
                          loc.latitude,
                          loc.longitude,
                          travelMode,
                        );
                        setLoadingDirs(false);

                        if (!result) {
                          showAlert(
                            "No route found",
                            "Could not calculate a route to your friend.",
                            Route,
                          );
                          return;
                        }

                        setDirections(result);
                        mapRef.current?.fitToCoordinates(
                          [
                            location,
                            ...result.polylinePoints,
                            {
                              latitude: loc.latitude,
                              longitude: loc.longitude,
                            },
                          ],
                          {
                            edgePadding: {
                              top: 120,
                              right: 40,
                              bottom: 380,
                              left: 40,
                            },
                            animated: true,
                          },
                        );
                      }}
                    >
                      <Navigation size={16} color="#1A73E8" strokeWidth={2.4} />
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    style={styles.removeBtn}
                    onPress={() => handleRemoveFriend(f.uid, f.name)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <X size={14} color="#bbb" strokeWidth={2.2} />
                  </TouchableOpacity>
                </View>
              );
            })
        )}
      </ScrollView>
    );
  }

  // ── Events tab ─────────────────────────────────────────────────────────────
  // ── Events tab (redesigned) ────────────────────────────────────────────────
  function renderEventsTab() {
    const now = Date.now();
    const DAY = 86400000;
    const tsOf = (e: any): number => {
      if (e.dateTimestamp) return e.dateTimestamp as number;
      const p = Date.parse(e.date);
      return isNaN(p) ? 0 : p;
    };
    const locOf = (e: any) => e.locationName || e.location || "";
    const imgOf = (e: any) =>
      e.imageBase64 ? `data:image/jpeg;base64,${e.imageBase64}` : null;

    const q = eventSearch.trim().toLowerCase();
    const matchesEventSearch = (e: any) =>
      !q ||
      [
        e.name,
        e.description,
        e.category,
        e.date,
        e.locationName,
        e.location,
      ].some((v) => typeof v === "string" && v.toLowerCase().includes(q));

    const chipIcon = (key: string, active: boolean) => {
      const p = {
        size: 14,
        color: active ? "#fff" : "#1a5c38",
        strokeWidth: 2.4,
      };
      const k = key.toLowerCase();
      if (key === "all") return <LayoutGrid {...p} />;
      if (k.includes("club")) return <Users {...p} />;
      if (k.includes("academic")) return <GraduationCap {...p} />;
      if (k.includes("social")) return <Music {...p} />;
      if (k.includes("sport")) return <Trophy {...p} />;
      if (k.includes("career")) return <Briefcase {...p} />;
      if (k.includes("health")) return <Heart {...p} />;
      if (k.includes("cultur")) return <Palette {...p} />;
      return <Calendar {...p} />;
    };

    const cats = Array.from(
      new Set(events.map((e) => e.category).filter(Boolean)),
    ) as string[];
    const chips = [
      { key: "all", label: "All Events", count: events.length },
      ...cats.map((c) => ({
        key: c,
        label: c,
        count: events.filter((e) => e.category === c).length,
      })),
    ];

    const filtered = events.filter(
      (e) => eventFilter === "all" || e.category === eventFilter,
    );
    // Results for the full-screen event search (all categories).
    const searchResults = q
      ? events.filter(matchesEventSearch).sort((a, b) => tsOf(a) - tsOf(b))
      : [];
    function closeEventSearch() {
      Keyboard.dismiss();
      setEventSearchOpen(false);
      setEventSearch("");
    }
    const upcoming = filtered
      .filter((e) => tsOf(e) >= now - DAY)
      .sort((a, b) => tsOf(a) - tsOf(b));
    const past = filtered
      .filter((e) => tsOf(e) < now - DAY)
      .sort((a, b) => tsOf(b) - tsOf(a));
    const list = [...upcoming, ...past];
    const featured =
      upcoming.find((e) => !!e.imageBase64) ?? upcoming[0] ?? null;

    // Tapping an event opens its details first.
    function openEvent(ev: any) {
      setEventDetails(ev);
    }

    // "Get Directions" in the details: go to the map and show the route.
    function goToEvent(ev: any) {
      if (!ev.latitude || !ev.longitude) return;
      setSelectedEvent(null);
      eventsExpandedRef.current = false;
      setEventsExpanded(false);
      setActiveTab("home");
      autoRouteRef.current = true;
      setSelected({
        name: ev.name,
        latitude: ev.latitude,
        longitude: ev.longitude,
        description: `📍 ${locOf(ev)}`,
        icon: ev.icon || "📌",
      });
    }

    function thumb(ev: any, style: any) {
      const uri = imgOf(ev);
      return uri ? (
        <Image source={{ uri }} style={style} resizeMode="cover" />
      ) : (
        <View style={[style, styles.evThumbPlaceholder]}>
          <Calendar size={26} color="#d97706" strokeWidth={2.2} />
        </View>
      );
    }

    return (
      <View>
        <View {...sheetPan.panHandlers} style={styles.evHeaderRow}>
          <View style={styles.evHeaderIcon}>
            <Calendar size={20} color="#fff" strokeWidth={2.4} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.evTitle}>Events</Text>
            <Text style={styles.evSubtitle}>
              Discover events, workshops and activities around campus.
            </Text>
          </View>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginBottom: 16 }}
          keyboardShouldPersistTaps="handled"
        >
          {chips.map((c) => {
            const active = eventFilter === c.key;
            return (
              <TouchableOpacity
                key={c.key}
                style={[styles.evChip, active && styles.evChipActive]}
                onPress={() => setEventFilter(c.key)}
              >
                {chipIcon(c.key, active)}
                <Text
                  style={[styles.evChipText, active && styles.evChipTextActive]}
                >
                  {c.label}
                </Text>
                <View
                  style={[
                    styles.evChipCount,
                    active && styles.evChipCountActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.evChipCountText,
                      active && { color: "#fff" },
                    ]}
                  >
                    {c.count}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Search events — opens a full-screen search (like Find friends),
            so the keyboard never hides the box or the results. */}
        <TouchableOpacity
          style={styles.evSearchBar}
          activeOpacity={0.8}
          onPress={() => setEventSearchOpen(true)}
        >
          <Search size={16} color="#64748B" strokeWidth={2.2} />
          <Text style={[styles.evSearchInput, { color: "#999" }]}>
            Search events…
          </Text>
        </TouchableOpacity>

        <Modal
          visible={eventSearchOpen}
          animationType="slide"
          onRequestClose={closeEventSearch}
        >
          <View style={styles.fsWrap}>
            <View style={styles.fsHeader}>
              <TouchableOpacity
                onPress={closeEventSearch}
                style={styles.fsBack}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <X size={20} color="#1a5c38" strokeWidth={2.6} />
              </TouchableOpacity>
              <View style={[styles.evSearchBar, styles.fsInputBox]}>
                <Search size={16} color="#64748B" strokeWidth={2.2} />
                <TextInput
                  style={styles.evSearchInput}
                  placeholder="Search events…"
                  placeholderTextColor="#999"
                  value={eventSearch}
                  onChangeText={setEventSearch}
                  autoFocus
                  autoCorrect={false}
                  returnKeyType="search"
                  onSubmitEditing={() => Keyboard.dismiss()}
                />
                {eventSearch.length > 0 && (
                  <TouchableOpacity
                    onPress={() => setEventSearch("")}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <X size={16} color="#64748B" strokeWidth={2.4} />
                  </TouchableOpacity>
                )}
              </View>
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              contentContainerStyle={styles.fsContent}
            >
              {!q ? (
                <Text style={styles.fsHint}>
                  Search by event name, category, date or place.
                </Text>
              ) : searchResults.length === 0 ? (
                <Text style={styles.emptyText}>
                  No events match "{eventSearch.trim()}"
                </Text>
              ) : (
                searchResults.map((ev) => (
                  <TouchableOpacity
                    key={ev.id}
                    style={styles.evRow}
                    activeOpacity={0.8}
                    onPress={() => {
                      closeEventSearch();
                      openEvent(ev);
                    }}
                  >
                    {thumb(ev, styles.evThumb)}
                    <View style={styles.evRowBody}>
                      <Text style={styles.evRowTitle} numberOfLines={1}>
                        {ev.name}
                      </Text>
                      {ev.category ? (
                        <View style={styles.evPill}>
                          <Text style={styles.evPillText}>{ev.category}</Text>
                        </View>
                      ) : null}
                      <View style={styles.evMetaRow}>
                        <Calendar size={12} color="#888" strokeWidth={2.2} />
                        <Text style={styles.evMetaText} numberOfLines={1}>
                          {ev.date}
                          {ev.time ? ` · ${ev.time}` : ""}
                        </Text>
                      </View>
                      {locOf(ev) ? (
                        <View style={styles.evMetaRow}>
                          <MapPin size={12} color="#888" strokeWidth={2.2} />
                          <Text style={styles.evMetaText} numberOfLines={1}>
                            {locOf(ev)}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <ChevronRight size={18} color="#ccc" strokeWidth={2} />
                  </TouchableOpacity>
                ))
              )}
            </ScrollView>
          </View>
        </Modal>

        <EventDetailsModal
          event={eventDetails}
          onClose={() => setEventDetails(null)}
          onDirections={goToEvent}
        />

        {!eventsLoaded ? (
          <TabSkeleton rows={3} />
        ) : events.length === 0 ? (
          <Text style={styles.emptyText}>No events yet. Check back soon!</Text>
        ) : (
          <>
            {featured && (
              <>
                <View style={styles.fSectionRow}>
                  <Text style={styles.fSectionTitle}>Featured Event</Text>
                </View>
                <TouchableOpacity
                  style={styles.evFeatured}
                  activeOpacity={0.85}
                  onPress={() => openEvent(featured)}
                >
                  {thumb(featured, styles.evFeaturedImg)}
                  <View style={styles.evFeaturedBody}>
                    <View style={styles.evBadge}>
                      <Text style={styles.evBadgeText}>Featured</Text>
                    </View>
                    <Text style={styles.evFeatTitle} numberOfLines={2}>
                      {featured.name}
                    </Text>
                    <View style={styles.evMetaRow}>
                      <Calendar size={13} color="#1a5c38" strokeWidth={2.2} />
                      <Text style={styles.evMetaText} numberOfLines={1}>
                        {featured.date}
                        {featured.time ? ` · ${featured.time}` : ""}
                      </Text>
                    </View>
                    {locOf(featured) ? (
                      <View style={styles.evMetaRow}>
                        <MapPin size={13} color="#1a5c38" strokeWidth={2.2} />
                        <Text style={styles.evMetaText} numberOfLines={1}>
                          {locOf(featured)}
                        </Text>
                      </View>
                    ) : null}
                    {featured.description ? (
                      <Text style={styles.evDesc} numberOfLines={2}>
                        {featured.description}
                      </Text>
                    ) : null}
                    <View style={styles.evViewBtn}>
                      <Text style={styles.evViewBtnText}>Go to Event</Text>
                      <ChevronRight size={14} color="#fff" strokeWidth={2.6} />
                    </View>
                  </View>
                </TouchableOpacity>
              </>
            )}

            <View style={styles.fSectionRow}>
              <Text style={styles.fSectionTitle}>Upcoming Events</Text>
              <View style={styles.tabCountBadge}>
                <Text style={styles.tabCountBadgeText}>{list.length}</Text>
              </View>
            </View>

            {list.length === 0 ? (
              <Text style={styles.emptyText}>No events in this category.</Text>
            ) : (
              list.map((ev) => (
                <TouchableOpacity
                  key={ev.id}
                  style={styles.evRow}
                  activeOpacity={0.8}
                  onPress={() => openEvent(ev)}
                >
                  {thumb(ev, styles.evThumb)}
                  <View style={styles.evRowBody}>
                    <Text style={styles.evRowTitle} numberOfLines={1}>
                      {ev.name}
                    </Text>
                    {ev.category ? (
                      <View style={styles.evPill}>
                        <Text style={styles.evPillText}>{ev.category}</Text>
                      </View>
                    ) : null}
                    <View style={styles.evMetaRow}>
                      <Calendar size={12} color="#888" strokeWidth={2.2} />
                      <Text style={styles.evMetaText} numberOfLines={1}>
                        {ev.date}
                        {ev.time ? ` · ${ev.time}` : ""}
                      </Text>
                    </View>
                    {locOf(ev) ? (
                      <View style={styles.evMetaRow}>
                        <MapPin size={12} color="#888" strokeWidth={2.2} />
                        <Text style={styles.evMetaText} numberOfLines={1}>
                          {locOf(ev)}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <ChevronRight size={18} color="#ccc" strokeWidth={2} />
                </TouchableOpacity>
              ))
            )}
          </>
        )}
      </View>
    );
  }

  function renderEventsTabOld() {
    return (
      <>
        <View style={styles.tabTitleRow}>
          <Calendar size={16} color="#1a5c38" strokeWidth={2.4} />
          <Text style={styles.tabTitleText}>Campus Events</Text>
          {events.length > 0 && (
            <View style={styles.tabCountBadge}>
              <Text style={styles.tabCountBadgeText}>{events.length}</Text>
            </View>
          )}
        </View>
        <ScrollView
          style={styles.buildingsList}
          onScroll={(e) => {
            placesScrollYRef.current = e.nativeEvent.contentOffset.y;
          }}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
        >
          {!eventsLoaded ? (
            <TabSkeleton rows={3} />
          ) : events.length === 0 ? (
            <Text style={styles.emptyText}>
              No events yet. Check back soon!
            </Text>
          ) : (
            events.map((ev) => (
              <TouchableOpacity
                key={ev.id}
                style={styles.eventCard}
                activeOpacity={0.75}
                onPress={() => {
                  mapRef.current?.animateToRegion(
                    {
                      latitude: ev.latitude,
                      longitude: ev.longitude,
                      latitudeDelta: 0.003,
                      longitudeDelta: 0.003,
                    },
                    600,
                  );
                  setSelectedEvent(ev);
                  setActiveTab("home");
                }}
              >
                <View style={styles.eventAccentBar} />
                <View style={styles.eventIconBox}>
                  <Calendar size={20} color="#d97706" strokeWidth={2.2} />
                </View>
                <View style={styles.eventInfo}>
                  <Text style={styles.eventName} numberOfLines={1}>
                    {ev.name}
                  </Text>
                  <View style={styles.eventDatePill}>
                    <Text style={styles.eventDatePillText}>
                      {ev.date}
                      {ev.time ? ` · ${ev.time}` : ""}
                    </Text>
                  </View>
                  <View style={styles.eventLocRow}>
                    <MapPin size={11} color="#888" strokeWidth={2.2} />
                    <Text style={styles.eventLoc} numberOfLines={1}>
                      {ev.locationName}
                    </Text>
                  </View>
                  {ev.description ? (
                    <Text style={styles.eventDesc} numberOfLines={2}>
                      {ev.description}
                    </Text>
                  ) : null}
                </View>
                <View style={styles.dirArrow}>
                  <ChevronRight size={18} color="#ccc" strokeWidth={2} />
                </View>
              </TouchableOpacity>
            ))
          )}
        </ScrollView>
      </>
    );
  }

  // ── Bottom nav ─────────────────────────────────────────────────────────────
  function handleNavPress(tab: string) {
    if (
      tab === "friends" &&
      !requireAccount(
        "Sign in to add friends, chat and share your live location.",
      )
    )
      return;
    if (tab !== "events") {
      eventsExpandedRef.current = false;
      setEventsExpanded(false);
    }
    if ((tab === "events" || tab === "friends") && activeTab === tab) {
      closeTab();
      return;
    }
    friendsExpandedRef.current = false;
    setFriendsExpanded(false);
    setActiveTab(tab);
    if (tab === "buildings") {
      mapRef.current?.animateToRegion(
        {
          latitude: myCampus.centre.latitude,
          longitude: myCampus.centre.longitude,
          latitudeDelta: 0.008,
          longitudeDelta: 0.008,
        },
        600,
      );
    }
  }

  function renderNavItem({ tab, Icon, label }: any) {
    const active = activeTab === tab;
    const badgeCount =
      tab === "friends" ? friendRequests.length + totalUnread : 0;
    return (
      <TouchableOpacity
        key={tab}
        style={styles.navItem}
        activeOpacity={0.7}
        onPress={() => handleNavPress(tab)}
      >
        <View>
          <Icon
            size={22}
            color={active ? "#1a5c38" : "#8a94a0"}
            strokeWidth={active ? 2.4 : 2}
          />
          {badgeCount > 0 && (
            <View style={styles.navBadge}>
              <Text style={styles.navBadgeText}>
                {badgeCount > 99 ? "99+" : badgeCount}
              </Text>
            </View>
          )}
        </View>
        <Text style={[styles.navLabel, active && styles.navActive]}>
          {label}
        </Text>
        <View
          style={[
            styles.navActiveBar,
            { backgroundColor: active ? "#1a5c38" : "transparent" },
          ]}
        />
      </TouchableOpacity>
    );
  }

  // ── Bottom sheet content ───────────────────────────────────────────────────
  function renderBottomContent() {
    if (directions || loadingDirs) return renderDirectionsPanel();

    return (
      <>
        <View
          {...searchPan.panHandlers}
          style={{ display: activeTab === "home" ? "flex" : "none" }}
        >
          {/* Search campus locations — opens a full-screen search (like
              Find friends), so the keyboard never hides the results. */}
          <TouchableOpacity
            style={styles.searchBar}
            activeOpacity={0.8}
            onPress={() => setSearchFocused(true)}
          >
            <Search size={18} color="#64748B" style={{ marginRight: 8 }} />
            <Text
              style={[styles.searchInput, { color: "#999" }]}
              numberOfLines={1}
            >
              Search campus locations…
            </Text>
          </TouchableOpacity>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.filterRow}
            keyboardShouldPersistTaps="handled"
          >
            {CATEGORIES.map((cat) => {
              const colors = CATEGORY_COLORS[cat] || {
                pin: "#1a5c38",
                dot: "#e8f5ee",
              };
              const active = filterCat === cat;
              const ChipIcon =
                cat === "all" ? Compass : CATEGORY_ICON[cat] || Building2;
              return (
                <TouchableOpacity
                  key={cat}
                  style={[
                    styles.filterChip,
                    active && {
                      backgroundColor: cat === "all" ? "#1a5c38" : colors.pin,
                      borderColor: cat === "all" ? "#1a5c38" : colors.pin,
                    },
                  ]}
                  onPress={() => {
                    setFilterCat(cat);
                    if (cat !== "all") {
                      const first = BUILDINGS.find((b) => b.category === cat);
                      if (first) {
                        setTimeout(() => {
                          mapRef.current?.animateToRegion(
                            {
                              latitude: first.latitude,
                              longitude: first.longitude,
                              latitudeDelta: 0.008,
                              longitudeDelta: 0.008,
                            },
                            700,
                          );
                        }, 100);
                      }
                    } else {
                      mapRef.current?.animateToRegion(
                        {
                          latitude: myCampus.centre.latitude,
                          longitude: myCampus.centre.longitude,
                          latitudeDelta: 0.008,
                          longitudeDelta: 0.008,
                        },
                        700,
                      );
                    }
                  }}
                >
                  <ChipIcon
                    size={14}
                    color={active ? "#fff" : colors.pin}
                    strokeWidth={2.2}
                    style={{ marginRight: 5 }}
                  />
                  <Text
                    style={[
                      styles.filterChipText,
                      active && styles.filterChipTextActive,
                    ]}
                  >
                    {cat.charAt(0).toUpperCase() + cat.slice(1)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <Modal
            visible={searchFocused}
            animationType="slide"
            onRequestClose={() => {
              Keyboard.dismiss();
              setSearch("");
              setSearchFocused(false);
            }}
          >
            <View style={styles.fsWrap}>
              <View style={styles.fsHeader}>
                <TouchableOpacity
                  onPress={() => {
                    Keyboard.dismiss();
                    setSearch("");
                    setSearchFocused(false);
                  }}
                  style={styles.fsBack}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <X size={20} color="#1a5c38" strokeWidth={2.6} />
                </TouchableOpacity>
                <View style={[styles.fFindBox, styles.fsInputBox]}>
                  <Search size={16} color="#64748B" strokeWidth={2.2} />
                  <TextInput
                    style={styles.fFindInput}
                    placeholder="Search campus locations…"
                    placeholderTextColor="#999"
                    value={search}
                    onChangeText={(text) => {
                      setSearch(text);
                      if (text.length > 0) setFilterCat("all");
                    }}
                    autoFocus
                    autoCorrect={false}
                    returnKeyType="search"
                    onSubmitEditing={() => Keyboard.dismiss()}
                  />
                  {search.length > 0 && (
                    <TouchableOpacity
                      onPress={() => setSearch("")}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <X size={16} color="#999" strokeWidth={2.4} />
                    </TouchableOpacity>
                  )}
                </View>
              </View>
              <ScrollView
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                contentContainerStyle={styles.fsContent}
              >
                {search.length === 0 ? (
                  <View>
                    {recentSearches.length > 0 && (
                      <>
                        <Text style={styles.searchSectionLabel}>Recent</Text>
                        {recentSearches.slice(0, 2).map((b) => (
                          <SwipeToDeleteRow
                            key={`recent-${b.id}`}
                            onDelete={() => removeRecentSearch(b.id)}
                          >
                            <TouchableOpacity
                              style={[
                                styles.resultItem,
                                { backgroundColor: "#fff" },
                              ]}
                              onPress={() => handleSelectBuilding(b)}
                            >
                              <View
                                style={[
                                  styles.resultIconBox,
                                  {
                                    backgroundColor: (
                                      CATEGORY_COLORS[b.category] ||
                                      CATEGORY_COLORS.admin
                                    ).dot,
                                  },
                                ]}
                              >
                                <History
                                  size={16}
                                  color="#64748B"
                                  strokeWidth={2.2}
                                />
                              </View>
                              <View style={{ flex: 1 }}>
                                <Text style={styles.resultName}>{b.name}</Text>
                                <Text style={styles.resultDesc}>
                                  {b.description}
                                </Text>
                              </View>
                            </TouchableOpacity>
                          </SwipeToDeleteRow>
                        ))}
                      </>
                    )}
                    {nearbyPlaces.length > 0 && (
                      <>
                        <Text style={styles.searchSectionLabel}>Nearby</Text>
                        {nearbyPlaces.slice(0, 2).map((b) => {
                          const NearbyIcon =
                            CATEGORY_ICON[b.category] || Building2;
                          const nearbyColors =
                            CATEGORY_COLORS[b.category] ||
                            CATEGORY_COLORS.admin;
                          return (
                            <TouchableOpacity
                              key={`nearby-${b.id}`}
                              style={styles.resultItem}
                              onPress={() => handleSelectBuilding(b)}
                            >
                              <View
                                style={[
                                  styles.resultIconBox,
                                  { backgroundColor: nearbyColors.dot },
                                ]}
                              >
                                <NearbyIcon
                                  size={16}
                                  color={nearbyColors.pin}
                                  strokeWidth={2.2}
                                />
                              </View>
                              <View style={{ flex: 1 }}>
                                <Text style={styles.resultName}>{b.name}</Text>
                                <Text style={styles.resultDesc}>
                                  {b.description}
                                </Text>
                              </View>
                            </TouchableOpacity>
                          );
                        })}
                      </>
                    )}
                    {recentSearches.length === 0 &&
                      nearbyPlaces.length === 0 && (
                        <Text style={styles.emptyText}>
                          Start typing to search campus locations.
                        </Text>
                      )}
                  </View>
                ) : (
                  <View>
                    {matchingEvents.length > 0 && (
                      <>
                        <Text style={styles.searchSectionLabel}>Events</Text>
                        {matchingEvents.map((ev) => (
                          <TouchableOpacity
                            key={`event-${ev.id}`}
                            style={styles.resultItem}
                            onPress={() => {
                              setSearch("");
                              setSearchFocused(false);
                              Keyboard.dismiss();
                              mapRef.current?.animateToRegion(
                                {
                                  latitude: ev.latitude,
                                  longitude: ev.longitude,
                                  latitudeDelta: 0.003,
                                  longitudeDelta: 0.003,
                                },
                                600,
                              );
                              setSelectedEvent(ev);
                            }}
                          >
                            <View
                              style={[
                                styles.resultIconBox,
                                { backgroundColor: "#fef3c7" },
                              ]}
                            >
                              <Calendar
                                size={16}
                                color="#d97706"
                                strokeWidth={2.2}
                              />
                            </View>
                            <View style={{ flex: 1 }}>
                              <HighlightMatch
                                text={ev.name}
                                query={search}
                                textStyle={styles.resultName}
                                matchStyle={styles.resultMatchHighlight}
                              />
                              <Text style={styles.resultDesc}>
                                {ev.date}
                                {ev.time ? ` · ${ev.time}` : ""} ·{" "}
                                {ev.locationName}
                              </Text>
                            </View>
                            <View
                              style={[
                                styles.categoryPill,
                                { backgroundColor: "#fef3c7" },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.categoryPillText,
                                  { color: "#d97706" },
                                ]}
                              >
                                event
                              </Text>
                            </View>
                          </TouchableOpacity>
                        ))}
                        <Text style={styles.searchSectionLabel}>Places</Text>
                      </>
                    )}
                    {visibleBuildings.map((b) => (
                      <TouchableOpacity
                        key={b.id}
                        style={styles.resultItem}
                        onPress={() => handleSelectBuilding(b)}
                      >
                        {(() => {
                          const ResultIcon =
                            b.category === "other"
                              ? MapPin
                              : CATEGORY_ICON[b.category] || Building2;
                          const resultColors =
                            CATEGORY_COLORS[b.category] ||
                            CATEGORY_COLORS.admin;
                          return (
                            <View
                              style={[
                                styles.resultIconBox,
                                { backgroundColor: resultColors.dot },
                              ]}
                            >
                              <ResultIcon
                                size={16}
                                color={resultColors.pin}
                                strokeWidth={2.2}
                              />
                            </View>
                          );
                        })()}
                        <View style={{ flex: 1 }}>
                          <HighlightMatch
                            text={b.name}
                            query={search}
                            textStyle={styles.resultName}
                            matchStyle={styles.resultMatchHighlight}
                          />
                          <HighlightMatch
                            text={b.description}
                            query={search}
                            textStyle={styles.resultDesc}
                            matchStyle={styles.resultMatchHighlight}
                          />
                        </View>
                        <View
                          style={[
                            styles.categoryPill,
                            {
                              backgroundColor:
                                b.category === "other"
                                  ? "#ede9fe"
                                  : (
                                      CATEGORY_COLORS[b.category] ||
                                      CATEGORY_COLORS.admin
                                    ).dot,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.categoryPillText,
                              {
                                color:
                                  b.category === "other"
                                    ? "#7c3aed"
                                    : (
                                        CATEGORY_COLORS[b.category] ||
                                        CATEGORY_COLORS.admin
                                      ).pin,
                              },
                            ]}
                          >
                            {b.category === "other" ? "community" : b.category}
                          </Text>
                        </View>
                      </TouchableOpacity>
                    ))}
                    {notMappedYet.map((n) => (
                      <View key={`notmapped-${n}`} style={styles.notMappedCard}>
                        <View
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 8,
                          }}
                        >
                          <MapPin size={16} color="#b45309" strokeWidth={2.4} />
                          <Text style={styles.notMappedName}>{n}</Text>
                        </View>
                        <Text style={styles.notMappedText}>
                          Not on the map yet. When you get there, add it so
                          every student can find it.
                        </Text>
                        <TouchableOpacity
                          style={styles.notMappedBtn}
                          onPress={() => {
                            setSearch("");
                            setSearchFocused(false);
                            Keyboard.dismiss();
                            router.push({
                              pathname: "/submit-location",
                              params: { name: n },
                            } as any);
                          }}
                        >
                          <Text style={styles.notMappedBtnText}>
                            I'm here, add it
                          </Text>
                        </TouchableOpacity>
                      </View>
                    ))}
                    {visibleBuildings.length === 0 &&
                      notMappedYet.length === 0 &&
                      matchingEvents.length === 0 && (
                        <View style={styles.noResultsBox}>
                          <Text style={styles.emptyText}>
                            No matches for "{search}"
                          </Text>
                          <Text style={styles.noResultsHint}>
                            Try browsing a category instead:
                          </Text>
                          <View style={styles.noResultsChipRow}>
                            {CATEGORIES.filter((c) => c !== "all").map(
                              (cat) => {
                                const colors =
                                  CATEGORY_COLORS[cat] || CATEGORY_COLORS.admin;
                                const ChipIcon =
                                  CATEGORY_ICON[cat] || Building2;
                                return (
                                  <TouchableOpacity
                                    key={`noresult-${cat}`}
                                    style={[
                                      styles.noResultsChip,
                                      { borderColor: colors.pin },
                                    ]}
                                    onPress={() => {
                                      setSearch("");
                                      setSearchFocused(false);
                                      Keyboard.dismiss();
                                      setFilterCat(cat);
                                    }}
                                  >
                                    <ChipIcon
                                      size={13}
                                      color={colors.pin}
                                      strokeWidth={2.2}
                                    />
                                    <Text
                                      style={[
                                        styles.noResultsChipText,
                                        { color: colors.pin },
                                      ]}
                                    >
                                      {cat.charAt(0).toUpperCase() +
                                        cat.slice(1)}
                                    </Text>
                                  </TouchableOpacity>
                                );
                              },
                            )}
                          </View>
                        </View>
                      )}
                  </View>
                )}
              </ScrollView>
            </View>
          </Modal>
        </View>

        {/* BUILDINGS TAB */}
        <View style={{ display: activeTab === "buildings" ? "flex" : "none" }}>
          {renderSheetHandle()}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.filterRow}
            keyboardShouldPersistTaps="handled"
          >
            {CATEGORIES.map((cat) => {
              const colors = CATEGORY_COLORS[cat] || {
                pin: "#1a5c38",
                dot: "#e8f5ee",
              };
              const active = filterCat === cat;
              const ChipIcon =
                cat === "all" ? Compass : CATEGORY_ICON[cat] || Building2;
              return (
                <TouchableOpacity
                  key={`places-chip-${cat}`}
                  style={[
                    styles.filterChip,
                    active && {
                      backgroundColor: cat === "all" ? "#1a5c38" : colors.pin,
                      borderColor: cat === "all" ? "#1a5c38" : colors.pin,
                    },
                  ]}
                  onPress={() => setFilterCat(cat)}
                >
                  <ChipIcon
                    size={14}
                    color={active ? "#fff" : colors.pin}
                    strokeWidth={2.2}
                    style={{ marginRight: 5 }}
                  />
                  <Text
                    style={[
                      styles.filterChipText,
                      active && styles.filterChipTextActive,
                    ]}
                  >
                    {cat.charAt(0).toUpperCase() + cat.slice(1)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          <View style={styles.tabTitleRow}>
            <MapPin size={16} color="#1a5c38" strokeWidth={2.4} />
            <Text style={styles.tabTitleText}>
              {filterCat === "all"
                ? "All Locations"
                : `${filterCat.charAt(0).toUpperCase()}${filterCat.slice(1)} Locations`}{" "}
              (
              {filterCat === "all"
                ? communityLoaded
                  ? BUILDINGS.length + uniqueCommunity.length
                  : BUILDINGS.length
                : BUILDINGS.filter((b) => b.category === filterCat).length}
              )
            </Text>
          </View>
          <ScrollView
            style={styles.buildingsList}
            nestedScrollEnabled
            {...placesListPan.panHandlers}
            onScroll={(e) => {
              placesScrollYRef.current = e.nativeEvent.contentOffset.y;
            }}
            scrollEventThrottle={50}
            showsVerticalScrollIndicator={false}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
          >
            {(activeTab !== "buildings"
              ? []
              : BUILDINGS.filter(
                  (b) => filterCat === "all" || b.category === filterCat,
                )
            ).map((b) => {
              const colors =
                CATEGORY_COLORS[b.category] || CATEGORY_COLORS.admin;
              return (
                <TouchableOpacity
                  key={b.id}
                  style={styles.buildingItem}
                  onPress={() => {
                    setSelected(b);
                    setActiveTab("home");
                    mapRef.current?.animateToRegion(
                      {
                        latitude: b.latitude,
                        longitude: b.longitude,
                        latitudeDelta: 0.005,
                        longitudeDelta: 0.005,
                      },
                      600,
                    );
                  }}
                >
                  {(() => {
                    const BIcon = CATEGORY_ICON[b.category] || Building2;
                    return (
                      <View
                        style={[
                          styles.buildingIconBox,
                          { backgroundColor: colors.dot },
                        ]}
                      >
                        <BIcon size={18} color={colors.pin} strokeWidth={2.2} />
                      </View>
                    );
                  })()}
                  <View style={styles.buildingInfo}>
                    <Text style={styles.buildingName}>{b.name}</Text>
                    <Text style={styles.buildingDesc}>{b.description}</Text>
                  </View>
                  <View
                    style={[
                      styles.categoryPill,
                      { backgroundColor: colors.dot },
                    ]}
                  >
                    <Text
                      style={[styles.categoryPillText, { color: colors.pin }]}
                    >
                      {b.category}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* FRIENDS TAB */}
        <View style={{ display: activeTab === "friends" ? "flex" : "none" }}>
          {activeTab === "friends" ? renderFriendsTab() : null}
        </View>

        {/* EVENTS TAB */}
        <View style={{ display: activeTab === "events" ? "flex" : "none" }}>
          {renderSheetHandle()}
          {activeTab === "events" ? renderEventsTab() : null}
        </View>
      </>
    );
  }

  const searchActive = searchFocused || search.length > 0;
  const bottomSheetTall =
    activeTab === "buildings" ||
    activeTab === "friends" ||
    activeTab === "events" ||
    !!directions ||
    (activeTab === "home" && searchActive);

  // ─────────────────────────────────────────────────────────────────────────
  return (
    <View style={styles.container}>
      <StyledModal {...modal} />

      {/* ── MAP ── */}
      <MapView
        mapRef={(ref: any) => {
          mapRef.current = ref;
        }}
        style={styles.map}
        provider={PROVIDER_GOOGLE}
        showsUserLocation={false}
        showsMyLocationButton={!navigating}
        showsCompass={true}
        rotateEnabled={true}
        pitchEnabled={true}
        showsBuildings={true}
        showsPointsOfInterest={true}
        onPoiClick={handlePoiClick}
        initialRegion={{
          latitude: myCampus.centre.latitude,
          longitude: myCampus.centre.longitude,
          latitudeDelta: 0.003,
          longitudeDelta: 0.003,
        }}
        onRegionChangeComplete={async (r?: any) => {
          try {
            const cam = await mapRef.current?.getCamera?.();
            let z = cam?.zoom;
            if (z == null && r?.longitudeDelta)
              z = Math.log2(360 / r.longitudeDelta);
            if (z != null) {
              const rounded = Math.round(z * 2) / 2;
              setMapZoom((old) => (old === rounded ? old : rounded));
            }
          } catch {}
        }}
        onPanDrag={() => {
          // Moving the map yourself stops "follow me" (and compass mode).
          setFollowUser(false);
          setCompassMode(false);
          if (searchFocused) {
            setSearchFocused(false);
            Keyboard.dismiss();
          }
        }}
        customMapStyle={[]}
        // ── Clustering (react-native-map-clustering) ──
        // Off while actively navigating: at that point there's really
        // just the route + destination to look at, and clustering math
        // on every region change is wasted work during a GPS-driven
        // camera that's already moving every ~800ms.
        clusteringEnabled={!navigating}
        clusterColor="#1a5c38"
        clusterTextColor="#fff"
        radius={100}
        minPoints={2}
        spiralEnabled={false}
        preserveClusterPressBehavior={false}
        edgePadding={{ top: 120, left: 40, right: 40, bottom: 380 }}
      >
        {(displayUserLocation ?? userLocation) && (
          <Marker
            coordinate={displayUserLocation ?? userLocation!}
            anchor={{ x: 0.5, y: 0.5 }}
            flat={true}
            rotation={smoothedHeading} // CHANGE 8: was `heading` (jerky raw value)
          >
            <View
              style={{
                width: 80,
                height: 80,
                justifyContent: "center",
                alignItems: "center",
              }}
            >
              <View
                style={{
                  position: "absolute",
                  width: 70,
                  height: 70,
                  borderRadius: 35,
                  backgroundColor: "rgba(66,133,244,0.15)",
                }}
              />
              {navigating && (
                <View
                  style={{
                    position: "absolute",
                    width: 0,
                    height: 0,
                    borderLeftWidth: 18,
                    borderRightWidth: 18,
                    borderBottomWidth: 50,
                    borderLeftColor: "transparent",
                    borderRightColor: "transparent",
                    borderBottomColor: "rgba(66,133,244,0.25)",
                    bottom: "50%",
                    transform: [{ translateY: 8 }],
                  }}
                />
              )}
              <View
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 11,
                  backgroundColor: "#fff",
                  justifyContent: "center",
                  alignItems: "center",
                  shadowColor: "#000",
                  shadowOpacity: 0.3,
                  shadowRadius: 4,
                  elevation: 6,
                }}
              >
                <View
                  style={{
                    width: 14,
                    height: 14,
                    borderRadius: 7,
                    backgroundColor: "#4285F4",
                  }}
                />
              </View>
            </View>
          </Marker>
        )}

        {visibleBuildings.map((building) => (
          <BuildingMarker
            key={building.id}
            building={building}
            isSelected={selected?.id === building.id}
            onPress={() => {
              setSelected(building);
              setDirections(null);
              setNavigating(false);
            }}
          />
        ))}

        {/* Every friend who shares, at their latest position — even if they
            last updated a while ago (as in the original app). */}
        {friendGroups.map((g) =>
          g.members.length === 1 || g.spread ? (
            g.members.map((m) => (
              <FriendMarker
                key={m.friend.uid}
                friend={m.friend}
                at={m.at}
                photo={friendPhotos[m.friend.uid]}
              />
            ))
          ) : (
            <FriendGroupMarker
              key={g.key}
              friends={g.members.map((m) => m.friend)}
              photos={friendPhotos}
              coordinate={g.center}
              onPress={() => {
                // Zoom in until they separate (they fan out when very close).
                setFollowUser(false);
                setCompassMode(false);
                mapRef.current?.animateCamera?.(
                  {
                    center: g.center,
                    zoom: Math.min(20, Math.max(mapZoom + 2, 19)),
                  },
                  { duration: 500 },
                );
              }}
            />
          ),
        )}

        {uniqueCommunity.map((loc) => (
          <CommunityLocationMarker
            key={loc.id}
            loc={loc}
            onPress={() => {
              setSelected({
                ...loc,
                description: loc.description || "Community submitted",
              });
              setDirections(null);
              setNavigating(false);
            }}
          />
        ))}

        {events
          .filter((ev) => ev.latitude && ev.longitude)
          .map((ev) => (
            <Marker
              key={ev.id}
              coordinate={{ latitude: ev.latitude, longitude: ev.longitude }}
              onPress={() => setSelectedEvent(ev)}
              anchor={{ x: 0.5, y: 1 }}
              tracksViewChanges={false}
            >
              <View
                style={[
                  mStyles.pin,
                  { backgroundColor: "#d97706", borderColor: "#fef3c7" },
                ]}
              >
                <Calendar size={14} color="#fff" strokeWidth={2.4} />
              </View>
              <View style={[mStyles.pinTail, { borderTopColor: "#d97706" }]} />
            </Marker>
          ))}

        {selected?.isGooglePoi && (
          <Marker
            coordinate={{
              latitude: selected.latitude,
              longitude: selected.longitude,
            }}
            anchor={{ x: 0.5, y: 1 }}
            tracksViewChanges={Platform.OS === "android"}
          >
            <View
              style={[
                mStyles.pin,
                { backgroundColor: "#1A73E8", borderColor: "#e8f0fe" },
              ]}
            >
              <MapPin size={14} color="#fff" strokeWidth={2.4} />
            </View>
            <View style={[mStyles.pinTail, { borderTopColor: "#1A73E8" }]} />
          </Marker>
        )}

        {navigating && routeSplit.traveled.length > 1 && (
          <Polyline
            coordinates={routeSplit.traveled}
            strokeColor="#9bbcf5"
            strokeWidth={6}
            lineCap="round"
          />
        )}
        {routeSplit.remaining.length > 1 && (
          <Polyline
            coordinates={routeSplit.remaining}
            strokeColor="#1A73E8"
            strokeWidth={navigating ? 8 : 5}
            lineCap="round"
            lineJoin="round"
          />
        )}
      </MapView>

      {/* ── OVERLAYS ── */}
      {renderNavBanner()}
      {renderNavEtaBar()}

      {/* ── PROXIMITY PILL ── */}
      {navigating &&
        userLocation &&
        selected &&
        distanceToDestination <= 40 && (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              bottom: stepsExpanded
                ? Platform.OS === "ios"
                  ? 360
                  : 335
                : Platform.OS === "ios"
                  ? 150
                  : 130,
              left: 0,
              right: 0,
              alignItems: "center",
              zIndex: 50,
            }}
          >
            <View
              style={{
                backgroundColor:
                  distanceToDestination <= 20 ? "#1a5c38" : "#1A73E8",
                borderRadius: 22,
                paddingHorizontal: 20,
                paddingVertical: 10,
              }}
            >
              <Text style={{ color: "#fff", fontWeight: "800", fontSize: 15 }}>
                {distanceToDestination <= 20
                  ? "📍 You're here"
                  : `📍 Very close · ${Math.round(distanceToDestination)} m`}
              </Text>
            </View>
          </View>
        )}

      {/* ── COMPASS POINTER (auto-shows under 200m while navigating) ── */}
      {navigating &&
        userLocation &&
        selected &&
        distanceToDestination <= 200 &&
        distanceToDestination > 15 && (
          <View
            style={{
              position: "absolute",
              bottom: stepsExpanded
                ? Platform.OS === "ios"
                  ? 360
                  : 335
                : Platform.OS === "ios"
                  ? 150
                  : 130,
              left: 0,
              right: 0,
            }}
          >
            <CompassPointer
              userLat={userLocation.latitude}
              userLng={userLocation.longitude}
              destLat={selected.latitude}
              destLng={selected.longitude}
              distanceMetres={distanceToDestination}
            />
          </View>
        )}

      {/* Services chip — under the top bar, like Google Maps' chips */}
      {!navigating &&
        !directions &&
        !loadingDirs &&
        activeTab === "home" &&
        !searchFocused &&
        !selected &&
        !selectedEvent &&
        search.length === 0 && (
          <MarketplaceFab
            style={{ top: "38%", right: 16 }}
            onPress={() => {
              if (
                requireAccount(
                  "Sign in to browse, post and rate campus services.",
                )
              )
                router.push("./service");
            }}
          />
        )}

      {/* Re-centre button */}
      {navigating && !followUser && (
        <TouchableOpacity
          style={[
            styles.recentreBtn,
            {
              bottom: stepsExpanded
                ? Platform.OS === "ios"
                  ? 420
                  : 400
                : Platform.OS === "ios"
                  ? 125
                  : 108,
            },
          ]}
          onPress={() => {
            setFollowUser(true);
            if (userLocation)
              mapRef.current?.animateCamera(
                {
                  center: {
                    latitude: userLocation.latitude,
                    longitude: userLocation.longitude,
                  },
                  zoom: travelMode === "driving" ? 17 : 19,
                  pitch: travelMode === "driving" ? 55 : 65,
                  heading: smoothedHeading,
                },
                { duration: 600 },
              );
          }}
          activeOpacity={0.85}
        >
          <View style={styles.recentreBtnInner}>
            <LocateFixed size={22} color="#1A73E8" strokeWidth={2.2} />
          </View>
        </TouchableOpacity>
      )}

      {/* ── TOP BAR ── */}
      {!navigating && (
        <View style={styles.topBar}>
          <View style={styles.topLeft}>
            <Text style={styles.appName}>
              Campus<Text style={styles.appNameAccent}>Nav</Text>
            </Text>
            <Text style={[styles.tagline, { flexShrink: 1 }]} numberOfLines={2}>
              {myUni.coverage === "available"
                ? "Find • Explore • Connect"
                : `${myUni.name} · ${COVERAGE_LABEL[myUni.coverage]}`}
            </Text>
          </View>
          <TouchableOpacity
            style={[
              styles.sharingPill,
              !sharingLocation && styles.sharingPillOff,
            ]}
            onPress={() => handleNavPress("friends")}
          >
            {sharingLocation ? (
              <View style={styles.pillIconRing}>
                <MapPin size={9} color="#1a5c38" strokeWidth={2.6} />
              </View>
            ) : (
              <EyeOff size={14} color="#555" strokeWidth={2.4} />
            )}
            <View
              style={[
                styles.pillDot,
                { backgroundColor: sharingLocation ? "#2fae60" : "#aaa" },
              ]}
            />
            <Text style={styles.sharingPillText}>
              {sharingLocation ? "Live" : "Hidden"}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.accountBtn}
            onPress={() => {
              if (
                requireAccount(
                  "Sign in to see your profile, your listings and your settings.",
                )
              )
                router.push("../account");
            }}
            activeOpacity={0.8}
          >
            <User size={22} color="#1a5c38" strokeWidth={2.2} />
          </TouchableOpacity>
          {friendRequests.length + totalUnread > 0 && (
            <View style={styles.requestBadge}>
              <Text style={styles.requestBadgeText}>
                {friendRequests.length + totalUnread}
              </Text>
            </View>
          )}
        </View>
      )}

      {/* ── SELECTED CARD ── */}
      {selected &&
        selected.id !== "__me__" &&
        !directions &&
        !loadingDirs &&
        activeTab === "home" &&
        !navigating && (
          <SelectedLocationCard
            selected={selected}
            userLocation={userLocation}
            onGetDirections={handleGetDirections}
            onClose={() => setSelected(null)}
          />
        )}

      {/* ── MY LOCATION CARD ── */}
      {selected &&
        selected.id === "__me__" &&
        !directions &&
        !loadingDirs &&
        activeTab === "home" &&
        !navigating && (
          <View style={styles.meCard}>
            <View style={styles.meHeader}>
              <View style={styles.meIconBox}>
                <LocateFixed size={20} color="#1A73E8" strokeWidth={2.4} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.meTitle}>You're here</Text>
                <Text style={styles.meDesc} numberOfLines={3}>
                  {selected.description}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setSelected(null)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <X size={18} color="#999" strokeWidth={2.4} />
              </TouchableOpacity>
            </View>
            <View style={styles.meMetaRow}>
              <View style={styles.meChip}>
                <Text style={styles.meChipText}>
                  {isOnCampus(selected.latitude, selected.longitude)
                    ? "On campus"
                    : "Off campus"}
                </Text>
              </View>
              <Text style={styles.meCoords}>Updated just now</Text>
            </View>
            <TouchableOpacity
              style={styles.meShareBtn}
              onPress={handleShareLocation}
              activeOpacity={0.85}
            >
              <MapPin size={16} color="#fff" strokeWidth={2.4} />
              <Text style={styles.meShareText}>Share my location</Text>
            </TouchableOpacity>
          </View>
        )}

      {/* ── EVENT POPUP ── */}
      {selectedEvent && !directions && !loadingDirs && !navigating && (
        <View style={styles.selectedCard}>
          <View style={[styles.eventIconBox, { marginRight: 12 }]}>
            <Calendar size={22} color="#d97706" strokeWidth={2.2} />
          </View>
          <View style={styles.selectedInfo}>
            <Text style={styles.selectedName}>{selectedEvent.name}</Text>
            <Text style={styles.selectedCoords}>
              {selectedEvent.date}
              {selectedEvent.time ? ` · ${selectedEvent.time}` : ""}
            </Text>
          </View>
          <TouchableOpacity
            style={styles.directionsBtn}
            onPress={() => {
              setSelected({
                name: selectedEvent.name,
                latitude: selectedEvent.latitude,
                longitude: selectedEvent.longitude,
                description: `📍 ${selectedEvent.locationName || selectedEvent.location || ""}`,
                icon: selectedEvent.icon || "📌",
              });
              setSelectedEvent(null);
            }}
          >
            <Text style={styles.directionsBtnText}>Directions</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setSelectedEvent(null)}
            style={{ paddingLeft: 8 }}
          >
            <X size={16} color="#999" strokeWidth={2.4} />
          </TouchableOpacity>
        </View>
      )}

      {/* ── BOTTOM SHEET ── */}
      {!navigating && (
        <View
          {...sheetBodyPan.panHandlers}
          style={[
            styles.keyboardAvoid,
            {
              bottom:
                Platform.OS === "ios" || Platform.OS === "web"
                  ? keyboardHeight
                  : 0,
            },
          ]}
        >
          {/* White "skirt" under the panel: if the screen is ever measured a
              little short, the space below stays white instead of a gap. */}
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: "100%",
              height: 400,
              backgroundColor: "#fff",
            }}
          />
          <Animated.View
            style={[
              styles.bottomSheet,
              bottomSheetTall && {
                maxHeight: Math.min(520, SCREEN_HEIGHT - keyboardHeight - 140),
              },
              (activeTab === "friends" || activeTab === "events") &&
                !directions && {
                  height: sheetHeightAnim as any,
                  maxHeight: SCREEN_HEIGHT,
                },
            ]}
          >
            <ScrollView
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              showsVerticalScrollIndicator={false}
              style={
                (activeTab === "friends" || activeTab === "events") &&
                !directions
                  ? { flex: 1 }
                  : undefined
              }
              contentContainerStyle={{
                flexGrow: 1,
                // keeps the half sheet scrollable so a swipe always registers
                paddingBottom:
                  (activeTab === "friends" && !friendsExpanded) ||
                  (activeTab === "events" && !eventsExpanded)
                    ? Math.round(SCREEN_HEIGHT * 0.3)
                    : 0,
              }}
              key={sheetKey}
              ref={sheetScrollRef}
              bounces={false}
              overScrollMode="never"
              scrollEventThrottle={16}
              onScroll={(e) => {
                sheetScrollYRef.current = e.nativeEvent.contentOffset.y;
                if (
                  activeTab === "events" &&
                  !eventsExpandedRef.current &&
                  e.nativeEvent.contentOffset.y > 12
                )
                  toggleEventsSheet(true);
                if (
                  activeTab === "friends" &&
                  !friendsExpandedRef.current &&
                  e.nativeEvent.contentOffset.y > 12
                )
                  toggleFriendsSheet(true);
              }}
              onScrollEndDrag={(e) => {
                if (
                  activeTab === "events" &&
                  eventsExpandedRef.current &&
                  e.nativeEvent.contentOffset.y < -999999
                )
                  toggleEventsSheet(false);
                if (
                  activeTab === "friends" &&
                  friendsExpandedRef.current &&
                  e.nativeEvent.contentOffset.y < -40
                )
                  toggleFriendsSheet(false);
              }}
            >
              {renderBottomContent()}
            </ScrollView>
            {!directions && !loadingDirs && !searchFocused && (
              <View style={styles.bottomNavWrap}>
                <View style={styles.bottomNavBar}>
                  {NAV_LEFT.map(renderNavItem)}
                  <View style={{ width: CENTER_GAP }} />
                  {NAV_RIGHT.map(renderNavItem)}
                </View>
                <TouchableOpacity
                  style={styles.navCenterBtn}
                  activeOpacity={0.85}
                  onPress={handleRecenter}
                >
                  {compassMode ? (
                    <Compass size={24} color="#fff" strokeWidth={2.2} />
                  ) : (
                    <Navigation
                      size={24}
                      color="#fff"
                      strokeWidth={2.2}
                      fill={followUser ? "#fff" : "none"}
                    />
                  )}
                </TouchableOpacity>
              </View>
            )}
          </Animated.View>
        </View>
      )}

      {/* ── NAVIGATION STEPS SHEET ── */}
      {navigating && directions && null}

      {/* ── CHAT ── */}
      {chatWith && (
        <ChatScreen
          userId={userId}
          friend={chatWith}
          photo={friendPhotos[chatWith.uid]}
          myName={userName}
          onClose={() => setChatWith(null)}
        />
      )}

      {/* ── AR MODE OVERLAY ── */}
      {arMode && navigating && directions && selected && userLocation && (
        <ARNavigationGate
          userLocation={userLocation}
          destination={selected}
          heading={smoothedHeading}
          currentInstruction={stripHtml(
            (directions.steps[activeStep] as any)?.instruction ?? "",
          )}
          distanceToNext={(directions.steps[activeStep] as any)?.distance ?? ""}
          nextManeuver={(directions.steps[activeStep] as any)?.maneuver ?? ""}
          eta={liveEta || directions.totalDuration}
          onExit={() => setArMode(false)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },

  // ── Navigation redesign ──
  navDistBig: {
    fontSize: 32,
    fontWeight: "800",
    color: "#fff",
    letterSpacing: -0.5,
  },
  navHint: { fontSize: 13, color: "rgba(255,255,255,0.8)", marginTop: 2 },
  navFabRow: {
    alignItems: "flex-end",
    paddingRight: 12,
    paddingTop: 12,
    gap: 10,
  },
  navFab: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "#fff",
    justifyContent: "center",
    alignItems: "center",
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 6,
  },
  nbBar: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    maxWidth: PANEL_MAX_WIDTH,
    backgroundColor: "#fff",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: Platform.OS === "ios" ? 30 : 16,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 14,
  },
  nbHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#d5d9d7",
  },
  nbSteps: { maxHeight: SCREEN_HEIGHT * 0.38, marginTop: 8, marginBottom: 12 },
  nbRow: { flexDirection: "row", alignItems: "center", marginTop: 6 },
  nbEnd: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#e53935",
    justifyContent: "center",
    alignItems: "center",
  },
  nbCenter: { flex: 1, alignItems: "center" },
  nbMain: { fontSize: 24, fontWeight: "800", color: "#1a5c38" },
  nbSub: { fontSize: 13, color: "#666", marginTop: 1 },
  nbToggle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#f1f3f4",
    justifyContent: "center",
    alignItems: "center",
  },
  dirDurationNew: { fontSize: 26, fontWeight: "800", color: "#1a5c38" },
  dirMeta: { fontSize: 13, color: "#777", marginTop: 2 },
  dirDest: { fontSize: 12, color: "#999", marginTop: 2 },
  stepHint: { fontSize: 12, color: "#8a94a0", marginTop: 2 },

  // ── Loading splash overlay ──
  splashOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 9999,
    elevation: 9999,
  },
  splashLogoWrap: { flex: 1, alignItems: "center", justifyContent: "center" },
  splashLogo: {
    width: Math.min(SCREEN_WIDTH * 0.85, 360),
    height: Math.min(SCREEN_WIDTH * 0.85, 360),
  },
  splashBrandTag: { alignItems: "center", paddingBottom: 48 },
  splashBrandFrom: { fontSize: 13, color: "#999", marginBottom: 2 },
  splashBrandName: {
    fontSize: 16,
    fontWeight: "700",
    color: "#1a5c38",
    letterSpacing: 0.3,
  },

  // ── Events (redesign) ──
  evSearchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#f1f5f3",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 16,
  },
  evSearchInput: { flex: 1, fontSize: 14, color: "#222", padding: 0 },
  evHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 14,
  },
  evHeaderIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#1a5c38",
    justifyContent: "center",
    alignItems: "center",
  },
  evTitle: { fontSize: 22, fontWeight: "800", color: "#111" },
  evSubtitle: { fontSize: 12, color: "#777", marginTop: 1 },
  evChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 22,
    backgroundColor: "#f1f5f3",
    marginRight: 8,
  },
  evChipActive: { backgroundColor: "#1a5c38" },
  evChipText: { fontSize: 12, fontWeight: "700", color: "#555" },
  evChipTextActive: { color: "#fff" },
  evChipCount: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    backgroundColor: "#dfe9e3",
    justifyContent: "center",
    alignItems: "center",
  },
  evChipCountActive: { backgroundColor: "rgba(255,255,255,0.25)" },
  evChipCountText: { fontSize: 10, fontWeight: "700", color: "#1a5c38" },
  evFeatured: {
    flexDirection: "row",
    backgroundColor: "#f0f7f3",
    borderRadius: 18,
    overflow: "hidden",
    marginBottom: 18,
    borderWidth: 1,
    borderColor: "#e0ede8",
  },
  evFeaturedImg: { width: 128, minHeight: 170, alignSelf: "stretch" },
  evFeaturedBody: { flex: 1, padding: 12 },
  evBadge: {
    alignSelf: "flex-start",
    backgroundColor: "#1a5c38",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginBottom: 6,
  },
  evBadgeText: { color: "#fff", fontSize: 10, fontWeight: "800" },
  evFeatTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: "#111",
    marginBottom: 6,
  },
  evMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 3,
  },
  evMetaText: { fontSize: 12, color: "#555", flex: 1 },
  evDesc: { fontSize: 12, color: "#777", marginTop: 6, lineHeight: 17 },
  evViewBtn: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 4,
    backgroundColor: "#1a5c38",
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginTop: 10,
  },
  evViewBtnText: { color: "#fff", fontSize: 12, fontWeight: "700" },
  evRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#eef0ef",
    padding: 10,
    marginBottom: 10,
  },
  evThumb: { width: 76, height: 76, borderRadius: 12, marginRight: 12 },
  evThumbPlaceholder: {
    backgroundColor: "#fef3c7",
    justifyContent: "center",
    alignItems: "center",
  },
  evRowBody: { flex: 1 },
  evRowTitle: { fontSize: 14, fontWeight: "800", color: "#111" },
  evPill: {
    alignSelf: "flex-start",
    backgroundColor: "#e8f5ee",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 2,
    marginTop: 4,
  },
  evPillText: { fontSize: 10, fontWeight: "700", color: "#1a5c38" },

  // ── Friends (redesign) ──
  fHandleZone: { alignItems: "center", paddingVertical: 10, marginTop: -8 },
  fHandle: {
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: "#d5d9d7",
  },
  fHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 14,
  },
  fHeaderIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#1a5c38",
    justifyContent: "center",
    alignItems: "center",
  },
  fTitle: { fontSize: 22, fontWeight: "800", color: "#111" },
  fSubtitle: { fontSize: 12, color: "#777", marginTop: 1 },
  fShareLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: "#4a8c63",
    marginTop: -2,
  },
  fWhoRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#eef7f1",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
  },
  fWhoText: { flex: 1, fontSize: 13.5, fontWeight: "600", color: "#1a5c38" },
  fWhoChange: { fontSize: 13, fontWeight: "800", color: "#1a5c38" },
  fWhoBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "center",
    alignItems: "center",
    padding: 18,
  },
  fWhoSheet: {
    width: "100%",
    maxWidth: 420,
    backgroundColor: "#fff",
    borderRadius: 18,
    padding: 16,
  },
  fWhoHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  fWhoTitle: { fontSize: 17, fontWeight: "800", color: "#111" },
  fWhoOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1.5,
    borderColor: "#e3e8e4",
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
  },
  fWhoOptionOn: { borderColor: "#1a5c38", backgroundColor: "#f3faf5" },
  fWhoRadio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: "#bbb",
    alignItems: "center",
    justifyContent: "center",
  },
  fWhoRadioOn: { borderColor: "#1a5c38", backgroundColor: "#1a5c38" },
  fWhoOptionText: { fontSize: 14.5, fontWeight: "600", color: "#222" },
  fWhoHint: { fontSize: 12.5, color: "#777", marginVertical: 6 },
  fWhoFriend: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#f0f0f0",
  },
  fWhoFriendName: { flex: 1, fontSize: 14.5, fontWeight: "600", color: "#222" },
  fWhoDone: {
    marginTop: 12,
    backgroundColor: "#1a5c38",
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  fWhoDoneText: { color: "#fff", fontSize: 15, fontWeight: "800" },
  fTabs: {
    flexDirection: "row",
    backgroundColor: "#f1f5f3",
    borderRadius: 24,
    padding: 4,
    marginBottom: 16,
  },
  fTab: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 9,
    borderRadius: 20,
  },
  fTabActive: { backgroundColor: "#1a5c38" },
  fTabText: { fontSize: 12, fontWeight: "700", color: "#555" },
  fTabTextActive: { color: "#fff" },
  fTabCount: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    backgroundColor: "#dfe9e3",
    justifyContent: "center",
    alignItems: "center",
  },
  fTabCountActive: { backgroundColor: "rgba(255,255,255,0.25)" },
  fTabCountText: { fontSize: 10, fontWeight: "700", color: "#1a5c38" },
  fLiveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#2fae60",
  },
  fSectionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 10,
  },
  fSectionTitle: { fontSize: 16, fontWeight: "800", color: "#111" },
  fNearbyCard: {
    width: 104,
    alignItems: "center",
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#eef0ef",
    paddingVertical: 12,
    marginRight: 10,
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 1,
  },
  fNearbyName: { fontSize: 13, fontWeight: "700", color: "#111", marginTop: 8 },
  fNearbyDist: { fontSize: 11, color: "#777", marginTop: 2 },
  fOnlineBadge: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 13,
    height: 13,
    borderRadius: 7,
    backgroundColor: "#2fae60",
    borderWidth: 2,
    borderColor: "#fff",
  },
  fRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: "#f0f0f0",
  },
  fRowName: { fontSize: 15, fontWeight: "700", color: "#111" },
  fRowSub: { fontSize: 12, color: "#888", marginTop: 3 },
  fRowPlace: {
    fontSize: 12,
    color: "#1a5c38",
    fontWeight: "700",
    marginTop: 3,
  },
  fCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#e8f5ee",
    justifyContent: "center",
    alignItems: "center",
    marginLeft: 8,
  },
  fFindBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#f1f5f3",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginBottom: 12,
  },
  fFindInput: { flex: 1, fontSize: 14, color: "#222", padding: 0 },
  fsWrap: { flex: 1, backgroundColor: "#fff" },
  fsHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingTop: Platform.OS === "web" ? 16 : 54,
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#eef1ee",
  },
  fsBack: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#EAF6EE",
    alignItems: "center",
    justifyContent: "center",
  },
  fsInputBox: { flex: 1, marginBottom: 0 },
  fsContent: { padding: 16, paddingBottom: 40 },
  fsHint: { fontSize: 13, color: "#888", marginBottom: 14 },
  fNoResults: {
    backgroundColor: "#fff8e1",
    borderRadius: 14,
    padding: 12,
    marginBottom: 12,
    gap: 10,
  },
  fNoResultsText: { fontSize: 13, color: "#7a5300", lineHeight: 18 },
  fNoResultsBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#1a5c38",
    borderRadius: 12,
    paddingVertical: 11,
  },
  fNoResultsBtnText: { color: "#fff", fontSize: 14, fontWeight: "800" },
  fInviteBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#EAF6EE",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#d3ebdc",
  },
  fInviteIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#1a5c38",
    alignItems: "center",
    justifyContent: "center",
  },
  fInviteTitle: { fontSize: 14, fontWeight: "800", color: "#1a5c38" },
  fInviteSub: { fontSize: 11.5, color: "#4a6b58", marginTop: 1 },
  fBanner: {
    backgroundColor: "#f0f7f3",
    borderRadius: 16,
    padding: 14,
    marginTop: 14,
    marginBottom: 8,
  },
  fBannerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  fBannerTitle: { fontSize: 14, fontWeight: "800", color: "#111" },
  fBannerSub: { fontSize: 12, color: "#666", marginTop: 2 },
  fBannerBtn: {
    backgroundColor: "#1a5c38",
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  fBannerBtnText: { color: "#fff", fontSize: 13, fontWeight: "700" },
  map: { flex: 1 },
  fMsgBadge: {
    position: "absolute",
    top: -4,
    right: -4,
    backgroundColor: "#e74c3c",
    borderRadius: 9,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1.5,
    borderColor: "#fff",
  },
  fMsgBadgeText: { color: "#fff", fontSize: 10, fontWeight: "800" },

  coverageNote: {
    position: "absolute",
    top: 132,
    left: 16,
    right: 16,
    maxWidth: PANEL_MAX_WIDTH - 32,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#fff",
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 12,
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  coverageNoteText: { flex: 1, fontSize: 12.5, color: "#333", lineHeight: 17 },
  topBar: {
    position: "absolute",
    top: 55,
    left: 16,
    right: 16,
    maxWidth: PANEL_MAX_WIDTH - 32,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#fff",
    borderRadius: 22,
    paddingVertical: 12,
    paddingHorizontal: 16,
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  topBarOld: {
    position: "absolute",
    top: 55,
    left: 16,
    right: 16,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#fff",
    borderRadius: 14,
    padding: 12,
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 5,
  },
  topLeft: { flex: 1 },
  appName: {
    fontSize: 22,
    fontWeight: "800",
    color: "#0f172a",
    letterSpacing: -0.3,
  },
  appNameAccent: { color: "#1a5c38" },
  tagline: {
    fontSize: 11,
    color: "#94a3b8",
    fontWeight: "500",
    marginTop: 2,
  },
  campusSubtitle: {
    fontSize: 11,
    color: "#4a8c63",
    fontWeight: "600",
    marginTop: 1,
  },
  sharingPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: "#e8f5ee",
    marginRight: 10,
  },
  sharingPillOff: { backgroundColor: "#eee" },
  pillIconRing: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: "#1a5c38",
    justifyContent: "center",
    alignItems: "center",
  },
  pillDot: { width: 5, height: 5, borderRadius: 3 },
  sharingPillOld: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: "#eee",
    marginRight: 6,
  },
  sharingPillActive: { backgroundColor: "#e8f5ee" },
  sharingPillText: { fontSize: 12, fontWeight: "700", color: "#0f172a" },
  requestBadge: {
    position: "absolute",
    top: 6,
    right: 12,
    backgroundColor: "#e74c3c",
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: "#fff",
  },
  requestBadgeOld: {
    backgroundColor: "#e74c3c",
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 8,
    paddingHorizontal: 5,
  },
  requestBadgeText: { color: "#fff", fontSize: 11, fontWeight: "700" },

  selectedCard: {
    position: "absolute",
    top: 130,
    left: 16,
    right: 80,
    maxWidth: PANEL_MAX_WIDTH - 32,
    backgroundColor: "#fff",
    borderRadius: 14,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 5,
  },
  selectedIcon: { fontSize: 28, marginRight: 12 },
  selectedInfo: { flex: 1 },
  selectedName: { fontSize: 14, fontWeight: "700", color: "#1a5c38" },
  selectedCoords: { fontSize: 12, color: "#999", marginTop: 2 },
  closeText: { fontSize: 16, color: "#999" },
  directionsBtn: {
    backgroundColor: "#1A73E8",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  directionsBtnText: { color: "#fff", fontSize: 12, fontWeight: "700" },

  navBannerContainer: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    maxWidth: PANEL_MAX_WIDTH,
    zIndex: 20,
  },
  reroutingOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#e8711a",
    paddingVertical: 10,
  },
  reroutingOverlayText: { color: "#fff", fontWeight: "700", fontSize: 14 },
  navBannerCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1A73E8",
    paddingTop: Platform.OS === "ios" ? 54 : 32,
    paddingBottom: 14,
    paddingHorizontal: 16,
  },
  navArrowBox: {
    width: 52,
    height: 52,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.18)",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 14,
  },
  navArrowText: { fontSize: 28, color: "#fff", fontWeight: "900" },
  navInstructionBox: { flex: 1 },
  navInstructionText: {
    fontSize: 18,
    fontWeight: "700",
    color: "#fff",
    lineHeight: 24,
  },
  navInstructionDist: {
    fontSize: 13,
    color: "rgba(255,255,255,0.8)",
    marginTop: 3,
  },
  muteBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(255,255,255,0.18)",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginLeft: 10,
  },
  navNextStrip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#155bb5",
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  navNextLabel: {
    fontSize: 12,
    color: "rgba(255,255,255,0.7)",
    marginRight: 4,
  },
  navNextArrow: {
    fontSize: 14,
    color: "#fff",
    fontWeight: "700",
    marginRight: 6,
  },
  navNextText: { fontSize: 13, color: "#fff", flex: 1 },
  navNextDist: { fontSize: 12, color: "rgba(255,255,255,0.7)", marginLeft: 8 },

  etaBar: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    maxWidth: PANEL_MAX_WIDTH,
    backgroundColor: "#fff",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 14,
    paddingBottom: Platform.OS === "ios" ? 32 : 14,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 12,
  },
  etaItem: { alignItems: "center", flex: 1 },
  etaValue: { fontSize: 16, fontWeight: "700", color: "#222" },
  etaLabel: {
    fontSize: 11,
    color: "#888",
    marginTop: 2,
    textTransform: "capitalize",
  },
  etaDivider: { width: 1, height: 32, backgroundColor: "#eee" },
  etaEndBtn: {
    backgroundColor: "#e8f0fe",
    borderRadius: 10,
    paddingHorizontal: 18,
    paddingVertical: 10,
    marginLeft: 16,
  },
  etaEndText: { color: "#1A73E8", fontWeight: "700", fontSize: 14 },

  navStepsSheet: {
    position: "absolute",
    bottom: Platform.OS === "ios" ? 112 : 88,
    left: 0,
    right: 0,
    maxWidth: PANEL_MAX_WIDTH,
    backgroundColor: "#fff",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: SCREEN_HEIGHT * 0.35,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 12,
    paddingHorizontal: 16,
    paddingTop: 8,
    overflow: "hidden",
  },

  recentreBtn: {
    position: "absolute",
    bottom: Platform.OS === "ios" ? 420 : 400,
    right: 16,
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 8,
  },
  recentreBtnInner: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#fff",
    justifyContent: "center",
    alignItems: "center",
  },
  recentreBtnIcon: { fontSize: 26, color: "#1A73E8" },

  servicesFabText: { color: "#fff", fontSize: 15, fontWeight: "800" },
  servicesFabIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#FFD43B",
    alignItems: "center",
    justifyContent: "center",
  },
  servicesFab: {
    position: "absolute",
    top: 132,
    left: 16,
    height: 44,
    paddingLeft: 8,
    paddingRight: 16,
    borderRadius: 22,
    flexDirection: "row",
    gap: 8,
    backgroundColor: "#1a5c38",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: "#fff",
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 8,
  },

  keyboardAvoid: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    maxWidth: PANEL_MAX_WIDTH,
  },
  bottomSheet: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 16,
    paddingBottom: Platform.OS === "ios" ? 34 : 16,
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 10,
  },
  bottomSheetTall: { maxHeight: 520 },

  loadingRow: { flexDirection: "row", alignItems: "center", padding: 20 },
  loadingTitle: { fontSize: 16, fontWeight: "700", color: "#222" },
  loadingSubtitle: { fontSize: 13, color: "#888", marginTop: 2 },

  dirSummaryRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 10,
  },
  dirDuration: { fontSize: 20, fontWeight: "800", color: "#222" },
  dirDistMode: {
    fontSize: 13,
    color: "#888",
    marginTop: 2,
    textTransform: "capitalize",
  },
  dirActions: {
    flexDirection: "row",
    alignItems: "center",
    marginLeft: "auto",
    gap: 10,
  },
  startNavBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#1A73E8",
    borderRadius: 10,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  stopNavBtn: { backgroundColor: "#e53935" },
  startNavBtnText: { color: "#fff", fontSize: 14, fontWeight: "700" },
  cancelBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#f0f0f0",
    justifyContent: "center",
    alignItems: "center",
  },
  cancelBtnText: { color: "#555", fontSize: 16, fontWeight: "700" },

  progressBar: {
    height: 3,
    backgroundColor: "#eee",
    borderRadius: 2,
    marginBottom: 12,
    overflow: "hidden",
  },
  progressFill: { height: 3, backgroundColor: "#1A73E8", borderRadius: 2 },

  modeRow: { flexDirection: "row", gap: 10, marginBottom: 12 },
  modeBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: "#ddd",
    backgroundColor: "#f5f5f5",
    paddingVertical: 9,
  },
  modeBtnActive: { backgroundColor: "#e8f0fe", borderColor: "#1A73E8" },
  modeBtnIcon: { fontSize: 16 },
  modeBtnText: { fontSize: 13, fontWeight: "600", color: "#555" },
  modeBtnTextActive: { color: "#1A73E8" },

  stepsList: { maxHeight: 220 },
  stepRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: "#f0f0f0",
  },
  stepRowActive: { backgroundColor: "#e8f0fe", borderRadius: 10 },
  stepRowDone: { opacity: 0.5 },
  stepBullet: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#f0f0f0",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
    flexShrink: 0,
  },
  stepBulletActive: { backgroundColor: "#1A73E8" },
  stepBulletDone: { backgroundColor: "#34a853" },
  stepBulletText: { fontSize: 15, color: "#555" },
  stepBulletTextLight: { color: "#fff" },
  stepBody: { flex: 1 },
  stepInstruction: {
    fontSize: 13,
    fontWeight: "600",
    color: "#333",
    lineHeight: 18,
  },
  stepInstructionActive: { color: "#1A73E8" },
  stepInstructionDone: { color: "#888" },
  stepMeta: { fontSize: 12, color: "#999", marginTop: 3 },
  stepActivePip: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#1A73E8",
    alignSelf: "center",
    marginLeft: 8,
  },

  bottomNavWrap: { paddingTop: 26 },
  bottomNavBar: {
    flexDirection: "row",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: "#eef0ef",
    paddingTop: 12,
    // On the iPhone home-screen app, keep the buttons above the home bar.
    paddingBottom:
      Platform.OS === "web"
        ? ("calc(var(--cn-sab, env(safe-area-inset-bottom)) + 2px)" as any)
        : 2,
  },
  navItem: { flex: 1, alignItems: "center", paddingVertical: 2 },
  navActiveBar: { width: 22, height: 3, borderRadius: 2, marginTop: 5 },
  navCenterBtn: {
    position: "absolute",
    top: 0,
    left: "50%",
    marginLeft: -31,
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: "#1a5c38",
    borderWidth: 5,
    borderColor: "rgba(47,174,96,0.25)",
    justifyContent: "center",
    alignItems: "center",
    shadowColor: "#1a5c38",
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  accountBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#e8f5ee",
    justifyContent: "center",
    alignItems: "center",
  },
  accountBtnOld: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#e8f5ee",
    justifyContent: "center",
    alignItems: "center",
    marginLeft: 2,
  },
  navIcon: { fontSize: 22 },
  navLabel: { fontSize: 10, color: "#999", marginTop: 4 },
  navActive: { color: "#1A73E8", fontWeight: "700" },
  navBadge: {
    position: "absolute",
    top: -4,
    right: -6,
    backgroundColor: "#e74c3c",
    borderRadius: 8,
    minWidth: 16,
    height: 16,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 3,
  },
  navBadgeText: { color: "#fff", fontSize: 9, fontWeight: "700" },

  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#eee",
    paddingHorizontal: 14,
    paddingVertical: 13,
    marginBottom: 12,
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  searchIcon: { fontSize: 16, marginRight: 8 },
  searchInput: { flex: 1, fontSize: 16, color: "#222" },
  clearText: { fontSize: 14, color: "#999", paddingHorizontal: 4 },
  filterRow: { marginBottom: 10 },
  filterChip: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: "#ddd",
    backgroundColor: "#f5f5f5",
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginRight: 8,
  },
  filterChipIcon: { fontSize: 13, marginRight: 5 },
  filterChipText: { fontSize: 12, color: "#555", fontWeight: "600" },
  filterChipTextActive: { color: "#fff" },
  locationCount: {
    fontSize: 13,
    color: "#888",
    textAlign: "center",
    marginTop: 4,
    marginBottom: 8,
  },
  searchResults: { maxHeight: 220, marginBottom: 8 },
  searchFocusedPanel: { maxHeight: 320, marginBottom: 8 },
  searchSectionLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#999",
    textTransform: "uppercase",
    letterSpacing: 0.3,
    marginTop: 10,
    marginBottom: 4,
  },
  resultItem: {
    flexDirection: "row",
    alignItems: "center",
    padding: 11,
    borderBottomWidth: 1,
    borderBottomColor: "#f0f0f0",
  },
  resultIconBox: {
    width: 34,
    height: 34,
    borderRadius: 9,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  resultName: { fontSize: 14, fontWeight: "600", color: "#333" },
  resultDesc: { fontSize: 12, color: "#999", marginTop: 2 },

  previewSection: { marginBottom: 16 },
  previewHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  previewHeaderText: { fontSize: 13, fontWeight: "700", color: "#333" },
  previewSeeAll: { fontSize: 12, fontWeight: "600", color: "#1a5c38" },

  avatarStripRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  avatarStripItem: { position: "relative" },
  avatarStripAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#1a5c38",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: "#fff",
  },
  avatarStripImg: { width: 40, height: 40, borderRadius: 20 },
  avatarStripText: { color: "#fff", fontWeight: "700", fontSize: 15 },
  avatarStripDot: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: "#2fae60",
    borderWidth: 2,
    borderColor: "#fff",
  },
  avatarStripMore: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#eef2ef",
    justifyContent: "center",
    alignItems: "center",
  },
  avatarStripMoreText: { color: "#1a5c38", fontWeight: "700", fontSize: 12 },

  eventPreviewRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 4,
  },
  eventPreviewBadge: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: "#f0f7f3",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  eventPreviewBadgeDay: {
    fontSize: 15,
    fontWeight: "800",
    color: "#1a5c38",
    lineHeight: 17,
  },
  eventPreviewBadgeMonth: {
    fontSize: 10,
    fontWeight: "700",
    color: "#4a8c63",
    letterSpacing: 0.4,
  },
  eventPreviewInfo: { flex: 1 },
  eventPreviewName: { fontSize: 14, fontWeight: "700", color: "#1a1a1a" },
  eventPreviewMeta: { fontSize: 12, color: "#888", marginTop: 2 },
  eventPreviewMore: {
    fontSize: 11,
    color: "#aaa",
    marginTop: 8,
    marginLeft: 56,
  },

  tabTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#333",
    marginBottom: 12,
  },
  tabTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 12,
  },
  tabTitleText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#333",
  },
  buildingsList: { maxHeight: 360, marginBottom: 8 },
  buildingItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#f0f0f0",
  },
  buildingIconBox: {
    width: 42,
    height: 42,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  buildingIcon: { fontSize: 20 },
  buildingInfo: { flex: 1 },
  buildingName: { fontSize: 14, fontWeight: "600", color: "#333" },
  buildingDesc: { fontSize: 12, color: "#999", marginTop: 2 },
  categoryPill: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  categoryPillText: {
    fontSize: 11,
    fontWeight: "600",
    textTransform: "capitalize",
  },

  friendsScroll: { maxHeight: 400 },
  sharingCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#f0f7f3",
    borderRadius: 14,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1.5,
    borderColor: "#c8e6d4",
  },
  sharingLeft: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  sharingIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#e8f5ee",
    justifyContent: "center",
    alignItems: "center",
  },
  sharingTitle: { fontSize: 14, fontWeight: "700", color: "#1a5c38" },
  sharingSub: { fontSize: 12, color: "#4a8c63", marginTop: 2 },
  addFriendCard: {
    backgroundColor: "#fff",
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: "#eee",
    padding: 4,
    marginBottom: 12,
    shadowColor: "#000",
    shadowOpacity: 0.04,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  addFriendRow: {
    flexDirection: "row",
    alignItems: "center",
    position: "relative",
  },
  addFriendInput: {
    flex: 1,
    backgroundColor: "transparent",
    borderRadius: 10,
    padding: 11,
    paddingRight: 36,
    fontSize: 14,
    color: "#333",
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: "#888",
    marginBottom: 8,
    marginTop: 4,
  },
  sectionLabelText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#888",
  },
  tabCountBadge: {
    backgroundColor: "#e8f5ee",
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    justifyContent: "center",
    alignItems: "center",
  },
  tabCountBadgeText: { color: "#1a5c38", fontSize: 11, fontWeight: "700" },
  tabCountBadgeAmber: { backgroundColor: "#fef3c7" },
  tabCountBadgeTextAmber: { color: "#b45309" },
  onlineDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#1a5c38",
  },
  requestCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fffdf6",
    borderRadius: 14,
    padding: 11,
    marginBottom: 8,
    borderWidth: 1.5,
    borderColor: "#f5e2a8",
    shadowColor: "#000",
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  friendCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fff",
    borderRadius: 14,
    padding: 11,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#f0f0f0",
    shadowColor: "#000",
    shadowOpacity: 0.04,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  friendAvatarWrap: { position: "relative", marginRight: 11 },
  friendOnlineDot: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: "#2fae60",
    borderWidth: 2,
    borderColor: "#fff",
  },
  friendAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#1a5c38",
    justifyContent: "center",
    alignItems: "center",
  },
  friendAvatarText: { color: "#fff", fontWeight: "700", fontSize: 16 },
  friendAvatarImg: { width: 42, height: 42, borderRadius: 21 },
  friendInfo: { flex: 1 },
  friendName: { fontSize: 14, fontWeight: "700", color: "#1a1a1a" },
  friendMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 3,
  },
  friendStatusDot: { width: 6, height: 6, borderRadius: 3 },
  friendStatusDotLive: { backgroundColor: "#2fae60" },
  friendStatusDotHidden: { backgroundColor: "#ccc" },
  friendEmail: { fontSize: 12, color: "#888" },
  acceptBtn: {
    backgroundColor: "#1a5c38",
    borderRadius: 17,
    width: 34,
    height: 34,
    justifyContent: "center",
    alignItems: "center",
    marginLeft: 6,
  },
  acceptBtnText: { color: "#fff", fontWeight: "700", fontSize: 14 },
  declineBtn: {
    backgroundColor: "#f5f5f5",
    borderRadius: 17,
    width: 34,
    height: 34,
    justifyContent: "center",
    alignItems: "center",
    marginLeft: 6,
  },
  declineBtnText: { color: "#888", fontWeight: "700", fontSize: 14 },
  locateBtn: {
    backgroundColor: "#e8f0fe",
    borderRadius: 18,
    width: 36,
    height: 36,
    justifyContent: "center",
    alignItems: "center",
    marginLeft: 8,
  },
  removeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#f5f5f5",
    justifyContent: "center",
    alignItems: "center",
    marginLeft: 10,
  },
  emptyText: {
    fontSize: 13,
    color: "#aaa",
    textAlign: "center",
    marginTop: 8,
    marginBottom: 16,
  },
  resultMatchHighlight: { fontWeight: "800", color: "#1a5c38" },
  noResultsBox: { paddingVertical: 12 },
  noResultsHint: {
    fontSize: 12,
    color: "#999",
    textAlign: "center",
    marginTop: 4,
    marginBottom: 10,
  },
  noResultsChipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 8,
  },
  noResultsChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderWidth: 1.5,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginBottom: 8,
  },
  noResultsChipText: { fontSize: 12, fontWeight: "600" },
  notMappedCard: {
    backgroundColor: "#fffbeb",
    borderWidth: 1.5,
    borderColor: "#fde68a",
    borderRadius: 14,
    padding: 12,
    marginVertical: 6,
  },
  notMappedName: {
    fontSize: 14.5,
    fontWeight: "800",
    color: "#1f2937",
    flexShrink: 1,
  },
  notMappedText: {
    fontSize: 12.5,
    color: "#78350f",
    marginTop: 4,
    lineHeight: 18,
  },
  notMappedBtn: {
    alignSelf: "flex-start",
    backgroundColor: "#1a5c38",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginTop: 8,
  },
  notMappedBtnText: { color: "#fff", fontWeight: "800", fontSize: 13 },
  clearSearchBtn: { position: "absolute", right: 12, padding: 4 },
  suggestionsBox: {
    backgroundColor: "#fff",
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: "#e0ede8",
    marginBottom: 12,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOpacity: 0.07,
    shadowRadius: 6,
    elevation: 3,
  },
  suggestionRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 11,
    borderBottomWidth: 1,
    borderBottomColor: "#f0f0f0",
  },
  suggestionAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#1a5c38",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 10,
  },
  suggestionAvatarText: { color: "#fff", fontWeight: "700", fontSize: 15 },
  suggestionAvatarImg: { width: 36, height: 36, borderRadius: 18 },
  suggestionInfo: { flex: 1 },
  suggestionName: { fontSize: 14, fontWeight: "600", color: "#222" },
  suggestionSub: { fontSize: 12, color: "#888", marginTop: 1 },
  sendRequestBtn: {
    backgroundColor: "#1a5c38",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  sendRequestText: { color: "#fff", fontSize: 12, fontWeight: "700" },
  noResultsText: {
    fontSize: 13,
    color: "#aaa",
    textAlign: "center",
    marginBottom: 10,
  },

  eventCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: "#fff",
    borderRadius: 14,
    paddingVertical: 12,
    paddingLeft: 16,
    paddingRight: 10,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#f0f0f0",
    shadowColor: "#000",
    shadowOpacity: 0.04,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
    overflow: "hidden",
  },
  eventAccentBar: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
    backgroundColor: "#d97706",
  },
  eventIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "#fef3c7",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  eventInfo: { flex: 1 },
  eventName: { fontSize: 14, fontWeight: "700", color: "#1a1a1a" },
  eventDatePill: {
    alignSelf: "flex-start",
    backgroundColor: "#fef3c7",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginTop: 4,
    marginBottom: 3,
  },
  eventDatePillText: { fontSize: 11, color: "#b45309", fontWeight: "700" },
  eventLocRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 1,
  },
  eventLoc: { fontSize: 12, color: "#888" },
  eventDesc: { fontSize: 12, color: "#aaa", marginTop: 3 },
  dirArrow: { justifyContent: "center", paddingLeft: 8 },

  arBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(255,255,255,0.18)",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginLeft: 8,
  },
  arBtnText: { color: "#fff", fontSize: 12, fontWeight: "800" },

  meCard: {
    position: "absolute",
    top: 130,
    left: 16,
    right: 16,
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 14,
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 5,
  },
  meHeader: { flexDirection: "row", alignItems: "center", gap: 12 },
  meIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "#e8f0fe",
    justifyContent: "center",
    alignItems: "center",
  },
  meTitle: { fontSize: 16, fontWeight: "800", color: "#111" },
  meDesc: { fontSize: 13, color: "#666", marginTop: 2, lineHeight: 18 },
  meMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 12,
  },
  meChip: {
    backgroundColor: "#e8f5ee",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  meChipText: { fontSize: 11, fontWeight: "700", color: "#1a5c38" },
  meCoords: { fontSize: 11, color: "#999" },
  meShareBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#1a5c38",
    borderRadius: 12,
    paddingVertical: 12,
    marginTop: 12,
  },
  meShareText: { color: "#fff", fontSize: 14, fontWeight: "700" },
});
