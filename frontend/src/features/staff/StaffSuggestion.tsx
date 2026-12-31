import { useId, useState } from "react";
import Icon from "../../shared/components/Icon";

export default function StaffSuggestion({ label, value, options, onChange }: {
  label: string; value: string; options: string[]; onChange: (value: string) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(-1);
  const [query, setQuery] = useState("");
  const matches = options.filter(item => item.toLowerCase().includes(query.toLowerCase()));
  const expanded = open && matches.length > 0;
  const placeholder = options.length ? "선택 또는 직접 입력" : "직접 입력";

  function show(text: string) {
    setQuery(text);
    setIndex(-1);
    setOpen(true);
  }
  function choose(text: string) {
    onChange(text);
    setOpen(false);
  }

  if (!options.length) return <label>
    <span>{label}</span>
    <input type="text" aria-label={label} list={id} maxLength={150} value={value}
      placeholder={placeholder} onChange={event => onChange(event.target.value)} />
    <datalist id={id}>{options.map(item => <option key={item} value={item} />)}</datalist>
  </label>;

  return <div className="staff-suggestion">
    <label htmlFor={id}>{label}</label>
    <div>
      <input id={id} role="combobox" autoComplete="off" aria-autocomplete="list" aria-expanded={expanded}
        aria-controls={id + "-list"} aria-activedescendant={expanded && index >= 0 ? id + index : undefined}
        maxLength={150} placeholder={placeholder} value={value}
        onClick={() => show("")} onBlur={() => setOpen(false)}
        onChange={event => { onChange(event.target.value); show(event.target.value); }}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Escape" && open) {
            event.preventDefault();
            setOpen(false);
          } else if (event.key === "Enter" && expanded && index >= 0) {
            event.preventDefault();
            choose(matches[index]);
          } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            if (!expanded) { show(""); return; }
            const next = event.key === "ArrowDown" ? (index + 1) % matches.length : index <= 0 ? matches.length - 1 : index - 1;
            setIndex(next);
            document.getElementById(id + next)?.scrollIntoView({ block: "nearest" });
          }
        }} />
      <Icon name="chevron" size={14} />
      <ul id={id + "-list"} role="listbox" aria-label={label} hidden={!expanded}>
        {matches.map((item, i) => <li key={item} id={id + i} role="option" aria-selected={value === item}
          className={index === i ? "is-focused" : undefined}
          onMouseDown={event => event.preventDefault()} onClick={() => choose(item)}>{item}</li>)}
      </ul>
    </div>
  </div>;
}
