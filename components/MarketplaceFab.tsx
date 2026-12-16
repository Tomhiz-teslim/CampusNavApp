// components/MarketplaceFab.tsx — the round Marketplace button on the map.
// Icon only, gold, with a pulsing ring and a small bounce so it catches the eye.
import { Store } from "lucide-react-native";
import React, { useEffect, useRef } from "react";
import { Animated, Easing, Platform, StyleSheet, TouchableOpacity, View } from "react-native";

const native = Platform.OS !== "web";

export function MarketplaceFab({ onPress, style }: { onPress: () => void; style?: any }) {
  const pulse = useRef(new Animated.Value(0)).current;
  const bounce = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const ring = Animated.loop(
      Animated.timing(pulse, {
        toValue: 1,
        duration: 1600,
        easing: Easing.out(Easing.ease),
        useNativeDriver: native,
      }),
    );
    const hop = Animated.loop(
      Animated.sequence([
        Animated.delay(2200),
        Animated.timing(bounce, { toValue: 1, duration: 180, useNativeDriver: native }),
        Animated.timing(bounce, { toValue: -0.6, duration: 160, useNativeDriver: native }),
        Animated.timing(bounce, { toValue: 0, duration: 200, useNativeDriver: native }),
      ]),
    );
    ring.start();
    hop.start();
    return () => {
      ring.stop();
      hop.stop();
    };
  }, [pulse, bounce]);

  const ringScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.75] });
  const ringOpacity = pulse.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0.55, 0.15, 0] });
  const hopY = bounce.interpolate({ inputRange: [-1, 1], outputRange: [4, -7] });
  const iconTilt = bounce.interpolate({ inputRange: [-1, 1], outputRange: ["6deg", "-10deg"] });

  return (
    <View style={[s.wrap, style]} pointerEvents="box-none">
      <Animated.View
        pointerEvents="none"
        style={[s.ring, { opacity: ringOpacity, transform: [{ scale: ringScale }] }]}
      />
      <Animated.View style={{ transform: [{ translateY: hopY }] }}>
        <TouchableOpacity
          style={s.btn}
          onPress={onPress}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Marketplace"
        >
          <Animated.View style={{ transform: [{ rotate: iconTilt }] }}>
            <Store size={26} color="#1a5c38" strokeWidth={2.6} />
          </Animated.View>
        </TouchableOpacity>
      </Animated.View>
    </View>
  );
}

const SIZE = 56;
const s = StyleSheet.create({
  wrap: { position: "absolute", width: SIZE, height: SIZE, alignItems: "center", justifyContent: "center" },
  ring: {
    position: "absolute",
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    backgroundColor: "#FFD43B",
  },
  btn: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    backgroundColor: "#FFD43B",
    borderWidth: 3,
    borderColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#1a5c38",
    shadowOpacity: 0.45,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 10,
  },
});