import type { RegionalRequest } from "./api";

export default function RequestTitle({ ticket }: { ticket: RegionalRequest }) {
  return (
    <>
      <strong>{ticket.title}</strong>
      <span className="regional-request-ticket-number">#{ticket.ticket_number ?? ticket.id}</span>
    </>
  );
}
