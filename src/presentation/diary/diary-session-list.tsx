/**
 * The diary's sessions, grouped by month. A long list completes in steps
 * (`useGrowingCount`), and a card renders again only when it changes, so
 * neither opening the diary nor typing in its search waits for all of them
 * (spec 011 FR-004/FR-005).
 */
import { memo, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { groupSessionsByMonth } from '@/application/diary/diary-grouping';
import type { DiarySessionSummary } from '@/application/diary/diary-summary';
import {
  formatDiaryDate,
  formatMonthHeading,
  formatWeekday,
} from '@/presentation/design/format-date';
import { useGrowingCount } from '@/presentation/design/use-growing-count';
import './diary.css';

/** The stored movement patterns (FR-5) in words a reader recognises. */
function describeMovement(kindOfWork: string): string {
  // Only the whole pattern `hinge`: patterns are free text, so another one
  // may already contain the word ("hip hinge").
  const patterns = kindOfWork
    .split(', ')
    .map((pattern) => (pattern === 'hinge' ? 'hip hinge' : pattern));
  return `Movement: ${patterns.join(', ')}`;
}

interface SessionCardProps {
  session: DiarySessionSummary;
  selecting: boolean;
  selected: boolean;
  onToggle: (id: string) => void;
}

const SessionCard = memo(function SessionCard({
  session,
  selecting,
  selected,
  onToggle,
}: SessionCardProps) {
  const content = (
    <>
      <span className="diary-screen__session-day" aria-hidden="true">
        {new Date(session.dateTime).getDate()}
        <span className="diary-screen__session-weekday detail">
          {formatWeekday(session.dateTime)}
        </span>
      </span>
      <span className="diary-screen__session-link-body">
        {session.name && (
          <span className="diary-screen__session-link-name">
            {session.name}
          </span>
        )}
        {/* The day is in the square and the month in the heading; the card
            still names its date for assistive tech. */}
        <span className="diary-screen__sr-only">
          {formatDiaryDate(session.dateTime)}
        </span>
        <span className="diary-screen__session-link-detail diary-screen__session-link-exercises">
          {session.mainExerciseNames.join(', ') || 'No exercises'}
        </span>
        {session.kindOfWork && (
          <span className="diary-screen__session-link-detail detail">
            {describeMovement(session.kindOfWork)}
          </span>
        )}
      </span>
    </>
  );
  return selecting ? (
    <button
      type="button"
      className="diary-screen__session-row selectable-card"
      aria-pressed={selected}
      onClick={() => onToggle(session.sessionId)}
    >
      {content}
    </button>
  ) : (
    <Link
      to={`/diary/${session.sessionId}`}
      className="diary-screen__session-row diary-screen__session-link"
    >
      {content}
    </Link>
  );
});

export interface DiarySessionListProps {
  summaries: DiarySessionSummary[];
  /** The search this list answers. A new one starts from the top; a list
   * that only lost or gained a session keeps the rows it was showing. */
  query: string;
  selecting: boolean;
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
}

export const DiarySessionList = memo(function DiarySessionList({
  summaries,
  query,
  selecting,
  selected,
  onToggle,
}: DiarySessionListProps) {
  const allGroups = useMemo(() => groupSessionsByMonth(summaries), [summaries]);
  const count = useGrowingCount(summaries.length, query);
  const groups = useMemo(() => {
    let left = count;
    return allGroups.flatMap((group) => {
      const sessions = group.sessions.slice(0, left);
      left -= sessions.length;
      return sessions.length > 0
        ? [{ monthKey: group.monthKey, sessions }]
        : [];
    });
  }, [allGroups, count]);

  return (
    <>
      {groups.map(({ monthKey, sessions }) => {
        const heading = formatMonthHeading(monthKey);
        return (
          <section key={monthKey} aria-label={heading}>
            <h2 className="diary-screen__month detail marked">{heading}</h2>
            <ul className="list diary-screen__session-list">
              {sessions.map((session) => (
                <li key={session.sessionId} data-scrub-label={heading}>
                  <SessionCard
                    session={session}
                    selecting={selecting}
                    selected={selected.has(session.sessionId)}
                    onToggle={onToggle}
                  />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
});
