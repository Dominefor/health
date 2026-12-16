import { useState } from 'react';
import type { VitalsEntry } from '../types/health';
import { addDays, formatRussianDateShort, toISODate } from '../utils/dateUtils';

interface VitalsChartsProps {
  vitals: VitalsEntry[];
}

export function VitalsCharts({ vitals }: VitalsChartsProps) {
  const [rangeDays, setRangeDays] = useState<7 | 30>(7);
  const todayStr = toISODate(new Date());
  const minDate = addDays(todayStr, -(rangeDays - 1));

  const sorted = [...vitals]
    .filter((v) => v.date >= minDate && v.date <= todayStr)
    .sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));

  const bpPoints = sorted.filter((v) => v.systolic && v.diastolic);
  const glucosePoints = sorted.filter((v) => v.glucose);

  const width = 560;
  const height = 210;
  const padL = 42;
  const padR = 16;
  const padT = 16;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const bpMin = 50;
  const bpMax = 180;
  const mapBpY = (val: number) =>
    padT + plotH - ((Math.min(bpMax, Math.max(bpMin, val)) - bpMin) / (bpMax - bpMin)) * plotH;

  const gluMin = 3;
  const gluMax = 12;
  const mapGluY = (val: number) =>
    padT + plotH - ((Math.min(gluMax, Math.max(gluMin, val)) - gluMin) / (gluMax - gluMin)) * plotH;

  const mapX = (idx: number, total: number) =>
    total <= 1 ? padL + plotW / 2 : padL + (idx / (total - 1)) * plotW;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
          Динамика показателей
        </h2>
        <div className="inline-flex rounded-2xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-1">
          <button
            type="button"
            onClick={() => setRangeDays(7)}
            className={`min-h-[44px] px-4 rounded-xl text-sm font-semibold transition-colors ${
              rangeDays === 7
                ? 'bg-[var(--accent-sage)] text-[#FAF7F2]'
                : 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            7 дней
          </button>
          <button
            type="button"
            onClick={() => setRangeDays(30)}
            className={`min-h-[44px] px-4 rounded-xl text-sm font-semibold transition-colors ${
              rangeDays === 30
                ? 'bg-[var(--accent-sage)] text-[#FAF7F2]'
                : 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            30 дней
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* BP & Pulse SVG Chart */}
        <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
            <h3 className="text-base font-bold text-[var(--text-primary)]">
              Артериальное давление и пульс
            </h3>
            <span className="text-xs text-[var(--text-secondary)]">
              Ориентир: 135 / 85 мм рт. ст.
            </span>
          </div>

          {bpPoints.length === 0 ? (
            <p className="py-12 text-center text-sm text-[var(--text-secondary)]">
              Недостаточно замеров АД за выбранные {rangeDays} дней
            </p>
          ) : (
            <>
              <svg
                viewBox={`0 0 ${width} ${height}`}
                className="w-full h-auto overflow-visible"
                role="img"
                aria-label="График артериального давления и пульса"
              >
                {/* Reference target lines */}
                {[135, 85].map((refVal) => (
                  <g key={refVal}>
                    <line
                      x1={padL}
                      y1={mapBpY(refVal)}
                      x2={width - padR}
                      y2={mapBpY(refVal)}
                      stroke="var(--accent-sage)"
                      strokeDasharray="4 4"
                      strokeOpacity={0.55}
                    />
                    <text
                      x={padL - 6}
                      y={mapBpY(refVal) + 4}
                      textAnchor="end"
                      className="fill-[var(--text-muted)] text-[11px] font-mono-num"
                    >
                      {refVal}
                    </text>
                  </g>
                ))}

                {/* Systolic Line */}
                {bpPoints.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="var(--accent-terracotta)"
                    strokeWidth={3}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={bpPoints
                      .map((p, idx) => `${mapX(idx, bpPoints.length)},${mapBpY(p.systolic!)}`)
                      .join(' ')}
                  />
                )}

                {/* Diastolic Line */}
                {bpPoints.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="var(--accent-sage)"
                    strokeWidth={3}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={bpPoints
                      .map((p, idx) => `${mapX(idx, bpPoints.length)},${mapBpY(p.diastolic!)}`)
                      .join(' ')}
                  />
                )}

                {/* Points & Date Labels */}
                {bpPoints.map((p, idx) => {
                  const cx = mapX(idx, bpPoints.length);
                  const showLabel =
                    bpPoints.length <= 7 ||
                    idx === 0 ||
                    idx === bpPoints.length - 1 ||
                    idx % Math.ceil(bpPoints.length / 5) === 0;
                  return (
                    <g key={p.id}>
                      <circle
                        cx={cx}
                        cy={mapBpY(p.systolic!)}
                        r={4.5}
                        fill="var(--accent-terracotta)"
                      />
                      <circle
                        cx={cx}
                        cy={mapBpY(p.diastolic!)}
                        r={4.5}
                        fill="var(--accent-sage)"
                      />
                      {p.pulse && (
                        <circle
                          cx={cx}
                          cy={mapBpY(p.pulse)}
                          r={3.5}
                          fill="var(--accent-amber)"
                        />
                      )}
                      {showLabel && (
                        <text
                          x={cx}
                          y={height - 8}
                          textAnchor="middle"
                          className="fill-[var(--text-muted)] text-[11px]"
                        >
                          {formatRussianDateShort(p.date)}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
              <div className="mt-2 flex flex-wrap gap-4 text-xs text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-1 rounded bg-[var(--accent-terracotta)]" /> Систолическое
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-1 rounded bg-[var(--accent-sage)]" /> Диастолическое
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent-amber)]" /> Пульс
                </span>
              </div>
            </>
          )}
        </div>

        {/* Blood Glucose SVG Chart */}
        <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-hairline)] p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
            <h3 className="text-base font-bold text-[var(--text-primary)]">
              Глюкоза крови (ммоль/л)
            </h3>
            <span className="text-xs text-[var(--text-secondary)]">
              Целевой коридор натощак: 4.4–7.0
            </span>
          </div>

          {glucosePoints.length === 0 ? (
            <p className="py-12 text-center text-sm text-[var(--text-secondary)]">
              Недостаточно замеров глюкозы за выбранные {rangeDays} дней
            </p>
          ) : (
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="w-full h-auto overflow-visible"
              role="img"
              aria-label="График уровня глюкозы крови"
            >
              {/* Target band 4.4 - 7.0 */}
              <rect
                x={padL}
                y={mapGluY(7.0)}
                width={plotW}
                height={Math.max(2, mapGluY(4.4) - mapGluY(7.0))}
                fill="var(--accent-sage)"
                fillOpacity={0.12}
                rx={4}
              />
              {[7.0, 4.4].map((refVal) => (
                <text
                  key={refVal}
                  x={padL - 6}
                  y={mapGluY(refVal) + 4}
                  textAnchor="end"
                  className="fill-[var(--text-muted)] text-[11px] font-mono-num"
                >
                  {refVal.toFixed(1)}
                </text>
              ))}

              {glucosePoints.length > 1 && (
                <polyline
                  fill="none"
                  stroke="var(--accent-sage)"
                  strokeWidth={3}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={glucosePoints
                    .map((p, idx) => `${mapX(idx, glucosePoints.length)},${mapGluY(p.glucose!)}`)
                    .join(' ')}
                />
              )}

              {glucosePoints.map((p, idx) => {
                const cx = mapX(idx, glucosePoints.length);
                const cy = mapGluY(p.glucose!);
                const showLabel =
                  glucosePoints.length <= 7 ||
                  idx === 0 ||
                  idx === glucosePoints.length - 1 ||
                  idx % Math.ceil(glucosePoints.length / 5) === 0;
                return (
                  <g key={p.id}>
                    <circle cx={cx} cy={cy} r={5} fill="var(--accent-sage)" />
                    <text
                      x={cx}
                      y={cy - 10}
                      textAnchor="middle"
                      className="fill-[var(--text-primary)] text-[11px] font-mono-num font-semibold"
                    >
                      {p.glucose!.toFixed(1)}
                    </text>
                    {showLabel && (
                      <text
                        x={cx}
                        y={height - 8}
                        textAnchor="middle"
                        className="fill-[var(--text-muted)] text-[11px]"
                      >
                        {formatRussianDateShort(p.date)}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          )}
        </div>
      </div>
    </section>
  );
}
