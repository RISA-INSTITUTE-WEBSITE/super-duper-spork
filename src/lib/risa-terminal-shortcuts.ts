type ShortcutInput = {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
};

export function terminalShortcut(event: ShortcutInput, empty: boolean): string | null {
  if (event.altKey || event.metaKey) {
    return null;
  }
  if (event.ctrlKey) {
    return empty && ["c", "d", "l", "r", "z"].includes(event.key.toLowerCase())
      ? "C-" + event.key.toLowerCase()
      : null;
  }
  if (event.key === "Tab") {
    return "Tab";
  }
  if (!empty) {
    return null;
  }
  const keys: Record<string, string> = {
    ArrowUp: "Up",
    ArrowDown: "Down",
    ArrowLeft: "Left",
    ArrowRight: "Right",
    Escape: "Escape",
    Home: "Home",
    End: "End",
    PageUp: "PageUp",
    PageDown: "PageDown",
  };
  return keys[event.key] ?? null;
}
