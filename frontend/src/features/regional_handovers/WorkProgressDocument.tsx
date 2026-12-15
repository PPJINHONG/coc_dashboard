import "./work_progress_document.css";

export const workProgressTitle = "주요 업무 추진 현황";

export default function WorkProgressDocument({ html }: { html: string }) {
  return html
    ? <div className="work-progress-document" dangerouslySetInnerHTML={{ __html: html }} />
    : <p className="work-progress-empty">등록된 추진현황이 없습니다.</p>;
}
