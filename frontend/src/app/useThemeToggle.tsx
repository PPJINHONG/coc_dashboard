import { useLayoutEffect, useState } from "react";
import Icon from "../shared/components/Icon";
import "./theme.css";

const key = "coc.desktop.theme";
const theme = "dark-tritanopia";

export default function useThemeToggle() {
  const [dark, setDark] = useState(() => {
    try { return localStorage.getItem(key) === theme; }
    catch { return false; }
  });

  useLayoutEffect(() => {
    const root = document.documentElement;
    if (dark) root.dataset.theme = theme;
    return () => { delete root.dataset.theme; };
  }, [dark]);

  function toggle() {
    setDark(!dark);
    try { localStorage.setItem(key, dark ? "light" : theme); }
    catch { /* 저장소가 차단된 경우 현재 화면에만 적용합니다. */ }
  }

  return (
    <button type="button" className="icon-button borderless theme-toggle"
      aria-label="Dark tritanopia" aria-pressed={dark}
      title={dark ? "라이트 모드로 전환" : "Dark tritanopia로 전환"} onClick={toggle}>
      <Icon name={dark ? "sun" : "moon"} size={17} />
    </button>
  );
}
