import { Dimensions, Platform } from "react-native";

const MAX_WIDTH = 430;

if (Platform.OS === "web" && !(Dimensions as any).__clamped) {
  const origGet = Dimensions.get.bind(Dimensions);
  const origAdd = Dimensions.addEventListener.bind(Dimensions);

  const clamp = (d: any) =>
    d && d.width > MAX_WIDTH ? { ...d, width: MAX_WIDTH } : d;

  (Dimensions as any).get = (dim: "window" | "screen") => clamp(origGet(dim));

  (Dimensions as any).addEventListener = (type: any, handler: any) =>
    origAdd(type, (e: any) =>
      type === "change"
        ? handler({ ...e, window: clamp(e.window), screen: clamp(e.screen) })
        : handler(e)
    );

  (Dimensions as any).__clamped = true;
}

export {};