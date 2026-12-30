// app/map-builder.tsx — CampusNav Map Builder (main admin, web browser).
//
// 1. Pick a university.  2. Find its campus outline on OpenStreetMap.
// 3. Import every mapped building and place inside it.  4. Name, sort and
// review them on the map.  5. Publish — students see them straight away.
// Plus the live mapping report, the school's status and a JSON export.
import { router } from "expo-router";
import { get, onValue, ref, update } from "firebase/database";
import { ChevronLeft, Download, Layers, MapPin, Move, Plus, Search, X } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import MapBuilderMap from "../components/MapBuilderMap";
import { useCampusConfigs } from "../lib/campusLive";
import { auth, database } from "../lib/firebase";
import {
  autoCircle,
  BuilderCategory,
  CATEGORIES,
  circleRing,
  clearDrafts,
  applyReviewList,
  ignoreSmallUnnamed,
  matchWikidata,
  NearbyPhoto,
  photosNear,
  saveNameList,
  shareUnplaced,
  wikidataInOutline,
  Draft,
  DraftStatus,
  findOutlines,
  guessCategory,
  importFromOSM,
  LatLngPair,
  mappingReport,
  mergeImport,
  OutlineCandidate,
  publishDrafts,
  saveDraft,
  saveDrafts,
  saveOutline,
  setCentre,
  setCoverage,
  STATUS_COLOR,
  STATUS_LABEL,
  unpublishDraft,
} from "../lib/mapBuilder";
import { COVERAGE_LABEL, Coverage, getCampus, UNIVERSITIES, UniversityId } from "../lib/universities";

type Filter = "all" | "unnamed" | DraftStatus;
const FILTERS: Filter[] = ["all", "unnamed", "identified", "reviewed", "published", "imported", "ignored"];
const FILTER_LABEL: Record<Filter, string> = {
  all: "All",
  unnamed: "Unnamed",
  ...STATUS_LABEL,
};

export default function MapBuilderScreen() {
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [uni, setUni] = useState<UniversityId>("ui");
  const configs = useCampusConfigs();
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [meta, setMeta] = useState<any>(null);
  const [loadingDrafts, setLoadingDrafts] = useState(true);

  const [busy, setBusy] = useState("");
  const [candidates, setCandidates] = useState<OutlineCandidate[] | null>(null);
  const [preview, setPreview] = useState<OutlineCandidate | null>(null);
  const [satellite, setSatellite] = useState(false);
  const [fitKey, setFitKey] = useState(0);

  const [filter, setFilter] = useState<Filter>("all");
  const [kindFilter, setKindFilter] = useState<BuilderCategory | "any">("any");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [edit, setEdit] = useState<Draft | null>(null);
  const [mode, setMode] = useState<"none" | "move" | "add" | "centre">("none");
  // Circle outline for campuses OpenStreetMap hasn't outlined.
  const [circleKm, setCircleKm] = useState<number | null>(null);
  // Naming helpers.
  const [minSize, setMinSize] = useState(0);
  const [photos, setPhotos] = useState<NearbyPhoto[] | null>(null);
  const [pasteText, setPasteText] = useState("");
  const [showPaste, setShowPaste] = useState(false);
  const [reviewText, setReviewText] = useState("");
  const [goTo, setGoTo] = useState("");
  const [showReview, setShowReview] = useState(false);
  /** A name from the official list waiting to be put on a building. */
  const [assignName, setAssignName] = useState<string | null>(null);

  const university = UNIVERSITIES.find((u) => u.id === uni)!;
  const cfg = configs[uni] || {};
  const outline: LatLngPair[] | null =
    Array.isArray(cfg.outline) && cfg.outline.length >= 3 ? (cfg.outline as LatLngPair[]) : null;
  const centre = cfg.centre || getCampus(university).centre;
  const coverage: Coverage = (cfg.coverage as Coverage) || university.coverage;

  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (!uid) return setIsAdmin(false);
    get(ref(database, `users/${uid}/role`))
      .then((s) => setIsAdmin(s.val() === "admin"))
      .catch(() => setIsAdmin(false));
  }, []);

  // This school's drafts and import stats.
  useEffect(() => {
    if (!isAdmin) return;
    setLoadingDrafts(true);
    setSelectedId(null);
    setEdit(null);
    setCandidates(null);
    setPreview(null);
    const a = onValue(
      ref(database, `mapDrafts/${uni}`),
      (s) => {
        setDrafts(s.val() || {});
        setLoadingDrafts(false);
      },
      () => setLoadingDrafts(false),
    );
    const b = onValue(ref(database, `mapMeta/${uni}`), (s) => setMeta(s.val()), () => {});
    setFitKey((k) => k + 1);
    return () => {
      a();
      b();
    };
  }, [uni, isAdmin]);

  const list = useMemo(() => Object.values(drafts), [drafts]);
  const report = useMemo(() => mappingReport(list, meta, !!outline), [list, meta, outline]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return list
      .filter((d) =>
        filter === "all"
          ? d.status !== "ignored"
          : filter === "unnamed"
            ? !d.name && d.status !== "ignored"
            : d.status === filter,
      )
      .filter((d) => kindFilter === "any" || d.kind === kindFilter)
      .filter((d) => !minSize || (d.areaM2 || 0) >= minSize)
      .filter((d) => !q || d.name.toLowerCase().includes(q) || (d.osmName || "").toLowerCase().includes(q))
      .sort((a, b) => (a.name ? 0 : 1) - (b.name ? 0 : 1) || (b.areaM2 || 0) - (a.areaM2 || 0));
  }, [list, filter, kindFilter, search, minSize]);

  // Names from the official list that aren't on a building yet.
  const waitingNames = useMemo(() => {
    const used = new Set(list.filter((d) => d.status !== "ignored").map((d) => d.name.trim().toLowerCase()));
    return ((meta?.nameList as string[]) || []).filter((n) => n && !used.has(n.trim().toLowerCase()));
  }, [meta, list]);

  function select(id: string) {
    // Putting a name from the official list on this building.
    if (assignName && drafts[id]) {
      const d = drafts[id];
      const go = () =>
        run("Naming…", async () => {
          const next: Draft = {
            ...d,
            name: assignName,
            kind: guessCategory({}, assignName),
            status: d.status === "published" ? "published" : "identified",
            nameSource: "Official list",
          };
          await saveDraft(uni, next);
          if (next.status === "published") await publishDrafts(uni, [next]);
          setAssignName(null);
          setSelectedId(id);
          setEdit(next);
        });
      if (d.name) {
        Alert.alert("Rename?", `This is "${d.name}". Rename it to "${assignName}"?`, [
          { text: "Cancel", style: "cancel" },
          { text: "Rename", onPress: go },
        ]);
      } else go();
      return;
    }
    setSelectedId(id);
    setEdit(drafts[id] ? { ...drafts[id] } : null);
    setMode("none");
    setPhotos(null);
  }

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label);
    try {
      await fn();
    } catch (e: any) {
      Alert.alert("Something went wrong", e?.message || "Please try again.");
    }
    setBusy("");
  }

  // 1. Campus outline
  const findOutline = () =>
    run("Looking for the campus outline on OpenStreetMap…", async () => {
      const found = await findOutlines(centre, [university.name, university.shortName]);
      setCandidates(found);
      setPreview(found[0] || null);
      setFitKey((k) => k + 1);
      if (!found.length) {
        Alert.alert(
          "No outline found",
          "OpenStreetMap doesn't have this campus outlined near the current centre yet.",
        );
      }
    });

  const chooseOutline = (c: OutlineCandidate) =>
    run("Saving the outline…", async () => {
      await saveOutline(uni, c.ring, c.ref);
      setCandidates(null);
      setPreview(null);
      setFitKey((k) => k + 1);
    });

  // 2. Import
  const doImport = () =>
    run("Importing buildings and places from OpenStreetMap… (can take a minute)", async () => {
      if (!outline) throw new Error("Save the campus outline first.");
      const res = await importFromOSM(outline);
      const { changes, added, updated } = mergeImport(drafts, res.drafts);
      await saveDrafts(uni, changes);
      await update(ref(database, `mapMeta/${uni}`), {
        roads: res.roads,
        paths: res.paths,
        lastImportAt: Date.now(),
      });
      Alert.alert(
        "Import finished",
        `${added} new, ${updated} updated. ${res.named} of ${res.drafts.length} have a name on OpenStreetMap.`,
      );
    });

  // Jump to typed coordinates ("6.396, 5.620") and make that the centre.
  function goToCoords() {
    const m = goTo.match(/(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)/);
    const lat = m ? Number(m[1]) : NaN;
    const lng = m ? Number(m[2]) : NaN;
    if (!m || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      Alert.alert("Check the coordinates", 'Type them like "6.396, 5.620" (latitude first).');
      return;
    }
    setMode("none");
    setPreview(null);
    run("Moving the map…", async () => {
      await setCentre(uni, lat, lng);
      setCircleKm(1.5);
      // Wait for the new centre to arrive, then zoom to the circle.
      setTimeout(() => setFitKey((k) => k + 1), 800);
    });
  }

  // Map taps: move the selected pin, or add a new place.
  function onMapClick(lat: number, lng: number) {
    if (mode === "centre") {
      setMode("none");
      // Show the circle around the new centre straight away.
      setPreview(null);
      setCircleKm((k) => k ?? 2);
      run("Saving the campus centre…", () => setCentre(uni, lat, lng));
      return;
    }
    if (mode === "move" && edit) {
      setEdit({ ...edit, lat: +lat.toFixed(6), lng: +lng.toFixed(6) });
      setMode("none");
    } else if (mode === "add") {
      const now = Date.now();
      const d: Draft = {
        id: `admin-${now.toString(36)}`,
        name: "",
        kind: "other",
        lat: +lat.toFixed(6),
        lng: +lng.toFixed(6),
        status: "imported",
        source: "admin",
        sourceRef: "Added in Map Builder",
        addedAt: now,
        updatedAt: now,
      };
      setDrafts((p) => ({ ...p, [d.id]: d }));
      setSelectedId(d.id);
      setEdit(d);
      setMode("none");
    }
  }

  const saveEdit = (next?: Partial<Draft>) =>
    run("Saving…", async () => {
      if (!edit) return;
      const d: Draft = { ...edit, ...next, name: (next?.name ?? edit.name).trim() };
      if (d.status === "imported" && d.name) d.status = "identified";
      await saveDraft(uni, d);
      // Already published? Keep what students see up to date.
      if (d.status === "published") await publishDrafts(uni, [d]);
      setEdit(d);
    });

  const publishOne = () =>
    run("Publishing…", async () => {
      if (!edit?.name.trim()) throw new Error("Give it a name before publishing.");
      await saveDraft(uni, edit);
      await publishDrafts(uni, [edit]);
      setEdit({ ...edit, status: "published" });
    });

  const reviewedCount = list.filter((d) => d.status === "reviewed" && d.name).length;
  const publishReviewed = () =>
    Alert.alert(
      "Publish all reviewed?",
      `${reviewedCount} reviewed place${reviewedCount === 1 ? "" : "s"} will appear for ${university.shortName} students.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Publish",
          onPress: () =>
            run("Publishing…", async () => {
              const n = await publishDrafts(
                uni,
                list.filter((d) => d.status === "reviewed" && d.name),
              );
              Alert.alert("Published", `${n} places are now live.`);
            }),
        },
      ],
    );

  /** Load a review list from a .txt file on this computer (no copy-paste). */
  function pickReviewFile() {
    if (Platform.OS !== "web") return;
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".txt,text/plain";
    input.onchange = async () => {
      const f = input.files?.[0];
      if (f) setReviewText(await f.text());
    };
    input.click();
  }

  function exportJson() {
    if (Platform.OS !== "web") return;
    const data = {
      university: university.name,
      exportedAt: new Date().toISOString(),
      outline,
      report,
      note: "Places from OpenStreetMap: © OpenStreetMap contributors (ODbL).",
      places: list,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `campusnav-${uni}-map-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  if (isAdmin === null) {
    return (
      <View style={[s.root, s.center]}>
        <ActivityIndicator color="#1a5c38" />
      </View>
    );
  }
  if (!isAdmin) {
    return (
      <View style={[s.root, s.center]}>
        <Text style={s.muted}>Only the main admin can open the Map Builder.</Text>
      </View>
    );
  }

  const mapDrafts = list.filter((d) => d.status !== "ignored" || d.id === selectedId);

  return (
    <View style={s.root}>
      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} style={s.back}>
          <ChevronLeft size={24} color="#fff" strokeWidth={2.4} />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Map Builder</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {UNIVERSITIES.filter((u) => u.id !== "unilag").map((u) => (
            <TouchableOpacity
              key={u.id}
              style={[s.hChip, uni === u.id && s.hChipOn]}
              onPress={() => setUni(u.id)}
            >
              <Text style={[s.hChipText, uni === u.id && { color: "#1a5c38" }]}>{u.shortName}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      <View style={[s.body, { flexDirection: wide ? "row" : "column" }]}>
        {/* Map */}
        <View style={[s.mapBox, wide ? { flex: 1 } : { height: 420 }]}>
          <MapBuilderMap
            centre={centre}
            // While trying a new outline or circle, hide the saved one.
            outline={preview || circleKm ? null : outline}
            previewOutline={preview?.ring || (circleKm ? circleRing(centre, circleKm) : null)}
            drafts={mapDrafts}
            selectedId={selectedId}
            satellite={satellite}
            fitKey={fitKey}
            onSelect={select}
            onMapClick={onMapClick}
          />
          <View style={s.mapTools}>
            <TouchableOpacity style={[s.tool, satellite && s.toolOn]} onPress={() => setSatellite((v) => !v)}>
              <Layers size={15} color={satellite ? "#fff" : "#1a5c38"} strokeWidth={2.4} />
              <Text style={[s.toolText, satellite && { color: "#fff" }]}>Satellite</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.tool, mode === "add" && s.toolOn]}
              onPress={() => setMode((m) => (m === "add" ? "none" : "add"))}
            >
              <Plus size={15} color={mode === "add" ? "#fff" : "#1a5c38"} strokeWidth={2.4} />
              <Text style={[s.toolText, mode === "add" && { color: "#fff" }]}>
                {mode === "add" ? "Tap the map…" : "Add place"}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.tool} onPress={() => setFitKey((k) => k + 1)}>
              <MapPin size={15} color="#1a5c38" strokeWidth={2.4} />
              <Text style={s.toolText}>Whole campus</Text>
            </TouchableOpacity>
          </View>
          <View style={s.legend}>
            {(["imported", "identified", "reviewed", "published"] as DraftStatus[]).map((st) => (
              <View key={st} style={s.legendItem}>
                <View style={[s.dot, { backgroundColor: STATUS_COLOR[st] }]} />
                <Text style={s.legendText}>{STATUS_LABEL[st]}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* Side panel */}
        <ScrollView style={wide ? { width: 420 } : undefined} contentContainerStyle={s.panel}>
          {busy ? (
            <View style={s.busy}>
              <ActivityIndicator color="#1a5c38" />
              <Text style={s.busyText}>{busy}</Text>
            </View>
          ) : null}

          {/* Selected place editor */}
          {edit ? (
            <View style={[s.card, { borderColor: "#e11d48", borderWidth: 1.5 }]}>
              <View style={s.rowBetween}>
                <Text style={s.cardTitle}>{edit.name || "Unnamed place"}</Text>
                <TouchableOpacity
                  onPress={() => {
                    setEdit(null);
                    setSelectedId(null);
                    setMode("none");
                  }}
                >
                  <X size={18} color="#666" strokeWidth={2.4} />
                </TouchableOpacity>
              </View>
              <View style={[s.badge, { backgroundColor: STATUS_COLOR[edit.status] }]}>
                <Text style={s.badgeText}>{STATUS_LABEL[edit.status]}</Text>
              </View>
              <Text style={s.meta}>
                Source: {edit.source === "osm" ? "OpenStreetMap" : edit.source}
                {edit.sourceRef ? ` · ${edit.sourceRef}` : ""}
                {edit.areaM2 ? ` · ${edit.areaM2.toLocaleString()} m²` : ""}
              </Text>
              {edit.osmName && edit.osmName !== edit.name ? (
                <Text style={s.meta}>OpenStreetMap name: {edit.osmName}</Text>
              ) : null}
              {edit.tags && Object.keys(edit.tags).length ? (
                <Text style={s.meta}>
                  Tags: {Object.entries(edit.tags).map(([k, v]) => `${k}=${v}`).join(", ")}
                </Text>
              ) : null}

              <Text style={s.label}>Name</Text>
              <TextInput
                style={s.input}
                value={edit.name}
                onChangeText={(t) => setEdit({ ...edit, name: t })}
                placeholder="e.g. Faculty of Arts"
                maxLength={120}
              />
              <Text style={s.label}>Category</Text>
              <View style={s.wrap}>
                {(Object.keys(CATEGORIES) as BuilderCategory[]).map((k) => (
                  <TouchableOpacity
                    key={k}
                    style={[s.chip, edit.kind === k && s.chipOn]}
                    onPress={() => setEdit({ ...edit, kind: k })}
                  >
                    <Text style={[s.chipText, edit.kind === k && { color: "#fff" }]}>
                      {CATEGORIES[k].icon} {CATEGORIES[k].label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={s.label}>Description (optional)</Text>
              <TextInput
                style={[s.input, { minHeight: 60 }]}
                value={edit.description || ""}
                onChangeText={(t) => setEdit({ ...edit, description: t })}
                placeholder="e.g. Opposite the main library"
                multiline
                maxLength={500}
              />
              <Text style={s.label}>Floor / level (optional)</Text>
              <TextInput
                style={s.input}
                value={edit.level || ""}
                onChangeText={(t) => setEdit({ ...edit, level: t })}
                placeholder="e.g. Ground floor"
                maxLength={40}
              />
              <Text style={s.meta}>
                Position: {edit.lat}, {edit.lng}
              </Text>

              <View style={s.btnRow}>
                <TouchableOpacity
                  style={[s.btnLight, mode === "move" && s.toolOn]}
                  onPress={() => setMode((m) => (m === "move" ? "none" : "move"))}
                >
                  <Move size={14} color={mode === "move" ? "#fff" : "#1a5c38"} strokeWidth={2.4} />
                  <Text style={[s.btnLightText, mode === "move" && { color: "#fff" }]}>
                    {mode === "move" ? "Tap new spot…" : "Move pin"}
                  </Text>
                </TouchableOpacity>
                {edit.source === "osm" && edit.sourceRef ? (
                  <TouchableOpacity
                    style={s.btnLight}
                    onPress={() => Linking.openURL(`https://www.openstreetmap.org/${edit.sourceRef}`)}
                  >
                    <Text style={s.btnLightText}>View on OSM</Text>
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity
                  style={s.btnLight}
                  onPress={() =>
                    run("Looking for photos taken nearby…", async () => {
                      setPhotos(await photosNear(edit.lat, edit.lng));
                    })
                  }
                >
                  <Text style={s.btnLightText}>Photos near here</Text>
                </TouchableOpacity>
              </View>
              {photos ? (
                photos.length === 0 ? (
                  <Text style={s.meta}>No geotagged photos within 150 m.</Text>
                ) : (
                  <>
                    <Text style={s.meta}>
                      Photos from Wikimedia Commons, to help you recognise it (for looking only). Tap one to open it.
                    </Text>
                    <ScrollView horizontal contentContainerStyle={{ gap: 8, paddingVertical: 6 }}>
                      {photos.map((p) => (
                        <TouchableOpacity key={p.page} style={s.photo} onPress={() => Linking.openURL(p.page)}>
                          <Image source={{ uri: p.thumb }} style={s.photoImg} />
                          <Text style={s.photoText} numberOfLines={3}>
                            {p.title}
                          </Text>
                          <Text style={s.photoDist}>{p.metres} m away</Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </>
                )
              ) : null}

              <View style={s.btnRow}>
                <TouchableOpacity style={s.btn} onPress={() => saveEdit()}>
                  <Text style={s.btnText}>Save</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[s.btn, { backgroundColor: "#F59E0B" }]}
                  onPress={() =>
                    edit.name.trim()
                      ? saveEdit({ status: edit.status === "published" ? "published" : "reviewed" })
                      : Alert.alert("Needs a name", "Name it before marking it reviewed.")
                  }
                >
                  <Text style={s.btnText}>Mark reviewed</Text>
                </TouchableOpacity>
              </View>
              <View style={s.btnRow}>
                {edit.status === "published" ? (
                  <TouchableOpacity
                    style={[s.btn, { backgroundColor: "#6b7280" }]}
                    onPress={() =>
                      run("Unpublishing…", async () => {
                        await unpublishDraft(uni, edit);
                        setEdit({ ...edit, status: "reviewed" });
                      })
                    }
                  >
                    <Text style={s.btnText}>Unpublish</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity style={[s.btn, { backgroundColor: "#16A34A" }]} onPress={publishOne}>
                    <Text style={s.btnText}>Publish</Text>
                  </TouchableOpacity>
                )}
                {edit.status === "ignored" ? (
                  <TouchableOpacity style={s.btnLight} onPress={() => saveEdit({ status: edit.name ? "identified" : "imported" })}>
                    <Text style={s.btnLightText}>Restore</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={s.btnLight}
                    onPress={() =>
                      run("Ignoring…", async () => {
                        if (edit.status === "published") await unpublishDraft(uni, edit);
                        await saveDraft(uni, { ...edit, status: "ignored" });
                        setEdit(null);
                        setSelectedId(null);
                      })
                    }
                  >
                    <Text style={[s.btnLightText, { color: "#c0392b" }]}>Ignore</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          ) : null}

          {/* Steps */}
          <View style={s.card}>
            <Text style={s.cardTitle}>{university.name}</Text>

            <Text style={s.step}>1 · Campus outline</Text>
            <Text style={s.meta}>
              {outline
                ? `✓ Saved${meta?.outlineSource ? ` — ${String(meta.outlineSource).replace(/^osm circle/, "circle")}` : ""} (${outline.length} points)`
                : "Not set yet — needed before importing."}
            </Text>
            <TouchableOpacity style={s.btnLight} onPress={findOutline} disabled={!!busy}>
              <Search size={14} color="#1a5c38" strokeWidth={2.4} />
              <Text style={s.btnLightText}>{outline ? "Find again" : "Find outline on OpenStreetMap"}</Text>
            </TouchableOpacity>
            {candidates ? (
              <View style={{ marginTop: 8 }}>
                {candidates.length === 0 ? (
                  <Text style={s.meta}>Nothing found near this centre.</Text>
                ) : (
                  candidates.slice(0, 6).map((c) => (
                    <TouchableOpacity
                      key={c.ref}
                      style={[s.cand, preview?.ref === c.ref && s.candOn]}
                      onPress={() => {
                        setPreview(c);
                        setFitKey((k) => k + 1);
                      }}
                    >
                      <Text style={s.candName}>{c.name}</Text>
                      <Text style={s.meta}>
                        {c.areaHa} hectares{c.containsCentre ? " · contains the map centre" : ""}
                      </Text>
                    </TouchableOpacity>
                  ))
                )}
                {preview ? (
                  <TouchableOpacity style={[s.btn, { marginTop: 6 }]} onPress={() => chooseOutline(preview)}>
                    <Text style={s.btnText}>Use “{preview.name}” (orange on the map)</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}

            <Text style={[s.meta, { marginTop: 10 }]}>
              Not on OpenStreetMap? Let CampusNav find the campus, or put the centre yourself:
            </Text>
            <TouchableOpacity
              style={[s.btn, { marginTop: 6 }]}
              disabled={!!busy}
              onPress={() =>
                run(`Finding ${university.shortName} from places named "${university.name}"…`, async () => {
                  const r = await autoCircle(centre, university.name);
                  setPreview(null);
                  await setCentre(uni, r.centre.latitude, r.centre.longitude);
                  setCircleKm(r.km);
                  setFitKey((k) => k + 1);
                  Alert.alert(
                    "Campus found",
                    `Based on ${r.count} places named "${university.name}". Check the orange ${r.km} km circle covers the campus, then tap "Use this circle".`,
                  );
                })
              }
            >
              <Text style={s.btnText}>Find the campus for me</Text>
            </TouchableOpacity>
            <Text style={[s.meta, { marginTop: 10 }]}>Or go straight to coordinates (latitude, longitude):</Text>
            <View style={s.btnRow}>
              <TextInput
                style={[s.input, { flex: 1 }]}
                value={goTo}
                onChangeText={setGoTo}
                placeholder="e.g. 6.396, 5.620"
                onSubmitEditing={goToCoords}
              />
              <TouchableOpacity style={s.btn} disabled={!!busy} onPress={goToCoords}>
                <Text style={s.btnText}>Go there</Text>
              </TouchableOpacity>
            </View>
            <View style={s.btnRow}>
              <TouchableOpacity
                style={[s.btnLight, mode === "centre" && s.toolOn]}
                onPress={() => setMode((m) => (m === "centre" ? "none" : "centre"))}
              >
                <MapPin size={14} color={mode === "centre" ? "#fff" : "#1a5c38"} strokeWidth={2.4} />
                <Text style={[s.btnLightText, mode === "centre" && { color: "#fff" }]}>
                  {mode === "centre" ? "Click the campus middle…" : "Set centre"}
                </Text>
              </TouchableOpacity>
              {[1, 1.5, 2, 3].map((km) => (
                <TouchableOpacity
                  key={km}
                  style={[s.chip, { marginTop: 6 }, circleKm === km && s.chipOn]}
                  onPress={() => {
                    setPreview(null);
                    setCircleKm(circleKm === km ? null : km);
                  }}
                >
                  <Text style={[s.chipText, circleKm === km && { color: "#fff" }]}>{km} km</Text>
                </TouchableOpacity>
              ))}
            </View>
            {circleKm ? (
              <TouchableOpacity
                style={[s.btn, { marginTop: 6 }]}
                onPress={() =>
                  run("Saving the outline…", async () => {
                    await saveOutline(uni, circleRing(centre, circleKm), `circle ${circleKm} km`);
                    setCircleKm(null);
                    setFitKey((k) => k + 1);
                    Alert.alert(
                      "Outline saved",
                      `${university.shortName}'s outline is now this ${circleKm} km circle (green on the map). Next: Import from OpenStreetMap.`,
                    );
                  })
                }
              >
                <Text style={s.btnText}>Use this {circleKm} km circle (orange on the map)</Text>
              </TouchableOpacity>
            ) : null}
            {circleKm ? (
              <TouchableOpacity style={s.btnLight} onPress={() => setCircleKm(null)}>
                <Text style={s.btnLightText}>Cancel circle</Text>
              </TouchableOpacity>
            ) : null}

            <Text style={s.step}>2 · Import buildings and places</Text>
            <Text style={s.meta}>
              {meta?.lastImportAt
                ? `Last import ${new Date(meta.lastImportAt).toLocaleString()}. Re-importing keeps your names and reviews.`
                : "Pulls every mapped building, gate, hostel, clinic, sports ground and more inside the outline."}
            </Text>
            <TouchableOpacity
              style={[s.btn, !outline && { opacity: 0.5 }]}
              onPress={doImport}
              disabled={!outline || !!busy}
            >
              <Text style={s.btnText}>Import from OpenStreetMap</Text>
            </TouchableOpacity>

            <Text style={s.step}>3 · Status students see</Text>
            <View style={s.wrap}>
              {(["mapping", "limited", "available", "coming_soon"] as Coverage[]).map((c) => (
                <TouchableOpacity
                  key={c}
                  style={[s.chip, coverage === c && s.chipOn]}
                  onPress={() => run("Saving…", () => setCoverage(uni, c))}
                >
                  <Text style={[s.chipText, coverage === c && { color: "#fff" }]}>{COVERAGE_LABEL[c]}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* Naming tools */}
          <View style={s.card}>
            <Text style={s.cardTitle}>4 · Name the important buildings</Text>
            <Text style={s.meta}>
              Only faculties, lecture halls, hostels, offices, the library, clinics, food spots and gates need names.
              Never type names from Google's map labels.
            </Text>

            <Text style={s.step}>Wikidata (free to reuse)</Text>
            <TouchableOpacity
              style={[s.btnLight, !outline && { opacity: 0.5 }]}
              disabled={!outline || !!busy}
              onPress={() =>
                run("Checking Wikidata for named places on this campus…", async () => {
                  const items = await wikidataInOutline(outline!);
                  const r = matchWikidata(drafts, items);
                  await saveDrafts(uni, r.changes);
                  Alert.alert(
                    "Wikidata",
                    `${items.length} found. ${r.named} buildings got a name, ${r.added} new places added, ${r.skipped} skipped (already named or added).`,
                  );
                })
              }
            >
              <Text style={s.btnLightText}>Bring in names from Wikidata</Text>
            </TouchableOpacity>

            <Text style={s.step}>Official list (from the university's website)</Text>
            <TouchableOpacity style={s.btnLight} onPress={() => setShowPaste((v) => !v)}>
              <Text style={s.btnLightText}>{showPaste ? "Hide" : "Paste a list of names"}</Text>
            </TouchableOpacity>
            {showPaste ? (
              <>
                <TextInput
                  style={[s.input, { minHeight: 110, marginTop: 6 }]}
                  value={pasteText}
                  onChangeText={setPasteText}
                  placeholder={"One name per line, e.g.\nFaculty of Arts\nKenneth Dike Library\nIndependence Hall"}
                  multiline
                />
                <TouchableOpacity
                  style={s.btn}
                  onPress={() =>
                    run("Saving the list…", async () => {
                      const names = Array.from(
                        new Set(
                          pasteText
                            .split(/\r?\n/)
                            .map((t) => t.replace(/^[\s\-•*\d.)]+/, "").trim())
                            .filter((t) => t.length >= 3 && t.length <= 120),
                        ),
                      );
                      await saveNameList(uni, [...((meta?.nameList as string[]) || []), ...names]);
                      setPasteText("");
                      setShowPaste(false);
                    })
                  }
                >
                  <Text style={s.btnText}>Save names</Text>
                </TouchableOpacity>
              </>
            ) : null}
            {waitingNames.length ? (
              <>
                <Text style={s.meta}>
                  {assignName
                    ? `Now click the building for "${assignName}" on the map (or in the list). Tap the name again to cancel.`
                    : `${waitingNames.length} names waiting for a building. Tap a name, then click its building.`}
                </Text>
                <View style={[s.wrap, { marginTop: 6 }]}>
                  {waitingNames.slice(0, 80).map((n) => (
                    <TouchableOpacity
                      key={n}
                      style={[s.chip, assignName === n && { backgroundColor: "#e11d48", borderColor: "#e11d48" }]}
                      onPress={() => setAssignName(assignName === n ? null : n)}
                    >
                      <Text style={[s.chipText, assignName === n && { color: "#fff" }]}>{n}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <TouchableOpacity
                  style={s.btnLight}
                  onPress={() =>
                    run("Sharing with students…", async () => {
                      await shareUnplaced(uni, waitingNames);
                      Alert.alert(
                        "Shared with students",
                        `${waitingNames.length} names. When a ${university.shortName} student searches for one, CampusNav asks them to add it on the map when they get there.`,
                      );
                    })
                  }
                >
                  <Text style={s.btnLightText}>Ask students to help place these ({waitingNames.length})</Text>
                </TouchableOpacity>
                <Text style={s.meta}>
                  {cfg.unplaced?.length
                    ? `Students can see ${cfg.unplaced.length} of these. Tap again after naming more, to update the list.`
                    : "Students can't see these yet."}
                </Text>
              </>
            ) : null}

            <Text style={s.step}>Review list (many places at once)</Text>
            <TouchableOpacity style={s.btnLight} onPress={() => setShowReview((v) => !v)}>
              <Text style={s.btnLightText}>{showReview ? "Hide" : "Paste a review list"}</Text>
            </TouchableOpacity>
            {showReview ? (
              <>
                <TextInput
                  style={[s.input, { minHeight: 140, marginTop: 6, fontSize: 12 }]}
                  value={reviewText}
                  onChangeText={setReviewText}
                  placeholder={"One place per line:\nid | review or ignore | new name | category | description\nosm-way-123 | review | Kenneth Dike Library | library\nosm-way-456 | ignore"}
                  multiline
                />
                <TouchableOpacity style={s.btnLight} onPress={pickReviewFile}>
                  <Text style={s.btnLightText}>Or choose the .txt file</Text>
                </TouchableOpacity>
                <Text style={s.meta}>
                  {(reviewText.match(/(osm-(?:way|node|relation)-\d+|wd-Q\d+)/g) || []).length} places in the box
                </Text>
                <TouchableOpacity
                  style={s.btn}
                  onPress={() =>
                    run("Applying the review list…", async () => {
                      const r = await applyReviewList(uni, drafts, reviewText);
                      const extra = [
                        r.notFound.length ? `${r.notFound.length} not found (already cleared or a different school).` : "",
                        ...r.problems.slice(0, 8),
                      ]
                        .filter(Boolean)
                        .join("\n");
                      Alert.alert(
                        "Review list applied",
                        `${r.reviewed} reviewed, ${r.ignored} ignored.${extra ? "\n\n" + extra : ""}`,
                      );
                      if (!r.notFound.length && !r.problems.length) {
                        setReviewText("");
                        setShowReview(false);
                      }
                    })
                  }
                >
                  <Text style={s.btnText}>Apply</Text>
                </TouchableOpacity>
              </>
            ) : null}

            <Text style={s.step}>Tidy up</Text>
            <View style={s.btnRow}>
              {[100, 200, 400].map((m) => (
                <TouchableOpacity
                  key={m}
                  style={s.btnLight}
                  onPress={() =>
                    Alert.alert("Ignore small unnamed buildings?", `Every unnamed building under ${m} m² will be ignored.`, [
                      { text: "Cancel", style: "cancel" },
                      {
                        text: "Ignore",
                        onPress: () =>
                          run("Tidying up…", async () => {
                            const n = await ignoreSmallUnnamed(uni, list, m);
                            Alert.alert("Done", `${n} ignored.`);
                          }),
                      },
                    ])
                  }
                >
                  <Text style={s.btnLightText}>Ignore unnamed under {m} m²</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity
              style={[s.btnLight, { borderColor: "#f3c4bf" }]}
              onPress={() =>
                Alert.alert(
                  `Clear ${university.shortName}'s import?`,
                  "Removes every draft for this school so you can import again. Published places stay live for students.",
                  [
                    { text: "Cancel", style: "cancel" },
                    {
                      text: "Clear",
                      style: "destructive",
                      onPress: () =>
                        run("Clearing…", async () => {
                          const n = await clearDrafts(uni, list);
                          setSelectedId(null);
                          setEdit(null);
                          Alert.alert("Cleared", `${n} drafts removed.`);
                        }),
                    },
                  ],
                )
              }
            >
              <Text style={[s.btnLightText, { color: "#c0392b" }]}>Clear this school's import</Text>
            </TouchableOpacity>
          </View>

          {/* Report */}
          <View style={s.card}>
            <View style={s.rowBetween}>
              <Text style={s.cardTitle}>Mapping report</Text>
              <TouchableOpacity style={s.btnLight} onPress={exportJson}>
                <Download size={14} color="#1a5c38" strokeWidth={2.4} />
                <Text style={s.btnLightText}>Export JSON</Text>
              </TouchableOpacity>
            </View>
            {loadingDrafts ? (
              <ActivityIndicator color="#1a5c38" />
            ) : (
              <View style={s.stats}>
                {[
                  ["Campus outline", report.outline ? "Yes" : "No"],
                  ["Buildings & places", report.total],
                  ["From OpenStreetMap", report.imported],
                  ["Named", report.named],
                  ["Still unnamed", report.unnamed],
                  ["Reviewed", report.reviewed],
                  ["Student verified", report.studentVerified],
                  ["Published", report.published],
                  ["Faculties / departments", report.faculties],
                  ["Lecture halls", report.lectureHalls],
                  ["Hostels", report.hostels],
                  ["Roads", report.roads ?? "–"],
                  ["Footpaths", report.paths ?? "–"],
                  ["Sources", report.sources.join(", ") || "–"],
                ].map(([k, v]) => (
                  <View key={String(k)} style={s.stat}>
                    <Text style={s.statKey}>{k}</Text>
                    <Text style={s.statVal}>{String(v)}</Text>
                  </View>
                ))}
              </View>
            )}
            {reviewedCount > 0 ? (
              <TouchableOpacity style={[s.btn, { backgroundColor: "#16A34A" }]} onPress={publishReviewed}>
                <Text style={s.btnText}>Publish all reviewed ({reviewedCount})</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {/* List */}
          <View style={s.card}>
            <TextInput
              style={s.input}
              value={search}
              onChangeText={setSearch}
              placeholder="Search names…"
            />
            <View style={[s.wrap, { marginTop: 8 }]}>
              {FILTERS.map((f) => (
                <TouchableOpacity key={f} style={[s.chip, filter === f && s.chipOn]} onPress={() => setFilter(f)}>
                  <Text style={[s.chipText, filter === f && { color: "#fff" }]}>{FILTER_LABEL[f]}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginTop: 8 }}>
              {(["any", ...Object.keys(CATEGORIES)] as (BuilderCategory | "any")[]).map((k) => (
                <TouchableOpacity
                  key={k}
                  style={[s.chip, kindFilter === k && s.chipOn]}
                  onPress={() => setKindFilter(k)}
                >
                  <Text style={[s.chipText, kindFilter === k && { color: "#fff" }]}>
                    {k === "any" ? "Any category" : CATEGORIES[k].label}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <View style={[s.wrap, { marginTop: 8 }]}>
              {[0, 150, 500, 1500].map((m) => (
                <TouchableOpacity key={m} style={[s.chip, minSize === m && s.chipOn]} onPress={() => setMinSize(m)}>
                  <Text style={[s.chipText, minSize === m && { color: "#fff" }]}>
                    {m ? `${m}+ m²` : "Any size"}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={[s.meta, { marginTop: 8 }]}>
              {shown.length} place{shown.length === 1 ? "" : "s"}
              {shown.length > 200 ? " (showing the first 200 — search or filter to narrow)" : ""}
            </Text>
            {shown.slice(0, 200).map((d) => (
              <TouchableOpacity
                key={d.id}
                style={[s.row, selectedId === d.id && { backgroundColor: "#fff1f2" }]}
                onPress={() => select(d.id)}
              >
                <View style={[s.dot, { backgroundColor: STATUS_COLOR[d.status] }]} />
                <View style={{ flex: 1 }}>
                  <Text style={[s.rowName, !d.name && { color: "#888", fontStyle: "italic" }]} numberOfLines={1}>
                    {d.name || "Unnamed"}
                  </Text>
                  <Text style={s.rowSub} numberOfLines={1}>
                    {CATEGORIES[d.kind]?.label || "Other"}
                    {d.areaM2 ? ` · ${d.areaM2.toLocaleString()} m²` : ""}
                  </Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={s.foot}>
            Building data © OpenStreetMap contributors. Satellite view is for looking only — nothing is copied
            from Google.
          </Text>
        </ScrollView>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F5F7F5" },
  center: { alignItems: "center", justifyContent: "center", padding: 24 },
  muted: { color: "#777", fontSize: 14, textAlign: "center" },
  header: {
    backgroundColor: "#1a5c38",
    paddingTop: Platform.OS === "web" ? 14 : 52,
    paddingBottom: 12,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  back: { width: 34, height: 34, alignItems: "center", justifyContent: "center" },
  headerTitle: { color: "#fff", fontSize: 19, fontWeight: "800", marginRight: 6 },
  hChip: { borderRadius: 12, paddingHorizontal: 11, paddingVertical: 6, backgroundColor: "rgba(255,255,255,0.15)" },
  hChipOn: { backgroundColor: "#fff" },
  hChipText: { color: "#fff", fontSize: 12.5, fontWeight: "800" },
  body: { flex: 1 },
  mapBox: { position: "relative" },
  mapTools: { position: "absolute", top: 10, left: 10, flexDirection: "row", gap: 6, flexWrap: "wrap" },
  tool: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#fff",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 3,
  },
  toolOn: { backgroundColor: "#1a5c38" },
  toolText: { fontSize: 12.5, fontWeight: "800", color: "#1a5c38" },
  legend: {
    position: "absolute",
    bottom: 10,
    left: 10,
    flexDirection: "row",
    gap: 10,
    backgroundColor: "rgba(255,255,255,0.92)",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  legendText: { fontSize: 11.5, color: "#333", fontWeight: "600" },
  dot: { width: 10, height: 10, borderRadius: 5 },
  panel: { padding: 12, gap: 12, paddingBottom: 40 },
  busy: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#eef7f1", borderRadius: 12, padding: 12 },
  busyText: { flex: 1, color: "#1a5c38", fontWeight: "700", fontSize: 13 },
  card: { backgroundColor: "#fff", borderRadius: 16, padding: 14 },
  cardTitle: { fontSize: 16, fontWeight: "800", color: "#111", flexShrink: 1 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  step: { fontSize: 12, fontWeight: "800", color: "#5b6b62", marginTop: 14, marginBottom: 4, letterSpacing: 0.3 },
  meta: { fontSize: 12, color: "#666", marginTop: 3, lineHeight: 17 },
  label: { fontSize: 12, fontWeight: "800", color: "#5b6b62", marginTop: 12, marginBottom: 5 },
  input: { borderWidth: 1.5, borderColor: "#e3e8e4", borderRadius: 10, paddingHorizontal: 11, paddingVertical: 9, fontSize: 14 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { borderRadius: 10, borderWidth: 1.5, borderColor: "#d5ddd8", paddingHorizontal: 9, paddingVertical: 5, backgroundColor: "#fff" },
  chipOn: { backgroundColor: "#1a5c38", borderColor: "#1a5c38" },
  chipText: { fontSize: 12, fontWeight: "700", color: "#1f2937" },
  badge: { alignSelf: "flex-start", borderRadius: 7, paddingHorizontal: 8, paddingVertical: 2, marginTop: 6 },
  badgeText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  btnRow: { flexDirection: "row", gap: 8, marginTop: 10, flexWrap: "wrap" },
  btn: { backgroundColor: "#1a5c38", borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, alignItems: "center", marginTop: 6 },
  btnText: { color: "#fff", fontWeight: "800", fontSize: 13 },
  btnLight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    alignSelf: "flex-start",
    borderWidth: 1.5,
    borderColor: "#d7e6dc",
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 8,
    marginTop: 6,
  },
  btnLightText: { fontSize: 12.5, fontWeight: "800", color: "#1a5c38" },
  cand: { borderWidth: 1.5, borderColor: "#e3e8e4", borderRadius: 10, padding: 9, marginBottom: 6 },
  candOn: { borderColor: "#F59E0B", backgroundColor: "#fffbeb" },
  candName: { fontSize: 13.5, fontWeight: "800", color: "#222" },
  stats: { marginTop: 8 },
  stat: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: "#f2f2f2" },
  statKey: { fontSize: 13, color: "#555" },
  statVal: { fontSize: 13, fontWeight: "800", color: "#111" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: "#f2f2f2" },
  rowName: { fontSize: 13.5, fontWeight: "700", color: "#222" },
  rowSub: { fontSize: 11.5, color: "#777", marginTop: 1 },
  foot: { fontSize: 11, color: "#999", textAlign: "center" },
  photo: { width: 150 },
  photoImg: { width: 150, height: 100, borderRadius: 8, backgroundColor: "#eee" },
  photoText: { fontSize: 11, color: "#333", marginTop: 4 },
  photoDist: { fontSize: 10.5, color: "#888" },
});