import type { Snapshot } from "../shared/api/operations";
import Icon from "../shared/components/Icon";
import type { FeatureDefinition } from "../shared/feature";

export default function HomePage({
  snapshot,
  features,
  hiddenTabs,
  isAdmin,
  mobile,
  navigate,
}: {
  snapshot: Snapshot;
  features: FeatureDefinition[];
  hiddenTabs: string[];
  isAdmin: boolean;
  mobile: boolean;
  navigate: (tab: string) => void;
}) {
  const cards = features.filter((feature) =>
    (isAdmin || !feature.adminOnly) && feature.description &&
    feature.hideable !== false && !hiddenTabs.includes(feature.id),
  );
  if (mobile) {
    const report = cards.find(feature => feature.id === "new_report");
    const metrics = cards.filter(feature => feature.id === "resources" || feature.id === "staff");
    const work = cards.filter(feature => feature !== report && !metrics.includes(feature));
    return (
      <div className="home-page mobile-home">
        <header><h1>운영 현황</h1><p>담당 업무와 리전별 운영 정보를 확인하세요.</p></header>
        {report && (
          <button type="button" className="mobile-home-report" onClick={() => navigate(report.id)}>
            <span className="mobile-home-icon"><Icon name={report.icon} size={23} /></span>
            <span><strong>월간 운영 리포트</strong><small>운영 실적과 권역별 추이</small></span>
            <Icon name="arrow" size={19} />
          </button>
        )}
        {metrics.length > 0 && (
          <section className="mobile-home-metrics" aria-label="자원 및 인력 현황">
            {metrics.map(feature => (
              <button type="button" key={feature.id} onClick={() => navigate(feature.id)}>
                <span className="mobile-home-icon"><Icon name={feature.icon} size={20} /></span>
                <span>{feature.label}</span><strong>{feature.homeCount?.(snapshot)}</strong>
                <Icon className="mobile-home-link" name="chevron" size={14} />
              </button>
            ))}
          </section>
        )}
        {work.length > 0 && (
          <section className="mobile-home-work">
            <h2>업무 바로가기</h2>
            <div>
              {work.map(feature => (
                <button type="button" key={feature.id} onClick={() => navigate(feature.id)}>
                  <span className="mobile-home-icon"><Icon name={feature.icon} size={18} /></span>
                  <strong>{feature.label}</strong>
                  {feature.homeCount && <small>{feature.homeCount(snapshot)}</small>}
                  <Icon name="chevron" size={15} />
                </button>
              ))}
            </div>
          </section>
        )}
        {!cards.length && <p className="home-empty">표시된 기능이 없습니다.</p>}
      </div>
    );
  }

  return (
    <div className="home-page">
      <header className="home-heading">
        <h1>COC Dashboard</h1>
        <p>인프라 자원과 운영 현황을 확인하고 필요한 기능으로 이동하세요.</p>
      </header>
      <section className="home-grid" aria-label="전체 기능">
        {cards.map((feature) => (
          <button
            key={feature.id}
            type="button"
            className="home-card"
            data-tone={feature.homeCard?.tone}
            aria-labelledby={`home-title-${feature.id}`}
            aria-describedby={`home-detail-${feature.id}`}
            onClick={() => navigate(feature.id)}
          >
            <span className="home-card-heading">
              <span className="home-card-title" id={`home-title-${feature.id}`}>{feature.label}</span>
              <Icon className="home-card-arrow" name="arrow" size={22} />
            </span>
            <span className="home-card-description" id={`home-detail-${feature.id}`}>{feature.description}</span>
            <span className="home-card-footer">
              <span className="home-card-count">{feature.homeCount?.(snapshot)}</span>
              {feature.homeCard ? (
                <span
                  aria-hidden="true"
                  className="home-card-logo"
                  style={{ maskImage: `url("${feature.homeCard.logo}")` }}
                />
              ) : <Icon className="home-card-logo-fallback" name={feature.icon} size={80} />}
            </span>
          </button>
        ))}
        {!cards.length && <p className="home-empty">표시된 기능이 없습니다.</p>}
      </section>
    </div>
  );
}
