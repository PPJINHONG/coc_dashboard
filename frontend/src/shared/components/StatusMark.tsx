import Icon from "./Icon";
import "./StatusMark.css";

type Status = "open" | "in_progress" | "completed";

export default function StatusMark({ status }: { status: Status }) {
  return (
    <span className={`request-state-mark ${status}`} aria-hidden="true">
      {status === "completed" && <Icon name="check" size={12} />}
    </span>
  );
}
