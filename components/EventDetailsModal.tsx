// Event details pop-up. Tapping an event opens this first, so students can
// read what the event is about; directions come from the button at the bottom.
import {
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import {
  Calendar,
  Clock,
  ExternalLink,
  MapPin,
  Navigation,
  X,
} from "lucide-react-native";

type Props = {
  event: any | null;
  onClose: () => void;
  /** On-campus events: show the route on the CampusNav map. */
  onDirections: (event: any) => void;
  /** Optional "Report event" link. */
  onReport?: (event: any) => void;
};

/** Off-campus venue: open it in Google Maps (works on any phone). */
export function openEventInGoogleMaps(event: any) {
  const q =
    event.latitude && event.longitude
      ? `${event.latitude},${event.longitude}`
      : [event.locationName || event.location, event.address]
          .filter(Boolean)
          .join(", ");
  Linking.openURL(
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`,
  ).catch(() => {});
}

export function EventDetailsModal({
  event,
  onClose,
  onDirections,
  onReport,
}: Props) {
  if (!event) return null;
  const place = event.locationName || event.location || "";
  const img = event.imageBase64
    ? `data:image/jpeg;base64,${event.imageBase64}`
    : null;
  const canRoute = !!(event.latitude && event.longitude);
  const showButton = event.offCampus ? !!(place || event.address || canRoute) : canRoute;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose}>
        <Pressable style={s.sheet} onPress={() => {}}>
          <TouchableOpacity
            style={s.closeBtn}
            onPress={onClose}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel="Close"
          >
            <X size={18} color="#333" strokeWidth={2.6} />
          </TouchableOpacity>

          <ScrollView
            style={{ maxHeight: 520 }}
            contentContainerStyle={{ paddingBottom: 4 }}
            showsVerticalScrollIndicator={false}
          >
            {img ? (
              <Image source={{ uri: img }} style={s.img} resizeMode="cover" />
            ) : (
              <View style={[s.img, s.imgEmpty]}>
                <Calendar size={34} color="#d97706" strokeWidth={2} />
              </View>
            )}

            <View style={s.body}>
              <View style={s.tagRow}>
                {event.category ? (
                  <View style={s.tag}>
                    <Text style={s.tagText}>{event.category}</Text>
                  </View>
                ) : null}
                {event.offCampus ? (
                  <View style={[s.tag, { backgroundColor: "#fff3e8" }]}>
                    <Text style={[s.tagText, { color: "#c2410c" }]}>
                      OFF CAMPUS
                    </Text>
                  </View>
                ) : null}
              </View>

              <Text style={s.title}>{event.name}</Text>

              {event.date || event.time ? (
                <View style={s.meta}>
                  <Clock size={15} color="#1a5c38" strokeWidth={2.2} />
                  <Text style={s.metaText}>
                    {[event.date, event.time].filter(Boolean).join(" · ")}
                  </Text>
                </View>
              ) : null}

              {place || event.address ? (
                <View style={s.meta}>
                  <MapPin size={15} color="#1a5c38" strokeWidth={2.2} />
                  <Text style={s.metaText}>
                    {[place, event.offCampus ? event.address : null]
                      .filter(Boolean)
                      .join(", ")}
                  </Text>
                </View>
              ) : null}

              {event.description ? (
                <>
                  <Text style={s.section}>About this event</Text>
                  <Text style={s.desc}>{event.description}</Text>
                </>
              ) : null}
            </View>
          </ScrollView>

          {showButton ? (
            <TouchableOpacity
              style={s.dirBtn}
              activeOpacity={0.85}
              onPress={() => {
                if (event.offCampus) openEventInGoogleMaps(event);
                else {
                  onClose();
                  onDirections(event);
                }
              }}
            >
              {event.offCampus ? (
                <ExternalLink size={17} color="#fff" strokeWidth={2.4} />
              ) : (
                <Navigation size={17} color="#fff" strokeWidth={2.4} />
              )}
              <Text style={s.dirText}>
                {event.offCampus ? "Open in Google Maps" : "Get Directions"}
              </Text>
            </TouchableOpacity>
          ) : null}

          {onReport ? (
            <TouchableOpacity
              onPress={() => onReport(event)}
              style={{ alignSelf: "center", marginTop: 10 }}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            >
              <Text style={s.report}>Report event</Text>
            </TouchableOpacity>
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "center",
    alignItems: "center",
    padding: 18,
  },
  sheet: {
    width: "100%",
    maxWidth: 440,
    backgroundColor: "#fff",
    borderRadius: 20,
    padding: 14,
    overflow: "hidden",
  },
  closeBtn: {
    position: "absolute",
    top: 22,
    right: 22,
    zIndex: 2,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.92)",
    alignItems: "center",
    justifyContent: "center",
  },
  img: { width: "100%", height: 190, borderRadius: 14 },
  imgEmpty: {
    backgroundColor: "#fff7ed",
    alignItems: "center",
    justifyContent: "center",
  },
  body: { paddingTop: 12, paddingHorizontal: 2 },
  tagRow: { flexDirection: "row", gap: 6, marginBottom: 8, flexWrap: "wrap" },
  tag: {
    backgroundColor: "#eaf5ee",
    borderRadius: 7,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  tagText: { fontSize: 11, fontWeight: "800", color: "#1a5c38" },
  title: { fontSize: 19, fontWeight: "800", color: "#111", marginBottom: 10 },
  meta: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    marginBottom: 7,
  },
  metaText: { flex: 1, fontSize: 14, color: "#444", lineHeight: 19 },
  section: {
    fontSize: 13,
    fontWeight: "800",
    color: "#888",
    marginTop: 8,
    marginBottom: 4,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  desc: { fontSize: 14.5, color: "#333", lineHeight: 21 },
  dirBtn: {
    marginTop: 14,
    backgroundColor: "#1a5c38",
    borderRadius: 12,
    paddingVertical: 13,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  dirText: { color: "#fff", fontSize: 15, fontWeight: "800" },
  report: { fontSize: 12, color: "#999", fontWeight: "600" },
});