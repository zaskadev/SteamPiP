// Steam's own drawings of the gamepad's buttons, the ones of the gamepad in use:
// an A for one, a cross for another. Steam serves them to its own screens.
/* eslint-disable @typescript-eslint/no-explicit-any */
export type Button = "A" | "B" | "X" | "Y" | "L1" | "R1" | "L2" | "R2" | "SELECT" | "START" | "DPAD" | "LSTICK" | "RSTICK" | "L3" | "R3";

const COMMON = { DPAD: "shared_dpad", LSTICK: "shared_lstick", RSTICK: "shared_rstick", L3: "shared_lstick_click", R3: "shared_rstick_click" };
const letters = (start: string) => ({ A: `${start}_a`, B: `${start}_b`, X: `${start}_x`, Y: `${start}_y` });
const XBOX: Record<Button, string> = { ...COMMON, ...letters("shared_color_button"), L1: "xbox_lb", R1: "xbox_rb", L2: "xbox_lt", R2: "xbox_rt", SELECT: "xbox_button_select", START: "xbox_button_start" };
const DECK: Record<Button, string> = { ...XBOX, L1: "sd_l1", R1: "sd_r1", L2: "sd_l2", R2: "sd_r2", SELECT: "sd_button_view", START: "sd_button_menu" };
const SHAPES = { A: "ps_color_button_x", B: "ps_color_button_circle", X: "ps_color_button_square", Y: "ps_color_button_triangle" };
const PS4: Record<Button, string> = { ...COMMON, ...SHAPES, L1: "ps4_l1", R1: "ps4_r1", L2: "ps4_l2", R2: "ps4_r2", SELECT: "ps4_button_share", START: "ps4_button_options" };
const PS5: Record<Button, string> = { ...PS4, L1: "ps5_l1", R1: "ps5_r1", L2: "ps5_l2", R2: "ps5_r2", SELECT: "ps5_button_create", START: "ps5_button_options" };
const SWITCH: Record<Button, string> = { ...COMMON, ...letters("shared_button"), L1: "switchpro_l", R1: "switchpro_r", L2: "switchpro_l2", R2: "switchpro_r2", SELECT: "switchpro_button_minus", START: "switchpro_button_plus" };

// Steam's numbers for each kind of gamepad. Any other is drawn as an Xbox one.
const KINDS: Record<number, Record<Button, string>> = {
  2: DECK, 3: DECK, 4: DECK, 10: DECK, 49: DECK, 33: PS4, 34: PS4, 48: PS4, 45: PS5, 38: SWITCH, 39: SWITCH, 40: SWITCH, 41: SWITCH, 51: SWITCH,
};

function kind(): number | undefined {
  try {
    const store = (window as any).ControllerStore, list = [...(store?.GetControllers?.() ?? [])] as any[];
    return (list.find((one) => one?.nControllerIndex === store?.m_nLastValidActiveControllerIndex) ?? list[0])?.eControllerType;
  } catch { return undefined; }
}

export function glyphs(): Record<Button, string> {
  const drawings = KINDS[kind() ?? 0] ?? XBOX;
  return Object.fromEntries(Object.entries(drawings).map(([button, file]) => [button, `/steaminputglyphs/${file}.svg`])) as Record<Button, string>;
}

/** What is written on the button that goes back, to name it in a sentence. */
export const backButton = (): string => ((KINDS[kind() ?? 0] ?? XBOX).B.startsWith("ps_") ? "○" : "B");
/** The same of the one that presses. */
export const okButton = (): string => ((KINDS[kind() ?? 0] ?? XBOX).A.startsWith("ps_") ? "✕" : "A");
