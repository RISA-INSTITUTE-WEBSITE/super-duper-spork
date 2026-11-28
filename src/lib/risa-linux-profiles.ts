export const linuxProfiles = {
  ubuntu: {
    label: "Ubuntu — interactive",
    image: "vercel/sandbox/universal",
    interactive: true,
    description: "Bash, editors, Python, Git and interactive programs.",
  },
  arch: {
    label: "Arch Linux — command mode",
    image: "vercel/sandbox/arch",
    interactive: false,
    description: "Bash, pacman and offline package inspection; no interactive programs.",
  },
} as const;

export type LinuxProfile = keyof typeof linuxProfiles;

export function isLinuxProfile(value: unknown): value is LinuxProfile {
  return value === "ubuntu" || value === "arch";
}
