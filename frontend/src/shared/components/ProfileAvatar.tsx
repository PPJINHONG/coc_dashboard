const colors = [
  ["#28685e", "#003639"], ["#13b438", "#00704a"], ["#a39d39", "#4c710d"],
  ["#bc3e32", "#801f29"], ["#00acd1", "#00777d"], ["#007e86", "#003e69"],
  ["#ffafa5", "#d190af"], ["#ad55cc", "#41359a"], ["#8976e6", "#00599f"],
  ["#ae388c", "#501d6f"], ["#e2822f", "#a43f31"], ["#e2af66", "#b36534"],
];

export const presets = colors.map((_, index) => String(index + 1).padStart(2, "0"));

export default function ProfileAvatar({ value, name, size = 30 }: { value?: string | null; name: string; size?: number }) {
  const color = colors[presets.indexOf(value ?? "")];
  const photo = value?.startsWith("/api/members/") || value?.startsWith("blob:");
  return <span aria-hidden="true" className="profile-avatar" style={{
    width: size, height: size, fontSize: Math.round(size * .39),
    background: color ? `linear-gradient(135deg, ${color[0]}, ${color[1]})` : undefined,
  }}>
    {photo ? <img src={value ?? undefined} alt="" /> : !color && Array.from(name)[0]?.toUpperCase()}
  </span>;
}

// Teams and older records may have only a display name.
export function PersonAvatar({ name, value }: { name: string; value?: string }) {
  if (!name) return null;
  const index = Array.from(name.trim()).reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) % presets.length, 0);
  return <ProfileAvatar name={name} value={value || presets[index]} size={18} />;
}
