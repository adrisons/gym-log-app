/**
 * The Insights screen (spec 015 FR-004): trained days, then recent records,
 * progress, plateaus and push/pull balance. A section with nothing to show
 * says what is missing (spec 005 FR-015).
 */
import { useCallback, useState } from 'react';
import type { ReactNode } from 'react';
import { requireStorage } from '@/application/storage-access';
import { allStoredDataRange } from '@/application/date-range';
import { withSettingsDefaults } from '@/application/settings-store';
import { buildInsights } from '@/application/insights/build-insights';
import type { InsightsResult } from '@/application/insights/build-insights';
import type { Exercise, Session } from '@/application/logging/use-cases';
import { useSetScreenTitle } from '@/presentation/nav/screen-title';
import { LoadFailed } from '@/presentation/errors/load-failed';
import { useScreenLoad } from '@/presentation/errors/use-screen-load';
import { MissingDataNotice } from './missing-data-notice';
import { RecordCard } from './record-card';
import { TrainingDaysCard } from './training-days-card';
import { BalanceCard, PlateauInsightCard, ProgressCard } from './trend-cards';
import './insights.css';

interface Loaded {
  insights: InsightsResult;
  sessions: Session[];
  firstDayOfWeek: 'monday' | 'sunday';
}

function Section({
  label,
  title,
  missing,
  children,
}: {
  label: string;
  title: string;
  missing: string | undefined;
  children: ReactNode;
}) {
  return (
    <section className="insights-section" aria-label={label}>
      <h2>{title}</h2>
      {missing ? <MissingDataNotice explanation={missing} /> : children}
    </section>
  );
}

export function InsightsScreen() {
  useSetScreenTitle('Insights');
  const [loaded, setLoaded] = useState<Loaded>();

  const { failed, retry } = useScreenLoad(
    useCallback(async () => {
      const storage = requireStorage();
      const [exercises, sessions, settings] = await Promise.all([
        storage.listExercises(),
        storage.listSessions(allStoredDataRange()),
        storage.getSettings(),
      ]);
      const { firstDayOfWeek } = withSettingsDefaults(settings);
      return () => {
        setLoaded({
          insights: buildInsights(
            sessions as Session[],
            exercises as Exercise[],
            firstDayOfWeek,
          ),
          sessions: sessions as Session[],
          firstDayOfWeek,
        });
      };
    }, []),
  );

  if (failed || !loaded) {
    return (
      <main className="screen insights-screen" aria-label="Insights">
        {failed && <LoadFailed onRetry={retry} />}
      </main>
    );
  }

  const { insights, sessions, firstDayOfWeek } = loaded;

  return (
    <main className="screen insights-screen" aria-label="Insights">
      <TrainingDaysCard
        sessions={sessions}
        firstDayOfWeek={firstDayOfWeek}
        consistency={insights.consistency.cards[0]}
      />

      <Section
        label="Recent records"
        title="Recent records"
        missing={insights.recentRecords.missingDataExplanation}
      >
        {insights.recentRecords.cards.map((record) => (
          <RecordCard key={record.exerciseId} record={record} />
        ))}
      </Section>

      <Section
        label="Per-exercise progress"
        title="Progress"
        missing={insights.perExerciseProgress.missingDataExplanation}
      >
        {insights.perExerciseProgress.cards.map((card) => (
          <ProgressCard key={card.exerciseId} card={card} />
        ))}
      </Section>

      <Section
        label="Detected plateau"
        title="Plateaus"
        missing={insights.plateau.missingDataExplanation}
      >
        {insights.plateau.cards.map((card) => (
          <PlateauInsightCard key={card.exerciseId} card={card} />
        ))}
      </Section>

      <Section
        label="Push/pull balance"
        title="Push/pull balance"
        missing={insights.pushPullBalance.missingDataExplanation}
      >
        {insights.pushPullBalance.cards.map((result) => (
          <BalanceCard key={result.periodStart} result={result} />
        ))}
      </Section>
    </main>
  );
}
