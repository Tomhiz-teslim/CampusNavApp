import {
  endAt,
  get,
  increment,
  limitToLast,
  onDisconnect,
  onValue,
  orderByChild,
  push,
  query,
  ref,
  remove,
  set,
  serverTimestamp,
  update,
} from "firebase/database";
import { sendPush, setOpenChatUid } from "../lib/notifications";
import { ArrowLeft, Pencil, Pin, Reply, Send, X } from "lucide-react-native";
import { ReportModal } from "./ReportModal";
import { blockUser, REPORT_REASONS, submitReport } from "../lib/moderation";
import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Animated,
  FlatList,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import { auth, database } from "../lib/firebase";

type Msg = {
  id: string;
  from: string;
  text: string;
  ts: number;
  seenAt?: number;
  deletedFor?: Record<string, boolean>;
  edited?: boolean;
  deleted?: boolean;
  pinned?: boolean;
  reactions?: Record<string, string>;
  replyTo?: { id: string; from: string; text: string };
};

/** Messages disappear this long after the other person has seen them. */
export const CHAT_EXPIRY_MS = 48 * 60 * 60 * 1000;
// Older code below uses DAY_MS for the expiry; it now means 48 hours.
export const DAY_MS = CHAT_EXPIRY_MS;
export const chatIdFor = (a: string, b: string) => [a, b].sort().join("_");

const REACTIONS = ["❤️", "😂", "😮", "😢", "👍", "🔥"];

function lastSeenLabel(ts?: number) {
  if (!ts) return "";
  const mins = Math.max(1, Math.round((Date.now() - ts) / 60000));
  if (mins < 60) return `Last seen ${mins}m ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return `Last seen ${h}h ago`;
  return `Last seen ${Math.round(h / 24)}d ago`;
}

function dayLabel(ts: number) {
  const d = new Date(ts);
  const t = new Date();
  const y = new Date();
  y.setDate(t.getDate() - 1);
  if (d.toDateString() === t.toDateString()) return "Today";
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
}

// Deletes messages older than 24h from the database
export async function purgeExpiredChat(chatId: string) {
  try {
    const snap = await get(ref(database, `chats/${chatId}/messages`));
    const updates: Record<string, null> = {};
    snap.forEach((child) => {
      const seenAt = child.val()?.seenAt;
      if (typeof seenAt === "number" && seenAt < Date.now() - DAY_MS) {
        updates[child.key as string] = null;
      }
    });
    if (Object.keys(updates).length)
      await update(ref(database, `chats/${chatId}/messages`), updates);
  } catch {}
}

async function purgeExpiredChatOld(chatId: string) {
  try {
    const q = query(
      ref(database, `chats/${chatId}/messages`),
      orderByChild("ts"),
      endAt(Date.now() - DAY_MS),
    );
    const snap = await get(q);
    const updates: Record<string, null> = {};
    snap.forEach((child) => {
      updates[child.key as string] = null;
    });
    if (Object.keys(updates).length)
      await update(ref(database, `chats/${chatId}/messages`), updates);
  } catch {}
}

function SwipeToReply({
  children,
  onReply,
}: {
  children: React.ReactNode;
  onReply: () => void;
}) {
  const x = useRef(new Animated.Value(0)).current;
  const onReplyRef = useRef(onReply);
  onReplyRef.current = onReply;

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponderCapture: (_, g) =>
        Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.2,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => {
        x.setValue(Math.max(-80, Math.min(80, g.dx)));
      },
      onPanResponderRelease: (_, g) => {
        if (Math.abs(g.dx) > 50) onReplyRef.current();
        Animated.spring(x, { toValue: 0, useNativeDriver: true }).start();
      },
      onPanResponderTerminate: () => {
        Animated.spring(x, { toValue: 0, useNativeDriver: true }).start();
      },
    }),
  ).current;

  const opacity = x.interpolate({
    inputRange: [-60, -20, 0],
    outputRange: [1, 0.3, 0],
    extrapolate: "clamp",
  });
  const opacityLeft = x.interpolate({
    inputRange: [0, 20, 60],
    outputRange: [0, 0.3, 1],
    extrapolate: "clamp",
  });

  return (
    <View>
      <Animated.View pointerEvents="none" style={[s.swipeIcon, { opacity }]}>
        <Reply size={18} color="#1a5c38" strokeWidth={2.4} />
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        style={[s.swipeIcon, { right: undefined, left: 8, opacity: opacityLeft }]}
      >
        <Reply size={18} color="#1a5c38" strokeWidth={2.4} />
      </Animated.View>
      <Animated.View style={{ transform: [{ translateX: x }] }} {...pan.panHandlers}>
        {children}
      </Animated.View>
    </View>
  );
}

export default function ChatScreen({
  userId,
  friend,
  photo,
    onClose,
  myName,
}: {
  userId: string;
  friend: { uid: string; name: string };
  photo?: string | null;
    onClose: () => void;
  myName?: string;
}) {
  // If the screen opened before the parent knew who is signed in, use the
  // signed-in account directly — otherwise messages go to the wrong chat,
  // can't be sent, and every bubble shows on the left.
  userId = userId || auth.currentUser?.uid || "";
  const chatId = [userId, friend.uid].sort().join("_");
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const listRef = useRef<FlatList<Msg>>(null);
  const [kb, setKb] = useState(0);
  const [replyTo, setReplyTo] = useState<Msg | null>(null);
  const [editing, setEditing] = useState<Msg | null>(null);
  const [menuMsg, setMenuMsg] = useState<Msg | null>(null);
  const inputRef = useRef<TextInput>(null);
  const [mutual, setMutual] = useState(true);
  const [theirTyping, setTheirTyping] = useState(false);
  const [presence, setPresence] = useState<{ online?: boolean; lastSeen?: number } | null>(null);
  const typingTimerRef = useRef<any>(null);
  const atBottomRef = useRef(true);
  // Safety: report a message / the user, or block them
  const [reportTarget, setReportTarget] = useState<
    { kind: "message"; msg: Msg } | { kind: "user" } | null
  >(null);
  const [safetyMenu, setSafetyMenu] = useState(false);

  async function sendReport(reason: string, description: string) {
    if (!reportTarget) return;
    if (reportTarget.kind === "message") {
      const m = reportTarget.msg;
      await submitReport({
        targetType: "message",
        targetId: `${chatId}/${m.id}`,
        targetUserId: friend.uid,
        targetName: friend.name,
        reason,
        description,
        // Messages disappear after 24h, so the report keeps a copy of the text.
        contentPreview: m.text,
        contentPath: `chats/${chatId}/messages/${m.id}`,
      });
    } else {
      await submitReport({
        targetType: "user",
        targetId: friend.uid,
        targetUserId: friend.uid,
        targetName: friend.name,
        reason,
        description,
      });
    }
    setReportTarget(null);
    Alert.alert(
      "Report sent",
      `Thanks — our moderators will review it. You can also block ${friend.name.split(" ")[0]} so they can't contact you.`,
      [
        { text: "Not now", style: "cancel" },
        { text: "Block", style: "destructive", onPress: confirmBlock },
      ],
    );
  }

  function confirmBlock() {
    Alert.alert(
      `Block ${friend.name}?`,
      "They'll be removed from your friends, won't be able to message you or see your location, and won't find you in search.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Block",
          style: "destructive",
          onPress: () =>
            blockUser(userId, friend.uid, friend.name)
              .then(onClose)
              .catch((e) => Alert.alert("Couldn't block", e?.message || "Please try again.")),
        },
      ],
    );
  }

  // Typing + presence (listeners cleaned up on unmount)
  useEffect(() => {
    const myTyping = ref(database, `chats/${chatId}/typing/${userId}`);
    const unsubTyping = onValue(
      ref(database, `chats/${chatId}/typing/${friend.uid}`),
      (snap) => setTheirTyping(snap.val() === true),
    );
    const unsubPresence = onValue(
      ref(database, `presence/${friend.uid}`),
      (snap) => setPresence(snap.val()),
    );
    onDisconnect(myTyping).remove();
    return () => {
      unsubTyping();
      unsubPresence();
      clearTimeout(typingTimerRef.current);
      remove(myTyping).catch(() => {});
    };
  }, [chatId]);

  // Chat unlocks only once your own friend record is "accepted"
  useEffect(() => {
    const unsub = onValue(
      ref(database, `friends/${userId}/${friend.uid}`),
      (snap) => setMutual(snap.val()?.status === "accepted"),
    );
    return () => unsub();
  }, [friend.uid, userId]);

  // Android: the keyboard doesn't resize the window on many devices
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const show = Keyboard.addListener("keyboardDidShow", (e) => {
      setKb(e.endCoordinates?.height ?? 0);
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
    });
    const hide = Keyboard.addListener("keyboardDidHide", () => setKb(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  // Messages vanish while the chat is open once 24h after "seen" passes
  useEffect(() => {
    const t = setInterval(
      () =>
        setMessages((prev) =>
          prev.filter((m) => !m.seenAt || m.seenAt > Date.now() - DAY_MS),
        ),
      60000,
    );
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    purgeExpiredChat(chatId);
    const q = query(ref(database, `chats/${chatId}/messages`), limitToLast(100));
    const unsub = onValue(q, (snap) => {
      const data = snap.val() || {};
      setMessages(
        Object.entries(data)
          .map(([id, v]: any) => ({ id, ...v }))
                   .filter(
  (m: Msg) =>
    (!m.seenAt || m.seenAt > Date.now() - DAY_MS) && !m.deletedFor?.[userId],
)
          .sort((a: Msg, b: Msg) => a.ts - b.ts),
      );
    });
       setOpenChatUid(friend.uid);
    return () => {
      setOpenChatUid(null);
      unsub();
    };
  }, [chatId]);

  useEffect(() => {
    const unseen = messages.filter((m) => m.from !== userId && !m.seenAt);
    if (!unseen.length) return;
    const updates: Record<string, any> = {};
    unseen.forEach((m) => {
      updates[`${m.id}/seenAt`] = serverTimestamp();
    });
    update(ref(database, `chats/${chatId}/messages`), updates).catch(() => {});
  }, [messages]);



  function onChangeText(v: string) {
    setText(v);
    const r = ref(database, `chats/${chatId}/typing/${userId}`);
    clearTimeout(typingTimerRef.current);
    if (v.trim()) {
      set(r, true).catch(() => {});
      typingTimerRef.current = setTimeout(() => remove(r).catch(() => {}), 3000);
    } else {
      remove(r).catch(() => {});
    }
  }

  function toggleReaction(m: Msg, e: string) {
    const r = ref(database, `chats/${chatId}/messages/${m.id}/reactions/${userId}`);
    (m.reactions?.[userId] === e ? remove(r) : set(r, e)).catch((err) =>
      console.warn("reaction failed:", err?.message),
    );
  }

  function scrollToMsg(id: string) {
    const i = messages.findIndex((m) => m.id === id);
    if (i >= 0)
      listRef.current?.scrollToIndex({ index: i, animated: true, viewPosition: 0.5 });
  }

  function openMenu(m: Msg) {
    if (m.deleted) return;
    setMenuMsg(m);
  }

  function startReply(m: Msg) {
    if (m.deleted) return;
    setEditing(null);
    setReplyTo(m);
    setTimeout(() => inputRef.current?.focus(), 50);
  }

  function startEdit(m: Msg) {
    setReplyTo(null);
    setEditing(m);
    setText(m.text);
    setTimeout(() => inputRef.current?.focus(), 50);
  }

  function cancelCompose() {
    if (editing) setText("");
    setEditing(null);
    setReplyTo(null);
  }

  function menuOptions(m: Msg) {
    const mine = m.from === userId;
    return [
      { label: "Reply", run: () => startReply(m) },
      { label: "Copy", run: () => Clipboard.setStringAsync(m.text) },
      {
        label: m.pinned ? "Unpin" : "Pin",
        run: () =>
          update(ref(database, `chats/${chatId}/messages/${m.id}`), {
            pinned: m.pinned ? null : true,
          }).catch(() => {}),
      },
      ...(mine ? [{ label: "Edit", run: () => startEdit(m) }] : []),
      ...(!mine ? [{ label: "Report message", danger: true, run: () => setReportTarget({ kind: "message", msg: m }) }] : []),
      {
        label: "Delete for me",
        run: () =>
          update(ref(database, `chats/${chatId}/messages/${m.id}/deletedFor`), {
            [userId]: true,
          }).catch(() => {}),
      },
      ...(mine
        ? [
            {
              label: "Delete for everyone",
              danger: true,
              run: () =>
                update(ref(database, `chats/${chatId}/messages/${m.id}`), {
                  deleted: true,
                  text: "",
                  replyTo: null,
                  edited: null,
                  reactions: null,
                  pinned: null,
                }).catch(
                  () => {},
                ),
            },
          ]
        : []),
    ] as { label: string; danger?: boolean; run: () => void }[];
  }

  function send() {
    const t = text.trim();
    if (!t || !mutual) return;
    clearTimeout(typingTimerRef.current);
    remove(ref(database, `chats/${chatId}/typing/${userId}`)).catch(() => {});
    if (editing) {
      if (t !== editing.text)
        update(ref(database, `chats/${chatId}/messages/${editing.id}`), {
          text: t,
          edited: true,
        }).catch(() => {});
      setEditing(null);
      setText("");
      return;
    }
       setText("");
    sendPush(
      friend.uid,
      myName || "New message",
      t.length > 100 ? t.slice(0, 100) + "…" : t,
      { fromUid: userId, fromName: myName || "" },
    );
    if (!userId) {
      Alert.alert("Not signed in", "Please sign in again to send messages.");
      return;
    }
    set(push(ref(database, `chats/${chatId}/messages`)), {
      from: userId,
      text: t,
      ts: serverTimestamp(),
      ...(replyTo
        ? {
            replyTo: {
              id: replyTo.id,
              from: replyTo.from,
              text: replyTo.text.slice(0, 120),
            },
          }
        : {}),
    }).catch((e) =>
      Alert.alert(
        "Message not sent",
        e?.message?.includes("PERMISSION_DENIED")
          ? `You and ${friend.name.split(" ")[0]} both need to have accepted each other as friends to chat.`
          : "Check your connection and try again.",
      ),
    );
    setReplyTo(null);
    update(ref(database), {
      [`unread/${friend.uid}/${userId}`]: increment(1),
    }).catch(() => {});
  }

  return (
    <KeyboardAvoidingView
      style={[s.wrap, Platform.OS === "android" && { paddingBottom: kb }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={s.header}>
        <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <ArrowLeft size={22} color="#111" strokeWidth={2.4} />
        </TouchableOpacity>
        {/* Tap the friend's photo or name to open their profile (report / block). */}
        <TouchableOpacity
          style={s.headerProfile}
          onPress={() => setSafetyMenu(true)}
          activeOpacity={0.7}
          accessibilityLabel={`${friend.name}'s profile`}
        >
        {photo ? (
          <Image source={{ uri: `data:image/jpeg;base64,${photo}` }} style={s.avatar} />
        ) : (
          <View style={[s.avatar, s.avatarFallback]}>
            <Text style={s.avatarText}>{(friend.name || "?")[0].toUpperCase()}</Text>
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={[s.name, { flex: 0 }]} numberOfLines={1}>{friend.name}</Text>
          {(() => {
            const label = theirTyping
              ? "typing…"
              : presence?.online
                ? "Online"
                : lastSeenLabel(presence?.lastSeen);
            return label ? (
              <Text
                style={[
                  s.status,
                  (theirTyping || presence?.online) && { color: "#2ECC71" },
                ]}
              >
                {label}
              </Text>
            ) : null;
          })()}
        </View>
        </TouchableOpacity>
      </View>

          <View style={s.notice}>
        <Text style={s.noticeText}>
          🕒 Messages disappear 48 hours after they're seen.
        </Text>
      </View>

      {(() => {
        const p = [...messages].reverse().find((m) => m.pinned && !m.deleted);
        return p ? (
          <TouchableOpacity style={s.pinBar} onPress={() => scrollToMsg(p.id)}>
            <Pin size={14} color="#1a5c38" strokeWidth={2.4} />
            <Text style={s.pinText} numberOfLines={1}>{p.text}</Text>
          </TouchableOpacity>
        ) : null;
      })()}
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ padding: 16, flexGrow: 1, justifyContent: "flex-end" }}
        onContentSizeChange={() => {
          if (atBottomRef.current) listRef.current?.scrollToEnd({ animated: true });
        }}
        onScroll={(e) => {
          const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
          atBottomRef.current =
            contentSize.height - (contentOffset.y + layoutMeasurement.height) < 120;
        }}
        scrollEventThrottle={64}
        onScrollToIndexFailed={(info) =>
          listRef.current?.scrollToOffset({
            offset: info.averageItemLength * info.index,
            animated: true,
          })
        }
        ListEmptyComponent={<Text style={s.empty}>Say hi to {friend.name.split(" ")[0]} 👋</Text>}
        renderItem={({ item, index }) => {
          const mine = item.from === userId;
          return (
            <>
              {index === 0 ||
              new Date(messages[index - 1].ts).toDateString() !==
                new Date(item.ts).toDateString() ? (
                <Text style={s.dateSep}>{dayLabel(item.ts)}</Text>
              ) : null}
              <SwipeToReply onReply={() => startReply(item)}>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => item.replyTo && scrollToMsg(item.replyTo.id)}
                onLongPress={() => openMenu(item)}
                style={[s.bubble, mine ? s.mine : s.theirs]}
              >
                {item.replyTo ? (
                  <View style={[s.quote, mine && s.quoteMine]}>
                    <Text
                      style={[s.quoteName, mine && { color: "#fff" }]}
                      numberOfLines={1}
                    >
                      {item.replyTo.from === userId
                        ? "You"
                        : friend.name.split(" ")[0]}
                    </Text>
                    <Text
                      style={[s.quoteText, mine && { color: "rgba(255,255,255,0.85)" }]}
                      numberOfLines={2}
                    >
                      {item.replyTo.text}
                    </Text>
                  </View>
                ) : null}
                {item.deleted ? (
                  <Text
                    style={[
                      s.msgText,
                      { fontStyle: "italic", opacity: 0.7 },
                      mine && { color: "#fff" },
                    ]}
                  >
                    {mine ? "You deleted this message." : "This message was deleted."}
                  </Text>
                ) : (
                  <Text style={[s.msgText, mine && { color: "#fff" }]}>{item.text}</Text>
                )}
                <Text style={[s.time, mine && { color: "rgba(255,255,255,0.7)" }]}>
                  {item.edited ? "edited · " : ""}
                  {new Date(item.ts).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </Text>
              </TouchableOpacity>
              </SwipeToReply>
              {item.reactions && Object.keys(item.reactions).length > 0 && !item.deleted ? (
                <View
                  style={[
                    s.chips,
                    { alignSelf: mine ? "flex-end" : "flex-start" },
                  ]}
                >
                  {(() => {
                    const c: Record<string, number> = {};
                    Object.values(item.reactions!).forEach((e) => {
                      c[e] = (c[e] || 0) + 1;
                    });
                    return Object.entries(c).map(([e, n]) => (
                      <TouchableOpacity
                        key={e}
                        onPress={() => toggleReaction(item, e)}
                        style={[s.chip, item.reactions?.[userId] === e && s.chipOn]}
                      >
                        <Text style={s.chipText}>
                          {e}
                          {n > 1 ? ` ${n}` : ""}
                        </Text>
                      </TouchableOpacity>
                    ));
                  })()}
                </View>
              ) : null}
              {mine && item.seenAt ? <Text style={s.seenLabel}>Seen</Text> : null}
              {mine && !item.seenAt && !item.deleted && index === messages.length - 1 ? (
                <Text style={s.seenLabel}>Sent</Text>
              ) : null}
            </>
          );
        }}
      />

      {(replyTo || editing) && (
        <View style={s.composeBar}>
          {editing ? (
            <Pencil size={16} color="#1a5c38" strokeWidth={2.4} />
          ) : (
            <Reply size={16} color="#1a5c38" strokeWidth={2.4} />
          )}
          <View style={{ flex: 1 }}>
            <Text style={s.quoteName}>
              {editing
                ? "Editing message"
                : `Replying to ${replyTo!.from === userId ? "yourself" : friend.name.split(" ")[0]}`}
            </Text>
            <Text style={s.quoteText} numberOfLines={1}>
              {(editing || replyTo)!.text}
            </Text>
          </View>
          <TouchableOpacity
            onPress={cancelCompose}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <X size={18} color="#888" strokeWidth={2.4} />
          </TouchableOpacity>
        </View>
      )}
      <View style={s.inputRow}>
        <TextInput
          ref={inputRef}
          style={s.input}
          value={text}
          onChangeText={onChangeText}
          placeholder={mutual ? "Message…" : "Waiting for them to add you back"}
          editable={mutual}
          placeholderTextColor="#999"
          multiline
        />
        <TouchableOpacity style={s.sendBtn} onPress={send}>
          <Send size={18} color="#fff" strokeWidth={2.4} />
        </TouchableOpacity>
      </View>
      <Modal
        visible={!!menuMsg}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuMsg(null)}
      >
        <TouchableOpacity
          style={s.menuBackdrop}
          activeOpacity={1}
          onPress={() => setMenuMsg(null)}
        >
          {menuMsg && (
            <View style={s.menuCard}>
              <Text style={s.menuPreview} numberOfLines={2}>
                {menuMsg.text}
              </Text>
              <View style={s.reactRow}>
                {REACTIONS.map((e) => (
                  <TouchableOpacity
                    key={e}
                    onPress={() => {
                      const m = menuMsg;
                      setMenuMsg(null);
                      toggleReaction(m, e);
                    }}
                  >
                    <Text
                      style={[
                        s.reactEmoji,
                        menuMsg.reactions?.[userId] === e && s.reactEmojiOn,
                      ]}
                    >
                      {e}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              {menuOptions(menuMsg).map((o) => (
                <TouchableOpacity
                  key={o.label}
                  style={s.menuRow}
                  onPress={() => {
                    setMenuMsg(null);
                    o.run();
                  }}
                >
                  <Text style={[s.menuText, o.danger && { color: "#e74c3c" }]}>
                    {o.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </TouchableOpacity>
      </Modal>

      {/* Friend profile: opened by tapping their photo or name in the header */}
      <Modal visible={safetyMenu} transparent animationType="fade" onRequestClose={() => setSafetyMenu(false)}>
        <TouchableOpacity style={s.menuBackdrop} activeOpacity={1} onPress={() => setSafetyMenu(false)}>
          <View style={s.menuCard}>
            <View style={s.profileTop}>
              {photo ? (
                <Image source={{ uri: `data:image/jpeg;base64,${photo}` }} style={s.profileAvatar} />
              ) : (
                <View style={[s.profileAvatar, s.avatarFallback]}>
                  <Text style={[s.avatarText, { fontSize: 28 }]}>{(friend.name || "?")[0].toUpperCase()}</Text>
                </View>
              )}
              <Text style={s.profileName}>{friend.name}</Text>
              <Text style={s.profileStatus}>
                {presence?.online ? "Online" : lastSeenLabel(presence?.lastSeen) || "Friend"}
              </Text>
            </View>
            <TouchableOpacity
              style={s.menuRow}
              onPress={() => {
                setSafetyMenu(false);
                setReportTarget({ kind: "user" });
              }}
            >
              <Text style={[s.menuText, { color: "#e74c3c" }]}>Report {friend.name.split(" ")[0]}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={s.menuRow}
              onPress={() => {
                setSafetyMenu(false);
                confirmBlock();
              }}
            >
              <Text style={[s.menuText, { color: "#e74c3c" }]}>Block {friend.name.split(" ")[0]}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.menuRow} onPress={() => setSafetyMenu(false)}>
              <Text style={s.menuText}>Close</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      <ReportModal
        visible={!!reportTarget}
        onClose={() => setReportTarget(null)}
        title={reportTarget?.kind === "message" ? "Report message" : `Report ${friend.name}`}
        subtitle={
          reportTarget?.kind === "message"
            ? "A copy of this message is sent to our moderators."
            : "Why are you reporting this person?"
        }
        reasons={reportTarget?.kind === "message" ? REPORT_REASONS.message : REPORT_REASONS.user}
        onSubmit={sendReport}
      />
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  headerProfile: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10 },
  profileTop: { alignItems: "center", paddingTop: 22, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: "#eee" },
  profileAvatar: { width: 72, height: 72, borderRadius: 36 },
  profileName: { fontSize: 18, fontWeight: "800", color: "#111", marginTop: 10 },
  profileStatus: { fontSize: 12.5, color: "#888", marginTop: 2 },
  status: { fontSize: 11, color: "#888", marginTop: 1 },
  dateSep: {
    alignSelf: "center",
    fontSize: 11,
    fontWeight: "700",
    color: "#8a94a0",
    backgroundColor: "#eef2ef",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 3,
    marginVertical: 10,
  },
  pinBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#F5F7F5",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#e0ede8",
  },
  pinText: { flex: 1, fontSize: 12, color: "#1a5c38", fontWeight: "600" },
  chips: { flexDirection: "row", gap: 4, marginTop: -4, marginBottom: 6, marginHorizontal: 6 },
  chip: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#e0ede8",
    borderRadius: 12,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  chipOn: { backgroundColor: "#e8f5ee", borderColor: "#2ECC71" },
  chipText: { fontSize: 12 },
  reactRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#f0f0f0",
  },
  reactEmoji: { fontSize: 26 },
  reactEmojiOn: { transform: [{ scale: 1.25 }] },
  wrap: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "#fff", zIndex: 50 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingTop: Platform.OS === "ios" ? 56 : 36,
    paddingBottom: 12,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#f0f0f0",
  },
  avatar: { width: 36, height: 36, borderRadius: 18 },
  avatarFallback: { backgroundColor: "#1a5c38", justifyContent: "center", alignItems: "center" },
  avatarText: { color: "#fff", fontWeight: "700" },
  name: { flex: 1, fontSize: 16, fontWeight: "700", color: "#111" },
   empty: { textAlign: "center", color: "#aaa", marginBottom: 20 },
  notice: { backgroundColor: "#f0f7f3", paddingVertical: 8, paddingHorizontal: 16 },
  noticeText: { fontSize: 12, color: "#4a8c63", textAlign: "center", fontWeight: "600" },
  bubble: { maxWidth: "78%", borderRadius: 16, paddingHorizontal: 13, paddingVertical: 9, marginBottom: 6 },
  mine: { alignSelf: "flex-end", backgroundColor: "#1a5c38", borderBottomRightRadius: 4 },
  theirs: { alignSelf: "flex-start", backgroundColor: "#f0f2f1", borderBottomLeftRadius: 4 },
  msgText: { fontSize: 14, color: "#222" },
  time: { fontSize: 10, color: "#999", marginTop: 3, alignSelf: "flex-end" },
  swipeIcon: {
    position: "absolute",
    right: 8,
    top: 0,
    bottom: 0,
    justifyContent: "center",
  },
  quote: {
    borderLeftWidth: 3,
    borderLeftColor: "#1a5c38",
    backgroundColor: "rgba(0,0,0,0.06)",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
    marginBottom: 6,
  },
  quoteMine: {
    borderLeftColor: "#fff",
    backgroundColor: "rgba(255,255,255,0.18)",
  },
  quoteName: { fontSize: 11, fontWeight: "700", color: "#1a5c38" },
  quoteText: { fontSize: 12, color: "#555", marginTop: 1 },
  composeBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#f0f7f3",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: "#e0ede8",
  },
  menuBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "center",
    padding: 32,
  },
  menuCard: { backgroundColor: "#fff", borderRadius: 16, overflow: "hidden" },
  menuPreview: {
    padding: 14,
    fontSize: 13,
    color: "#888",
    borderBottomWidth: 1,
    borderBottomColor: "#f0f0f0",
  },
  menuRow: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#f5f5f5",
  },
  menuText: { fontSize: 15, fontWeight: "600", color: "#222" },
  seenLabel: { alignSelf: "flex-end", fontSize: 10, color: "#999", marginTop: -2, marginBottom: 8, marginRight: 4 },
  inputRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    padding: 12,
    paddingBottom: Platform.OS === "ios" ? 30 : 12,
    borderTopWidth: 1,
    borderTopColor: "#f0f0f0",
  },
  input: {
    flex: 1,
    maxHeight: 100,
    backgroundColor: "#f5f7f6",
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    color: "#222",
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#1a5c38",
    justifyContent: "center",
    alignItems: "center",
  },
});